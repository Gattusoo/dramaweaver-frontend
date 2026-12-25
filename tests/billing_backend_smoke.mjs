/**
 * 积分钱包与计费真实后端验收（tasks 7.1–7.3）：VITE_USE_MOCK=false + 隔离 Django。
 *
 * 前置：
 *   <backend-python> -I tests/smoke_billing.py <backend-root> 8012
 *   VITE_USE_MOCK=false VITE_PROXY_TARGET=http://127.0.0.1:8012 npx vite --port 5187 --strictPort
 *
 * 覆盖：
 *   7.1 注册赠金 → 生成派发 hold → settle（差额退回）/ refund（整额退回）；余额不足时
 *       start 同步预检 402/4001（needed/balance、Play 保持 DRAFT、不建 TaskRecord）；
 *       每日额度 start 预检 402/4029（通过 /__smoke__/quota 降到 1s 并注入 used=1s，测完恢复）；
 *       异步渲染路径仍 202 + FAILED TaskRecord 前缀；
 *       助手 402/4001（needed/balance）且不落用户消息/运行态。
 *   7.2 管理员列表/ adjust 流水与审计；普通用户 403；UI 发放成功并刷新余额。
 *   7.3 price_points / source 仍未被消费端点暴露 → 标为未验证（service_fee_per_call
 *       已在 credentials 验收覆盖）。
 *
 * 用法：node tests/billing_backend_smoke.mjs <backend-url> <frontend-url>
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const BACKEND = process.argv[2] ?? 'http://127.0.0.1:8012'
const FRONTEND = process.argv[3] ?? 'http://localhost:5187'
const PASSWORD = 'Local-Billing-2026!'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

async function login(username) {
  const res = await fetch(`${BACKEND}/api/auth/login/`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }),
  })
  const body = await res.json()
  const data = body?.data
  if (!data?.access) throw new Error(`登录失败 ${username}: ${JSON.stringify(body)}`)
  return { token: data.access, refreshToken: data.refresh, user: data.user }
}

async function api(token, method, path, payload) {
  const res = await fetch(`${BACKEND}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  })
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  return { status: res.status, body }
}

const state = async () => (await (await fetch(`${BACKEND}/__smoke__/db`)).json())
async function smokePost(path, body) {
  const res = await fetch(`${BACKEND}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  return res.json()
}
const walletOf = (st, userId) => st.wallets.find((w) => w.user_id === userId)
const entriesOf = (st, userId) => {
  const w = walletOf(st, userId)
  return w ? st.entries.filter((e) => e.wallet_id === w.id) : []
}
const tasksOf = (st, playId) => st.tasks.filter((t) => t.play_id === playId)

const owner = await login('smoke_billing')
const admin = await login('smoke_admin')
const viewer = await login('smoke_viewer')
const OWNER_ID = owner.user.id
const ADMIN_ID = admin.user.id
const VIEWER_ID = viewer.user.id

// ================= 7.1 注册赠金 =================
const wallet0 = await api(owner.token, 'GET', '/wallet/')
const w0 = wallet0.body?.data
record('7.1 注册赠金：GET /wallet/ 1000 分 + grant 流水',
  wallet0.status === 200 && w0?.balance === 1000 && w0?.entries?.length === 1 &&
    w0.entries[0].type === 'grant' && w0.entries[0].ref_kind === 'signup',
  JSON.stringify(w0)?.slice(0, 160))

const st0 = await state()
record('7.1 赠金由 post_save 信号落库（非测试手工发放）',
  walletOf(st0, OWNER_ID)?.balance === 1000 && entriesOf(st0, OWNER_ID).some((e) => e.type === 'grant' && e.note === '注册赠金'))

// ================= 7.2 管理员钱包 =================
const adminList = await api(admin.token, 'GET', '/admin/wallets/')
const adminRows = adminList.body?.data
record('7.2 管理员钱包列表：分页信封 + username + entries',
  adminList.status === 200 && adminList.body?.total === 3 && Array.isArray(adminRows) &&
    adminRows.some((w) => w.username === 'smoke_billing' && Array.isArray(w.entries)),
  `total=${adminList.body?.total}`)

record('7.2 普通用户访问管理员列表 403', (await api(owner.token, 'GET', '/admin/wallets/')).status === 403)
record('7.2 普通用户调整余额 403', (await api(owner.token, 'POST', `/admin/wallets/${OWNER_ID}/adjust/`, { amount: 1, note: 'x' })).status === 403)
record('7.2 未知用户 adjust 404', (await api(admin.token, 'POST', '/admin/wallets/9999/adjust/', { amount: 1, note: 'x' })).status === 404)

const zeroAdjust = await api(admin.token, 'POST', `/admin/wallets/${OWNER_ID}/adjust/`, { amount: 0, note: 'zero' })
record('7.2 amount=0 → 400 且字段文案可读',
  zeroAdjust.status === 400 && zeroAdjust.body?.data?.errors?.amount?.[0] === '调整额不可为 0',
  JSON.stringify(zeroAdjust.body).slice(0, 140))
const missingNote = await api(admin.token, 'POST', `/admin/wallets/${OWNER_ID}/adjust/`, { amount: 100 })
record('7.2 缺 note → 400 中文文案「请填写调整原因」',
  missingNote.status === 400 && missingNote.body?.data?.errors?.note?.[0] === '请填写调整原因',
  JSON.stringify(missingNote.body).slice(0, 140))
const blankNote = await api(admin.token, 'POST', `/admin/wallets/${OWNER_ID}/adjust/`, { amount: 100, note: '   ' })
record('7.2 空白 note → 400 中文文案',
  blankNote.status === 400 && blankNote.body?.data?.errors?.note?.[0] === '请填写调整原因',
  JSON.stringify(blankNote.body).slice(0, 140))
const badAmount = await api(admin.token, 'POST', `/admin/wallets/${OWNER_ID}/adjust/`, { amount: 'abc', note: 'x' })
record('7.2 非整数 amount → 400 中文文案「调整额必须为整数」',
  badAmount.status === 400 && badAmount.body?.data?.errors?.amount?.[0] === '调整额必须为整数',
  JSON.stringify(badAmount.body).slice(0, 140))

const plus500 = await api(admin.token, 'POST', `/admin/wallets/${OWNER_ID}/adjust/`, { amount: 500, note: 'smoke plus' })
record('7.2 adjust +500 → 新余额 1500 并回 entry_id',
  plus500.status === 200 && plus500.body?.data?.balance === 1500 && plus500.body?.data?.balance_after === 1500 &&
    Number.isInteger(plus500.body?.data?.entry_id),
  JSON.stringify(plus500.body).slice(0, 120))
const st1 = await state()
const adjustEntry = entriesOf(st1, OWNER_ID).find((e) => e.type === 'adjust' && e.amount === 500)
record('7.2 adjust 只追加流水', Boolean(adjustEntry) && adjustEntry.balance_after === 1500 && adjustEntry.note === 'smoke plus')
const adjustAudit = st1.audit.find((a) => a.action === 'wallet_adjust' && a.target_id === String(OWNER_ID))
record('7.2 adjust 写审计 wallet_adjust',
  Boolean(adjustAudit) && Number(adjustAudit.detail?.amount) === 500 && adjustAudit.detail?.wallet_entry_id === adjustEntry?.id,
  JSON.stringify(adjustAudit?.detail))

// ================= 7.1 hold → settle（差额退回）=================
const start1 = await api(owner.token, 'POST', '/plays/1/start/')
record('7.1 启动成功返回 200 + OUTLINING', start1.status === 200 && start1.body?.data?.status === 'OUTLINING',
  `status=${start1.status}`)
const st2 = await state()
const task1 = tasksOf(st2, 1).find((t) => t.task_type === 'OUTLINE')
const hold1 = entriesOf(st2, OWNER_ID).find((e) => e.type === 'hold' && e.ref_id === String(task1?.id))
record('7.1 派发生成 hold（ACTIVE，带 billing_hold）',
  Boolean(hold1) && hold1.status === 'ACTIVE' && hold1.amount < 0 && task1.input_summary?.billing_hold?.entry_id === hold1.id,
  JSON.stringify({ hold: hold1, holdInfo: task1?.input_summary?.billing_hold }))
record('7.1 hold 后余额 = 1500 + hold',
  walletOf(st2, OWNER_ID)?.balance === 1500 + hold1.amount,
  `balance=${walletOf(st2, OWNER_ID)?.balance} hold=${hold1?.amount}`)

const settle = await fetch(`${BACKEND}/__smoke__/billing/settle`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ entry_id: hold1.id, actual_points: 2 }),
})
record('7.1 settle 验收辅助端点可用', settle.status === 200)
const st3 = await state()
const hold1After = st3.entries.find((e) => e.id === hold1.id)
const refund1 = entriesOf(st3, OWNER_ID).find((e) => e.type === 'refund' && e.ref_kind === hold1.ref_kind && e.ref_id === hold1.ref_id)
record('7.1 settle：hold→SETTLED，差额 +3 退回，余额 1498',
  hold1After?.status === 'SETTLED' && refund1?.amount === 3 && walletOf(st3, OWNER_ID)?.balance === 1498,
  JSON.stringify({ hold: hold1After?.status, refund: refund1?.amount, balance: walletOf(st3, OWNER_ID)?.balance }))

// ================= 7.1 hold → refund（整额退回）=================
const start2 = await api(owner.token, 'POST', '/plays/2/start/')
record('7.1 第二次启动成功', start2.status === 200)
const st4 = await state()
const task2 = tasksOf(st4, 2).find((t) => t.task_type === 'OUTLINE')
const hold2 = entriesOf(st4, OWNER_ID).find((e) => e.type === 'hold' && e.ref_id === String(task2?.id))
const refundResp = await fetch(`${BACKEND}/__smoke__/billing/refund`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ entry_id: hold2.id }),
})
const st5 = await state()
const hold2After = st5.entries.find((e) => e.id === hold2.id)
const refund2 = entriesOf(st5, OWNER_ID).find((e) => e.type === 'refund' && e.ref_id === String(task2?.id))
record('7.1 失败整额退回：hold→RELEASED，余额恢复 1498',
  refundResp.status === 200 && hold2After?.status === 'RELEASED' && refund2?.amount === -hold2.amount &&
    walletOf(st5, OWNER_ID)?.balance === 1498,
  JSON.stringify({ hold: hold2After?.status, refund: refund2?.amount, balance: walletOf(st5, OWNER_ID)?.balance }))

// ================= 7.1 余额不足（start 同步预检）=================
const drain = await api(admin.token, 'POST', `/admin/wallets/${OWNER_ID}/adjust/`, { amount: -1498, note: '清零验收' })
record('7.1 管理员清零余额', drain.status === 200 && drain.body?.data?.balance === 0)
const stBeforeIns = await state()
const holdCountBeforeIns = entriesOf(stBeforeIns, OWNER_ID).filter((e) => e.type === 'hold').length
const entryCountBeforeIns = entriesOf(stBeforeIns, OWNER_ID).length

const startIns = await api(owner.token, 'POST', '/plays/3/start/')
const st6 = await state()
const failedIns = tasksOf(st6, 3).find((t) => t.task_type === 'OUTLINE')
record('7.1 余额不足 start 预检：HTTP 402 + code=4001 + reason/needed/balance',
  startIns.status === 402 && startIns.body?.code === 4001 &&
    startIns.body?.reason === 'insufficient_points' &&
    Number.isInteger(startIns.body?.needed) && startIns.body?.needed > 0 &&
    startIns.body?.balance === 0 && startIns.body?.data === null,
  `status=${startIns.status} body=${JSON.stringify(startIns.body).slice(0, 180)}`)
record('7.1 余额不足：Play 保持 DRAFT、不创建 TaskRecord',
  st6.plays.find((p) => p.id === 3)?.status === 'DRAFT' && !failedIns,
  `play=${st6.plays.find((p) => p.id === 3)?.status} task=${failedIns?.status ?? 'none'}`)
record('7.1 余额不足：不新增 hold/流水、余额保持 0',
  walletOf(st6, OWNER_ID)?.balance === 0 &&
    entriesOf(st6, OWNER_ID).filter((e) => e.type === 'hold').length === holdCountBeforeIns &&
    entriesOf(st6, OWNER_ID).length === entryCountBeforeIns,
  `entries ${entryCountBeforeIns}→${entriesOf(st6, OWNER_ID).length}`)

const taskList = await api(owner.token, 'GET', '/task-records/')
const taskRows = taskList.body?.data ?? []
record('7.1 任务列表无 play 3 的 OUTLINE 任务（预检在派发前拒绝）',
  taskList.status === 200 && !taskRows.some((t) => t.play === 3 && t.task_type === 'OUTLINE'),
  `rows=${taskRows.length}`)

// ================= 7.1 每日渲染额度（同步 4029 + 异步 FAILED 两条路径）=================
// 后端 Play start 预检顺序：每日额度 → 槽位 → 余额（gate.py:99-114）。上一段余额为 0
// 不影响 4029；但每日额度判定是 used >= limit，只降 limit、used=0 时额度预检会通过，
// 随后被余额预检拦成 4001。这里同时注入 used=1s，保证 4029 分支真实可触达。
await smokePost('/__smoke__/quota', { daily_render_seconds: 1, daily_render_used_seconds: 1 })
const startDaily = await api(owner.token, 'POST', '/plays/4/start/')
const stStartDaily = await state()
record('7.1 每日额度 start 预检：HTTP 402 + code=4029 + reason=daily_render_exhausted',
  startDaily.status === 402 && startDaily.body?.code === 4029 &&
    startDaily.body?.reason === 'daily_render_exhausted' && /用量|额度/.test(startDaily.body?.msg ?? ''),
  `status=${startDaily.status} body=${JSON.stringify(startDaily.body).slice(0, 180)}`)
record('7.1 每日额度拒绝：Play 保持 DRAFT、不创建 OUTLINE 任务',
  stStartDaily.plays.find((p) => p.id === 4)?.status === 'DRAFT' &&
    !tasksOf(stStartDaily, 4).some((t) => t.task_type === 'OUTLINE'),
  `play=${stStartDaily.plays.find((p) => p.id === 4)?.status}`)

const preview = await api(owner.token, 'POST', '/episodes/4/preview/')
const st7 = await state()
const dailyTask = tasksOf(st7, 4).find((t) => t.task_type === 'PREVIEW_RENDER')
record('7.1 异步渲染派发仍 202（非 HTTP 402/4029）',
  preview.status === 202 && !preview.body?.reason && preview.body?.code !== 4029,
  `status=${preview.status} body=${JSON.stringify(preview.body).slice(0, 80)}`)
record('7.1 异步每日额度拒绝落 FAILED 任务「每日渲染时长超限」',
  dailyTask?.status === 'FAILED' && /每日渲染时长超限/.test(dailyTask?.error_message ?? ''),
  dailyTask?.error_message)
// 恢复额度，后续助手 402 与 UI 启动用例应命中余额不足（4001）而非每日额度（4029）
await smokePost('/__smoke__/quota', { daily_render_seconds: 3600 })

// ================= 7.1 助手发送 402 =================
const session = await api(owner.token, 'POST', '/assistant/sessions/', { play_id: 1, title: 'billing 验收会话' })
const sessionId = session.body?.data?.id
record('7.1 创建助手会话', session.status === 201 && Number.isInteger(sessionId), JSON.stringify(session.body).slice(0, 100))
const send = await api(owner.token, 'POST', `/assistant/sessions/${sessionId}/messages/`, { text: '你好' })
record('7.1 助手余额不足 → HTTP 402 + code=4001 + reason=insufficient_points',
  send.status === 402 && send.body?.reason === 'insufficient_points' && send.body?.code === 4001,
  `status=${send.status} body=${JSON.stringify(send.body).slice(0, 160)}`)
record('7.1 402 顶层回显 needed/balance（前端直接展示差额）',
  Number.isInteger(send.body?.needed) && send.body?.needed > 0 && send.body?.balance === 0 &&
    send.body?.data === null,
  JSON.stringify({ needed: send.body?.needed, balance: send.body?.balance, data: send.body?.data }))
record('7.1 402 文案含具体差额（detail → msg）',
  /积分余额不足/.test(send.body?.msg ?? '') && /需 \d+ 分，余额 \d+ 分/.test(send.body?.msg ?? ''),
  send.body?.msg)
const sessionDetail = await api(owner.token, 'GET', `/assistant/sessions/${sessionId}/`)
record('7.1 402 时不落用户消息、running_task 为空',
  sessionDetail.body?.data?.messages?.length === 0 && sessionDetail.body?.data?.running_task_id == null,
  JSON.stringify({ messages: sessionDetail.body?.data?.messages?.length, running: sessionDetail.body?.data?.running_task_id }))
const st8 = await state()
const assistantTask = tasksOf(st8, 1).find((t) => t.task_type === 'ASSISTANT_TURN')
record('7.1 助手 402 同时把 TaskRecord 置 FAILED',
  assistantTask?.status === 'FAILED' && /钱包余额不足/.test(assistantTask?.error_message ?? ''),
  assistantTask?.error_message)

// ================= 7.3 source / price_points 未暴露 =================
const providers = await api(admin.token, 'GET', '/ai-providers/')
const agentConfigs = await api(admin.token, 'GET', '/agent-configs/')
const serialized = JSON.stringify({ providers: providers.body, agentConfigs: agentConfigs.body })
record('7.3 消费端点仍未暴露 source / price_points（标为未验证，不伪造）',
  !serialized.includes('price_points') && !serialized.includes('"source"'),
  'GET /ai-providers/ 与 /agent-configs/ 均无 source/price_points 字段')

// ================= 7.2 / 7.1 浏览器 UI（真实后端）=================
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
async function contextWith(user) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(({ user: u, access, refresh }) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: access, refreshToken: refresh, user: u }, version: 0,
    }))
  }, { user: user.user, access: user.token, refresh: user.refreshToken })
  return ctx
}
try {
  // 余额 0：钱包页 + 生成控制台 FAILED 任务提示 + 助手 402
  const ownerCtx = await contextWith(owner)
  const ownerPage = await ownerCtx.newPage()
  const errors = []
  ownerPage.on('pageerror', (e) => errors.push(e.message))

  await ownerPage.goto(`${FRONTEND}/settings?tab=wallet`, { waitUntil: 'domcontentloaded' })
  await ownerPage.getByText('可用余额', { exact: true }).waitFor({ timeout: 15_000 })
  await ownerPage.getByText('¥0.00', { exact: true }).first().waitFor()
  const walletText = await ownerPage.locator('body').innerText()
  record('7.1 UI 钱包展示真实余额/流水',
    walletText.includes('¥0.00') && walletText.includes('注册赠金') && walletText.includes('管理员调整') && walletText.includes('预扣冻结'))

  await ownerPage.goto(`${FRONTEND}/console/3`, { waitUntil: 'domcontentloaded' })
  const startBtn = ownerPage.getByRole('button', { name: '启动生成' })
  await startBtn.waitFor({ timeout: 15_000 })
  await startBtn.click()
  const billingToast = ownerPage.locator('.ant-message-notice').filter({ hasText: '积分不足' })
  await billingToast.waitFor({ timeout: 10_000 })
  const toastText = await billingToast.innerText()
  record('7.1 UI 启动生成 402 提示含差额/余额与钱包入口',
    /积分不足/.test(toastText) && /需要 \d+ 分/.test(toastText) &&
      /当前余额 0 分/.test(toastText) && /查看钱包/.test(toastText),
    toastText.replace(/\s+/g, ' ').slice(0, 160))
  const stAfterUiStart = await state()
  record('7.1 UI 启动失败后 Play 仍为 DRAFT（预检拒绝不迁移状态）',
    stAfterUiStart.plays.find((p) => p.id === 3)?.status === 'DRAFT',
    stAfterUiStart.plays.find((p) => p.id === 3)?.status)

  await ownerPage.goto(`${FRONTEND}/studio/1`, { waitUntil: 'domcontentloaded' })
  const composer = ownerPage.getByPlaceholder('描述想要的修改，如“第 3 集结尾反转再狠一点”')
  await composer.waitFor({ timeout: 15_000 })
  await composer.fill('余额不足时助手应拒绝')
  await ownerPage.getByRole('button', { name: '发送' }).click()
  await ownerPage.locator('.sp-chat__error').waitFor({ timeout: 15_000 })
  const chatError = await ownerPage.locator('.sp-chat__error').innerText()
  const typing = await ownerPage.locator('.sp-typing').count()
  record('7.1 UI 助手 402 提示含差额与钱包入口、不进入运行态',
    /积分不足/.test(chatError) && /需要 \d+ 分/.test(chatError) &&
      /当前余额 0 分/.test(chatError) && /查看钱包/.test(chatError) && typing === 0,
    `${chatError.slice(0, 140)} typing=${typing}`)
  record('7.1 真实后端页面无异常', errors.length === 0, errors.slice(0, 2).join(' | '))
  await ownerCtx.close()

  // 管理员 UI：真实列表 + adjust
  const adminCtx = await contextWith(admin)
  const adminPage = await adminCtx.newPage()
  const adminErrors = []
  adminPage.on('pageerror', (e) => adminErrors.push(e.message))
  await adminPage.goto(`${FRONTEND}/admin?tab=wallets`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByText(/钱包（3）/).waitFor({ timeout: 15_000 })
  const adminText = await adminPage.locator('body').innerText()
  record('7.2 UI 管理员钱包列表展示真实用户', adminText.includes('smoke_billing') && adminText.includes('smoke_viewer'))
  const row = adminPage.locator('tr', { hasText: 'smoke_billing' })
  await row.getByRole('button', { name: '调整余额' }).click()
  await adminPage.getByPlaceholder('例如：1000 或 -500').fill('1000')
  await adminPage.getByPlaceholder('例如：活动发放 / 退款补偿').fill('UI 验收补发')
  await adminPage.getByRole('button', { name: '确认调整' }).click()
  await adminPage.getByText('¥10.00', { exact: true }).first().waitFor({ timeout: 10_000 })
  record('7.2 UI adjust 成功并刷新余额', true)
  const st9 = await state()
  const uiAudit = st9.audit.filter((a) => a.action === 'wallet_adjust' && a.detail?.note === 'UI 验收补发')
  record('7.2 UI adjust 落审计与流水',
    uiAudit.length === 1 && Number(uiAudit[0].detail?.amount) === 1000 &&
      entriesOf(st9, OWNER_ID).some((e) => e.type === 'adjust' && e.amount === 1000 && e.note === 'UI 验收补发'),
    JSON.stringify(uiAudit[0]?.detail))
  record('7.2 管理员菜单含钱包管理', await (async () => {
    await adminPage.locator('nav.sp-rail button[aria-label="管理"]').click()
    await adminPage.waitForURL(/\/admin(\?|$)/, { timeout: 5000 })
    return (await adminPage.getByRole('tab', { name: '钱包管理' }).count()) === 1
  })())

  const ownerCtx2 = await contextWith(owner)
  const ownerPage2 = await ownerCtx2.newPage()
  await ownerPage2.goto(`${FRONTEND}/settings?tab=wallet`, { waitUntil: 'domcontentloaded' })
  await ownerPage2.getByText('¥10.00', { exact: true }).first().waitFor({ timeout: 10_000 })
  record('7.1 管理员发放后钱包页可见 ¥10.00（1,000 分）', await ownerPage2.getByText('1,000 分', { exact: false }).count() > 0)
  record('7.2 管理员页面无异常', adminErrors.length === 0, adminErrors.slice(0, 2).join(' | '))
  await ownerCtx2.close()
  await adminCtx.close()

  // 普通用户：管理员页门禁与菜单隐藏
  const viewerCtx = await contextWith(viewer)
  const viewerPage = await viewerCtx.newPage()
  await viewerPage.goto(`${FRONTEND}/admin?tab=wallets`, { waitUntil: 'domcontentloaded' })
  await viewerPage.getByText('仅平台管理员可访问').waitFor({ timeout: 10_000 })
  const viewerAdminNav = await viewerPage.locator('nav.sp-rail button[aria-label="管理"]').count()
  await viewerPage.locator('button[aria-label^="用户菜单"]').click()
  await viewerPage.locator('.ant-dropdown:visible').waitFor({ timeout: 4000 })
  const viewerMenu = await viewerPage.locator('.ant-dropdown:visible').getByText('钱包管理', { exact: true }).count()
  record('7.2 UI 普通用户管理员页无权限、菜单无钱包管理', viewerAdminNav === 0 && viewerMenu === 0, `nav=${viewerAdminNav} menu=${viewerMenu}`)
  await viewerCtx.close()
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