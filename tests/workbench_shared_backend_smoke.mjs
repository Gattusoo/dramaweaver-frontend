/**
 * 工作台 shared 模式回归（tasks 6.3）：VITE_USE_MOCK=false + 隔离 Django shared 模式
 * （tests/smoke_workbench_shared.py，无 local 执行行/租约）。
 *
 * 断言：
 *   - GET /health/：deployment_mode=shared、task_backend=celery、库/媒体可用、
 *     queue.queued=0；shared assistant 记录可处于 RECOVERY_REQUIRED 但无本地执行行
 *     （recovery_required=0、recovery_records=1）；worker 心跳按 local 租约口径恒未运行。
 *   - UI 健康卡：显示 shared/celery/「由 Celery 托管」，**不得**出现 local 专属的
 *     「后台工作进程未运行 / 请在本机启动 worker」告警；待恢复提示使用 shared 文案，
 *     不提供 local 恢复令牌入口。
 *   - UI 任务表：PENDING 显示既有「等待中」，**不得**被 local 停机语义标成「排队中」；
 *     RECOVERY_REQUIRED 行保留「取消」，**不得**出现必 400 的「恢复」入口。
 *   - 既有 console 路径零变化：任务表 3 行、无页面错误/API 失败。
 *
 * 用法：node tests/workbench_shared_backend_smoke.mjs <frontend-url> <backend-url>
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const FRONTEND = process.argv[2] ?? 'http://localhost:5200'
const BACKEND = process.argv[3] ?? 'http://127.0.0.1:8026'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

async function login(username, password) {
  const res = await fetch(`${BACKEND}/api/auth/login/`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  const body = await res.json()
  const data = body?.data
  if (!data?.access) throw new Error(`登录失败 ${username}: ${JSON.stringify(body)}`)
  return { token: data.access, refreshToken: data.refresh, user: data.user }
}

async function api(token, path) {
  const res = await fetch(`${BACKEND}/api${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  return { status: res.status, body }
}

const dataOf = (body) => body?.data ?? body
/** dvadmin 列表双层信封：外层解包后可能是 {data:[...]} */
const listOf = (body) => {
  const d = dataOf(body)
  if (Array.isArray(d)) return d
  if (Array.isArray(d?.data)) return d.data
  return []
}

const seed = await (await fetch(`${BACKEND}/__smoke__/db`)).json()
const owner = await login(seed.users.owner.username, seed.password)
const playId = seed.play.id
const pendingId = seed.tasks.find((t) => t.status === 'PENDING')?.id
const doneId = seed.tasks.find((t) => t.status === 'SUCCESS')?.id
const recoveryId = seed.tasks.find((t) => t.status === 'RECOVERY_REQUIRED')?.id
record('seed',
  Boolean(playId) && seed.play.title === 'shared 联调剧' &&
    Boolean(pendingId) && Boolean(doneId) && Boolean(recoveryId),
  JSON.stringify({ play: playId, tasks: seed.tasks }))

const healthRes = await api(owner.token, '/health/')
const health = dataOf(healthRes.body)
record('health-shared',
  healthRes.status === 200 && health?.deployment_mode === 'shared' &&
    health?.task_backend === 'celery' && health?.database?.ok === true &&
    health?.media?.available === true && health?.media?.writable === true &&
    health?.queue?.queued === 0 && health?.queue?.recovery_required === 0 &&
    health?.queue?.recovery_records === 1,
  JSON.stringify({ mode: health?.deployment_mode, backend: health?.task_backend, queue: health?.queue }))
record('health-shared-worker-local-semantics',
  health?.worker?.alive === false && health?.worker?.active_leases === 0 &&
    health?.worker?.stale_leases === 0,
  JSON.stringify(health?.worker))

