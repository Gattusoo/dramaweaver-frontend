/**
 * 实时事件通道 + 信任分级真实后端验收（tasks 5.3）：VITE_USE_MOCK=false + 隔离 Django（tests/smoke_realtime.py）。
 *
 * 覆盖：
 *   API：/assistant/realtime/config/ 判据；/assistant/trust/ 读数与分档；自动应用提案 payload.auto_applied。
 *   UI（真实 WS 经 Vite proxy）：运行中排队 3 条 + 第 4 条 409、停止按钮走 WS interrupt、
 *     取消后排队气泡清空；侧栏显示真实信任分；自动应用角标且 auto_applied 字段不裸露。
 *   UI 降级（seeder block_ws）：首连失败 → 长轮询收事件、停止走 HTTP cancel。
 *   UI 重连（seeder drop_ws）：已连断开 → 退避重连补 missed 事件、停止恢复走 WS interrupt。
 *   WS 协议（浏览器经 Vite 代理；拒绝连接直连 backend）：cursor 续订只补 missed 事件、不重复；
 *     interrupt_ack + cancelled/done 顺序与任务状态；非属主/坏 token/会话不存在被拒绝。
 *
 * 契约（后端 2026-12-18 对齐路径 A）：取消轮次的未消费排队指令仅保留 DB 审计
 *   （queued_on 非空），GET /sessions/{id}/ 历史与刷新后的消息流均不含排队文本；
 *   消息对象不暴露 queued_on 字段。
 *
 * 用法：node tests/realtime_backend_smoke.mjs <frontend-url> <backend-url>
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const FRONTEND = process.argv[2] ?? 'http://localhost:5198'
const BACKEND = process.argv[3] ?? 'http://127.0.0.1:8019'
const EDGE = EDGE_PATH
const WS_BASE = FRONTEND.replace(/^http/, 'ws')
const WS_BACKEND = BACKEND.replace(/^http/, 'ws')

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

async function control(payload) {
  const res = await fetch(`${BACKEND}/__smoke__/db`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const body = await res.json()
  if (!res.ok) throw new Error(`control 失败: ${JSON.stringify(body)}`)
  return body
}

const dataOf = (body) => body?.data ?? body
const state = async () => (await (await fetch(`${BACKEND}/__smoke__/db`)).json())

async function waitFor(fn, { timeout = 30_000, interval = 250, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = await fn()
    if (value) return value
    await new Promise((resolve) => setTimeout(resolve, interval))
  }
  throw new Error(`等待超时：${label}`)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function injectAuth(context, auth) {
  await context.addInitScript(({ token, refreshToken, user }) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token, refreshToken, user },
      version: 0,
    }))
  }, auth)
}

function wsUrlWith(base, sessionId, token, cursor) {
  const query = new URLSearchParams()
  if (token != null) query.set('token', token)
  if (cursor != null) query.set('cursor', cursor)
  return `${base}/api/assistant/sessions/${sessionId}/ws/?${query.toString()}`
}

function wsUrl(sessionId, token, cursor) {
  return wsUrlWith(WS_BASE, sessionId, token, cursor)
}

/** 在浏览器上下文内建立真实 WS（经 Vite proxy，与前端同路径）。 */
async function openPageWs(page, key, sessionId, token, cursor) {
  const url = wsUrl(sessionId, token, cursor)
  const result = await page.evaluate(({ url, key }) => new Promise((resolve) => {
    const ctx = { ws: null, messages: [], closed: null, opened: false }
    window[key] = ctx
    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    let ws
    try { ws = new WebSocket(url) } catch (e) { finish({ ok: false, error: String(e) }); return }
    ctx.ws = ws
    const timer = setTimeout(() => {
      try { ws.close() } catch { /* ignore */ }
      finish({ ok: false, error: 'timeout' })
    }, 10_000)
    ws.addEventListener('open', () => {
      ctx.opened = true
      clearTimeout(timer)
      finish({ ok: true })
    })
    ws.addEventListener('message', (event) => {
      try { ctx.messages.push(JSON.parse(String(event.data))) } catch { /* 忽略非 JSON */ }
    })
    ws.addEventListener('close', (event) => {
      ctx.closed = event.code
      if (!ctx.opened) {
        clearTimeout(timer)
        finish({ ok: false, code: event.code })
      }
    })
    ws.addEventListener('error', () => { /* close 统一处理 */ })
  }), { url, key })
  if (!result.ok) throw new Error(`WS 打开失败 ${key}: ${JSON.stringify(result)}`)
  return result
}

