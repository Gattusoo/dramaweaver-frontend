#!/usr/bin/env node
/**
 * 真实后端 smoke runner：一条命令跑全部 *_backend_smoke.mjs，替代手工拼凑。
 *
 *   npm run smoke:backend                    # 全部套件
 *   npm run smoke:backend -- --test assistant_backend_smoke.mjs
 *   node scripts/smoke_backend_runner.mjs --list
 *
 * 每个套件的流程（全自动，用后即停）：
 *   1. 起隔离 Django（该套件的 tests/smoke_*.py 种子脚本 + 临时 sqlite + stub Celery）
 *   2. 起非 mock Vite（VITE_USE_MOCK=false，VITE_PROXY_TARGET 指向隔离后端）
 *   3. 跑 tests/<suite>.mjs，收结果
 *   4. 停 Vite + 停 Django，清理临时目录
 *
 * 环境探测（env-setup.md 的机器特定项）：
 *   - BACKEND_ROOT（默认 D:/pythonproject/ShortPlayGenerating）
 *   - BACKEND_PYTHON（默认 <BACKEND_ROOT>/.venv/Scripts/python.exe，Windows；无则报错并提示）
 *   - 端口自动避让：隔离后端从 8011 起找空闲位，绝不碰 8000/5199（用户常驻）
 *   - 后端 Django 5.2 需要 DEPLOYMENT_MODE=shared 才允许非回环 ALLOWED_HOSTS（settings.py 校验）
 *
 * 退出码：任何套件失败 = 1。失败时打印该套件最后 40 行。
 */
import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'

const ROOT = process.cwd()
const argv = process.argv.slice(2)
const has = (name) => argv.includes(name)
const valuesOf = (name) => {
  const out = []
  for (let i = 0; i < argv.length; i += 1) if (argv[i] === name) out.push(argv[i + 1])
  return out.filter(Boolean)
}

const BACKEND_ROOT = process.env.BACKEND_ROOT ?? 'D:/pythonproject/ShortPlayGenerating'
const BACKEND_PYTHON =
  process.env.BACKEND_PYTHON ?? join(BACKEND_ROOT, '.venv', 'Scripts', 'python.exe')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// suite: seeder（tests/smoke_*.py，独立 DB/种子）+ browser suite（tests/*_backend_smoke.mjs）
