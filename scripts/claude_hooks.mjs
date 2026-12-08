#!/usr/bin/env node
/**
 * Claude Code hooks（见 .claude/settings.json）。
 *
 *   node scripts/claude_hooks.mjs guard    PreToolUse：阻断改 .env / .git / 凭据，以及破坏性 git 命令
 *   node scripts/claude_hooks.mjs lint     PostToolUse：对刚编辑的 src 文件跑 oxlint
 *
 * 约定：退出码 2 = 阻断，并把 stderr 反馈给模型；0 = 放行。
 * 读不到 stdin / JSON 时放行，避免 hook 自身故障卡死工作流。
 */

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'

const ROOT = process.cwd()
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
    return
  }
  const rawPath = toolInput.file_path ?? toolInput.path
  if (!rawPath) return
  const absolute = isAbsolute(rawPath) ? rawPath : resolve(ROOT, rawPath)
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