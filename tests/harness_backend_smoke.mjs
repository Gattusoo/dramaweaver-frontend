/**
 * 助手 harness 真实后端验收（任务 5.1 / 5.2）：
 * VITE_USE_MOCK=false + 隔离 Django（tests/smoke_harness.py）。
 *
 * 链路：send 复杂目标 → 真实规划（4 步）→ get_play_overview 永久错误终止 →
 * get_episode_script 首次瞬时错误后重试成功 → 提案 → end_turn
 * → 摘要 chip / 轮次 trace（重试、终止、token/费用）
 * → 刷新后 trace 与活跃计划恢复 → 取消计划
 * → 手动压缩（真实 LLM 摘要 + 会话树压缩条目）
 * → fork 仅预览 / navigate 成功 → 403（只读成员）/ 409（运行中）。
 *
 * 前置：
 *   1) .venv/Scripts/python.exe -I tests/smoke_harness.py D:/pythonproject/ShortPlayGenerating 8015
 *   2) VITE_USE_MOCK=false VITE_PROXY_TARGET=http://127.0.0.1:8015 npx vite --port 5190 --strictPort
 *
 * 用法：node tests/harness_backend_smoke.mjs [frontend-url] [backend-url]
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5190'
const api = process.argv[3] ?? 'http://127.0.0.1:8015'
const EDGE = EDGE_PATH
const PASSWORD = 'Local-Harness-2026!'
const PROMPT = '请重写第 3 集结尾结构，同时调整节奏，先读取剧本后给出修改提案'
const COMPACT_NOTE = '保留角色设定相关决策'

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

async function db() {
  const res = await fetch(`${api}/__smoke__/db`)
  if (!res.ok) throw new Error(`smoke db ${res.status}`)
  return res.json()
}

async function smokePost(path, body) {
  const res = await fetch(`${api}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  return res.json()
}

const composer = (page) => page.locator('#sp-composer-input')
const modal = (page) => page.locator('.ant-modal:visible')
const drawer = (page) => page.locator('.ant-drawer:visible')

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.stack || e.message}`))

  let state = await db()
  const playId = state.play.id

  // 真实登录
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
  const login = await page.evaluate(async ({ username, password }) => {
    const res = await fetch('/api/auth/login/', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
    return res.json()
  }, { username: state.user.username, password: PASSWORD })
  const token = login?.data?.access ?? login?.access ?? null
  if (!token) throw new Error(`登录失败：${JSON.stringify(login)}`)
  const user = login?.data?.user ?? { id: state.user.id, username: state.user.username }
  await page.evaluate(({ t, u }) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: t, user: u }, version: 0 }))
  }, { t: token, u: user })
  record('login', true, `play=${playId}`)

  // ---- 1. 复杂目标：真实规划 + 工具终止 + 重试成功 ----
  await page.goto(`${base}/studio/${playId}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '真假千金：豪门风云', exact: true }).waitFor({ timeout: 20_000 })
  await composer(page).waitFor({ timeout: 15_000 })
  await composer(page).fill(PROMPT)
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor()
  await composer(page).press('Enter')

  await page.getByText('提案已生成，可在工作区审阅。').waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: '停止' }).waitFor({ state: 'hidden', timeout: 15_000 })
  await page.waitForURL(/session=\d+/, { timeout: 10_000 })
  const sessionId = Number(new URL(page.url()).searchParams.get('session'))
  record('turn-completed', true, `session=${sessionId}`)

  let task = (await db()).tasks[0]
  record('real-plan-created', (await db()).plans.some((p) => p.status === 'ACTIVE'),
    `plan=${JSON.stringify((await db()).plans.map((p) => p.status))}`)
  record('real-trace-stored', task.span_count >= 6 && task.totals?.tool_retries === 1,
    `spans=${task.span_count} retries=${task.totals?.tool_retries} terminated=${JSON.stringify(task.terminated_tools)}`)
  record('real-tool-terminated-degraded', task.outcome === 'done' && task.terminated_tools.includes('get_play_overview'),
    `outcome=${task.outcome} 终止工具=${task.terminated_tools.join(',')}`)

  await page.getByText('本轮执行摘要').waitFor({ timeout: 10_000 })
  await page.getByText('工具终止 1', { exact: true }).waitFor()
  await page.getByText('重试 1 次', { exact: true }).waitFor()
  record('harness-summary', true, '真实 span/tool_error 驱动终止与重试摘要')
  await page.locator('.sp-harness__summary').click()
  const summaryText = await page.locator('.sp-harness').innerText()
  record('tool-error-not-turn-failure', summaryText.includes('整轮仍可能按降级结果完成'),
    '单工具终止不误报整轮失败')

  // ---- 2. 轮次 trace（含终止 span、重试、token/费用） ----
  await page.getByRole('button', { name: '查看本轮执行轨迹' }).first().click()
  await modal(page).getByText('调用时序').waitFor({ timeout: 10_000 })
  const traceText = await modal(page).innerText()
  record('trace-loaded', traceText.includes('模型调用') && traceText.includes('工具调用'),
    traceText.replace(/\s+/g, ' ').slice(0, 120))
  record('trace-terminated-span', traceText.includes('已终止') && traceText.includes('1 次重试'),
    'trace 同时显示永久终止与成功重试')
  record('trace-task-record-title', traceText.includes(`轮次 #${task.id}`), `task_record=${task.id}`)
  await modal(page).getByRole('button', { name: '关闭' }).click()
  await modal(page).waitFor({ state: 'hidden' })

  // ---- 3. 刷新：trace 与活跃计划均从服务端恢复 ----
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '真假千金：豪门风云', exact: true }).waitFor({ timeout: 20_000 })
  const planStrip = page.locator('.sp-plan[data-plan-status="active"]')
  await planStrip.waitFor({ timeout: 15_000 })
  const planText = await planStrip.innerText()
  record('plan-restored-on-reload', planText.includes('读取剧本与当前结构') && planText.includes('执行中'),
    planText.replace(/\s+/g, ' ').slice(0, 100))
  record('plan-progress-from-server', planText.includes('25%'), '1/4 步完成，进度来自服务端')

  await page.getByRole('button', { name: '查看本轮执行轨迹' }).first().click()
  await modal(page).getByText('调用时序').waitFor({ timeout: 10_000 })
  record('trace-after-reload', (await modal(page).innerText()).includes('已终止'),
    '历史消息按 task_record 查询，刷新后仍可加载')
  await modal(page).getByRole('button', { name: '关闭' }).click()
  await modal(page).waitFor({ state: 'hidden' })

  // ---- 4. 计划取消 ----
  await page.getByRole('button', { name: '放弃计划' }).click()
  await modal(page).getByRole('button', { name: '放弃计划' }).click()
  await page.getByText('已放弃', { exact: true }).waitFor({ timeout: 10_000 })
  const planAfter = await page.evaluate(async ({ sid, token }) => {
    const res = await fetch(`/api/assistant/sessions/${sid}/plan/`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    return { status: res.status, body: await res.json() }
  }, { sid: sessionId, token })
  record('plan-cancel', planAfter.status === 200 && planAfter.body?.data?.plan === null,
    `GET /plan/ -> ${JSON.stringify(planAfter.body?.data ?? planAfter.body).slice(0, 80)}`)
  record('plan-cancelled-persisted', (await db()).plans.every((p) => p.status === 'ABANDONED'),
    (await db()).plans.map((p) => p.status).join(','))

  // ---- 5. 手动压缩（真实摘要 + 会话树条目） ----
  await page.getByRole('button', { name: '运行诊断' }).click()
  await drawer(page).waitFor({ timeout: 10_000 })
  await drawer(page).getByRole('tab', { name: '压缩与摘要' }).click()
  await drawer(page).locator('textarea').fill(COMPACT_NOTE)
  await drawer(page).getByRole('button', { name: '压缩上下文' }).click()
  await modal(page).getByRole('button', { name: /^压\s*缩$/ }).click()
  await page.getByText('上下文已压缩，原始条目仍保留在会话树中').waitFor({ timeout: 20_000 })
  await drawer(page).locator('.sp-harness-card').filter({ hasText: '上下文关键词' }).waitFor({ timeout: 10_000 })
  record('manual-compact', true, '真实后端生成摘要并在抽屉展示')

  // 压缩条目必须先真实落盘到会话树（JSONL），再断言 UI 历史树渲染
  const afterCompact = await db()
  const compactionEntries = afterCompact.tree_entries.filter((e) => e.type === 'compaction')
  record(
    'tree-compaction-entry-backend',
    compactionEntries.length >= 1,
    `tree_entries=${JSON.stringify(afterCompact.tree_entries.map((e) => e.type))}`,
  )

  await drawer(page).getByRole('tab', { name: '历史树' }).click()
  await drawer(page).locator('.sp-tree__node').filter({ hasText: '压缩摘要' }).first().waitFor({ timeout: 10_000 })
  record('tree-compaction-entry', true, '压缩后会话树出现 compaction 条目')

  // ---- 6. fork 预览 / navigate 成功 ----
  const nodes = drawer(page).locator('.sp-tree__node')
  const nodeCount = await nodes.count()
  record('tree-loaded', nodeCount >= 4, `${nodeCount} 个条目`)
  await nodes.filter({ hasText: '用户消息' }).first().click()
  await drawer(page).getByRole('button', { name: '预览分支' }).click()
  await modal(page).getByText('仅预览，不会创建新会话').waitFor({ timeout: 10_000 })
  record('fork-preview', true, 'fork 返回路径预览且不创建会话')
  await modal(page).getByRole('button', { name: '关闭' }).click()
  await modal(page).waitFor({ state: 'hidden' })

  await drawer(page).getByRole('button', { name: '从此处继续' }).click()
  await modal(page).getByRole('button', { name: '切换分支' }).click()
  await page.getByText('已切换分支，后续消息将从这里继续').waitFor({ timeout: 15_000 })
  await drawer(page).locator('.ant-alert-title').filter({ hasText: '分支摘要' }).waitFor({ timeout: 10_000 })
  record('navigate-success', true, '真实 branch_summary 返回且视图刷新')
  await drawer(page).locator('.ant-drawer-close').click()
  await drawer(page).waitFor({ state: 'hidden' })

  // ---- 7. 权限 / 运行中语义（直接调用真实后端） ----
  const fresh = await db()
  const someEntry = fresh.tree_entries.find((e) => e.id)?.id

  async function apiCall(method, path, body) {
    return page.evaluate(async ({ method, path, body, token }) => {
      const res = await fetch(`/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      let data = null
      try { data = await res.json() } catch { /* non-json */ }
      return { status: res.status, data }
    }, { method, path, body, token })
  }

  await smokePost('/__smoke__/role', { role: 'viewer' })
  const nav403 = await apiCall('POST', `/assistant/sessions/${sessionId}/tree/navigate/`, { entry_id: someEntry })
  record('navigate-viewer-403', nav403.status === 403, `status=${nav403.status}`)
  const compactViewer = await apiCall('POST', `/assistant/sessions/${sessionId}/compact/`, { instructions: '' })
  record('compact-viewer-403', compactViewer.status === 403, `status=${compactViewer.status}`)
  await smokePost('/__smoke__/role', { role: 'owner' })

  await smokePost('/__smoke__/running', { on: true })
  const nav409 = await apiCall('POST', `/assistant/sessions/${sessionId}/tree/navigate/`, { entry_id: someEntry })
  const compact409 = await apiCall('POST', `/assistant/sessions/${sessionId}/compact/`, { instructions: '' })
  record('navigate-running-409', nav409.status === 409, `status=${nav409.status}`)
  record('compact-running-409', compact409.status === 409, `status=${compact409.status}`)
  await smokePost('/__smoke__/running', { on: false })

  record('no-page-errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '))
  await ctx.close()
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
if (failed.length) {
  console.log('FAILED:')
  for (const f of failed) console.log(`- ${f.name}${f.detail ? `: ${f.detail}` : ''}`)
  process.exit(1)
}
