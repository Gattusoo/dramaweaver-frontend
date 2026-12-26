#!/usr/bin/env node
/**
 * shortplayweb delivery gate.
 *
 * 用法：
 *   node scripts/quality_gate.mjs                 静态检查（状态/归档/色值/token/.gitignore）
 *   node scripts/quality_gate.mjs --status        只输出进度面板
 *   node scripts/quality_gate.mjs --change <name> --require-complete
 *   node scripts/quality_gate.mjs --runtime       追加 tsc -b / lint / build / openspec validate
 *   node scripts/quality_gate.mjs --strict        把 warning 升级为 error
 *   node scripts/quality_gate.mjs --strict-colors 组件/样式绕过 token 的色值从 warning 升为 error
 *
 * 设计目标（来自 2026-12-01 复盘）：
 * - 替代手工“扫进度”：状态从 openspec list --json + tasks + archive 生成
 * - 归档 gate：未完成任务、complete 未归档、未完成真实联调项可见
 * - 令牌 gate：--sp-* / --sk-* / --lp-* / tokens.ts 不一致时告警
 * - 色值 gate：统计 src/** 中绕过 token 的原始十六进制与 rgba
 * - 静态品牌资产 gate：index.html theme-color 与 public 下 SVG 仅用核心调色板、无渐变滤镜
 * - 文档 gate：相对链接存在性、PROGRESS.md 快照预算
 * - 运行时 gate：类型检查、lint、build、代码索引回归、openspec validate
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'

const ROOT = process.cwd()
const argv = process.argv.slice(2)

const has = (name) => argv.includes(name)
const valueOf = (name, fallback = null) => {
  const i = argv.indexOf(name)
  return i >= 0 ? (argv[i + 1] ?? fallback) : fallback
}

const opts = {
  status: has('--status'),
  json: has('--json'),
  runtime: has('--runtime') || has('--full'),
  strict: has('--strict'),
  strictColors: has('--strict-colors'),
  requireComplete: has('--require-complete'),
  requireEvidence: has('--require-evidence'),
  change: valueOf('--change'),
}

const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR
const color = useColor
  ? {
      red: (s) => `\x1b[31m${s}\x1b[0m`,
      green: (s) => `\x1b[32m${s}\x1b[0m`,
      yellow: (s) => `\x1b[33m${s}\x1b[0m`,
      cyan: (s) => `\x1b[36m${s}\x1b[0m`,
      dim: (s) => `\x1b[2m${s}\x1b[0m`,
      bold: (s) => `\x1b[1m${s}\x1b[0m`,
    }
  : { red: (s) => s, green: (s) => s, yellow: (s) => s, cyan: (s) => s, dim: (s) => s, bold: (s) => s }

const problems = []
const warnings = []
const notes = []
const addProblem = (msg) => problems.push(msg)
const addWarning = (msg) => warnings.push(msg)
const addNote = (msg) => notes.push(msg)

function run(command, timeout = 180000) {
  const started = Date.now()
  const result = spawnSync(command, {
    cwd: ROOT,
    encoding: 'utf8',
    shell: true,
    timeout,
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  })
  return {
    command,
    status: result.status,
    signal: result.signal,
    error: result.error,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    ms: Date.now() - started,
  }
}

function out(res) {
  return `${res.stdout}\n${res.stderr}`.trim()
}

function tail(text, lines = 18) {
  const arr = text.split(/\r?\n/).filter(Boolean)
  return arr.slice(-lines).join('\n')
}

function countTaskMarks(text) {
  const total = (text.match(/^- \[[ xX]\]/gm) ?? []).length
  const done = (text.match(/^- \[[xX]\]/gm) ?? []).length
  return { total, done, open: total - done }
}

/** 顶层任务块缺少可判定验收标准（`验收：` 或旧写法 `验证：`）的 id 列表；缩进子行计入所属任务块。 */
function tasksMissingAcceptance(text) {
  const missing = []
  const lines = text.split(/\r?\n/)
  let id = null
  let block = ''
  const flush = () => {
    if (id !== null && !/验收：|验证：/.test(block)) missing.push(id)
    id = null
    block = ''
  }
  for (const line of lines) {
    if (/^- \[[ xX]\]/.test(line)) {
      flush()
      id = /^- \[[ xX]\]\s*(\S+)/.exec(line)?.[1] ?? line.slice(0, 20)
      block = line
    } else if (id !== null && (/^\s+/.test(line) || line.trim() === '')) {
      block += `\n${line}`
    } else {
      flush()
    }
  }
  flush()
  return missing
}

function readTasks(path) {
  if (!existsSync(path)) return null
  const text = readFileSync(path, 'utf8')
  return { text, ...countTaskMarks(text) }
}

function listChangeDirs() {
  const dir = join(ROOT, 'openspec', 'changes')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => !name.startsWith('.'))
    .map((name) => ({ name, dir: join(dir, name) }))
    .filter((x) => statSync(x.dir).isDirectory())
}

function listArchiveDirs() {
  const dir = join(ROOT, 'openspec', 'changes', 'archive')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .map((name) => ({ name, dir: join(dir, name) }))
    .filter((x) => statSync(x.dir).isDirectory())
}

function getOpenspecList() {
  const res = run('openspec list --json', 60000)
  if (res.status !== 0) {
    addWarning(`openspec list --json 失败，状态退化为本地 tasks 统计（${res.error?.message ?? 'exit ' + res.status}）`)
    return null
  }
  const text = out(res)
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) {
    addWarning('openspec list --json 输出中没有 JSON，状态退化为本地 tasks 统计')
    return null
  }
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch (error) {
    addWarning(`openspec list --json 解析失败：${error.message}`)
    return null
  }
}

function classifyIntegration(line) {
  return /联调|真实后端|真实验收|真实环境|真实\s*local|真实验证|待后端接线|待后端序列化/.test(line)
}

function collectChangeStatus() {
  const openspec = getOpenspecList()
  const dirs = listChangeDirs()
  const byName = new Map(dirs.map((x) => [x.name, x]))
  const changes = []

  if (openspec?.changes?.length) {
    for (const c of openspec.changes) {
      const dir = byName.get(c.name)?.dir ?? join(ROOT, 'openspec', 'changes', c.name)
      const tasks = readTasks(join(dir, 'tasks.md'))
      const integrationLines = tasks
        ? tasks.text
            .split(/\r?\n/)
            .filter((line) => /^- \[ \]/.test(line) && classifyIntegration(line))
        : []
      changes.push({
        name: c.name,
        completed: c.completedTasks ?? tasks?.done ?? 0,
        total: c.totalTasks ?? tasks?.total ?? 0,
        status: c.status ?? 'unknown',
        dir,
        integration: integrationLines,
      })
    }
  } else {
    for (const { name, dir } of dirs) {
      const tasks = readTasks(join(dir, 'tasks.md'))
      if (!tasks) continue
      const integrationLines = tasks.text
        .split(/\r?\n/)
        .filter((line) => /^- \[ \]/.test(line) && classifyIntegration(line))
      changes.push({
        name,
        completed: tasks.done,
        total: tasks.total,
        status: tasks.open === 0 ? 'complete' : 'in-progress',
        dir,
        integration: integrationLines,
      })
    }
  }

  return changes.sort((a, b) => a.name.localeCompare(b.name))
}