async function waitPageWs(page, key, matcher, label, timeout = 10_000) {
  return waitFor(async () => {
    const found = await page.evaluate(({ key, matcher }) => {
      const list = window[key]?.messages ?? []
      return list.find((m) =>
        (!matcher.type || m.type === matcher.type) &&
        (matcher.text === undefined || m.data?.text === matcher.text) &&
        (matcher.outcome === undefined || m.data?.outcome === matcher.outcome) &&
        (matcher.id === undefined || m.id === matcher.id),
      ) ?? null
    }, { key, matcher })
    return found
  }, { timeout, interval: 120, label })
}

async function pageWsSend(page, key, payload) {
  await page.evaluate(({ key, payload }) => {
    window[key].ws.send(JSON.stringify(payload))
  }, { key, payload })
}

function pageWsMessages(page, key) {
  return page.evaluate(({ key }) => window[key]?.messages ?? [], { key })
}

function closePageWs(page, key, timeout = 6000) {
  return Promise.race([
    page.evaluate(({ key }) => new Promise((resolve) => {
      const ctx = window[key]
      if (!ctx) return resolve(-1)
      if (ctx.ws.readyState === WebSocket.CLOSED) return resolve(ctx.closed ?? -1)
      const done = (code) => resolve(code)
      ctx.ws.addEventListener('close', (event) => done(event.code), { once: true })
      try { ctx.ws.close() } catch { done(-1) }
    }), { key }),
    sleep(timeout).then(() => -1),
  ])
}

function pageWsCloseCode(page, sessionId, token, timeout = 8000) {
  const url = wsUrlWith(WS_BACKEND, sessionId, token)
  return page.evaluate(({ url, timeout }) => new Promise((resolve) => {
    let ws
    try { ws = new WebSocket(url) } catch { return resolve(-2) }
    let done = false
    const finish = (code) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(code)
    }
    const timer = setTimeout(() => {
      try { ws.close() } catch { /* ignore */ }
      finish(-1)
    }, timeout)
    ws.addEventListener('close', (event) => finish(event.code))
    ws.addEventListener('error', () => { /* close 统一处理 */ })
  }), { url, timeout })
}

const st = await state()
const owner = await login(st.users.owner.username, st.password)
const other = await login(st.users.other.username, st.password)
const sessionId = st.ids.session
const playId = st.ids.play

record('seed', Boolean(sessionId && playId && st.proposal?.status === 'APPLIED' && st.trust?.trust_score > 0.9),
  `session=${sessionId} proposal=${st.proposal?.status} trust=${st.trust?.trust_score}`)

// ================= 1. 判据 / 信任 / 自动应用 =================
const config = await api(owner.token, 'GET', '/assistant/realtime/config/')
record('realtime-config-enabled-ws',
  config.status === 200 && dataOf(config.body)?.enabled === true && dataOf(config.body)?.mode === 'ws',
  JSON.stringify(dataOf(config.body)))

const trust = await api(owner.token, 'GET', '/assistant/trust/')
const trustData = dataOf(trust.body)
record('trust-readout-trusted',
  trust.status === 200 && trustData?.trust_score === 0.92 &&
    trustData?.auto_approve_threshold === 0.8 && trustData?.level === 'trusted',
  JSON.stringify(trustData))

// 无信任记录用户：按 TRUST_INITIAL_SCORE（本测试 0.9）返回，而不是视图注释/旧 API.md 的 0
const trustOther = await api(other.token, 'GET', '/assistant/trust/')
const trustOtherData = dataOf(trustOther.body)
record('trust-no-row-uses-initial-score',
  trustOther.status === 200 && trustOtherData?.trust_score === 0.9 &&
    trustOtherData?.auto_approve_threshold === 0.8 && trustOtherData?.level === 'trusted',
  JSON.stringify(trustOtherData))

const proposals = await api(owner.token, 'GET', `/assistant/proposals/?play=${playId}&session=${sessionId}`)
const proposalList = dataOf(proposals.body)?.results ?? dataOf(proposals.body) ?? []
const autoProposal = (Array.isArray(proposalList) ? proposalList : [])
  .find((p) => p.id === st.ids.proposal)
