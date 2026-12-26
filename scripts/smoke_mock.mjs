#!/usr/bin/env node
/**
 * mock 冒烟 runner：自动起一个 VITE_USE_MOCK=true 的 Vite，串行跑指定测试，
 * 结束（含异常/中断）时杀掉整个进程树。
 *
 * 用法：
 *   node scripts/smoke_mock.mjs                         # 核心 6 个 mock 套件
 *   node scripts/smoke_mock.mjs --all                   # 全部 mock 套件
 *   node scripts/smoke_mock.mjs --test correctness_smoke.mjs --test gen_params_smoke.mjs
 *   node scripts/smoke_mock.mjs --base http://127.0.0.1:5199   # 复用已启动的服务，不再 spawn
 *   node scripts/smoke_mock.mjs --list
 *
 * 说明：
 * - 这些测试通过 playwright-core + 本机 Edge headless 运行；playwright-core 安装在 tests/node_modules。
 * - *_backend_smoke.mjs 需要隔离 Django，不在本 runner 内；见 delivery-quality-gate skill R4 / tests/smoke_backend.py。
 * - 失败时打印该套件最后 30 行；任何失败都会让 runner 以 1 退出。
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, isReachable, startVite } from './lib/dev_server.mjs'

const argv = process.argv.slice(2)
const has = (name) => argv.includes(name)
const valuesOf = (name) => {
  const out = []
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === name) out.push(argv[i + 1])
  }
  return out.filter(Boolean)
}
const valueOf = (name, fallback = null) => valuesOf(name)[0] ?? fallback

const CORE_TESTS = [
  'correctness_smoke.mjs',
  'error_message_smoke.mjs',
  'model_badges_smoke.mjs',
  'gen_params_smoke.mjs',
  'membership_smoke.mjs',
  'billing_smoke.mjs',
  'credentials_smoke.mjs',
  'mock_409_smoke.mjs',
  'ia_shell_smoke.mjs',
]

const ALL_MOCK_TESTS = [
  ...CORE_TESTS,
  'provider_badges_smoke.mjs',
  'provider_management_smoke.mjs',
  'shot_status_smoke.mjs',
  'assistant_smoke.mjs',
  'harness_smoke.mjs',
  'learning_smoke.mjs',
  'asset_optimization_smoke.mjs',
  'local_workbench_smoke.mjs',
  'tool_registry_smoke.mjs',
  'realtime_trust_smoke.mjs',
  'membership_identities.mjs',
  'cost_optimization_smoke.mjs',
  'approval_smoke.mjs',
  'asset_library_smoke.mjs',
  'creator_flow_smoke.mjs',
  'inspiration_smoke.mjs',
]

const colors = process.stdout.isTTY
  ? {
      red: (s) => `\x1b[31m${s}\x1b[0m`,
      green: (s) => `\x1b[32m${s}\x1b[0m`,
      yellow: (s) => `\x1b[33m${s}\x1b[0m`,
      cyan: (s) => `\x1b[36m${s}\x1b[0m`,
      dim: (s) => `\x1b[2m${s}\x1b[0m`,
    }
  : { red: (s) => s, green: (s) => s, yellow: (s) => s, cyan: (s) => s, dim: (s) => s }

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let activeServer = null

function normalizeTest(name) {
  const base = name.endsWith('.mjs') ? name : `${name}.mjs`
  return base.includes('/') || base.includes('\\') ? base : join('tests', base)
}

function stopTree(child) {
  if (!child || child.pid == null || child.exitCode !== null) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    })
  } else {
    child.kill('SIGTERM')
  }
}

function runTest(file, base, timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(process.execPath, [file, base], {
      cwd: ROOT,
      env: { ...process.env, VITE_USE_MOCK: 'true', NO_COLOR: '1', FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    let output = ''
    let timedOut = false
    const append = (chunk) => {
      output = (output + chunk.toString()).slice(-60000)
    }
    child.stdout.on('data', append)
    child.stderr.on('data', append)
    const timer = setTimeout(() => {
      timedOut = true
      stopTree(child)
    }, timeoutMs)
    child.on('exit', (code, signal) => {
      clearTimeout(timer)
      resolve({
        file,
        code,
        signal,
        timedOut,
        ok: !timedOut && code === 0,
        ms: Date.now() - started,
        output,
      })
    })
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({
        file,
        code: null,
        signal: null,
        timedOut,
        ok: false,
        ms: Date.now() - started,
        output: `${output}\nspawn error: ${error.message}`,
      })
    })
  })
}

function tail(text, lines = 30) {
  return text.split(/\r?\n/).filter(Boolean).slice(-lines).join('\n')
}

async function main() {
  if (has('--list') || has('--help') || has('-h')) {
    console.log('核心 mock 套件：')
    for (const t of CORE_TESTS) console.log(`  ${t}`)
    console.log('\n全部 mock 套件：')
    for (const t of ALL_MOCK_TESTS) console.log(`  ${t}`)
    console.log('\n用法：node scripts/smoke_mock.mjs [--all] [--test <name>]... [--base <url>]')
    return 0
  }

  const requested = valuesOf('--test')
  let files
  if (requested.length) {
    files = requested.map(normalizeTest)
  } else if (has('--all')) {
    files = ALL_MOCK_TESTS.map(normalizeTest)
  } else {
    files = CORE_TESTS.map(normalizeTest)
  }

  for (const file of files) {
    const full = join(ROOT, file)
    if (!existsSync(full)) {
      console.error(colors.red(`找不到测试文件：${file}`))
      return 2
    }
  }

  const playwrightCandidates = [
    join(ROOT, 'node_modules', 'playwright-core'),
    join(ROOT, 'tests', 'node_modules', 'playwright-core'),
  ]
  if (!playwrightCandidates.some((p) => existsSync(p))) {
    console.error(colors.red('缺少 playwright-core；视觉/冒烟测试无法运行。'))
    console.error('修复：npm install（playwright-core 已在 devDependencies）')
    return 2
  }

  const timeoutMs = Number(valueOf('--timeout', '240000'))
  const failFast = has('--fail-fast')
  const verbose = has('--verbose')

  let base = valueOf('--base')
  let server = null
  const startedAt = Date.now()
  try {
    if (base) {
      if (!(await isReachable(base))) {
        console.error(colors.red(`--base 指定服务不可达：${base}`))
        return 2
      }
      console.log(colors.dim(`复用服务：${base}`))
    } else {
      const port = has('--port') ? Number(valueOf('--port')) : undefined
      console.log(colors.cyan('启动 mock Vite …'))
      server = await startVite({ port })
      activeServer = server
      base = server.base
      console.log(colors.green(`Vite 就绪：${base}（pid ${server.proc.pid}）`))
    }

    const results = []
    for (const [index, file] of files.entries()) {
      console.log(colors.cyan(`\n[${index + 1}/${files.length}] ${file}`))
      const result = await runTest(join(ROOT, file), base, timeoutMs)
      results.push(result)
      if (result.ok) {
        console.log(colors.green(`  ✓ ${(result.ms / 1000).toFixed(1)}s`))
        if (verbose) console.log(colors.dim(tail(result.output, 80)))
      } else {
        const reason = result.timedOut ? `超时 ${timeoutMs}ms` : `exit ${result.code ?? result.signal ?? '?'}`
        console.log(colors.red(`  ✗ ${reason}（${(result.ms / 1000).toFixed(1)}s）`))
        console.log(colors.dim(tail(result.output, 30)))
        if (failFast) break
      }
    }

    const failed = results.filter((r) => !r.ok)
    const seconds = ((Date.now() - startedAt) / 1000).toFixed(1)
    console.log(
      `\n${failed.length ? colors.red('FAIL') : colors.green('PASS')} ` +
        `${results.length - failed.length}/${results.length} 套件通过（${seconds}s）`,
    )
    if (failed.length) {
      console.log(colors.red('失败套件：' + failed.map((f) => f.file).join('、')))
      return 1
    }
    return 0
  } finally {
    if (server) {
      server.stop()
      activeServer = null
      await sleep(300)
    }
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(colors.yellow(`\n收到 ${signal}，清理 Vite …`))
    activeServer?.stop()
    process.exit(130)
  })
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(colors.red(error.stack ?? error.message))
    process.exit(1)
  })