function checkArchives() {
  const archived = listArchiveDirs()
  let totalOpen = 0
  const offenders = []
  for (const { name, dir } of archived) {
    const tasks = readTasks(join(dir, 'tasks.md'))
    if (!tasks || tasks.open === 0) continue
    totalOpen += tasks.open
    offenders.push({ name, open: tasks.open })
  }
  if (offenders.length) {
    addWarning(
      `已归档 change 仍有未完成任务（${totalOpen}）：` +
        offenders.map((x) => `${x.name}(${x.open})`).join('、'),
    )
  }
  return { archivedCount: archived.length, totalOpen, offenders }
}

function checkCompleteNotArchived(changes, archivedCount) {
  const archivedNames = new Set(
    listArchiveDirs().map((x) => x.name.replace(/^\d{4}-\d{2}-\d{2}-/, '')),
  )
  const offenders = changes.filter(
    (c) => !archivedNames.has(c.name) && (c.status === 'complete' || (c.total > 0 && c.completed === c.total)),
  )
  if (offenders.length) {
    addWarning(
      `change 任务已完成但未归档：` + offenders.map((c) => c.name).join('、'),
    )
  }
  return offenders
}

/** 2026-12-26 前归档但缺归档 tag 的存量缺口（不追溯补打；审计记录见 docs/engineering/archive-acceptance-audit-2026-11.md 与 -2026-12.md §4.4） */
const LEGACY_ARCHIVE_TAG_MISSING = new Set([
  '2026-11-01-frontend-public-landing',
  '2026-11-14-frontend-admin-panel',
  '2026-11-14-frontend-agent-console',
  '2026-11-14-frontend-common-components',
  '2026-11-14-frontend-correctness-fixes',
  '2026-11-14-frontend-data-dashboard',
  '2026-11-14-frontend-error-envelope-consumption',
  '2026-11-14-frontend-foundation',
  '2026-11-14-frontend-play-gen-params',
  '2026-11-14-frontend-provider-model-discovery',
  '2026-11-25-frontend-play-assistant',
  '2026-12-01-frontend-billing-wallet-consumption',
  '2026-12-01-frontend-play-membership-consumption',
  '2026-12-11-frontend-assistant-entry-consolidation',
  '2026-12-11-frontend-backend-error-localization',
  '2026-12-11-frontend-studio-home-card-redesign',
  '2026-12-18-frontend-canvas-runtime-consumption',
  '2026-12-18-frontend-observability-replay-consumption',
])

const archiveTagOf = (name) => `${name.replace(/^\d{4}-\d{2}-\d{2}-/, '')}-archived`

/** 归档 tag 门禁：HEAD 已跟踪的已归档 change 必须有 <change-name>-archived tag 且指向归档 commit（新增该归档 tasks.md 的 commit）。
 *  - 只查 HEAD 已提交的归档目录：归档 commit 的 pre-commit 阶段目录还未进 HEAD → 不会要求「先在 commit 上打 tag 再 commit」；
 *    提交后 gate（下一次 commit / CI）立即检查 tag，未打 tag 会阻断下一次提交；
 *  - 2026-12-26 前缺 tag 的存量缺口按 LEGACY_ARCHIVE_TAG_MISSING 豁免（不追溯补打），白名单项失效/已补 tag 会告警；
 *  - 浅克隆无法确认 tag 完整性 → 跳过并提示（CI 已在 checkout 设置 fetch-depth: 0）。 */
function checkArchiveTags() {
  const archived = listArchiveDirs().map((x) => x.name)
  const archivedSet = new Set(archived)
  const shallowRes = run('git rev-parse --is-shallow-repository', 10000)
  if (shallowRes.status === 0 && shallowRes.stdout.trim() === 'true') {
    addNote('归档 tag 检查跳过：浅克隆无法确认 tag 完整性（本地完整仓库 / CI fetch-depth: 0 会执行检查）')
    return { expected: 0, missing: [], legacy: 0, skipped: true, uncommitted: 0 }
  }
  const headRes = run('git ls-tree -d --name-only HEAD openspec/changes/archive/', 15000)
  if (headRes.status !== 0) {
    addNote('归档 tag 检查跳过：无法读取 HEAD 的归档目录（非 git 仓库或尚无提交）')
    return { expected: 0, missing: [], legacy: 0, skipped: true, uncommitted: 0 }
  }
  const headArchived = headRes.stdout
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((p) => p.replace(/\/$/, '').split('/').pop())
  const tagsRes = run('git tag --list', 30000)
  if (tagsRes.status !== 0) {
    addNote('归档 tag 检查跳过：git tag --list 不可用')
    return { expected: 0, missing: [], legacy: 0, skipped: true, uncommitted: 0 }
  }
  const tags = new Set(tagsRes.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))
  const legacyNames = headArchived.filter((n) => LEGACY_ARCHIVE_TAG_MISSING.has(n))
  for (const name of LEGACY_ARCHIVE_TAG_MISSING) {
    if (!archivedSet.has(name)) {
      addWarning(`归档 tag 存量白名单项已不存在：${name}（可移出 LEGACY_ARCHIVE_TAG_MISSING）`)
    } else if (tags.has(archiveTagOf(name))) {
      addWarning(`归档 tag 存量白名单项已有 tag：${name}（可移出 LEGACY_ARCHIVE_TAG_MISSING）`)
    }
  }
  const expected = headArchived.filter((n) => !LEGACY_ARCHIVE_TAG_MISSING.has(n))
  const uncommitted = archived.filter((n) => !headArchived.includes(n))
  const missing = []
  for (const name of expected) {
    const tag = archiveTagOf(name)
    if (!tags.has(tag)) {
      missing.push(`${name}（缺 tag ${tag}）`)
      continue
    }
    const addRes = run(`git log --diff-filter=A --format=%H -- "openspec/changes/archive/${name}/tasks.md"`, 15000)
    const addCommit = addRes.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).pop() ?? ''
    const tagCommitRes = run(`git rev-list -n 1 ${tag}`, 10000)
    const tagCommit = tagCommitRes.status === 0 ? tagCommitRes.stdout.trim() : ''
    if (addCommit && tagCommit !== addCommit) {
      missing.push(`${name}（tag ${tag} 指向 ${tagCommit.slice(0, 7) || '?'}，应为归档 commit ${addCommit.slice(0, 7)}）`)
    }
  }
  if (missing.length) {
    addProblem(
      `已归档 change 缺归档 tag 或 tag 未指向归档 commit（${missing.length}）：${missing.join('、')}。修复：git tag -f <change-name>-archived <归档 commit> 并 git push origin <change-name>-archived（轻量 tag 普通 push 不会带上）；存量缺口见 docs/engineering/archive-acceptance-audit-2026-11.md（第一代 13 个）与 -2026-12.md §4.4（5 个）`,
    )
  } else {
    addNote(
      `归档 tag：${expected.length} 个 HEAD 已归档 change 的 <change-name>-archived tag 均存在且指向归档 commit（存量豁免 ${legacyNames.length} 个不追溯${uncommitted.length ? `；未提交新归档 ${uncommitted.length} 个提交后检查` : ''}）`,
    )
  }
  return { expected: expected.length, missing, legacy: legacyNames.length, skipped: false, uncommitted: uncommitted.length }
}

function checkGitignore() {
  const path = join(ROOT, '.gitignore')
  if (!existsSync(path)) {
    addWarning('.gitignore 不存在')
    return
  }
  const text = readFileSync(path, 'utf8')
  for (const [label, re] of [
    ['openspec', /^\s*\/?openspec\/?\s*$/m],
    ['.claude', /^\s*\/?\.claude\/?\s*$/m],
    ['.agents', /^\s*\/?\.agents\/?\s*$/m],
  ]) {
    if (re.test(text)) addWarning(`.gitignore 忽略了 ${label}；规划/技能事实源应进版本库`)
  }
  if (!existsSync(join(ROOT, '.git'))) {
    addNote('当前目录不是 git 仓库：无法按 change 回滚/归因。建议初始化 git（见复盘报告 §7.4）')
  }
}