const tasksRes = await api(owner.token, `/task-records/?play=${playId}`)
const taskList = listOf(tasksRes.body)
record('tasks-shared-api',
  tasksRes.status === 200 && taskList.length === 3 &&
    taskList.some((t) => t.id === pendingId && t.status === 'PENDING') &&
    taskList.some((t) => t.id === doneId && t.status === 'SUCCESS') &&
    taskList.some((t) => t.id === recoveryId && t.status === 'RECOVERY_REQUIRED'),
  JSON.stringify(taskList.map((t) => [t.id, t.status])))

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addInitScript(({ token, refreshToken, user }) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token, refreshToken, user },
      version: 0,
    }))
  }, owner)
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.stack || e.message || String(e)))
  const apiFailures = []
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 400) apiFailures.push(`${res.status()} ${res.url()}`)
  })

  await page.goto(`${FRONTEND}/console/${playId}`, { waitUntil: 'domcontentloaded' })
  try {
    await page.getByText('工作台健康').waitFor({ timeout: 20_000 })
    await page.locator('.ant-card', { hasText: '工作台健康' }).first().getByText('部署模式').waitFor({ timeout: 15_000 })
  } catch (e) {
    console.log('BODY:', (await page.locator('body').innerText()).slice(0, 2000))
    console.log('API_FAILURES:', apiFailures.join(' | '))
    console.log('PAGE_ERRORS:', pageErrors.join(' | '))
    throw e
  }
  const healthCard = page.locator('.ant-card', { hasText: '工作台健康' }).first()
  const healthCardText = (await healthCard.innerText()).replace(/\n/g, ' ')
  record('ui-health-shared',
    healthCardText.includes('shared') && healthCardText.includes('celery') &&
      healthCardText.includes('由 Celery 托管'),
    healthCardText)
  record('ui-health-no-local-worker-warning',
    !healthCardText.includes('后台工作进程未运行') &&
      (await page.getByText('请在本机启动 worker').count()) === 0,
    healthCardText)
  await page.getByText('全站有 1 个任务处于待恢复状态').waitFor({ timeout: 15_000 })
  const healthCardWithRecovery = (await healthCard.innerText()).replace(/\n/g, ' ')
  record('ui-health-shared-recovery-alert',
    healthCardWithRecovery.includes('不支持本地恢复令牌') &&
      !healthCardWithRecovery.includes('后台工作进程可能在付费请求后中断') &&
      (await page.getByRole('button', { name: '查看本剧待恢复任务' }).count()) === 0,
    healthCardWithRecovery)

  await page.locator('.ant-table-row').first().waitFor({ timeout: 15_000 })
  const rowCount = await page.locator('.ant-table-row').count()
  const tableText = (await page.locator('.ant-table').first().innerText()).replace(/\n/g, ' ')
  record('ui-task-pending-not-queued',
    rowCount === 3 && tableText.includes('等待中') && !tableText.includes('排队中'),
    `rows=${rowCount} ${tableText.slice(0, 400)}`)

  const recoveryRow = page.locator('.ant-table-row').filter({ hasText: '待恢复' }).first()
  await recoveryRow.waitFor({ timeout: 15_000 })
  const recoveryButtons = recoveryRow.getByRole('button')
  const recoveryRowText = (await recoveryRow.innerText()).replace(/\n/g, ' ')
  record('ui-shared-recovery-no-local-action',
    (await recoveryButtons.count()) === 1 && /取\s*消/.test(await recoveryButtons.first().innerText()),
    recoveryRowText)

  await page.getByRole('button', { name: '仅看待恢复' }).click()
  await page.getByText(/待恢复任务（1）/).waitFor({ timeout: 15_000 })
  record('ui-shared-recovery-filter',
    (await page.locator('.ant-table-row').count()) === 1,
    `rows=${await page.locator('.ant-table-row').count()}`)
  await page.getByRole('button', { name: '显示最近任务' }).click()

  record('no-page-errors', pageErrors.length === 0, pageErrors.join(' | '))
  record('no-api-failures', apiFailures.length === 0, apiFailures.join(' | '))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exitCode = failed.length ? 1 : 0
