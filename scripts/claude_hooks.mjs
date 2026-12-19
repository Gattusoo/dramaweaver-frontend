#!/usr/bin/env node
/**
 * Claude Code hooks（见 .claude/settings.json）。
 *
 *   node scripts/claude_hooks.mjs guard    PreToolUse：阻断改 .env / .git / 凭据、破坏性 git 命令、以及从前端会话写后端仓库
 *   node scripts/claude_hooks.mjs lint     PostToolUse：对刚编辑的 src 文件跑 oxlint
 *
 * 约定：退出码 2 = 阻断，并把 stderr 反馈给模型；0 = 放行。
 * 读不到 stdin / JSON 时放行，避免 hook 自身故障卡死工作流。
 */

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// 跨仓库边界：后端仓库对前端会话只读（覆盖方式与 contract_canary.mjs 一致）
const BACKEND_ROOT = resolve(process.env.SHORTPLAY_BACKEND_ROOT ?? join(dirname(ROOT), 'ShortPlayGenerating'))
const mode = process.argv[2]

function readInput() {
  return new Promise((done) => {
    let text = ''
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (chunk) => (text += chunk))
    process.stdin.on('end', () => {
      try {
        done(JSON.parse(text || '{}'))
      } catch {
        done({})
      }
    })
    // 没有管道输入时不要永久等待
    setTimeout(() => done({}), 1500).unref()
  })
}

const PROTECTED_FILES = [
  { re: /(^|\/)\.env$/i, label: '.env' },
  { re: /(^|\/)\.env\.local$/i, label: '.env.local' },
  { re: /(^|\/)\.env\.[^/]+\.local$/i, label: '.env.*.local' },
  { re: /(^|\/)credentials\.json$/i, label: 'credentials.json' },
  { re: /(^|\/)\.claude\/settings\.local\.json$/i, label: '.claude/settings.local.json' },
  { re: /\.pem$/i, label: '*.pem' },
  { re: /(^|\/)\.git(\/|$)/i, label: '.git/' },
]

const DESTRUCTIVE = [
  { re: /(^|[\s;&|])git\s+reset\s+--hard\b/, label: 'git reset --hard（会丢工作区改动）' },
  { re: /(^|[\s;&|])git\s+clean\s+-[a-z]*f/, label: 'git clean -f（会删未跟踪文件）' },
  { re: /(^|[\s;&|])git\s+commit\b[^\n]*--amend/, label: 'git commit --amend（R8：禁止抹掉回滚边界）' },
  { re: /(^|[\s;&|])git\s+push\b[^\n]*(--force\b|--force-with-lease\b|-f\b)/, label: 'git push --force' },
  { re: /(^|[\s;&|])rm\s+-[a-z]*r[a-z]*f?[a-z]*\s+(\/|~|\$HOME|\.git)(\s|$)/, label: 'rm -rf 根目录/家目录/.git' },
]

function block(message) {
  console.error(`⛔ ${message}`)
  process.exit(2)
}

function isInside(parent, child) {
  const rel = relative(parent, child).replace(/\\/g, '/')
  return rel !== '' && rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel)
}

// 后端仓库只允许写交接文档（openspec/changes/**，不含 archive/）；代码、配置、其它文档一律阻断。
// 规则见 CLAUDE.md §2：需要后端改动时只落后端 openspec/changes/ 交接，由后端会话实施。
function guardBackendWrite(absolute) {
  if (!isInside(BACKEND_ROOT, absolute)) return
  const rel = relative(BACKEND_ROOT, absolute).replace(/\\/g, '/')
  if (rel.startsWith('openspec/changes/') && !rel.startsWith('openspec/changes/archive/')) return
  block(
    `已阻断修改后端仓库 ${rel}：前端会话对后端仓库只读（CLAUDE.md §2）。` +
      `后端需求只写后端 openspec/changes/<change>/ 交接文档，由后端会话实施；不得以会话内确认“临时解除只读”。`,
  )
}