function walkFiles(dir, extensions) {
  const out = []
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) {
      if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue
      out.push(...walkFiles(full, extensions))
    } else if (extensions.some((ext) => name.endsWith(ext))) {
      out.push(full)
    }
  }
  return out
}

function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
}

/** token 定义行：CSS 自定义属性，或 tokens.ts 的 'key: #hex' / rgba(...) */
function isTokenDefinitionLine(line, file) {
  if (/^\s*--[\w-]+\s*:/.test(line)) return true
  if (
    file.endsWith('tokens.ts') &&
    /^\s*\w+\s*:\s*['"](?:#?[0-9a-fA-F]{6}|rgba?\([^)]*\))['"]/.test(line)
  ) {
    return true
  }
  return false
}

/** var(--token, #fallback) 里的 fallback 不算硬编码绕过 */
function hexOutsideFallback(line) {
  const withoutFallback = line.replace(/var\([^)]*#[0-9a-fA-F]{6}[^)]*\)/g, 'var(...)')
  return withoutFallback.match(/#[0-9a-fA-F]{6}\b/g) ?? []
}

/** var(--token, rgba(...)) 里的 fallback 同样不算绕过 */
function rgbaOutsideFallback(line) {
  const withoutFallback = line.replace(/var\([^)]*rgba?\([^)]*\)[^)]*\)/g, 'var(...)')
  return withoutFallback.match(/rgba?\([^)]*\)/g) ?? []
}

function checkRawColors() {
  const files = walkFiles(join(ROOT, 'src'), ['.ts', '.tsx', '.css'])
  const perFile = []
  const perRgbaFile = []
  const distinct = new Set()
  const rgbaDistinct = new Set()
  let total = 0
  let definitionCount = 0
  let bypass = 0
  let rgbaTotal = 0
  let rgbaDefinitionCount = 0
  let rgbaBypass = 0
  for (const file of files) {
    const text = stripComments(readFileSync(file, 'utf8'))
    let fileTotal = 0
    let fileBypass = 0
    let fileRgbaTotal = 0
    let fileRgbaBypass = 0
    for (const line of text.split(/\r?\n/)) {
      const all = line.match(/#[0-9a-fA-F]{6}\b/g) ?? []
      if (all.length) {
        fileTotal += all.length
        for (const m of all) distinct.add(m.toLowerCase())
        if (isTokenDefinitionLine(line, file)) {
          definitionCount += all.length
        } else {
          const outside = hexOutsideFallback(line)
          if (outside.length) {
            fileBypass += outside.length
            bypass += outside.length
          } else {
            definitionCount += all.length // fallback 值，计入定义/防御性重复
          }
        }
      }
      const rgbaAll = line.match(/rgba?\([^)]*\)/g) ?? []
      if (rgbaAll.length) {
        fileRgbaTotal += rgbaAll.length
        for (const m of rgbaAll) rgbaDistinct.add(m.replace(/\s+/g, '').toLowerCase())
        if (isTokenDefinitionLine(line, file)) {
          rgbaDefinitionCount += rgbaAll.length
        } else {
          const outside = rgbaOutsideFallback(line)
          if (outside.length) {
            fileRgbaBypass += outside.length
            rgbaBypass += outside.length
          } else {
            rgbaDefinitionCount += rgbaAll.length // fallback 值，计入定义/防御性重复
          }
        }
      }
    }
    total += fileTotal
    rgbaTotal += fileRgbaTotal
    if (fileBypass) perFile.push({ file: relative(ROOT, file).replace(/\\/g, '/'), count: fileBypass })
    if (fileRgbaBypass) {
      perRgbaFile.push({ file: relative(ROOT, file).replace(/\\/g, '/'), count: fileRgbaBypass })
    }
  }
  perFile.sort((a, b) => b.count - a.count)
  perRgbaFile.sort((a, b) => b.count - a.count)
  const msg =
    `原始十六进制颜色 ${total} 次（token 定义 ${definitionCount}；组件/样式绕过 ${bypass} 次 / ${perFile.length} 文件，目标 0）`
  const rgbaMsg =
    `原始 rgba 颜色 ${rgbaTotal} 次（token 定义 ${rgbaDefinitionCount}；组件/样式绕过 ${rgbaBypass} 次 / ${perRgbaFile.length} 文件，目标 0）`
  if (bypass > 0) {
    if (opts.strictColors) addProblem(msg)
    else addWarning(msg)
    addNote('绕过 token 的色值 Top: ' + perFile.slice(0, 8).map((x) => `${x.file}(${x.count})`).join('、'))
  } else {
    addNote(`原始十六进制颜色 ${total} 次（全部为 token 定义），组件/样式绕过 0 次`)
  }
  if (rgbaBypass > 0) {
    if (opts.strictColors) addProblem(rgbaMsg)
    else addWarning(rgbaMsg)
    addNote('绕过 token 的 rgba Top: ' + perRgbaFile.slice(0, 8).map((x) => `${x.file}(${x.count})`).join('、'))
  } else {
    addNote(`原始 rgba 颜色 ${rgbaTotal} 次（全部为 token 定义），组件/样式绕过 0 次`)
  }
  return {
    total,
    definitionCount,
    bypass,
    files: perFile.length,
    distinct: distinct.size,
    perFile,
    rgbaTotal,
    rgbaDefinitionCount,
    rgbaBypass,
    rgbaFiles: perRgbaFile.length,
    rgbaDistinct: rgbaDistinct.size,
    rgbaPerFile: perRgbaFile,
  }
}