// - args: 该套件 mjs 的 argv 签名（各套件顺序不同！membership/billing/credentials 是 (backend, frontend)，
//   assistant/harness 是 (frontend, backend)；以各套件头部注释为准）；第三参 seed 为 seeder 打印的
//   `<NAME>_SEED {json}` 原文（无打印时为 null），需要 seed 的套件自行取用
// - needsFrontend: creator_flow 是纯 API 套件（无浏览器），不起 Vite
const SUITES = [
  { name: 'membership_backend_smoke', seeder: 'smoke_membership.py', needsFrontend: true, args: (be, fe) => [be, fe] },
  { name: 'ia_shell_backend_smoke', seeder: 'smoke_ia_shell.py', needsFrontend: true, args: (be, fe) => [be, fe] },
  { name: 'billing_backend_smoke', seeder: 'smoke_billing.py', needsFrontend: true, args: (be, fe) => [be, fe] },
  { name: 'creator_flow_backend_smoke', seeder: 'smoke_creator_flow.py', needsFrontend: false, args: (be) => [be] },
  { name: 'credentials_backend_smoke', seeder: 'smoke_credentials.py', needsFrontend: true, args: (be, fe) => [be, fe] },
  { name: 'learning_backend_smoke', seeder: 'smoke_learning.py', needsFrontend: true, args: (be, fe) => [fe, be] },
  { name: 'tool_registry_backend_smoke', seeder: 'smoke_tools.py', needsFrontend: true, args: (be, fe) => [fe, be] },
  { name: 'realtime_backend_smoke', seeder: 'smoke_realtime.py', needsFrontend: true, args: (be, fe) => [fe, be] },
  { name: 'workbench_backend_smoke', seeder: 'smoke_workbench.py', needsFrontend: true, args: (be, fe) => [fe, be] },
  { name: 'workbench_shared_backend_smoke', seeder: 'smoke_workbench_shared.py', needsFrontend: true, args: (be, fe) => [fe, be] },
  { name: 'provider_management_backend_smoke', seeder: 'smoke_provider_management.py', needsFrontend: false, args: (be) => [be] },
  { name: 'provider_management_ui_backend_smoke', seeder: 'smoke_provider_management.py', needsFrontend: true, args: (be, fe) => [fe, be] },
  { name: 'model_quick_config_backend_smoke', seeder: 'smoke_model_quick_config.py', needsFrontend: true, args: (be, fe) => [fe, be] },
  { name: 'shot_status_backend_smoke', seeder: 'smoke_shot_status.py', needsFrontend: true, args: (be, fe) => [fe, be] },
  // 独立的 live/static 发现套件：seeder 固定创建 smoke_admin + 两个 provider（LLM id=1、VIDEO id=2）
  { name: 'provider_discovery_smoke', seeder: 'smoke_provider_discovery.py', needsFrontend: true, args: (be, fe) => [fe, 'smoke_admin', 'Local-Smoke-2026!', '1', '2'] },
  // 信封 409 附加字段套件：browser 脚本需要 seeder 打印的 ENVELOPE_SEED JSON
  { name: 'envelope_smoke', seeder: 'smoke_error_envelope.py', needsFrontend: true, args: (be, fe, seed) => [fe, seed] },
  // 创作参数真实后端套件：seeder 固定创建 smoke_owner
  { name: 'gen_params_backend_smoke', seeder: 'smoke_gen_params.py', needsFrontend: true, args: (be, fe) => [fe, 'smoke_owner', 'Local-Smoke-2026!'] },
  { name: 'assistant_backend_smoke', seeder: 'smoke_assistant.py', needsFrontend: true, args: (be, fe) => [fe, be] },
  { name: 'harness_backend_smoke', seeder: 'smoke_harness.py', needsFrontend: true, args: (be, fe) => [fe, be] },
  { name: 'asset_optimization_backend_smoke', seeder: 'smoke_asset_optimization.py', needsFrontend: true, args: (be, fe) => [fe, be] },
  { name: 'cost_optimization_backend_smoke', seeder: 'smoke_cost_optimization.py', needsFrontend: true, args: (be, fe) => [fe, be] },
  { name: 'approval_backend_smoke', seeder: 'smoke_approvals.py', needsFrontend: true, args: (be, fe) => [fe, be] },
  { name: 'bgm_library_backend_smoke', seeder: 'smoke_bgm_library.py', needsFrontend: true, args: (be, fe) => [fe, be] },
  { name: 'inspiration_backend_smoke', seeder: 'smoke_inspiration.py', needsFrontend: true, args: (be, fe) => [be, fe] },
]

if (has('--list') || SUITES.length === 0) {
  process.stdout.write(`backend smoke suites:\n${SUITES.map((s) => `  ${s.name} (${s.seeder})`).join('\n')}\n`)
  process.exit(0)
}

// 环境预检：机器特定缺口在这里报错，不要等到套件跑一半才炸
if (!existsSync(join(BACKEND_ROOT, 'manage.py'))) {
  console.error(`[env] BACKEND_ROOT 不是后端仓库（缺 manage.py）：${BACKEND_ROOT}；用 BACKEND_ROOT 环境变量覆盖`)
  process.exit(1)
}
if (!existsSync(BACKEND_PYTHON)) {
  console.error(
    `[env] 找不到后端 Python（应有 Django 依赖）：${BACKEND_PYTHON}\n` +
      '      用 BACKEND_PYTHON 环境变量指向后端 venv 解释器；环境约定见 docs/engineering/reference/env-setup.md',
  )
  process.exit(1)
}

const colors = process.stdout.isTTY
  ? { red: (s) => `\x1b[31m${s}\x1b[0m`, green: (s) => `\x1b[32m${s}\x1b[0m`, yellow: (s) => `\x1b[33m${s}\x1b[0m`, cyan: (s) => `\x1b[36m${s}\x1b[0m`, dim: (s) => `\x1b[2m${s}\x1b[0m` }
  : { red: (s) => s, green: (s) => s, yellow: (s) => s, cyan: (s) => s, dim: (s) => s }