const BACKEND_BASH_MUTATIONS = [
  {
    re: /\bgit\s+(?:-C\s+\S+\s+)?(?:add|commit|archive|checkout|switch|restore|reset|clean|apply|am|merge|rebase|rm|mv|stash|cherry-pick|revert)\b/,
    label: 'git 写操作',
  },
  { re: /\b(?:sed\s+-i|perl\s+-i|tee\b|rm\b|mv\b|cp\b|mkdir\b|touch\b|patch\b|truncate\b|dd\b)/, label: '文件写操作' },
  { re: /\bmanage\.py\s+(?:makemigrations|migrate|flush|loaddata|shell|dbshell)\b/, label: 'Django 写操作' },
  { re: /\b(?:writeFileSync|appendFileSync|writeFile|copyFileSync|unlinkSync|renameSync|rmSync)\b/, label: 'Node 写文件' },
  { re: /\bopen\s*\([^)]*['"](?:w|a|wb|ab)['"]/, label: 'Python 写文件' },
  { re: /(?:^|\s)>(?!&)(?!=)/, label: '重定向写文件' },
]

function guardBackendBash(command) {
  const normalized = command.replace(/\\/g, '/')
  const backendNorm = BACKEND_ROOT.replace(/\\/g, '/')
  if (!normalized.includes(backendNorm) && !/ShortPlayGenerating/i.test(normalized)) return
  for (const rule of BACKEND_BASH_MUTATIONS) {
    if (rule.re.test(normalized)) {
      block(`已阻断对后端仓库执行${rule.label}：前端会话对后端仓库只读（CLAUDE.md §2）；后端改动由后端会话实施。`)
    }
  }
}

function guard(input) {
  const tool = input.tool_name
  const toolInput = input.tool_input ?? {}
  if (tool === 'Bash') {
    const command = String(toolInput.command ?? '')
    for (const rule of DESTRUCTIVE) {
      if (rule.re.test(command)) {
        block(`已阻断 ${rule.label}。如确需执行，请由用户手动运行或先说明理由并调整 .claude/settings.json。`)
      }
    }
    guardBackendBash(command)
    return
  }
  const rawPath = toolInput.file_path ?? toolInput.path ?? toolInput.notebook_path
  if (!rawPath) return
  const absolute = isAbsolute(rawPath) ? rawPath : resolve(ROOT, rawPath)
  guardBackendWrite(absolute)
  const normalized = relative(ROOT, absolute).replace(/\\/g, '/')
  for (const rule of PROTECTED_FILES) {
    if (rule.re.test(normalized)) {
      block(`已阻断修改 ${rule.label}。敏感文件/凭据不得由 agent 写入；需要变更时由用户手动处理。`)
    }
  }
}

function lint(input) {
  const toolInput = input.tool_input ?? {}
  const rawPath = toolInput.file_path
  if (!rawPath) return
  const absolute = isAbsolute(rawPath) ? rawPath : resolve(ROOT, rawPath)
  const rel = relative(ROOT, absolute).replace(/\\/g, '/')
  // oxlint 只支持 JS/TS 系文件；CSS 传给它会被当作「No files found」误报为失败
  if (!rel.startsWith('src/') || !/\.(ts|tsx)$/.test(rel)) return
  if (!existsSync(absolute)) return
  if (!existsSync(join(ROOT, 'node_modules'))) return

  const command = `${process.platform === 'win32' ? 'npx.cmd' : 'npx'} oxlint "${rel.replace(/"/g, '\\"')}"`
  const res = spawnSync(command, { cwd: ROOT, encoding: 'utf8', shell: true, timeout: 30000 })
  const output = `${res.stdout ?? ''}${res.stderr ?? ''}`.trim()
  if (res.error?.code === 'ETIMEDOUT') {
    block(`oxlint 超时（30s）：${rel}`)
  }
  if (res.status !== 0) {
    block(`oxlint 未通过：${rel}\n${output || `exit ${res.status}`}`)
  }
}

async function main() {
  const input = await readInput()
  if (mode === 'guard') guard(input)
  else if (mode === 'lint') lint(input)
  else {
    console.error('用法：node scripts/claude_hooks.mjs guard|lint')
    process.exit(1)
  }
}

main()