const normHex = (value) => value?.replace(/^#/, '').toLowerCase() ?? null

/** 静态入口与 public SVG 的色值必须来自核心调色板，theme-color 与背景令牌同步，禁止渐变/滤镜 */
function checkStaticBrandAssets() {
  const issuesBefore = problems.length
  const indexText = stripComments(readFileSync(join(ROOT, 'index.html'), 'utf8'))
  const indexCss = readFileSync(join(ROOT, 'src', 'index.css'), 'utf8')
  const tokensText = readFileSync(join(ROOT, 'src', 'theme', 'tokens.ts'), 'utf8')
  const bg = readVar(indexCss, '--sp-color-bg')
  const tsBg = readTsColor(tokensText, 'background')

  const themeTags = [...indexText.matchAll(/<meta\b[^>]*>/gi)]
    .map((m) => m[0])
    .filter((tag) => /\bname\s*=\s*["']theme-color["']/i.test(tag))
  if (!themeTags.length) {
    addProblem('index.html 缺少 meta[name="theme-color"]')
  }
  for (const tag of themeTags) {
    const content = /\bcontent\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] ?? ''
    const hex = /^#[0-9a-fA-F]{6}$/.test(content) ? normHex(content) : null
    if (!hex) {
      addProblem(`index.html theme-color 必须为 6 位 hex，实际 content="${content}"`)
    } else if (!bg || hex !== bg || (tsBg && hex !== tsBg)) {
      addProblem(
        `index.html theme-color 与背景令牌不一致：theme-color=#${hex} / --sp-color-bg=#${bg ?? '?'} / tokens.background=#${tsBg ?? '?'}`,
      )
    }
  }

  const palette = new Set(['ffffff'])
  for (const key of [
    'primary',
    'primaryHover',
    'accent',
    'background',
    'card',
    'elevated',
    'foreground',
    'muted',
    'mutedForeground',
    'border',
  ]) {
    const value = readTsColor(tokensText, key)
    if (value) palette.add(value)
  }

  const colorFnRe =
    /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|device-cmyk|light-dark)\s*\(/gi
  const namedValueRe =
    /\b(?:fill|stroke|stop-color|flood-color|lighting-color|color|background|background-color|border-color)\s*[:=]\s*["']?([a-zA-Z][a-zA-Z-]*)\b/gi
  const namedColors = new Set(
    (
      'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown ' +
      'burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan ' +
      'darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid ' +
      'darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet ' +
      'deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ' +
      'ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki ' +
      'lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow ' +
      'lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray ' +
      'lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine ' +
      'mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise ' +
      'mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab ' +
      'orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru ' +
      'pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown ' +
      'seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan ' +
      'teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'
    ).split(' '),
  )
  const featureRules = [
    [/<(?:[a-zA-Z][\w-]*:)?(?:linear|radial|conic)Gradient\b/i, 'SVG 渐变'],
    [/\b(?:repeating-)?(?:linear|radial|conic)-gradient\s*\(/i, 'CSS 渐变'],
    [/<filter\b|\bfilter\s*[:=]/i, '滤镜'],
    [/color\s*\(\s*display-p3/i, 'display-p3'],
  ]
  const assetFiles = [join(ROOT, 'index.html'), ...walkFiles(join(ROOT, 'public'), ['.svg'])]
  const colorOffenders = []
  const featureOffenders = []
  for (const file of assetFiles) {
    const rel = relative(ROOT, file).replace(/\\/g, '/')
    const text = stripComments(readFileSync(file, 'utf8'))
    const hexes =
      text.match(/#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b/g) ?? []
    const badHexes = []
    for (const raw of hexes) {
      if (raw.length === 7) {
        const normalized = normHex(raw)
        if (!normalized || !palette.has(normalized)) badHexes.push(raw.toLowerCase())
      } else {
        badHexes.push(raw.toLowerCase()) // 仅允许 6 位核心调色板 hex；3/4/8 位视为非法
      }
    }
    const colorFns = [...new Set((text.match(colorFnRe) ?? []).map((s) => s.replace(/\s+/g, '').toLowerCase()))]
    const named = [
      ...new Set(
        [...text.matchAll(namedValueRe)]
          .map((m) => m[1].toLowerCase())
          .filter((value) => namedColors.has(value)),
      ),
    ]
    const badColors = [...new Set([...badHexes, ...colorFns, ...named])]
    if (badColors.length) colorOffenders.push(`${rel}(${badColors.join('、')})`)
    const badFeatures = featureRules.filter(([re]) => re.test(text)).map(([, label]) => label)
    if (badFeatures.length) featureOffenders.push(`${rel}(${badFeatures.join('、')})`)
  }
  if (colorOffenders.length) {
    addProblem('静态品牌资产含非法色值（仅允许核心调色板 6 位 hex）：' + colorOffenders.join('；'))
  }
  if (featureOffenders.length) {
    addProblem('静态品牌资产含禁用特性（渐变 / 滤镜 / display-p3）：' + featureOffenders.join('；'))
  }

  if (!existsSync(join(ROOT, 'public', 'favicon.svg'))) addProblem('缺少 public/favicon.svg')
  if (problems.length === issuesBefore) {
    addNote('静态品牌资产：theme-color 与 --sp-color-bg 一致，静态 SVG 仅用核心调色板 6 位 hex 且无渐变/滤镜')
  }
}

function readVar(text, name) {
  const re = new RegExp(`${name}\\s*:\\s*#?([0-9a-fA-F]{6})`)
  return normHex(re.exec(text)?.[1])
}

function readTsColor(text, key) {
  const re = new RegExp(`${key}\\s*:\\s*'#?([0-9a-fA-F]{6})'`)
  return normHex(re.exec(text)?.[1])
}

function checkTokenSync() {
  const paths = {
    index: join(ROOT, 'src', 'index.css'),
    tokens: join(ROOT, 'src', 'theme', 'tokens.ts'),
    auth: join(ROOT, 'src', 'components', 'auth', 'auth.css'),
    public: join(ROOT, 'src', 'pages', 'public', 'public.css'),
  }
  for (const [label, p] of Object.entries(paths)) {
    if (!existsSync(p)) addWarning(`token 检查缺少文件：${label} (${p})`)
  }
  const texts = {}
  for (const [label, p] of Object.entries(paths)) {
    if (existsSync(p)) texts[label] = readFileSync(p, 'utf8')
  }
  const rows = [
    {
      name: 'primary/accent',
      values: [
        ['tokens.ts primary', readTsColor(texts.tokens ?? '', 'primary')],
        ['--sp-color-primary', readVar(texts.index ?? '', '--sp-color-primary')],
        ['--sk-accent', readVar(texts.auth ?? '', '--sk-accent')],
      ],
    },
    {
      name: 'primary hover',
      values: [
        ['tokens.ts primaryHover', readTsColor(texts.tokens ?? '', 'primaryHover')],
        ['--lp-cyan', readVar(texts.public ?? '', '--lp-cyan')],
      ],
    },
    {
      name: 'background',
      values: [
        ['tokens.ts background', readTsColor(texts.tokens ?? '', 'background')],
        ['--sp-color-bg', readVar(texts.index ?? '', '--sp-color-bg')],
        ['--lp-bg', readVar(texts.public ?? '', '--lp-bg')],
      ],
    },
    {
      name: 'card',
      values: [
        ['tokens.ts card', readTsColor(texts.tokens ?? '', 'card')],
        ['--sp-color-card', readVar(texts.index ?? '', '--sp-color-card')],
        ['--sk-bg', readVar(texts.auth ?? '', '--sk-bg')],
        ['--lp-bg-2', readVar(texts.public ?? '', '--lp-bg-2')],
      ],
    },
    {
      name: 'elevated',
      values: [
        ['tokens.ts elevated', readTsColor(texts.tokens ?? '', 'elevated')],
        ['--sp-color-elevated', readVar(texts.index ?? '', '--sp-color-elevated')],
        ['--sk-card', readVar(texts.auth ?? '', '--sk-card')],
      ],
    },
    {
      name: 'border',
      values: [
        ['tokens.ts border', readTsColor(texts.tokens ?? '', 'border')],
        ['--sp-color-border', readVar(texts.index ?? '', '--sp-color-border')],
        ['--sk-line', readVar(texts.auth ?? '', '--sk-line')],
      ],
    },
    {
      name: 'foreground',
      values: [
        ['tokens.ts foreground', readTsColor(texts.tokens ?? '', 'foreground')],
        ['--sp-color-fg', readVar(texts.index ?? '', '--sp-color-fg')],
        ['--sk-fg', readVar(texts.auth ?? '', '--sk-fg')],
      ],
    },
    {
      name: 'mutedForeground',
      values: [
        ['tokens.ts mutedForeground', readTsColor(texts.tokens ?? '', 'mutedForeground')],
        ['--sp-color-muted-fg', readVar(texts.index ?? '', '--sp-color-muted-fg')],
        ['--sk-muted', readVar(texts.auth ?? '', '--sk-muted')],
      ],
    },
  ]
  const mismatches = []
  for (const row of rows) {
    const present = row.values.filter(([, v]) => v)
    if (present.length < 2) continue
    const uniq = new Set(present.map(([, v]) => v))
    if (uniq.size > 1) {
      mismatches.push(`${row.name}: ` + present.map(([label, v]) => `${label}=#${v}`).join(' / '))
    }
  }
  if (mismatches.length) {
    const msg = '设计 token 不一致：\n  ' + mismatches.join('\n  ')
    if (opts.strict) addProblem(msg)
    else addWarning(msg)
  } else {
    addNote('设计 token 同步：primary/background/card/elevated/border/foreground/muted 全部一致')
  }
  return mismatches
}

function checkTaskLineEndings(changes) {
  const crlf = []
  for (const c of changes) {
    const p = join(c.dir, 'tasks.md')
    if (!existsSync(p)) continue
    if (readFileSync(p, 'utf8').includes('\r\n')) crlf.push(c.name)
  }
  if (crlf.length) addWarning(`tasks.md 使用 CRLF：${crlf.join('、')}`)
}

function checkChange(name) {
  if (!name) return
  const active = join(ROOT, 'openspec', 'changes', name)
  const archived = listArchiveDirs().find((x) => x.name.endsWith(`-${name}`))
  const dir = existsSync(active) ? active : archived?.dir
  if (!dir) {
    addProblem(`找不到 change：${name}`)
    return
  }
  const tasks = readTasks(join(dir, 'tasks.md'))
  if (!tasks) {
    addProblem(`change ${name} 缺少 tasks.md`)
    return
  }
  addNote(`change ${name}: ${tasks.done}/${tasks.total}（未完成 ${tasks.open}）`)
  if (opts.requireComplete && tasks.open > 0) {
    addProblem(`change ${name} 仍有 ${tasks.open} 个未完成任务，禁止归档/标记完成`)
  }
  // 只约束活跃 change：归档历史不追溯改写（见 docs/engineering/archive-acceptance-audit-2026-11.md）
  if (opts.requireComplete && existsSync(active)) {
    const missingAcceptance = tasksMissingAcceptance(tasks.text)
    if (missingAcceptance.length) {
      addProblem(
        `change ${name} 有 ${missingAcceptance.length} 条任务缺少验收标准（每条顶层任务需含 \`验收：\` 或 \`验证：\`）：` +
          missingAcceptance.slice(0, 8).join('、') +
          (missingAcceptance.length > 8 ? ' 等' : ''),
      )
    } else {
      addNote(`change ${name}: 验收标准 ${tasks.total}/${tasks.total} 条`)
    }
  }
  if (opts.requireEvidence && !existsSync(join(dir, 'evidence.md')) && !existsSync(join(dir, 'verification.md'))) {
    addProblem(`change ${name} 缺少 evidence.md / verification.md（任务勾选需可追溯证据）`)
  }
  if (tasks.text.includes('\r\n')) addWarning(`change ${name} 的 tasks.md 使用 CRLF`)
}

function runRuntime() {
  const commands = [
    ['类型检查', 'npx tsc -b --force', 180000],
    ['lint', 'npm run lint', 180000],
    ['build', 'npm run build', 240000],
    ['代码索引回归', 'node tests/index_smoke.mjs', 120000],
    ['openspec validate', 'openspec validate --all', 120000],
  ]
  for (const [label, command, timeout] of commands) {
    process.stdout.write(color.cyan(`\n▸ ${label}: ${command}\n`))
    const res = run(command, timeout)
    const text = out(res)
    if (res.status === 0) {
      process.stdout.write(color.green(`  ✓ ${label} (${res.ms}ms)\n`))
      if (label === 'openspec validate') {
        const last = text.split(/\r?\n/).filter(Boolean).slice(-3).join('\n')
        if (last) process.stdout.write(color.dim(`  ${last.replace(/\n/g, '\n  ')}\n`))
      }
    } else {
      addProblem(`${label} 失败（exit ${res.status ?? res.signal ?? '?'}）`)
      process.stdout.write(color.red(`  ✗ ${label} (${res.ms}ms)\n`))
      if (text) process.stdout.write(color.dim(tail(text) + '\n'))
    }
  }
}

function printStatus(changes, archiveInfo, completeNotArchived, colorInfo, tokenMismatches, docInfo, progressInfo, knowledgeInfo, claudeInfo) {
  const active = changes
  const totalDone = active.reduce((s, c) => s + c.completed, 0)
  const totalAll = active.reduce((s, c) => s + c.total, 0)
  const integration = active.reduce((s, c) => s + c.integration.length, 0)
  process.stdout.write(color.bold('\nshortplayweb status\n'))
  process.stdout.write(`  specs/capabilities: ${existsSync(join(ROOT, 'openspec', 'specs', 'frontend')) ? readdirSync(join(ROOT, 'openspec', 'specs', 'frontend')).filter((n) => statSync(join(ROOT, 'openspec', 'specs', 'frontend', n)).isDirectory()).length : '?'}\n`)
  process.stdout.write(`  archived changes: ${archiveInfo.archivedCount}（未完成任务 ${archiveInfo.totalOpen}）\n`)
  process.stdout.write(`  active changes: ${active.length}；tasks ${totalDone}/${totalAll}；open ${totalAll - totalDone}\n`)
  process.stdout.write(`  真实联调未完成项: ${integration}\n`)
  process.stdout.write(`  原始色值: ${colorInfo.total} 次（token 定义 ${colorInfo.definitionCount} / 绕过 ${colorInfo.bypass} / ${colorInfo.files} 文件 / ${colorInfo.distinct} 色）\n`)
  process.stdout.write(`  原始 rgba: ${colorInfo.rgbaTotal} 次（token 定义 ${colorInfo.rgbaDefinitionCount} / 绕过 ${colorInfo.rgbaBypass} / ${colorInfo.rgbaFiles} 文件）\n`)
  process.stdout.write(`  文档相对链接失效: ${docInfo.missing.length} / ${docInfo.links}\n`)
  process.stdout.write(`  知识层引用失效: ${knowledgeInfo.missing.length} / ${knowledgeInfo.refs}\n`)
  process.stdout.write(`  PROGRESS.md: ${progressInfo.lines}/${progressInfo.budget} 行\n`)
  process.stdout.write(`  CLAUDE.md: ${claudeInfo.lines}/${claudeInfo.budget} 行\n`)
  process.stdout.write(`  token 不一致: ${tokenMismatches.length}\n`)
  if (completeNotArchived.length) {
    process.stdout.write(color.yellow(`  complete 未归档: ${completeNotArchived.map((c) => c.name).join('、')}\n`))
  }
  process.stdout.write('\n')
  for (const c of active) {
    const open = Math.max(0, c.total - c.completed)
    const flag = open === 0 ? color.green('done') : color.yellow(`open ${open}`)
    const integrationText = c.integration.length ? color.yellow(`，真实联调 ${c.integration.length}`) : ''
    process.stdout.write(`  ${c.name}: ${c.completed}/${c.total} ${flag}${integrationText}\n`)
    for (const line of c.integration.slice(0, 3)) {
      process.stdout.write(color.dim(`      ${line.replace(/^- \[ \]\s*/, '').slice(0, 150)}\n`))
    }
  }
  if (archiveInfo.offenders.length) {
    process.stdout.write(color.yellow('\n归档但未完成：\n'))
    for (const x of archiveInfo.offenders) process.stdout.write(`  ${x.name}: ${x.open}\n`)
  }
  process.stdout.write('\n')
}

/** 收集需要做相对链接检查的 Markdown（显式根目录，允许 .claude 等隐藏目录） */
function markdownFilesUnder(dir) {
  const out = []
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) {
      if (name === 'node_modules' || name === 'dist') continue
      out.push(...markdownFilesUnder(full))
    } else if (name.endsWith('.md')) {
      out.push(full)
    }
  }
  return out
}

/** 文档相对链接存在性：忽略外链、锚点、代码块内示例 */
function checkDocLinks() {
  const roots = [
    join(ROOT, 'docs'),
    join(ROOT, '.claude', 'skills'),
    join(ROOT, '.claude', 'rules'),
    join(ROOT, '.claude', 'agents'),
  ]
  const files = [
    join(ROOT, 'CLAUDE.md'),
    join(ROOT, 'README.md'),
    join(ROOT, 'openspec', 'PROGRESS.md'),
    ...roots.flatMap((dir) => markdownFilesUnder(dir)),
  ].filter((f) => existsSync(f))
  const missing = []
  let links = 0
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    let inFence = false
    for (const rawLine of text.split(/\r?\n/)) {
      if (/^\s*(```|~~~)/.test(rawLine)) {
        inFence = !inFence
        continue
      }
      if (inFence) continue
      const line = rawLine.replace(/`[^`]*`/g, '')
      for (const match of line.matchAll(/!?\[[^\]]*]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
        let target = match[1].trim()
        if (!target || target.startsWith('#') || target.startsWith('<')) continue
        if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(target)) continue // http:, mailto:, data:
        target = target.split('#')[0].split('?')[0]
        if (!target) continue
        links += 1
        let decoded = target
        try {
          decoded = decodeURIComponent(target)
        } catch {
          // 非法转义按原文处理
        }
        const resolved = decoded.startsWith('/')
          ? join(ROOT, decoded.slice(1))
          : resolve(dirname(file), decoded)
        if (!existsSync(resolved)) {
          missing.push(`${relative(ROOT, file).replace(/\\/g, '/')} → ${target}`)
        }
      }
    }
  }
  if (missing.length) {
    addWarning(`文档相对链接失效 ${missing.length} 处：` + missing.slice(0, 8).join('；') + (missing.length > 8 ? ' …' : ''))
  } else {
    addNote(`文档链接：${links} 个相对链接全部存在`)
  }
  return { files: files.length, links, missing }
}

/**
 * 知识层引用路径存活检查（活知识 = 会影响 agent 行为的文件）：
 * CLAUDE.md / README.md / .claude/{rules,skills,agents} 里反引号引用的仓库路径必须存在。
 * 规则引用的文件被删/改名后，规则会静默腐烂、指挥 agent 去改不存在的文件——本检查把它变成可见告警。
 * 注意：docs/engineering/** 是历史存档（引用当时状态合法），不在扫描范围。
 */
function checkKnowledgePaths() {
  const files = [
    join(ROOT, 'CLAUDE.md'),
    join(ROOT, 'README.md'),
    ...markdownFilesUnder(join(ROOT, '.claude', 'skills')),
    ...markdownFilesUnder(join(ROOT, '.claude', 'rules')),
    ...markdownFilesUnder(join(ROOT, '.claude', 'agents')),
  ].filter((f) => existsSync(f))
  // 反引号内形如仓库相对路径的引用（目录引用以已知前缀开头；带扩展名的视为文件）
  const REPO_PREFIXES = ['src/', 'tests/', 'scripts/', 'docs/', 'openspec/', '.claude/', '.github/', '.githooks/', 'node_modules/']
  const suspicious = []
  let refs = 0
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    let inFence = false
    let lineNo = 0
    for (const rawLine of text.split(/\r?\n/)) {
      lineNo += 1
      if (/^\s*(```|~~~)/.test(rawLine)) {
        inFence = !inFence
        continue
      }
      if (inFence) continue
      for (const m of rawLine.matchAll(/`([^`]+)`/g)) {
        let p = m[1].trim()
        // 剥掉常见修饰：--flag、<占位>、通配结尾
        if (/^[a-z-]+\s/.test(p)) continue // 命令（如 "npm run status"）跳过
        p = p.replace(/\*\*$/, '') // "src/**/*.ts" 的 ** 结尾
        if (!p || /\s/.test(p)) continue // 含空格不是路径
        const isDirRef = REPO_PREFIXES.some((pre) => p.startsWith(pre))
        const looksLikeFile = /\.(mjs|ts|tsx|js|py|md|css|json|yaml|yml|sh|svg|html|txt)$/i.test(p)
        if (!isDirRef && !looksLikeFile) continue
        if (p.startsWith('http') || /^[A-Za-z]:[\\/]/.test(p)) continue // 外链 / 绝对路径（后端仓库等）
        if (p.includes('*') || p.includes('{') || p.includes('<') || p.includes('#') || p.includes('|')) continue // glob/占位/或分隔速记（rules|skills|agents）
        // 带仓库前缀的按仓库根解析；裸文件名（design.md/manifest.json 等通配泛指或兄弟文件）不判——
        // 误报成本高于漏报：本检查只抓「明确指认仓库路径但已不存在」的高置信腐烂。
        if (!isDirRef) continue
        refs += 1
        const resolved = join(ROOT, p.split('/').join(sep))
        if (!existsSync(resolved)) {
          suspicious.push(`${relative(ROOT, file).replace(/\\/g, '/')}:${lineNo} → ${p}`)
        }
      }
    }
  }
  if (suspicious.length) {
    addWarning(`知识层引用失效 ${suspicious.length} 处（规则在指挥 agent 改不存在的文件）：` + suspicious.slice(0, 8).join('；') + (suspicious.length > 8 ? ' …' : ''))
  } else {
    addNote(`知识层路径引用：${refs} 个全部存在`)
  }
  return { files: files.length, refs, missing: suspicious }
}

/** PROGRESS.md 只做当前快照 + 历史指针，防止再长成第二事实源 */
function checkProgressBudget(budget = 60) {
  const path = join(ROOT, 'openspec', 'PROGRESS.md')
  if (!existsSync(path)) {
    addWarning('openspec/PROGRESS.md 不存在（应保留当前快照入口）')
    return { lines: 0, budget, over: true }
  }
  const lines = readFileSync(path, 'utf8').trimEnd().split(/\r?\n/).length
  if (lines > budget) {
    addWarning(`openspec/PROGRESS.md ${lines} 行，超过 ${budget} 行预算；历史明细应移入 docs/engineering/progress-history-*.md`)
  } else {
    addNote(`PROGRESS.md 行数：${lines}/${budget}`)
  }
  return { lines, budget, over: lines > budget }
}

/**
 * Popconfirm 异步确认 gate（2026-12-23，frontend-no-misused-promises-strict）：
 * antd 6 Popconfirm 仅在 onConfirm 返回 thenable 时展示 loading 并等待 resolve 后关闭；
 * 事件边界包成 `() => { void fn() }` 会命中 quitOnNullishReturnValue 立即关闭并丢失 loading/失败保持。
 * 统一走 @/components/ui/AsyncPopconfirm，禁止页面/组件直接使用 antd Popconfirm。
 */
function checkPopconfirmUsage() {
  const DIRECT_RE = /<Popconfirm\b|\bimport\s*(?:type\s*)?\{[^}]*\bPopconfirm\b[^}]*\}\s*from\s*['"]antd['"]/
  const direct = []
  let wrapped = 0
  const walk = (dir) => {
    if (!existsSync(dir)) return
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (/\.(ts|tsx)$/.test(name)) {
        const rel = relative(ROOT, p).replace(/\\/g, '/')
        if (rel === 'src/components/ui/AsyncPopconfirm.tsx') continue
        const text = readFileSync(p, 'utf8')
        if (DIRECT_RE.test(text)) direct.push(rel)
        if (text.includes('AsyncPopconfirm')) wrapped += 1
      }
    }
  }
  walk(join(ROOT, 'src'))
  if (direct.length) {
    for (const rel of direct) {
      addProblem(`Popconfirm 直接使用：${rel}，改用 @/components/ui/AsyncPopconfirm（保留 loading 与 resolve 后关闭语义）`)
    }
  } else {
    addNote(`Popconfirm：0 处直接使用，${wrapped} 个文件经 AsyncPopconfirm`)
  }
  return { direct: direct.length, wrapped }
}

/**
 * import 分层 gate（2026-12-06 落地，harness 原则"执行不变量，不微管实现"）：
 * 依赖方向 = CLAUDE.md §2 契约顺序 types → api → mock → 页面，只许向下，不许向上。
 * 白名单 = 存量违规的显式注记（文件:行 → 理由），修复后删条目；新增违规 = FAIL。
 */
function checkImportLayering() {
  const RULES = [
    { from: 'src/types', ban: ['@/api', '@/mock', '@/pages', '@/components'], why: 'types 是最底层契约层' },
    { from: 'src/api', ban: ['@/pages', '@/components'], why: 'api 只依赖 types，不得反向依赖页面/组件' },
    { from: 'src/mock', ban: ['@/pages', '@/components'], why: 'mock 经 adapter 接线，不得反向依赖页面/组件' },
    { from: 'src/pages', ban: ['@/mock'], why: 'mock 只能经 src/api 层接线，页面直接 import mock = 绕过契约层' },
    { from: 'src/components', ban: ['@/mock', '@/pages'], why: '组件不得依赖 mock 数据与具体页面' },
  ]
  const WHITELIST = [
    { file: 'src/types/creatorFlow.ts', spec: '@/api/client', reason: 'reason 单一定义在 client.ts（flowErrorOf 所在处），types 只 re-export 防两份漂移；正位方向=类型搬到 types、api 引它，见 frontend-backend-smoke-debt' },
    { file: 'src/pages/dev/ComponentsPreviewPage.tsx', spec: '@/mock/seed', reason: 'dev 组件预览页用种子数据做纯展示，非业务流' },
    { file: 'src/components/work/WorkCard.tsx', spec: '@/pages/public/publicTheme', reason: '存量反向依赖待正位：publicTheme/CoverGlyph 应搬到 src/components 共享层，见 frontend-backend-smoke-debt' },
    { file: 'src/components/work/WorkCard.tsx', spec: '@/pages/public/CoverGlyph', reason: '同上' },
  ]
  // 匹配 import 语句的模块说明符（specifier 在 from 关键字后，不是 import 关键字后）
  const IMPORT_RE = /(?:\bfrom|\brequire(?:\s*\())\s*['"]([^'"]+)['"]/g
  const layers = new Map(RULES.map((r) => [r.from, []]))
  const walk = (dir, bucket) => {
    if (!existsSync(dir)) return
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) walk(p, bucket)
      else if (/\.(ts|tsx)$/.test(name)) bucket.push(p)
    }
  }
  for (const dir of layers.keys()) walk(join(ROOT, dir), layers.get(dir))
  const violations = []
  let files = 0
  for (const [from, list] of layers) {
    for (const file of list) {
      files += 1
      const rel = relative(ROOT, file).replace(/\\/g, '/')
      const text = readFileSync(file, 'utf8')
      let m
      while ((m = IMPORT_RE.exec(text))) {
        const spec = m[1]
        for (const rule of RULES.filter((r) => from === r.from)) {
          if (!rule.ban.some((b) => spec === b || spec.startsWith(b + '/'))) continue
          const allowed = WHITELIST.find((w) => w.file === rel && (w.spec === spec || spec.startsWith(w.spec + '/')))
          if (allowed) continue
          violations.push(
            `${rel} import '${spec}'（${rule.why}）WHY: agent 会复制仓库已有模式，反向依赖会被后续会话当惯例传播 FIX: 数据/类型往下层搬（types←api←mock←页面），或经 src/api 显式接口；白名单注记见 scripts/quality_gate.mjs checkImportLayering`,
          )
        }
      }
    }
  }
  if (violations.length) {
    for (const v of violations) addProblem(`import 分层违规：${v}`)
  } else {
    const expired = WHITELIST.filter((w) => {
      const dir = join(ROOT, w.file)
      if (!existsSync(dir)) return true
      const text = readFileSync(dir, 'utf8')
      return !text.includes(`'${w.spec}'`) && !text.includes(`"${w.spec}"`)
    })
    for (const w of expired) addWarning(`import 分层白名单条目已失效（文件不再 import 该模块），请删除：${w.file} → ${w.spec}`)
    addNote(`import 分层：${files} 文件方向合规（白名单 ${WHITELIST.length} 条存量注记）`)
  }
  return { files, violations: violations.length, whitelist: WHITELIST.length }
}

/** CLAUDE.md 是地图不是手册：目录页 <100 行，细节拆到 docs/ 与 .claude/，防止常驻上下文膨胀 */
function checkClaudeBudget(budget = 100) {
  const path = join(ROOT, 'CLAUDE.md')
  if (!existsSync(path)) {
    return { lines: 0, budget, over: true }
  }
  const lines = readFileSync(path, 'utf8').trimEnd().split(/\r?\n/).length
  if (lines > budget) {
    addProblem(`CLAUDE.md ${lines} 行，超过 ${budget} 行「目录页」预算；内容应拆到 docs/engineering/、.claude/rules/ 或 skills，由 agent 按需读取`)
  } else {
    addNote(`CLAUDE.md 行数：${lines}/${budget}`)
  }
  return { lines, budget, over: lines > budget }
}

function checkCodebaseIndex() {
  if (!existsSync(join(ROOT, 'docs', 'engineering', 'codebase-index.json'))) {
    addProblem('代码索引缺失：请运行 npm run index 生成 docs/engineering/codebase-index.json')
    return null
  }
  const res = run('node scripts/index_codebase.mjs --check', 60000)
  if (res.status !== 0) {
    addProblem(`代码索引已过期：${out(res) || '请运行 npm run index 更新'}`)
  } else {
    addNote('代码索引：与当前源码结构一致')
  }
  return res.status === 0
}

/**
 * harness 零件完整性 gate（2026-12-10 落地，audit-harness.sh 本地化）：
 * gate 查产出不变量，本函数查 harness 自身的零件——skill/rules/hooks/契约矩阵缺失时
 * 跑 gate 就尖叫，不靠下次会话人工发现。只收机械可判的 CRITICAL（存在+非空），
 * 散文约定（命名/措辞）不收——误报成本高于漏报。
 */
function checkHarnessIntegrity() {
  const PARTS = [
    { path: 'README.md', label: '项目入口说明' },
    { path: '.claude/skills/frontend-delivery-quality-gate/SKILL.md', label: '交付质量门禁 skill（R1-R10 权威源）' },
    { path: '.claude/rules/frontend-contracts.md', label: '契约细则（API/类型/mock 路径门控）' },
    { path: '.claude/rules/frontend-ui.md', label: '视觉细则' },
    { path: '.claude/rules/frontend-lifecycle.md', label: '生命周期细则' },
    { path: '.claude/rules/frontend-code-style.md', label: '代码风格与 TypeScript 基线细则' },
    { path: '.claude/agents/code-reviewer.md', label: '独立 reviewer 定义（干活/检查分离）' },
    { path: '.claude/settings.json', label: '权限 deny + hooks 配置' },
    { path: 'scripts/gate_check.sh', label: '归档组合门禁脚本' },
    { path: 'scripts/claude_hooks.mjs', label: 'PreToolUse/PostToolUse hooks 实现' },
    { path: 'scripts/smoke_backend_runner.mjs', label: '真实后端统一 runner' },
    { path: 'scripts/index_codebase.mjs', label: '代码索引生成器' },
    { path: 'docs/engineering/session-notes/TEMPLATE.md', label: '会话交接模板' },
    { path: 'docs/engineering/rework-lessons.md', label: '复盘根因（8 大根因防重蹈）' },
    { path: 'docs/engineering/reference/env-setup.md', label: '环境清单（新机器对照）' },
    { path: '.githooks/pre-commit', label: 'pre-commit hook（提交前跑 gate）' },
    { path: '.githooks/commit-msg', label: 'commit-msg hook（Conventional Commits 校验）' },
    { path: '.github/workflows/quality-gate.yml', label: 'CI 质量门禁工作流' },
  ]
  const missing = []
  for (const p of PARTS) {
    const abs = join(ROOT, ...p.path.split('/'))
    if (!existsSync(abs) || !readFileSync(abs, 'utf8').trim()) {
      missing.push(`${p.path}（${p.label}）`)
    }
  }
  if (missing.length) {
    addProblem(`harness 零件缺失/为空 ${missing.length} 项：${missing.join('；')}。harness 完整性是开工前提，先恢复再跑 gate。`)
    return { parts: PARTS.length, missing: missing.length }
  }
  addNote(`harness 零件完整性：${PARTS.length} 项全部存在且非空`)
  return { parts: PARTS.length, missing: 0 }
}

function main() {
  const changes = collectChangeStatus()
  const archiveInfo = checkArchives()
  const archiveTagInfo = checkArchiveTags()
  const completeNotArchived = checkCompleteNotArchived(changes, archiveInfo.archivedCount)
  checkGitignore()
  const colorInfo = checkRawColors()
  checkStaticBrandAssets()
  const tokenMismatches = checkTokenSync()
  const docInfo = checkDocLinks()
  const progressInfo = checkProgressBudget()
  const claudeInfo = checkClaudeBudget()
  const knowledgeInfo = checkKnowledgePaths()
  checkTaskLineEndings(changes)
  const importLayeringInfo = checkImportLayering()
  const popconfirmInfo = checkPopconfirmUsage()
  const harnessInfo = checkHarnessIntegrity()
  checkChange(opts.change)
  const indexCurrent = checkCodebaseIndex()

  if (opts.status && !opts.json) {
    printStatus(changes, archiveInfo, completeNotArchived, colorInfo, tokenMismatches, docInfo, progressInfo, knowledgeInfo, claudeInfo)
  } else if (!opts.json) {
    const active = changes
    const totalDone = active.reduce((s, c) => s + c.completed, 0)
    const totalAll = active.reduce((s, c) => s + c.total, 0)
    const integration = active.reduce((s, c) => s + c.integration.length, 0)
    process.stdout.write(color.bold('shortplayweb quality gate\n'))
    process.stdout.write(`  active changes: ${active.length}；tasks ${totalDone}/${totalAll}；真实联调未完成 ${integration}\n`)
    process.stdout.write(`  archived: ${archiveInfo.archivedCount}（未完成任务 ${archiveInfo.totalOpen}）\n`)
    process.stdout.write(`  archive tags: ${archiveTagInfo.skipped ? 'skipped' : `${archiveTagInfo.expected} expected / ${archiveTagInfo.missing.length} missing（存量豁免 ${archiveTagInfo.legacy}；未提交新归档 ${archiveTagInfo.uncommitted}）`}\n`)
    process.stdout.write(`  raw colors: ${colorInfo.total} total / ${colorInfo.bypass} bypass / ${colorInfo.files} files\n`)
    process.stdout.write(`  raw rgba: ${colorInfo.rgbaTotal} total / ${colorInfo.rgbaBypass} bypass / ${colorInfo.rgbaFiles} files\n`)
    process.stdout.write(`  doc links: ${docInfo.links} checked / ${docInfo.missing.length} missing\n`)
    process.stdout.write(`  PROGRESS.md: ${progressInfo.lines}/${progressInfo.budget} lines\n`)
    process.stdout.write(`  CLAUDE.md: ${claudeInfo.lines}/${claudeInfo.budget} lines\n`)
    process.stdout.write(`  token mismatches: ${tokenMismatches.length}\n`)
    process.stdout.write(`  import layering: ${importLayeringInfo.files} files / ${importLayeringInfo.violations} violations (whitelist ${importLayeringInfo.whitelist})\n`)
    process.stdout.write(`  popconfirm: ${popconfirmInfo.direct} direct / ${popconfirmInfo.wrapped} files via AsyncPopconfirm\n`)
    process.stdout.write(`  harness integrity: ${harnessInfo.parts} parts / ${harnessInfo.missing} missing\n`)
  }

  if (opts.runtime) runRuntime()

  if (opts.strict && warnings.length) {
    problems.push(...warnings)
    warnings.length = 0
  }

  const status = problems.length ? 'FAIL' : warnings.length ? 'WARN' : 'PASS'
  if (!opts.json) {
    if (notes.length) {
      process.stdout.write(color.dim('\nnotes:\n'))
      for (const n of notes) process.stdout.write(color.dim(`  - ${n}\n`))
    }
    if (warnings.length) {
      process.stdout.write(color.yellow(`\nwarnings (${warnings.length}):\n`))
      for (const w of warnings) process.stdout.write(color.yellow(`  - ${w}\n`))
    }
    if (problems.length) {
      process.stdout.write(color.red(`\nerrors (${problems.length}):\n`))
      for (const p of problems) process.stdout.write(color.red(`  - ${p}\n`))
    }
    process.stdout.write(`\n${status === 'FAIL' ? color.red(status) : status === 'WARN' ? color.yellow(status) : color.green(status)}\n`)
  } else {
    process.stdout.write(
      JSON.stringify(
        {
          status,
          problems,
          warnings,
          notes,
          changes,
          archiveInfo,
          archiveTags: archiveTagInfo,
          completeNotArchived: completeNotArchived.map((c) => c.name),
          colors: {
            total: colorInfo.total,
            definitionCount: colorInfo.definitionCount,
            bypass: colorInfo.bypass,
            files: colorInfo.files,
            distinct: colorInfo.distinct,
            rgbaTotal: colorInfo.rgbaTotal,
            rgbaDefinitionCount: colorInfo.rgbaDefinitionCount,
            rgbaBypass: colorInfo.rgbaBypass,
            rgbaFiles: colorInfo.rgbaFiles,
            rgbaDistinct: colorInfo.rgbaDistinct,
          },
          docs: { files: docInfo.files, links: docInfo.links, missing: docInfo.missing },
          knowledge: knowledgeInfo,
          progress: progressInfo,
          claude: claudeInfo,
          tokenMismatches,
          importLayering: importLayeringInfo,
          popconfirm: popconfirmInfo,
          harness: harnessInfo,
          indexCurrent,
        },
        null,
        2,
      ) + '\n',
    )
  }

  process.exit(problems.length ? 1 : 0)
}

main()