// 运行时信号落盘（harness 原则：信号是事实，事实必须在仓库工作区；JSONL 跑时追加，天然时间序列，
// 不删不改——历史即趋势。test-results 已 gitignore，本地观测数据不进版本库）
const OBS_DIR = join(ROOT, 'test-results', 'observability')
function recordTrace(event) {
  try {
    mkdirSync(OBS_DIR, { recursive: true })
    appendFileSync(join(OBS_DIR, 'smoke-backend.jsonl'), JSON.stringify({ ts: new Date().toISOString(), ...event }) + '\n')
  } catch {
    /* 落盘失败不阻断跑测——观测是旁路，不干扰主流程 */
  }
}

function getFreePort(from = 8011, host = '127.0.0.1') {
  // 依次探测 from..from+30，返回第一个空闲端口；绝不使用 8000/5199（用户常驻）
  return new Promise((resolve, reject) => {
    const tryPort = (port, attempt) => {
      if (attempt > 30) return reject(new Error('找不到空闲端口（8011~8041）'))
      const server = createServer()
      server.unref()
      server.on('error', () => tryPort(port + 1, attempt + 1))
      server.listen(port, host, () => server.close(() => resolve(port)))
    }
    tryPort(from, 0)
  })
}

function stopTree(child) {
  if (!child || child.pid == null || child.exitCode !== null) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
  } else {
    child.kill('SIGTERM')
  }
}

/** 起隔离 Django；返回 { proc, url, logs, stop } */
async function startDjango(seeder, port, timeoutMs = 60000) {
  let logs = ''
  const append = (chunk) => {
    logs = (logs + chunk.toString()).slice(-12000)
  }
  const proc = spawn(BACKEND_PYTHON, ['-I', join('tests', seeder), BACKEND_ROOT, String(port)], {
    cwd: ROOT,
    env: { ...process.env, DEPLOYMENT_MODE: 'shared', PYTHONIOENCODING: 'utf-8' },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  proc.stdout.on('data', append)
  proc.stderr.on('data', append)
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`隔离 Django 提前退出（exit ${proc.exitCode}，seed=${seeder}）\n${logs.slice(-3000)}`)
    }
    // 各 seeder 的就绪标志不统一：老脚本打印 "Isolated Django API ready"，新脚本打印 "<NAME>_SEED {json}"
    if (/Isolated Django API ready|[A-Z_]+_SEED \{/.test(logs)) {
      const seedMatch = /\b[A-Z][A-Z0-9_]*_SEED (\{[^\n]*\})/.exec(logs)
      return { proc, url: `http://127.0.0.1:${port}`, seeder, seed: seedMatch?.[1] ?? null, logs: () => logs, stop: () => stopTree(proc) }
    }
    await sleep(350)
  }
  stopTree(proc)
  throw new Error(`隔离 Django ${timeoutMs}ms 内未就绪（seed=${seeder}）\n${logs.slice(-3000)}`)
}

/** 起非 mock Vite（proxy 指向隔离后端）；返回 { base, proc, logs, stop } */
async function startVite(backendUrl, port, timeoutMs = 60000) {
  const viteBin = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  if (!existsSync(viteBin)) throw new Error(`找不到 Vite：${viteBin}，请先 npm install`)
  const base = `http://127.0.0.1:${port}`
  let logs = ''
  const append = (chunk) => {
    logs = (logs + chunk.toString()).slice(-12000)
  }
  const proc = spawn(
    process.execPath,
    [viteBin, '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--clearScreen', 'false'],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        VITE_USE_MOCK: 'false',
        VITE_PROXY_TARGET: backendUrl,
        BROWSER: 'none',
        NO_COLOR: '1',
        FORCE_COLOR: '0',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  )
  proc.stdout.on('data', append)
  proc.stderr.on('data', append)
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error(`Vite 提前退出（exit ${proc.exitCode}）\n${logs.slice(-3000)}`)
    try {
      const res = await fetch(`${base}/`, { signal: AbortSignal.timeout(1200) })
      if (res.ok) return { base, proc, logs: () => logs, stop: () => stopTree(proc) }
    } catch {
      /* not ready yet */
    }
    await sleep(350)
  }
  stopTree(proc)
  throw new Error(`Vite ${timeoutMs}ms 内未就绪：${base}\n${logs.slice(-3000)}`)
}