record('proposal-auto-applied-payload',
  proposals.status === 200 && autoProposal?.status === 'APPLIED' &&
    autoProposal?.payload?.auto_applied === true,
  JSON.stringify({ status: autoProposal?.status, auto: autoProposal?.payload?.auto_applied }))

const detail0 = await api(owner.token, 'GET', `/assistant/sessions/${sessionId}/`)
const detail0Data = dataOf(detail0.body)
record('session-detail-cursor',
  detail0.status === 200 && typeof detail0Data?.last_cursor === 'string' &&
    detail0Data?.proposals === undefined,
  `cursor=${detail0Data?.last_cursor} running=${detail0Data?.running_task_id}`)

// ================= 2. UI：真实 WS 建连、排队、停止、信任/角标 =================
await control({ action: 'start_fake_turn' })
const running0 = await state()
record('fake-turn-running', running0.session?.running_task_id != null,
  `task=${running0.session?.running_task_id}`)

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(context, owner)
  const page = await context.newPage()
  const wsFrames = []
  const wsSockets = []
  page.on('websocket', (ws) => {
    const entry = { url: ws.url(), frames: [] }
    wsSockets.push(entry)
    ws.on('framereceived', (event) => {
      let msg = null
      try { msg = JSON.parse(String(event.payload)) } catch { /* 忽略非 JSON */ }
      if (!msg) return
      entry.frames.push(msg)
      wsFrames.push(msg)
    })
  })
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.stack || e.message || String(e)))

  await page.goto(`${FRONTEND}/studio/${playId}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#sp-composer-input', { timeout: 20_000 })
  await page.locator('.sp-nav__trust').waitFor({ timeout: 15_000 })
  const trustText = (await page.locator('.sp-nav__trust').innerText()).replace(/\n/g, ' ')
  record('ui-trust-real-backend', trustText.includes('可信') && trustText.includes('92%'), trustText)

  await page.getByRole('tab', { name: /提案/ }).click()
  await page.getByText('已自动应用').first().waitFor({ timeout: 15_000 })
  const rawAutoField = await page.getByText('auto_applied', { exact: false }).count()
  record('ui-auto-applied-badge', rawAutoField === 0, `auto_applied 文本出现 ${rawAutoField} 次`)

  // 页面看到 running_task → 探测 config → 经 Vite proxy 建真实 WS
  const wsAccepted = await waitFor(async () => {
    const s = await state()
    return s.ws.accepted >= 1 ? s.ws : null
  }, { label: 'UI WS accepted', timeout: 15_000 })
  record('ui-ws-connected', wsAccepted.accepted >= 1, JSON.stringify(wsAccepted))
  await page.locator('button[aria-label="停止"]').waitFor({ timeout: 10_000 })
  await page.locator('button[aria-label="排队发送"]').waitFor({ timeout: 10_000 })

  const queuedTexts = ['补充一：结尾再快一点', '补充二：增加一个反转', '补充三：台词更短']
  for (const text of queuedTexts) {
    await page.fill('#sp-composer-input', text)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(500)
  }
  const chips = page.locator('.sp-studio__queued .ant-tag')
  await page.waitForFunction(
    () => document.querySelectorAll('.sp-studio__queued .ant-tag').length === 3,
    { timeout: 10_000 },
  )
  const chipText = await page.locator('.sp-studio__queued').innerText()
  record('ui-queue-three-dedup',
    chipText.includes('补充一') && chipText.includes('补充二') && chipText.includes('补充三'),
    chipText.replace(/\n/g, ' '))

  const queueFullApi = await api(owner.token, 'POST', `/assistant/sessions/${sessionId}/messages/`, {
    text: '补充四：API 直连校验',
  })
  record('queue-full-api-409',
    queueFullApi.status === 409 && dataOf(queueFullApi.body)?.reason === 'queue_full',
    `status=${queueFullApi.status} reason=${dataOf(queueFullApi.body)?.reason}`)

  await page.fill('#sp-composer-input', '补充四：超出队列上限')
  await page.keyboard.press('Enter')
  await page.getByText(/运行中指令队列已满/).first().waitFor({ timeout: 10_000 })
  record('ui-queue-full-409', (await chips.count()) === 3, `队列仍为 ${await chips.count()} 条`)

  const interruptsBefore = (await state()).ws.interrupts
  await page.locator('button[aria-label="停止"]').click()
  const wsInterrupted = await waitFor(async () => {
    const s = await state()
    return s.ws.interrupts > interruptsBefore ? s : null
  }, { label: 'UI WS interrupt', timeout: 10_000 })
  record('ui-stop-sends-ws-interrupt', wsInterrupted.ws.interrupts > interruptsBefore,
    JSON.stringify(wsInterrupted.ws))
  await page.waitForFunction(
    () => document.querySelectorAll('.sp-studio__queued .ant-tag').length === 0
      && !document.querySelector('button[aria-label="停止"], button[aria-label="停止中"]'),
    { timeout: 10_000 },
  )
  const frameTypes = wsFrames.map((m) => m.type)
  record('ui-ws-terminal-frames',
    frameTypes.includes('queued') && frameTypes.includes('cancelled') && frameTypes.includes('done'),
    JSON.stringify(frameTypes))
  const cancelIdx = frameTypes.indexOf('cancelled')
  const doneIdx = frameTypes.indexOf('done')
  record('ui-ws-terminal-order', cancelIdx >= 0 && doneIdx > cancelIdx,
    `cancelled=${cancelIdx} done=${doneIdx}`)
  const cancelledNotice = await page.getByText('已停止本轮').count()
  record('ui-cancelled-notice', cancelledNotice > 0, `命中 ${cancelledNotice} 处`)
  const afterStop = await state()
  record('ui-running-cleared',
    afterStop.session.running_task_id == null,
    JSON.stringify({ running: afterStop.session.running_task_id }))

  const cancelledTask = afterStop.tasks.find((t) => t.id === running0.session.running_task_id)
  record('ui-cancel-task-cancelled', cancelledTask?.status === 'CANCELLED',
    JSON.stringify(afterStop.tasks))

  const queueEvents = afterStop.events.filter((e) => e.type === 'queued' &&
    queuedTexts.includes(e.data?.text))
  const cancelledEvent = afterStop.events.find((e) => e.type === 'cancelled')
  const doneEvent = [...afterStop.events].reverse().find((e) => e.type === 'done')
  record('events-queued-cancelled-done',
    queueEvents.length === 3 && Boolean(cancelledEvent) && doneEvent?.data?.outcome === 'cancelled',
    JSON.stringify({ queued: queueEvents.length, done: doneEvent?.data }))

  // 后端路径 A：未消费 queued 指令仅留 DB 审计；retrieve 历史排除且不暴露 queued_on
  const detailAfterCancelRes = await api(owner.token, 'GET', `/assistant/sessions/${sessionId}/`)
  const detailAfterCancel = dataOf(detailAfterCancelRes.body)
  const historyMessages = detailAfterCancel?.messages ?? []
  const historyJson = JSON.stringify(historyMessages)
  const queuedInHistory = queuedTexts.filter((t) => historyJson.includes(t))
  const normalMessageInHistory = historyJson.includes('（真实后端运行中轮次）')
  record('cancelled-queued-excluded-from-history',
    detailAfterCancelRes.status === 200 && normalMessageInHistory && queuedInHistory.length === 0,
    JSON.stringify({ status: detailAfterCancelRes.status, count: historyMessages.length,
      queued: queuedInHistory, normal: normalMessageInHistory }))
  const queuedOnExposed = historyMessages.some((m) => Object.prototype.hasOwnProperty.call(m, 'queued_on'))
  record('history-messages-no-queued-on-key',
    historyMessages.length > 0 && !queuedOnExposed,
    `messages=${historyMessages.length} queued_on_exposed=${queuedOnExposed}`)
  const queuedDbRows = afterStop.messages.filter((m) =>
    queuedTexts.some((t) => JSON.stringify(m.content).includes(t)))
  record('cancelled-queued-db-audit-retained',
    queuedDbRows.length === 3 && queuedDbRows.every((m) => m.queued_on_id != null) &&
      afterStop.messages.some((m) => JSON.stringify(m.content).includes('（真实后端运行中轮次）') &&
        m.queued_on_id == null),
    JSON.stringify(queuedDbRows.map((m) => ({ id: m.id, queued_on_id: m.queued_on_id }))))

  await page.goto(`${FRONTEND}/studio/${playId}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#sp-composer-input', { timeout: 20_000 })
  await page.waitForFunction(
    (text) => document.body.innerText.includes(text), '（真实后端运行中轮次）', { timeout: 15_000 },
  )
  const queuedVisibleAfterReload = await page.evaluate(
    (texts) => texts.filter((t) => document.body.innerText.includes(t)), queuedTexts,
  )
  record('cancelled-queued-not-rendered-after-reload',
    queuedVisibleAfterReload.length === 0,
    `queued_visible=${JSON.stringify(queuedVisibleAfterReload)}`)

  // ================= 3. UI 降级：WS 首连失败 → 长轮询 =================
  const fallbackTurn = await control({ action: 'start_fake_turn' })
  await control({ action: 'block_ws', block: true })
  const fallbackBaseline = await state()
  const acceptedBeforeFallback = fallbackBaseline.ws.accepted
  const blockedBeforeFallback = fallbackBaseline.ws.blocked
  await page.goto(`${FRONTEND}/studio/${playId}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#sp-composer-input', { timeout: 20_000 })
  await page.locator('button[aria-label="停止"]').waitFor({ timeout: 15_000 })
  // 证明 hook 确实发起过 WS 首连并被拒，而不是跳过 connect 直接长轮询
  const fallbackAttempt = await waitFor(async () => {
    const s = await state()
    return s.ws.blocked > blockedBeforeFallback ? s : null
  }, { label: 'UI WS first connect blocked', timeout: 15_000 })
  record('ui-fallback-ws-attempt-blocked',
    fallbackAttempt.ws.blocked > blockedBeforeFallback,
    JSON.stringify({ blocked: fallbackAttempt.ws.blocked, baseline: blockedBeforeFallback }))
  const fallbackQueued = await api(owner.token, 'POST', `/assistant/sessions/${sessionId}/messages/`, {
    text: '降级轮询指令',
  })
  record('ui-fallback-queue-202',
    fallbackQueued.status === 202 && dataOf(fallbackQueued.body)?.queued === true,
    `status=${fallbackQueued.status}`)
  await page.locator('.sp-studio__queued .ant-tag', { hasText: '降级轮询指令' })
    .waitFor({ timeout: 15_000 })
  const fallbackState = await state()
  record('ui-fallback-polling-receives-events',
    fallbackState.ws.accepted === acceptedBeforeFallback &&
      fallbackState.events.some((e) => e.type === 'queued' && e.data?.text === '降级轮询指令'),
    JSON.stringify({ accepted: fallbackState.ws.accepted, baseline: acceptedBeforeFallback }))
  const interruptsBeforeFallback = fallbackState.ws.interrupts
  await page.locator('button[aria-label="停止"]').click()
  await page.waitForFunction(
    () => document.querySelectorAll('.sp-studio__queued .ant-tag').length === 0
      && !document.querySelector('button[aria-label="停止"], button[aria-label="停止中"]'),
    { timeout: 15_000 },
  )
  const fallbackAfterCancel = await state()
  const fallbackTask = fallbackAfterCancel.tasks.find((t) => t.id === fallbackTurn.task_id)
  record('ui-fallback-http-cancel',
    fallbackAfterCancel.ws.interrupts === interruptsBeforeFallback &&
      fallbackAfterCancel.session.running_task_id == null &&
      fallbackTask?.status === 'CANCELLED',
    JSON.stringify({ interrupts: fallbackAfterCancel.ws.interrupts, running: fallbackAfterCancel.session.running_task_id, task: fallbackTask?.status }))
  record('ui-fallback-cancelled-notice',
    (await page.getByText('已停止本轮').count()) > 0)
  await control({ action: 'block_ws', block: false })
  await control({ action: 'finish_fake_turn' })

  // ================= 4. UI 重连：已连 WS 被断开 → 退避重连补 missed =================
  const reconnectTurn = await control({ action: 'start_fake_turn' })
  await page.goto(`${FRONTEND}/studio/${playId}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#sp-composer-input', { timeout: 20_000 })
  await page.locator('button[aria-label="停止"]').waitFor({ timeout: 15_000 })
  await waitFor(async () => {
    const s = await state()
    return s.ws.accepted > acceptedBeforeFallback ? s : null
  }, { label: 'initial WS before drop', timeout: 15_000 })
  const acceptedBeforeDrop = (await state()).ws.accepted
  const socketCountBeforeDrop = wsSockets.length
  const preDropSocket = wsSockets[socketCountBeforeDrop - 1]
  const preDropCursor = preDropSocket ? new URL(preDropSocket.url).searchParams.get('cursor') : null
  const dropped = await control({ action: 'drop_ws' })
  record('ui-reconnect-drop', dropped.dropped >= 1, JSON.stringify(dropped))
  const reconnectQueued = await api(owner.token, 'POST', `/assistant/sessions/${sessionId}/messages/`, {
    text: '重连期间指令',
  })
  record('ui-reconnect-queue-202',
    reconnectQueued.status === 202 && dataOf(reconnectQueued.body)?.queued === true,
    `status=${reconnectQueued.status}`)
  // POST 返回即事件已创建；随后读取 accepted 仍等于断开前基线，证明事件发生在重连 accept 之前
  const preQueuedState = await state()
  record('ui-reconnect-queue-before-reconnect',
    preQueuedState.ws.accepted === acceptedBeforeDrop,
    JSON.stringify({ accepted: preQueuedState.ws.accepted, baseline: acceptedBeforeDrop }))
  const missedEvent = await waitFor(async () => {
    const s = await state()
    return s.events.find((e) => e.type === 'queued' && e.data?.text === '重连期间指令') || null
  }, { label: 'missed queued event', timeout: 10_000 })
  await waitFor(async () => {
    const s = await state()
    return s.ws.accepted > acceptedBeforeDrop ? s : null
  }, { label: 'UI WS reconnect', timeout: 15_000 })
  // 重连 socket 的 frames 里必须出现 missed 事件，且不带断开前 cursor 对应的事件（只补 missed）
  const reconnectSocket = await waitFor(() => {
    const socket = wsSockets.slice(socketCountBeforeDrop)
      .find((s) => s.frames.some((f) => f.id === missedEvent.id))
    return socket || null
  }, { label: 'reconnect socket with missed frame', timeout: 15_000 })
  const reconnectCursor = new URL(reconnectSocket.url).searchParams.get('cursor')
  record('ui-ws-reconnect-cursor',
    Boolean(preDropCursor) && reconnectCursor === preDropCursor,
    JSON.stringify({ reconnect: reconnectCursor, before: preDropCursor }))
  const reconnectIds = reconnectSocket.frames.map((f) => f.id).filter(Boolean)
  record('ui-ws-reconnect-replays-missed',
    reconnectIds.includes(missedEvent.id) && !reconnectIds.includes(preDropCursor),
    JSON.stringify({ missed: missedEvent.id, replay: reconnectIds, cursor: preDropCursor }))
  await page.locator('.sp-studio__queued .ant-tag', { hasText: '重连期间指令' })
    .waitFor({ timeout: 15_000 })
  const interruptsBeforeReconnectStop = (await state()).ws.interrupts
  await page.locator('button[aria-label="停止"]').click()
  await page.waitForFunction(
    () => document.querySelectorAll('.sp-studio__queued .ant-tag').length === 0
      && !document.querySelector('button[aria-label="停止"], button[aria-label="停止中"]'),
    { timeout: 15_000 },
  )
  const reconnectAfterCancel = await state()
  const reconnectTask = reconnectAfterCancel.tasks.find((t) => t.id === reconnectTurn.task_id)
  record('ui-reconnect-stop-via-ws',
    reconnectAfterCancel.ws.interrupts > interruptsBeforeReconnectStop &&
      reconnectAfterCancel.session.running_task_id == null &&
      reconnectTask?.status === 'CANCELLED',
    JSON.stringify({
      interrupts: reconnectAfterCancel.ws.interrupts,
      running: reconnectAfterCancel.session.running_task_id,
      task: reconnectTask?.status,
    }))
  await control({ action: 'finish_fake_turn' })

  // ================= 5. WS 协议：cursor 续订 / 重连补发 / interrupt =================
  const detail1 = dataOf((await api(owner.token, 'GET', `/assistant/sessions/${sessionId}/`)).body)
  await openPageWs(page, '__ws1', sessionId, owner.token, detail1?.last_cursor)
  record('ws-owner-connect', true, `cursor=${detail1?.last_cursor}`)

  const fake2 = await control({ action: 'start_fake_turn' })
  const q1 = await api(owner.token, 'POST', `/assistant/sessions/${sessionId}/messages/`, { text: '断线前指令' })
  record('ws-queue-while-connected', q1.status === 202 && dataOf(q1.body)?.queued === true,
    `status=${q1.status}`)
  const evt1 = await waitPageWs(page, '__ws1',
    { type: 'queued', text: '断线前指令' }, 'first queued event')
  record('ws-receives-queued-event',
    typeof evt1.id === 'string' && /^\d+-\d+$/.test(evt1.id),
    `id=${evt1.id}`)

  const closeCode = await closePageWs(page, '__ws1')
  record('ws-client-close', closeCode === 1000 || closeCode === 1005,
    `code=${closeCode}`)

  const q2 = await api(owner.token, 'POST', `/assistant/sessions/${sessionId}/messages/`, { text: '离线补发指令' })
  record('ws-queue-while-offline', q2.status === 202 && dataOf(q2.body)?.queued === true,
    `status=${q2.status}`)
  const offline = await waitFor(async () => {
    const s = await state()
    const event = s.events.find((e) => e.type === 'queued' && e.data?.text === '离线补发指令')
    return event || null
  }, { label: 'offline queued event' })

  await openPageWs(page, '__ws2', sessionId, owner.token, evt1.id)
  record('ws-reconnect-open', true, `cursor=${evt1.id}`)
  const replay = await waitPageWs(page, '__ws2',
    { type: 'queued', text: '离线补发指令' }, 'missed queued replay')
  const ws2Messages = await pageWsMessages(page, '__ws2')
  record('ws-resume-only-missed',
    replay.id === offline.id && !ws2Messages.some((m) => m.id === evt1.id),
    JSON.stringify({ replay: replay.id, missed: offline.id, ids: ws2Messages.map((m) => m.id) }))

  await pageWsSend(page, '__ws2', { type: 'interrupt' })
  const ack = await waitPageWs(page, '__ws2', { type: 'interrupt_ack' }, 'interrupt_ack')
  const cancelled = await waitPageWs(page, '__ws2', { type: 'cancelled' }, 'cancelled event')
  const done = await waitPageWs(page, '__ws2',
    { type: 'done', outcome: 'cancelled' }, 'done cancelled event')
  const ws2MessagesAfterInterrupt = await pageWsMessages(page, '__ws2')
  const ws2Types = ws2MessagesAfterInterrupt.map((m) => m.type)
  record('ws-interrupt-ack-and-terminal',
    ack.status === 'CANCELLED' && Boolean(cancelled.id) && Boolean(done.id),
    JSON.stringify({ ack: ack.status, cancelled: cancelled.id, done: done.id }))
  record('ws-interrupt-terminal-order',
    ws2Types.indexOf('cancelled') >= 0 && ws2Types.indexOf('done') > ws2Types.indexOf('cancelled'),
    JSON.stringify(ws2Types))
  const afterWsInterrupt = await waitFor(async () => {
    const s = await state()
    const task = s.tasks.find((t) => t.id === fake2.task_id)
    return task?.status === 'CANCELLED' && s.session.running_task_id == null ? s : null
  }, { label: 'task cancelled after WS interrupt', timeout: 5000 })
  record('ws-interrupt-task-cancelled', Boolean(afterWsInterrupt), JSON.stringify(afterWsInterrupt.tasks))
  await closePageWs(page, '__ws2')

  // 清理：若 interrupt 后仍有 PENDING（异常路径），确保后续断言环境干净
  await control({ action: 'finish_fake_turn' })

  // ================= 6. 降级判据：拒绝连接 =================
  // 服务端在 accept 前 close(4403/4404)，浏览器通常表现为握手失败 1006；
  // 前端只要求「未打开即回退长轮询」，不依赖具体关闭码。
  const rejected = (code) => code === 1006 || code === 4403 || code === 4404
  const otherCode = await pageWsCloseCode(page, sessionId, other.token)
  record('ws-non-owner-rejected', rejected(otherCode), `code=${otherCode}`)
  const badTokenCode = await pageWsCloseCode(page, sessionId, 'bad-token')
  record('ws-bad-token-rejected', rejected(badTokenCode), `code=${badTokenCode}`)
  const missingCode = await pageWsCloseCode(page, 999999, owner.token)
  record('ws-missing-session-rejected', rejected(missingCode), `code=${missingCode}`)

  record('no-page-errors', pageErrors.length === 0, pageErrors.join(' | '))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exitCode = failed.length ? 1 : 0
