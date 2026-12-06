/**
 * 共享的 Vite dev server 启停工具（smoke / visual audit 共用）。
 * 只负责：找空闲端口、启动 mock Vite、等待 HTTP 就绪、退出时杀进程树。
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'

export const ROOT = process.cwd()
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function getFreePort(host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, host, () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

export async function isReachable(base, timeoutMs = 1200) {
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}/`, {
      signal: AbortSignal.timeout(timeoutMs),
    })
    return res.ok
  } catch {
    return false
  }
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

/**
 * 启动 mock Vite。
 * @returns {Promise<{base: string, port: number, proc: object, logs: () => string, stop: () => void}>}
 */
export async function startVite({ port, host = '127.0.0.1', mock = true, timeoutMs = 90000, env = {} } = {}) {
  const viteBin = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  if (!existsSync(viteBin)) {
    throw new Error(`找不到 Vite：${viteBin}，请先 npm install`)
  }
  const actualPort = port ?? (await getFreePort(host))
  const base = `http://${host}:${actualPort}`

  let logs = ''
  const append = (chunk) => {
    logs = (logs + chunk.toString()).slice(-12000)
  }

  const proc = spawn(
    process.execPath,
    [viteBin, '--host', host, '--port', String(actualPort), '--strictPort', '--clearScreen', 'false'],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        VITE_USE_MOCK: mock ? 'true' : 'false',
        BROWSER: 'none',
        NO_COLOR: '1',
        FORCE_COLOR: '0',
        ...env,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  )
  proc.stdout.on('data', append)
  proc.stderr.on('data', append)

  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Vite 提前退出（exit ${proc.exitCode}）\n${logs.slice(-3000)}`)
    }
    if (await isReachable(base)) {
      return { base, port: actualPort, proc, logs: () => logs, stop: () => stopTree(proc) }
    }
    await sleep(350)
  }
  stopTree(proc)
  throw new Error(`Vite 在 ${timeoutMs}ms 内未就绪：${base}\n${logs.slice(-3000)}`)
}