const requested = valuesOf('--test')
const selected = requested.length ? SUITES.filter((s) => requested.includes(s.name) || requested.includes(`${s.name}.mjs`)) : SUITES

if (!requested.length || selected.length < requested.length) {
  const known = SUITES.map((s) => s.name)
  const unknown = requested.filter((r) => !known.includes(r.replace(/\.mjs$/, '')))
  if (unknown.length) {
    console.error(colors.red(`[args] 未知套件：${unknown.join(', ')}；可用：${known.join(', ')}（--list 查看）`))
    process.exit(1)
  }
}

let failed = 0
const t0 = Date.now()
for (let i = 0; i < selected.length; i += 1) {
  const suite = selected[i]
  const suiteStart = Date.now()
  process.stdout.write(colors.cyan(`\n[${i + 1}/${selected.length}] ${suite.name}（seed: ${suite.seeder}）\n`))
  let django = null
  let vite = null
  try {
    const bePort = await getFreePort(8011)
    process.stdout.write(colors.dim(`  django :${bePort}${suite.needsFrontend ? '' : '（纯 API，不起 Vite）'}\n`))
    django = await startDjango(suite.seeder, bePort)
    const suiteArgs = [django.url]
    if (suite.needsFrontend) {
      const fePort = await getFreePort(5200)
      vite = await startVite(django.url, fePort)
      suiteArgs.push(vite.base)
    }
    const res = await new Promise((resolve) => {
      const child = spawn(process.execPath, [join(ROOT, 'tests', `${suite.name}.mjs`), ...suite.args(...suiteArgs, django.seed)], {
        cwd: ROOT,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })
      let out = ''
      child.stdout.on('data', (c) => {
        out += c
        process.stdout.write(c)
      })
      child.stderr.on('data', (c) => {
        out += c
        process.stderr.write(c)
      })
      child.on('exit', (code) => resolve({ code, out }))
    })
    if (res.code !== 0) {
      failed += 1
      process.stdout.write(colors.red(`\n  ✗ ${suite.name} 失败（exit ${res.code}）\n`))
      process.stdout.write(colors.dim(res.out.split('\n').slice(-40).join('\n')) + '\n')
    } else {
      process.stdout.write(colors.green(`  ✓ ${suite.name} 通过\n`))
    }
    // 信号采集：PASS/FAIL 从套件 stdout 提取（套件约定末行打印 `N/M [checks ]passed`——membership 是 "checks passed"，其余是 "passed"）
    const checks = /(\d+)\/(\d+)(?:\s+checks)?\s+passed/.exec(res.out)
    recordTrace({
      span: 'suite',
      suite: suite.name,
      ok: res.code === 0,
      exit: res.code,
      passed: checks ? Number(checks[1]) : null,
      total: checks ? Number(checks[2]) : null,
      ms: Date.now() - suiteStart,
      backendPort: bePort,
      hadFrontend: suite.needsFrontend,
    })
  } catch (err) {
    failed += 1
    process.stdout.write(colors.red(`  ✗ ${suite.name} 启动失败：${err.message}\n`))
    if (django?.logs) process.stdout.write(colors.dim(django.logs().slice(-1500)) + '\n')
    recordTrace({ span: 'suite', suite: suite.name, ok: false, error: err.message, ms: Date.now() - suiteStart })
  } finally {
    vite?.stop()
    django?.stop()
    await sleep(400) // Windows 下端口/文件句柄释放
  }
}

const mins = ((Date.now() - t0) / 60000).toFixed(1)
recordTrace({
  span: 'run',
  ok: failed === 0,
  suites: selected.map((s) => s.name),
  failedCount: failed,
  ms: Date.now() - t0,
  backendRoot: BACKEND_ROOT,
})
if (failed) {
  process.stdout.write(`\n${colors.red(`FAIL ${failed}/${selected.length} 套件失败（${mins}min）`)}\n`)
  process.stdout.write(colors.dim(`  运行时信号已落盘：test-results/observability/smoke-backend.jsonl（下次会话可直接查，不必重跑）\n`))
  process.exit(1)
}
process.stdout.write(`\n${colors.green(`PASS ${selected.length}/${selected.length} 套件通过（${mins}min）`)}\n`)
