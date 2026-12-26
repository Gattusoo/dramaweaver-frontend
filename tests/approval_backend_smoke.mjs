/**
 * 执行审批真实后端验收（change frontend-policy-approvals-consumption / 任务 4.2）：
 * VITE_USE_MOCK=false + 隔离 Django（ASSISTANT_APPROVAL_MODE=interactive，真实 PolicyEngine ask）。
 *
 * 覆盖：
 * 1. 批准：memory_save 触发真实审批 → 弹层（工具/风险/参数摘要/hash/倒计时）→ 批准 →
 *    真实 resume_run + 工具执行 → CONSUMED、记忆写入、重复批准 409 approval_consumed、历史只读。
 * 2. 拒绝：reason 回传模型（tool_result approval_rejected），UI 不显示失败，历史只读。
 * 3. 等待审批：running_task_id=null / waiting_task_id / session.pending_approval.can_decide=false
 *    quirk 但付款方仍可审批；等待中发消息 409 approval_pending；刷新重放；等待条取消展示
 *    cancelled_approvals=1；权限矩阵（viewer/admin 403 payer_mismatch、非成员 404）。
 * 4. 弹层取消本轮；expected_args_hash 不匹配保持 PENDING；权限撤销触发上下文失效 409 invalidated。
 * 5. 过期：倒计时归零触发惰性过期 → EXPIRED 只读 + 任务 FAILED；已 EXPIRED 再批 409 not_pending；
 *    等待中 409 后关闭弹层到期自动过期（等待条定时器触发刷新）、等待条隐藏、新轮次结束后不复现。
 * 5c. 审批已记录但恢复失败（200 + resume.ok=false）：批准/拒绝均用失败告警覆盖成功文案；任务 RECOVERY_REQUIRED。
 * 6. 过期后首次提交：409 approval_expired；任务 FAILED；刷新后无弹层/无等待条。
 * 7. 等待任务但无 PENDING 审批：409 无 approval_id + can_resume_reason；取消返回 cancelled_approvals=0。
 * 8. 审批列表过滤（status 大小写/非法值、session/run/play 数字与非数字）与 run approvals 形状。
 *
 * 用法：node tests/approval_backend_smoke.mjs [frontend-url] [backend-url]
 *   前置：tests/smoke_approvals.py 启动的隔离后端 + VITE_USE_MOCK=false 的 Vite（runner 自动起停）。
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5189'
const api = process.argv[3] ?? 'http://127.0.0.1:8021'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const composer = (page) => page.locator('#sp-composer-input')
const dialog = (page) => page.locator('.ant-modal:visible').filter({ hasText: '执行审批' })
const waitBar = (page) => page.locator('.sp-approval-wait')

async function db() {
  const res = await fetch(`${api}/__smoke__/db`)
  if (!res.ok) throw new Error(`smoke db ${res.status}`)
  return res.json()
}

async function control(path, payload = {}) {
  const res = await fetch(`${api}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const json = await res.json().catch(() => null)
  return { status: res.status, json }
}

async function apiLogin(username, password) {
  const res = await fetch(`${api}/api/auth/login/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  const body = await res.json().catch(() => null)
  const data = body?.data ?? body
  return { token: data?.access ?? null, refresh: data?.refresh ?? null, user: data?.user ?? null, raw: body }
}

async function beApi(token, method, path, payload) {
  const res = await fetch(`${api}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  })
  const json = await res.json().catch(() => null)
  return { status: res.status, json }
}

async function waitFor(fn, { timeout = 15000, interval = 250, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout
  let last
  while (Date.now() < deadline) {
    last = await fn()
    if (last) return last
    await sleep(interval)
  }
  throw new Error(`waitFor timeout: ${label}`)
}

async function approvalDialog(page) {
  await dialog(page).waitFor({ timeout: 15000 })
  await dialog(page).locator('.ant-modal-title').getByText('执行审批', { exact: true }).waitFor({ timeout: 5000 })
}

async function closeApproval(page) {
  await dialog(page).locator('.sp-approval-dialog__actions').getByRole('button', { name: /关\s*闭/ }).click()
  await dialog(page).waitFor({ state: 'hidden', timeout: 5000 })
}

async function sendApprovalPrompt(page, prompt) {
  await composer(page).fill(prompt)
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor({ timeout: 5000 })
  await composer(page).press('Enter')
  await page.waitForFunction(() => document.querySelector('#sp-composer-input')?.value === '', null, { timeout: 8000 })
  await approvalDialog(page)
}

async function newSession(page) {
  if ((await dialog(page).count()) > 0) await closeApproval(page)
  await page.getByRole('button', { name: '新会话' }).click()
  await page.getByText('想怎么改「真假千金：豪门风云」？').waitFor({ timeout: 8000 })
}

async function sessionIdOf(page) {
  await page.waitForFunction(() => Boolean(new URL(location.href).searchParams.get('session')), null, { timeout: 8000 })
  return Number(new URL(page.url()).searchParams.get('session'))
}

async function uiApi(page, action, payload = {}) {
  return page.evaluate(
    async ({ action, payload }) => {
      const { assistantApi } = await import('/src/api/assistant.ts')
      try {
        if (action === 'getSession') return { ok: true, data: await assistantApi.getSession(payload.id) }
        if (action === 'getApproval') return { ok: true, data: await assistantApi.getApproval(payload.id) }
        if (action === 'listApprovals') return { ok: true, data: await assistantApi.listApprovals(payload.params) }
        if (action === 'listRunApprovals') return { ok: true, data: await assistantApi.listRunApprovals(payload.runId, payload.status) }
        if (action === 'approve') return { ok: true, data: await assistantApi.approveApproval(payload.id, payload.body ?? {}) }
        if (action === 'reject') return { ok: true, data: await assistantApi.rejectApproval(payload.id, payload.body ?? {}) }
        if (action === 'sendMessage') return { ok: true, data: await assistantApi.sendMessage(payload.id, payload.text) }
        if (action === 'getMemory') return { ok: true, data: await assistantApi.getMemory(payload.playId) }
        if (action === 'rawList') {
          const { http } = await import('/src/api/client.ts')
          return { ok: true, data: await http.get('/assistant/approvals/', { params: payload.params }) }
        }
        throw new Error(`unknown action ${action}`)
      } catch (e) {
        const r = e?.response
        return { ok: false, status: r?.status, data: r?.data }
      }
    },
    { action, payload },
  )
}

async function rawList(page, params) {
  const res = await uiApi(page, 'rawList', { params })
  const data = res.data
  const results = Array.isArray(data) ? data : data?.results ?? data?.data ?? []
  return { ...res, results }
}

async function pendingOf(page, sid) {
  const res = await uiApi(page, 'listApprovals', { params: { session: sid } })
  if (!res.ok) throw new Error(`listApprovals failed: ${res.status}`)
  const list = res.data ?? []
  return list.filter((a) => a.status === 'PENDING')
}

async function openApprovalsTab(page) {
  await page.getByRole('tab', { name: /审批/ }).click()
  await page.locator('.sp-canvas .ant-tabs-content-active .sp-approval-inbox').waitFor({ timeout: 8000 })
}

async function backToContent(page) {
  await page.getByRole('tab', { name: '内容' }).click()
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  let state = await db()
  const seed = state
  const playId = state.play.id
  const owner = seed.users.owner
  const viewerUser = seed.users.viewer
  const strangerUser = seed.users.stranger
  const adminUser = seed.users.admin
  const PASSWORD = seed.password

  const ownerAuth = await apiLogin(owner.username, PASSWORD)
  const viewerAuth = await apiLogin(viewerUser.username, PASSWORD)
  const strangerAuth = await apiLogin(strangerUser.username, PASSWORD)
  const adminAuth = await apiLogin(adminUser.username, PASSWORD)
  if (!ownerAuth.token || !viewerAuth.token || !strangerAuth.token || !adminAuth.token) {
    throw new Error(`登录失败：${JSON.stringify({
      owner: ownerAuth.raw, viewer: viewerAuth.raw, stranger: strangerAuth.raw, admin: adminAuth.raw,
    })}`)
  }
  record('login-all-roles', true, `play=${playId} owner=${owner.id} viewer=${viewerUser.id} admin=${adminUser.id}`)

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript((auth) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: {
        token: auth.token,
        refreshToken: auth.refresh ?? undefined,
        user: auth.user ?? undefined,
      },
      version: 0,
    }))
  }, ownerAuth)
  const page = await ctx.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.stack || e.message}`))
  // 页面在途请求计数：真实后端无法像 mock 那样注入过期标记，时间敏感操作前等它归零（见 §6 过期提交）
  let requestInflight = 0
  page.on('request', () => { requestInflight += 1 })
  page.on('requestfinished', () => { requestInflight -= 1 })
  page.on('requestfailed', () => { requestInflight -= 1 })

  await page.goto(`${base}/studio/${playId}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '真假千金：豪门风云', exact: true }).waitFor({ timeout: 20000 })
  await composer(page).waitFor({ timeout: 15000 })

  // ================= 1. 批准：真实 memory_save 审批 → 恢复 → CONSUMED =================
  const APPROVE_PROMPT = '请保存记忆：女主当众反击设定'
  await sendApprovalPrompt(page, APPROVE_PROMPT)
  const approveSession = await sessionIdOf(page)
  const dlgText = await dialog(page).innerText()
  record(
    'dialog-auto-open-and-fields',
    dlgText.includes('更新长期记忆') && dlgText.includes('memory_save') &&
      dlgText.includes('高风险') && dlgText.includes('写入数据') && dlgText.includes('执行前确认') &&
      dlgText.includes('单次授权') && dlgText.includes('该工具执行前需要你的确认') &&
      dlgText.includes('参数摘要') && dlgText.includes('参数哈希') &&
      /剩余 \d{2}:\d{2}/.test(dlgText) && dlgText.includes(APPROVE_PROMPT),
    dlgText.replace(/\s+/g, ' ').slice(0, 180),
  )
  await waitBar(page).waitFor({ timeout: 10000 })
  const barText = await waitBar(page).innerText()
  record(
    'waiting-bar-visible',
    barText.includes('当前轮次等待审批：更新长期记忆') && barText.includes('审批 #') && barText.includes('轮次 #') &&
      barText.includes('有效期至') && barText.includes('处理审批') && barText.includes('取消本轮') &&
      (await page.getByRole('button', { name: '停止' }).count()) === 0,
    barText.replace(/\s+/g, ' ').slice(0, 150),
  )
  // 等待审批期间（running=false）未执行的工具步骤不算失败，摘要显示「等待审批」
  const pendingPlanSummary = await page.locator('.sp-chat .sp-plan__count').first().innerText()
  record(
    'pending-step-shows-awaiting-not-failure',
    pendingPlanSummary.includes('等待审批') && !pendingPlanSummary.includes('失败'),
    pendingPlanSummary.replace(/\s+/g, ' '),
  )

  let pendingList = await pendingOf(page, approveSession)
  const approveApproval = pendingList[0]
  const approveId = approveApproval.id
  const approveRun = approveApproval.run
  const approveHash = approveApproval.args_hash
  const approveTaskId = (await db()).sessions.find((s) => s.id === approveSession)?.waiting_task_id
  record(
    'approval-contract-fields',
    pendingList.length === 1 && approveApproval.status === 'PENDING' &&
      approveApproval.payer === owner.id && approveApproval.requested_by === owner.id &&
      approveApproval.tool_name === 'memory_save' && approveApproval.tool_use_id.startsWith('toolu_smoke_mem_') &&
      approveApproval.stage === 'execution' && approveApproval.scope === 'once' &&
      approveApproval.risk === 'high' && approveApproval.effect === 'write' &&
      approveApproval.reason === 'execution_approval_required' &&
      /^[0-9a-f]{64}$/.test(approveHash) && String(approveApproval.policy_fingerprint ?? '').length > 0 &&
      String(approveApproval.args_summary?.content ?? '').includes(APPROVE_PROMPT) &&
      approveApproval.session === approveSession && approveApproval.play === playId &&
      approveApproval.can_decide === true,
    `id=${approveId} run=${approveRun} hash=${approveHash.slice(0, 12)}…`,
  )

  const detailWait = await uiApi(page, 'getSession', { id: approveSession })
  const meta = detailWait.data
  record(
    'session-waiting-metadata',
    meta.running_task_id === null && typeof meta.waiting_task_id === 'number' &&
      meta.pending_approval?.id === approveId && meta.pending_approval?.can_decide === false,
    `running_task_id=${meta.running_task_id} waiting_task_id=${meta.waiting_task_id} can_decide=${meta.pending_approval?.can_decide}`,
  )
  const gotApproval = await uiApi(page, 'getApproval', { id: approveId })
  record(
    'approval-detail-can-decide-accurate',
    gotApproval.ok && gotApproval.data.can_decide === true && gotApproval.data.id === approveId,
    'GET /approvals/{id}/ can_decide=true（付款方）',
  )
  const runApprovals = await uiApi(page, 'listRunApprovals', { runId: approveRun })
  record(
    'run-approvals-shape',
    runApprovals.ok && runApprovals.data.run_id === approveRun &&
      Array.isArray(runApprovals.data.approvals) && runApprovals.data.approvals.length === 1 &&
      runApprovals.data.approvals[0].id === approveId && runApprovals.data.approvals[0].can_decide === true,
    `run_id=${runApprovals.data?.run_id} count=${runApprovals.data?.approvals?.length}`,
  )
  state = await db()
  const approveRunRow = state.runs.find((r) => r.id === approveRun)
  const requiredEv = approveRunRow?.events.find((e) => e.type === 'approval_required')
  record(
    'journal-approval-required-event',
    Boolean(requiredEv) && requiredEv.payload.approval_id === approveId &&
      requiredEv.payload.tool === 'memory_save' && requiredEv.payload.tool_use_id === approveApproval.tool_use_id &&
      requiredEv.payload.reason === 'execution_approval_required',
    JSON.stringify(requiredEv?.payload ?? null).slice(0, 140),
  )
  record('payer-can-decide-fallback', !(await dialog(page).getByRole('button', { name: /批\s*准/ }).isDisabled()))

  await dialog(page).getByLabel('审批意见').fill('同意写入记忆')
  await dialog(page).getByRole('button', { name: /批\s*准/ }).click()
  await dialog(page).waitFor({ state: 'hidden', timeout: 15000 })
  await page.locator('.sp-chat').getByText('已完成「更新长期记忆」。', { exact: true }).waitFor({ timeout: 20000 })
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10000 })

  state = await db()
  const approveRecord = state.approvals.find((a) => a.id === approveId)
  record(
    'approve-consumed-with-reason',
    approveRecord.status === 'CONSUMED' && approveRecord.decision_reason === '同意写入记忆' &&
      approveRecord.decided_by === owner.id && Boolean(approveRecord.consumed_at),
    `status=${approveRecord.status} reason=${approveRecord.decision_reason}`,
  )
  const memoryRes = await uiApi(page, 'getMemory', { playId })
  record(
    'approve-writes-memory',
    memoryRes.ok && String(memoryRes.data?.content ?? '').includes(APPROVE_PROMPT),
    String(memoryRes.data?.content ?? '').slice(0, 90),
  )
  record(
    'model-saw-saved-result',
    (state.model_state.saved_contents ?? []).some((c) => String(c).includes(APPROVE_PROMPT)),
    `model_calls=${state.model_state.calls}`,
  )
  const approveTaskRow = state.tasks.find((t) => t.id === approveTaskId)
  const approveRunAfter = state.runs.find((r) => r.id === approveRun)
  const evTypes = (approveRunAfter?.events ?? []).map((e) => e.type)
  const decidedEv = approveRunAfter?.events.find((e) => e.type === 'approval_decided')
  const consumedEv = approveRunAfter?.events.find((e) => e.type === 'approval_consumed')
  record(
    'approve-resume-task-and-journal',
    approveTaskRow?.status === 'SUCCESS' && approveTaskRow?.outcome === 'done' &&
      decidedEv?.payload.decision === 'approved' && Boolean(consumedEv) &&
      evTypes.includes('tool_result') && evTypes.includes('run_finished'),
    `task=${approveTaskRow?.status}/${approveTaskRow?.outcome} events=${evTypes.join(',')}`,
  )
  const afterConsume = await uiApi(page, 'approve', {
    id: approveId,
    body: { expected_args_hash: approveHash, reason: '重复批准' },
  })
  record(
    'duplicate-approve-consumed-409',
    !afterConsume.ok && afterConsume.status === 409 && afterConsume.data?.reason === 'approval_consumed',
    `HTTP ${afterConsume.status} reason=${afterConsume.data?.reason}`,
  )

  await openApprovalsTab(page)
  await page.locator('.sp-approval-item[data-status="CONSUMED"]').waitFor({ state: 'attached', timeout: 10000 })
  const tabText = await page.locator('.sp-canvas .ant-tabs-content-active').innerText()
  const historyOpen = await page.locator('.sp-approval-inbox__history').evaluate((el) => el.hasAttribute('open'))
  record(
    'inbox-history-collapsed',
    tabText.includes('当前没有待审批的操作。') && tabText.includes('历史审批 · 1') && !historyOpen,
    tabText.replace(/\s+/g, ' ').slice(0, 150),
  )
  await page.locator('.sp-approval-inbox__history summary').click()
  const historyText = await page.locator('.sp-canvas .ant-tabs-content-active').innerText()
  record(
    'inbox-history-expanded',
    historyText.includes('已执行，不可操作') && historyText.includes('已执行'),
    historyText.replace(/\s+/g, ' ').slice(0, 150),
  )
  await page.locator('.sp-approval-item[data-status="CONSUMED"]').getByRole('button', { name: /查\s*看/ }).click()
  await approvalDialog(page)
  record(
    'history-readonly-dialog',
    (await dialog(page).innerText()).includes('已批准并执行') &&
      (await dialog(page).getByRole('button', { name: /批\s*准/ }).isDisabled()) &&
      (await dialog(page).getByRole('button', { name: /拒\s*绝/ }).isDisabled()) &&
      (await dialog(page).getByLabel('审批意见').isDisabled()) &&
      (await dialog(page).getByRole('button', { name: /取消本轮/ }).count()) === 0,
  )
  await closeApproval(page)
  await backToContent(page)

  // ================= 2. 拒绝：reason 回传模型，UI 不显示失败 =================
  await newSession(page)
  await sendApprovalPrompt(page, '请直接写入记忆：拒绝测试')
  const rejectSession = await sessionIdOf(page)
  const rejectPending = await pendingOf(page, rejectSession)
  const rejectApproval = rejectPending[0]
  const rejectId = rejectApproval.id
  const rejectRun = rejectApproval.run
  await dialog(page).getByLabel('审批意见').fill('这条不需要写入')
  await dialog(page).getByRole('button', { name: /拒\s*绝/ }).click()
  await dialog(page).waitFor({ state: 'hidden', timeout: 15000 })
  await page.locator('.sp-chat').getByText('已收到拒绝，未执行该操作。', { exact: true }).waitFor({ timeout: 20000 })
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10000 })

  state = await db()
  const rejectRecord = state.approvals.find((a) => a.id === rejectId)
  record(
    'reject-state-reason',
    rejectRecord.status === 'REJECTED' && rejectRecord.decision_reason === '这条不需要写入' &&
      rejectRecord.decided_by === owner.id && rejectRecord.consumed_at === null,
    `status=${rejectRecord.status} reason=${rejectRecord.decision_reason}`,
  )
  record(
    'reject-reason-forwarded-to-model',
    state.model_state.reject_reason_seen === '这条不需要写入' &&
      (state.model_state.rejected_contents ?? []).some((r) => r.error === 'approval_rejected' && r.reason === '这条不需要写入'),
    `model saw reason=${state.model_state.reject_reason_seen}`,
  )
  const rejectToolMsg = state.messages
    .filter((m) => m.session === rejectSession && m.role === 'tool')
    .at(-1)
  const rejectResultText = JSON.stringify(rejectToolMsg?.content ?? '')
  record(
    'reject-tool-result-is-error',
    rejectResultText.includes('approval_rejected') && rejectResultText.includes('这条不需要写入') &&
      rejectResultText.includes('"is_error":true'),
    rejectResultText.slice(0, 130),
  )
  record(
    'reject-memory-unchanged',
    !String((await uiApi(page, 'getMemory', { playId })).data?.content ?? '').includes('拒绝测试'),
  )
  const rejectRunRow = state.runs.find((r) => r.id === rejectRun)
  const rejectToolEv = rejectRunRow?.events.find((e) => e.type === 'tool_result')
  record(
    'reject-journal-and-task',
    rejectRunRow?.events.some((e) => e.type === 'approval_decided' && e.payload.decision === 'rejected') &&
      rejectToolEv?.payload?.is_error === true &&
      (state.tasks.find((t) => t.session_id === rejectSession)?.status === 'SUCCESS'),
    JSON.stringify(rejectToolEv?.payload ?? null).slice(0, 100),
  )
  const rejectChat = await page.locator('.sp-chat').innerText()
  const planSummary = page.locator('.sp-chat .sp-plan__summary')
  if ((await planSummary.count()) > 0) await planSummary.first().click()
  const rejectChatExpanded = await page.locator('.sp-chat').innerText()
  record(
    'reject-no-failure-ui',
    (await page.locator('.sp-chat__error').count()) === 0 && !rejectChat.includes('失败') &&
      !rejectChatExpanded.includes('失败') && rejectChatExpanded.includes('已拒绝') &&
      (await page.locator('.sp-plan__step--rejected').count()) >= 1 &&
      (await waitBar(page).count()) === 0,
    rejectChatExpanded.replace(/\s+/g, ' ').slice(-160),
  )
  const rejectAgain = await uiApi(page, 'reject', { id: rejectId, body: { reason: '再拒绝' } })
  record(
    'duplicate-reject-not-pending-409',
    !rejectAgain.ok && rejectAgain.status === 409 && rejectAgain.data?.reason === 'approval_not_pending',
    `HTTP ${rejectAgain.status} reason=${rejectAgain.data?.reason}`,
  )
  await openApprovalsTab(page)
  await page.locator('.sp-approval-inbox__history summary').click()
  await page.locator('.sp-approval-item[data-status="REJECTED"]').getByRole('button', { name: /查\s*看/ }).click()
  await approvalDialog(page)
  const rejectedDlg = await dialog(page).innerText()
  record(
    'reject-readonly-dialog',
    rejectedDlg.includes('已拒绝') && !rejectedDlg.includes('失败') &&
      (await dialog(page).getByRole('button', { name: /批\s*准/ }).isDisabled()) &&
      (await dialog(page).getByRole('button', { name: /拒\s*绝/ }).isDisabled()),
  )
  await closeApproval(page)
  await backToContent(page)

  // ================= 3. 等待审批：409 / 权限矩阵 / 刷新重放 / 等待条取消 =================
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：等待审批测试')
  const waitSession = await sessionIdOf(page)
  const waitPending = await pendingOf(page, waitSession)
  const waitApproval = waitPending[0]
  const waitId = waitApproval.id
  const waitRun = waitApproval.run
  const waitExpires = waitApproval.expires_at
  await closeApproval(page)
  record(
    'dialog-close-keeps-waiting-bar',
    (await waitBar(page).isVisible()) && (await page.getByRole('button', { name: '停止' }).count()) === 0,
  )
  await waitBar(page).getByRole('button', { name: '处理审批' }).click()
  await approvalDialog(page)
  record('waiting-bar-reopen-dialog', !(await dialog(page).getByRole('button', { name: /批\s*准/ }).isDisabled()))
  await closeApproval(page)

  const msgsBefore = (await uiApi(page, 'getSession', { id: waitSession })).data.messages.length
  const tasksBefore = (await db()).tasks.length
  await composer(page).fill('等待期间发的消息')
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor({ timeout: 5000 })
  await composer(page).press('Enter')
  await page.getByText('本轮正在等待审批，请先批准或拒绝').first().waitFor({ timeout: 8000 })
  const keptInput = await composer(page).inputValue()
  const msgsAfter = (await uiApi(page, 'getSession', { id: waitSession })).data.messages.length
  const tasksAfter = (await db()).tasks.length
  const stillPending = (await pendingOf(page, waitSession))[0]
  record(
    'ui-send-while-waiting-409',
    keptInput === '等待期间发的消息' && msgsAfter === msgsBefore && tasksAfter === tasksBefore &&
      stillPending?.id === waitId && (await page.locator('.sp-chat__error').count()) === 0 &&
      (await waitBar(page).innerText()).includes(`审批 #${waitId}`),
    `输入保留，消息数 ${msgsBefore}→${msgsAfter}，任务数 ${tasksBefore}→${tasksAfter}`,
  )
  await composer(page).fill('')
  const apiSend = await uiApi(page, 'sendMessage', { id: waitSession, text: '直接调用发送' })
  // 注意：409 的 expires_at 来自 Python .isoformat()（+00:00），而 serializer 输出 DRF ISO_8601（...Z），
  // 两者表示同一时刻但字符串不同——按时间戳比较，客户端用 dayjs/new Date 解析均可识别。
  const sameExpiry = new Date(apiSend.data?.expires_at ?? 0).getTime() === new Date(waitExpires).getTime() &&
    Number.isFinite(new Date(waitExpires).getTime())
  record(
    'api-approval-pending-409-fields',
    !apiSend.ok && apiSend.status === 409 && apiSend.data?.reason === 'approval_pending' &&
      apiSend.data?.approval_id === waitId && typeof apiSend.data?.task_record_id === 'number' &&
      apiSend.data?.tool_name === 'memory_save' && sameExpiry,
    `HTTP ${apiSend.status} reason=${apiSend.data?.reason} tool=${apiSend.data?.tool_name} approval_id=${apiSend.data?.approval_id}/${waitId} expires=${apiSend.data?.expires_at} vs ${waitExpires}`,
  )
  record('send-while-waiting-no-auto-approve', (await pendingOf(page, waitSession))[0]?.id === waitId)

  // 权限矩阵（真实令牌）：viewer 成员可查看但不可审批；admin 可读但非付款方 403；非成员 404
  const viewerDetail = await beApi(viewerAuth.token, 'GET', `/assistant/approvals/${waitId}/`)
  const viewerList = await beApi(viewerAuth.token, 'GET', `/assistant/approvals/?session=${waitSession}`)
  const viewerApprove = await beApi(viewerAuth.token, 'POST', `/assistant/approvals/${waitId}/approve/`, {})
  const viewerReject = await beApi(viewerAuth.token, 'POST', `/assistant/approvals/${waitId}/reject/`, {})
  record(
    'viewer-readonly-and-403-payer-mismatch',
    viewerDetail.status === 200 && viewerDetail.json?.data?.can_decide === false &&
      viewerList.status === 200 && viewerList.json?.total === 1 &&
      viewerList.json?.data?.[0]?.can_decide === false &&
      viewerApprove.status === 403 && viewerApprove.json?.reason === 'approval_payer_mismatch' &&
      viewerReject.status === 403 && viewerReject.json?.reason === 'approval_payer_mismatch',
    `detail=${viewerDetail.status} can_decide=${viewerDetail.json?.data?.can_decide} approve=${viewerApprove.status}/${viewerApprove.json?.reason}`,
  )
  const adminDetail = await beApi(adminAuth.token, 'GET', `/assistant/approvals/${waitId}/`)
  const adminList = await beApi(adminAuth.token, 'GET', `/assistant/approvals/?session=${waitSession}`)
  const adminApprove = await beApi(adminAuth.token, 'POST', `/assistant/approvals/${waitId}/approve/`, {})
  record(
    'admin-can-read-not-decide',
    adminDetail.status === 200 && adminDetail.json?.data?.can_decide === false &&
      adminList.status === 200 && adminList.json?.total === 1 &&
      adminApprove.status === 403 && adminApprove.json?.reason === 'approval_payer_mismatch',
    `detail=${adminDetail.status} list=${adminList.json?.total} approve=${adminApprove.status}/${adminApprove.json?.reason}`,
  )
  const strangerDetail = await beApi(strangerAuth.token, 'GET', `/assistant/approvals/${waitId}/`)
  const strangerList = await beApi(strangerAuth.token, 'GET', `/assistant/approvals/?play=${playId}`)
  const strangerApprove = await beApi(strangerAuth.token, 'POST', `/assistant/approvals/${waitId}/approve/`, {})
  const strangerReject = await beApi(strangerAuth.token, 'POST', `/assistant/approvals/${waitId}/reject/`, {})
  record(
    'stranger-404-and-invisible',
    strangerDetail.status === 404 && strangerList.status === 200 &&
      strangerList.json?.total === 0 && strangerApprove.status === 404 && strangerReject.status === 404,
    `detail=${strangerDetail.status} list_total=${strangerList.json?.total} approve=${strangerApprove.status}`,
  )
  record('non-payer-attempts-keep-pending', (await pendingOf(page, waitSession))[0]?.id === waitId)

  // 刷新重放：页面 reload 后从会话/审批列表重建弹层与等待条
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '真假千金：豪门风云', exact: true }).waitFor({ timeout: 20000 })
  await composer(page).waitFor({ timeout: 15000 })
  await approvalDialog(page)
  await waitBar(page).waitFor({ timeout: 10000 })
  record(
    'replay-reopens-dialog-from-pending',
    (await waitBar(page).innerText()).includes(`审批 #${waitId}`) &&
      (await pendingOf(page, waitSession)).length === 1 &&
      (await pendingOf(page, waitSession))[0].expires_at === waitExpires,
    'reload 后自动重建弹层+等待条，审批不重复、有效期不变',
  )
  await closeApproval(page)
  await waitBar(page).getByRole('button', { name: /取消本轮/ }).click()
  await page.getByText('已取消本轮，作废 1 条待审批').first().waitFor({ timeout: 10000 })
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10000 })
  state = await db()
  const cancelledByBar = state.approvals.find((a) => a.id === waitId)
  const cancelledTask = state.tasks.find((t) => t.session_id === waitSession)
  const waitRunRow = state.runs.find((r) => r.id === waitRun)
  record(
    'cancel-waiting-via-bar',
    cancelledByBar.status === 'CANCELLED' && cancelledByBar.decision_reason === '轮次已取消' &&
      cancelledTask.status === 'CANCELLED' &&
      waitRunRow?.events.some((e) => e.type === 'run_cancelled') &&
      (await page.getByRole('button', { name: '停止' }).count()) === 0,
    `status=${cancelledByBar.status} task=${cancelledTask.status} reason=${cancelledByBar.decision_reason}`,
  )
  await openApprovalsTab(page)
  await page.locator('.sp-approval-inbox__history summary').click()
  const cancelledItem = page.locator('.sp-approval-item[data-status="CANCELLED"]').first()
  record(
    'cancelled-item-non-actionable',
    (await cancelledItem.innerText()).includes('已作废，不可操作') &&
      (await cancelledItem.getByRole('button', { name: /查\s*看/ }).count()) === 1 &&
      (await cancelledItem.getByRole('button', { name: /^审\s*批$/ }).count()) === 0,
  )
  await cancelledItem.getByRole('button', { name: /查\s*看/ }).click()
  await approvalDialog(page)
  record(
    'cancelled-readonly-dialog',
    (await dialog(page).innerText()).includes('审批已作废') &&
      (await dialog(page).getByRole('button', { name: /批\s*准/ }).isDisabled()) &&
      (await dialog(page).getByRole('button', { name: /取消本轮/ }).count()) === 0,
  )
  await closeApproval(page)
  await backToContent(page)
  const approveCancelled = await uiApi(page, 'approve', { id: waitId, body: { expected_args_hash: waitApproval.args_hash } })
  record(
    'approve-cancelled-not-pending-409',
    !approveCancelled.ok && approveCancelled.status === 409 && approveCancelled.data?.reason === 'approval_not_pending',
    `HTTP ${approveCancelled.status} reason=${approveCancelled.data?.reason}`,
  )

  // ================= 4. 弹层取消本轮 / hash 不匹配 / 权限撤销上下文失效 =================
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：弹层取消测试')
  const dialogCancelSession = await sessionIdOf(page)
  const dialogCancelId = (await pendingOf(page, dialogCancelSession))[0].id
  await dialog(page).getByRole('button', { name: /取消本轮/ }).click()
  await dialog(page).waitFor({ state: 'hidden', timeout: 10000 })
  await page.getByText('已取消本轮，作废 1 条待审批').first().waitFor({ timeout: 10000 })
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10000 })
  record(
    'cancel-waiting-via-dialog',
    (await db()).approvals.find((a) => a.id === dialogCancelId)?.status === 'CANCELLED',
    '弹层「取消本轮」展示 cancelled_approvals 并关闭弹层/等待条',
  )

  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：参数校验测试')
  const hashSession = await sessionIdOf(page)
  const hashApproval = (await pendingOf(page, hashSession))[0]
  const badHash = await uiApi(page, 'approve', {
    id: hashApproval.id,
    body: { expected_args_hash: '0'.repeat(64), reason: '错误 hash' },
  })
  record(
    'hash-mismatch-keeps-pending',
    !badHash.ok && badHash.status === 409 && badHash.data?.reason === 'approval_invalidated' &&
      (await pendingOf(page, hashSession))[0]?.id === hashApproval.id,
    `HTTP ${badHash.status} reason=${badHash.data?.reason}，状态保持 PENDING`,
  )
  await dialog(page).getByLabel('审批意见').fill('真实 hash 批准')
  await dialog(page).getByRole('button', { name: /批\s*准/ }).click()
  await dialog(page).waitFor({ state: 'hidden', timeout: 15000 })
  await page.locator('.sp-chat').getByText('已完成「更新长期记忆」。', { exact: true }).waitFor({ timeout: 20000 })
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10000 })
  record(
    'approve-after-hash-reject-recovers',
    (await db()).approvals.find((a) => a.id === hashApproval.id)?.status === 'CONSUMED',
  )

  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：权限撤销测试')
  const revokedSession = await sessionIdOf(page)
  const revokedApproval = (await pendingOf(page, revokedSession))[0]
  const revokeRole = await control('/__smoke__/member', { username: owner.username, role: 'viewer' })
  record('role-downgrade-fixture', revokeRole.status === 200 && (await db()).owner_role === 'viewer', JSON.stringify(revokeRole.json))
  await dialog(page).getByRole('button', { name: /批\s*准/ }).click()
  await dialog(page).locator('.ant-alert-error').waitFor({ timeout: 10000 })
  const revokeErr = await dialog(page).locator('.ant-alert-error').innerText()
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10000 })
  await waitFor(async () => {
    const row = (await db()).approvals.find((a) => a.id === revokedApproval.id)
    return row?.status === 'CANCELLED'
  }, { label: 'approval cancelled after invalidation' })
  // reloadApprovals 把 CANCELLED 合并进弹层数据后才出现「审批已作废」只读态
  await dialog(page).getByText('审批已作废', { exact: true }).waitFor({ timeout: 10000 })
  const revokeDialogText = await dialog(page).innerText()
  state = await db()
  const revokedRow = state.approvals.find((a) => a.id === revokedApproval.id)
  const revokedTask = state.tasks.find((t) => t.session_id === revokedSession)
  record(
    'context-invalidated-409-cancelled',
    revokeErr.includes('审批参数或上下文已变化，请重新发起') &&
      revokeDialogText.includes('审批已作废') &&
      (await dialog(page).getByRole('button', { name: /批\s*准/ }).isDisabled()) &&
      revokedRow.status === 'CANCELLED' &&
      String(revokedRow.decision_reason).includes('approval_permission_revoked') &&
      revokedTask.status === 'FAILED' &&
      String(revokedTask.error_message).includes('approval_permission_revoked'),
    `err「${revokeErr.replace(/\s+/g, ' ').slice(0, 60)}」 approval=${revokedRow.status} reason=${revokedRow.decision_reason} task=${revokedTask.status}`,
  )
  const restoreRole = await control('/__smoke__/member', { username: owner.username, role: 'owner' })
  record('owner-role-restored', restoreRole.status === 200 && (await db()).owner_role === 'owner')
  await closeApproval(page)

  // ================= 5. 过期（惰性）：倒计时归零 → EXPIRED 只读 =================
  // 不直接改 DB：把后续新建审批 TTL 缩到 6s，让前端按真实 expires_at 倒计时归零触发
  // onRefresh → listRunApprovals → 后端 expire_stale（真实惰性过期路径）。
  await newSession(page)
  const ttlCtl = await control('/__smoke__/set-approval-ttl', { seconds: 6 })
  record('short-ttl-fixture-applied', ttlCtl.status === 200 && ttlCtl.json?.seconds === 6)
  await sendApprovalPrompt(page, '请保存记忆：过期惰性测试')
  const expSession = await sessionIdOf(page)
  const expApproval = (await pendingOf(page, expSession))[0]
  const expId = expApproval.id
  const expRun = expApproval.run
  const expTaskId = (await db()).sessions.find((s) => s.id === expSession)?.waiting_task_id
  const expStartText = await dialog(page).innerText()
  record(
    'short-ttl-countdown-visible',
    /剩余 00:0\d/.test(expStartText) && !(await dialog(page).getByRole('button', { name: /批\s*准/ }).isDisabled()),
    (expStartText.match(/剩余 \d{2}:\d{2}/) ?? [''])[0],
  )
  await dialog(page).getByText('该审批只读，不能再批准或拒绝', { exact: false }).waitFor({ timeout: 20000 })
  await page.getByText('审批已过期，本轮已结束，未执行该操作').first().waitFor({ timeout: 10000 })
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10000 })
  const expDlgText = await dialog(page).innerText()
  const ttlReset = await control('/__smoke__/set-approval-ttl', { seconds: null })
  record('ttl-restored', ttlReset.status === 200 && ttlReset.json?.seconds === null)
  state = await db()
  const expRow = state.approvals.find((a) => a.id === expId)
  const expTask = state.tasks.find((t) => t.id === expTaskId)
  const expRunRow = state.runs.find((r) => r.id === expRun)
  record(
    'lazy-expire-readonly-and-task-failed',
    expDlgText.includes('审批已过期') &&
      (await dialog(page).getByRole('button', { name: /批\s*准/ }).isDisabled()) &&
      (await dialog(page).getByRole('button', { name: /拒\s*绝/ }).isDisabled()) &&
      (await dialog(page).getByLabel('审批意见').isDisabled()) &&
      (await dialog(page).getByRole('button', { name: /取消本轮/ }).count()) === 0 &&
      expRow.status === 'EXPIRED' && expRow.decision_reason === '审批已过期' &&
      expTask.status === 'FAILED' && expTask.error_message === '审批已过期，任务未执行' &&
      expRunRow?.events.some((e) => e.type === 'approval_decided' && e.payload.decision === 'expired') &&
      expRunRow?.events.some((e) => e.type === 'run_failed'),
    `approval=${expRow.status} task=${expTask.status}/${expTask.error_message}`,
  )
  const expSessionMeta = (await uiApi(page, 'getSession', { id: expSession })).data
  record(
    'expired-session-metadata-cleared',
    expSessionMeta.pending_approval === null && expSessionMeta.waiting_task_id === null &&
      expSessionMeta.running_task_id === null,
    `pending=${expSessionMeta.pending_approval} waiting=${expSessionMeta.waiting_task_id}`,
  )
  await closeApproval(page)
  const approveExpired = await uiApi(page, 'approve', { id: expId, body: { expected_args_hash: expApproval.args_hash } })
  record(
    'approve-expired-not-pending-409',
    !approveExpired.ok && approveExpired.status === 409 && approveExpired.data?.reason === 'approval_not_pending',
    `HTTP ${approveExpired.status} reason=${approveExpired.data?.reason}`,
  )
  await openApprovalsTab(page)
  await page.locator('.sp-approval-inbox__history summary').click()
  const expiredItem = page.locator('.sp-approval-item[data-status="EXPIRED"]').first()
  const expiredItemText = await expiredItem.innerText()
  await expiredItem.getByRole('button', { name: /查\s*看/ }).click()
  await approvalDialog(page)
  const expiredHistoryDlg = await dialog(page).innerText()
  record(
    'expired-history-readonly',
    expiredItemText.includes('已过期，不可操作') && expiredHistoryDlg.includes('审批已过期') &&
      (await dialog(page).getByRole('button', { name: /批\s*准/ }).isDisabled()),
  )
  await closeApproval(page)
  await backToContent(page)

  // ============ 5b. 等待中 409 后关闭弹层自动过期：等待条自动隐藏、无残留取消入口；新轮次结束后不复现 ============
  await newSession(page)
  const ttlCtl2 = await control('/__smoke__/set-approval-ttl', { seconds: 6 })
  record('short-ttl-fixture-applied-2', ttlCtl2.status === 200 && ttlCtl2.json?.seconds === 6)
  await sendApprovalPrompt(page, '请保存记忆：409 过期自动刷新测试')
  const staleSession = await sessionIdOf(page)
  const staleApproval = (await pendingOf(page, staleSession))[0]
  await closeApproval(page)
  await composer(page).fill('等待中发的消息（触发409）')
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor({ timeout: 5000 })
  await composer(page).press('Enter')
  await page.getByText('本轮正在等待审批，请先批准或拒绝').first().waitFor({ timeout: 8000 })
  await waitBar(page).waitFor({ timeout: 8000 })
  const staleBarText = await waitBar(page).innerText()
  record(
    'wait-409-sets-waiting-bar',
    staleBarText.includes(`审批 #${staleApproval.id}`) && staleBarText.includes('取消本轮'),
    staleBarText.replace(/\s+/g, ' ').slice(0, 120),
  )
  // 弹层已关闭且不点任何审批入口：等待条定时器到期 → refreshApprovals → listRunApprovals 触发后端 expire_stale
  await waitBar(page).waitFor({ state: 'hidden', timeout: 25000 })
  await page.getByText('审批已过期，本轮已结束，未执行该操作').first().waitFor({ timeout: 8000 })
  await waitFor(async () => (await db()).approvals.find((a) => a.id === staleApproval.id)?.status === 'EXPIRED', {
    label: 'stale approval expired',
  })
  state = await db()
  const staleRow = state.approvals.find((a) => a.id === staleApproval.id)
  const staleTask = state.tasks.find((t) => t.session_id === staleSession)
  record(
    'wait-409-expiry-auto-hides-bar',
    staleRow.status === 'EXPIRED' && staleRow.decision_reason === '审批已过期' &&
      staleTask.status === 'FAILED' &&
      (await waitBar(page).count()) === 0 && (await dialog(page).count()) === 0 &&
      (await page.getByRole('button', { name: /取消本轮/ }).count()) === 0,
    `status=${staleRow.status} task=${staleTask.status}，关闭弹层未操作即自动过期`,
  )
  const ttlReset2 = await control('/__smoke__/set-approval-ttl', { seconds: null })
  record('ttl-restored-2', ttlReset2.status === 200 && ttlReset2.json?.seconds === null)
  // 后续新轮次正常发起并完成；结束后旧 409 的等待信息不得让等待条复现
  await composer(page).fill('过期后继续聊')
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor({ timeout: 5000 })
  await composer(page).press('Enter')
  await waitFor(async () => {
    const row = (await db()).tasks.find((t) => t.session_id === staleSession && t.id !== staleTask.id)
    return row?.status === 'SUCCESS' && row?.outcome === 'done'
  }, { label: 'post-expiry turn finishes' })
  await page.locator('.sp-chat').getByText('好的，已记录。', { exact: true }).last().waitFor({ timeout: 15000 })
  await page.waitForTimeout(700)
  record(
    'wait-409-next-turn-bar-not-reappear',
    (await waitBar(page).count()) === 0 && (await page.getByRole('button', { name: '停止' }).count()) === 0,
    '新轮次完成（running=false）后等待条不复现',
  )

  // ============ 5c. 审批已记录但恢复失败（200 + resume.ok=false）：失败告警覆盖成功文案 ============
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：批准恢复失败测试')
  const rfApproveSession = await sessionIdOf(page)
  const rfApprove = (await pendingOf(page, rfApproveSession))[0]
  const rfCtl = await control('/__smoke__/clear-run-spec', { approval_id: rfApprove.id })
  record('clear-run-spec-fixture', rfCtl.status === 200 && rfCtl.json?.ok === true, JSON.stringify(rfCtl.json))
  await dialog(page).getByRole('button', { name: /批\s*准/ }).click()
  await dialog(page).locator('.ant-alert-error').waitFor({ timeout: 15000 })
  const rfApproveErr = await dialog(page).locator('.ant-alert-error').innerText()
  const rfApproveWarn = await dialog(page).locator('.ant-alert-warning').innerText()
  const rfApproveDlg = await dialog(page).innerText()
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10000 })
  state = await db()
  const rfApproveRow = state.approvals.find((a) => a.id === rfApprove.id)
  const rfApproveTask = state.tasks.find((t) => t.session_id === rfApproveSession)
  const rfApproveRun = state.runs.find((r) => r.id === rfApprove.run)
  record(
    'resume-failed-approve-warning-copy',
    rfApproveErr.includes('审批已记录；缺少运行契约，本轮未恢复。') &&
      rfApproveWarn.includes('已批准，但未能恢复执行') &&
      !rfApproveDlg.includes('助手正在恢复执行') &&
      rfApproveRow.status === 'APPROVED' &&
      rfApproveTask.status === 'RECOVERY_REQUIRED' &&
      rfApproveRun?.events.some((e) => e.type === 'recovery_required' && e.payload?.reason === 'missing_run_spec') &&
      (await page.getByRole('button', { name: /取消本轮/ }).count()) === 0,
    `error「${rfApproveErr.trim()}」 status=${rfApproveRow.status} task=${rfApproveTask.status}`,
  )
  await closeApproval(page)

  // 关闭弹层后从「审批」页签历史重开：会话内记住 resume 失败原因，仍显示失败告警而非成功文案
  await openApprovalsTab(page)
  await page
    .locator(`.sp-approval-item[data-approval-id="${rfApprove.id}"]`)
    .waitFor({ state: 'attached', timeout: 10000 })
  const rfHistoryOpen = await page.locator('.sp-approval-inbox__history').evaluate((el) => el.hasAttribute('open'))
  if (!rfHistoryOpen) await page.locator('.sp-approval-inbox__history summary').click()
  await page
    .locator(`.sp-approval-item[data-approval-id="${rfApprove.id}"]`)
    .getByRole('button', { name: /查\s*看/ })
    .click()
  await approvalDialog(page)
  const rfReopenWarn = await dialog(page).locator('.ant-alert-warning').innerText()
  const rfReopenDlg = await dialog(page).innerText()
  record(
    'resume-failed-approve-reopen-history-warning',
    rfReopenWarn.includes('已批准，但未能恢复执行') &&
      !rfReopenDlg.includes('助手正在恢复执行') &&
      rfReopenDlg.includes('缺少运行契约，本轮未恢复'),
    `warning「${rfReopenWarn.replace(/\s+/g, ' ').slice(0, 90)}」`,
  )
  await closeApproval(page)
  await backToContent(page)

  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：拒绝恢复失败测试')
  const rfRejectSession = await sessionIdOf(page)
  const rfReject = (await pendingOf(page, rfRejectSession))[0]
  const rfCtl2 = await control('/__smoke__/clear-run-spec', { approval_id: rfReject.id })
  record('clear-run-spec-fixture-2', rfCtl2.status === 200)
  await dialog(page).getByLabel('审批意见').fill('拒绝并触发恢复失败')
  await dialog(page).getByRole('button', { name: /拒\s*绝/ }).click()
  await dialog(page).locator('.ant-alert-error').waitFor({ timeout: 15000 })
  const rfRejectErr = await dialog(page).locator('.ant-alert-error').innerText()
  const rfRejectWarn = await dialog(page).locator('.ant-alert-warning').innerText()
  const rfRejectDlg = await dialog(page).innerText()
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10000 })
  state = await db()
  const rfRejectRow = state.approvals.find((a) => a.id === rfReject.id)
  const rfRejectTask = state.tasks.find((t) => t.session_id === rfRejectSession)
  record(
    'resume-failed-reject-warning-copy',
    rfRejectErr.includes('审批已记录；缺少运行契约，本轮未恢复。') &&
      rfRejectWarn.includes('已拒绝，但未能恢复执行') &&
      !rfRejectDlg.includes('助手已收到拒绝结果并继续处理') &&
      rfRejectRow.status === 'REJECTED' && rfRejectRow.decision_reason === '拒绝并触发恢复失败' &&
      rfRejectTask.status === 'RECOVERY_REQUIRED',
    `error「${rfRejectErr.trim()}」 status=${rfRejectRow.status} task=${rfRejectTask.status}`,
  )
  await closeApproval(page)

  // ================= 6. 过期后首次提交：409 approval_expired =================
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：过期提交测试')
  const exp2Session = await sessionIdOf(page)
  const exp2Approval = (await pendingOf(page, exp2Session))[0]
  const exp2Id = exp2Approval.id
  await closeApproval(page)
  // 与 mock 过期提交同源竞态：/__smoke__/expire 只改 DB expires_at，若页面等待态收尾刷新
  // （finalizeTurn → reloadApprovals → run approvals / getSession）在其后、approve 前到达，
  // 后端 expire_stale 会先把审批翻成 EXPIRED，approve 返回 approval_not_pending。
  // 真实后端无法注入 mock 的过期标记，改为先切到「新会话」清空该会话视图（停止轮询/等待定时刷新），
  // 再等页面在途请求归零后回拨，避免迟到的 GET 抢跑。
  await newSession(page)
  await waitFor(() => requestInflight === 0, { timeout: 5000, interval: 100, label: 'page requests idle before expire' })
  const exp2Ctl = await control('/__smoke__/expire', { approval_id: exp2Id })
  const submitExpired = await uiApi(page, 'approve', {
    id: exp2Id,
    body: { expected_args_hash: exp2Approval.args_hash, reason: '过期后批准' },
  })
  record('expire2-fixture-applied', exp2Ctl.status === 200)
  record(
    'approve-after-expiry-409-expired',
    !submitExpired.ok && submitExpired.status === 409 && submitExpired.data?.reason === 'approval_expired',
    `HTTP ${submitExpired.status} reason=${submitExpired.data?.reason}`,
  )
  state = await db()
  const exp2Row = state.approvals.find((a) => a.id === exp2Id)
  const exp2Task = state.tasks.find((t) => t.session_id === exp2Session)
  record(
    'first-submit-after-expiry-state',
    exp2Row.status === 'EXPIRED' && exp2Row.decision_reason === '审批已过期' &&
      exp2Task.status === 'FAILED' && exp2Task.error_message === '审批已过期，任务未执行',
    `approval=${exp2Row.status} task=${exp2Task.status}`,
  )
  const secondAfterExpired = await uiApi(page, 'approve', { id: exp2Id, body: {} })
  record(
    'second-submit-after-expiry-not-pending',
    !secondAfterExpired.ok && secondAfterExpired.status === 409 && secondAfterExpired.data?.reason === 'approval_not_pending',
    `HTTP ${secondAfterExpired.status} reason=${secondAfterExpired.data?.reason}`,
  )
  // 前面已切到「新会话」清空 URL session 参数：显式带 ?session= 重新打开被过期会话，验证刷新重放
  await page.goto(`${base}/studio/${playId}?session=${exp2Session}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '真假千金：豪门风云', exact: true }).waitFor({ timeout: 20000 })
  await composer(page).waitFor({ timeout: 15000 })
  await page.waitForTimeout(700)
  record(
    'replay-after-expiry-no-dialog-or-waitbar',
    (await dialog(page).count()) === 0 && (await waitBar(page).count()) === 0,
  )
  await openApprovalsTab(page)
  await page.locator('.sp-approval-inbox__history summary').click()
  record(
    'replay-after-expiry-history-shows-expired',
    (await page.locator('.sp-approval-item[data-status="EXPIRED"]').count()) === 1,
  )
  await backToContent(page)

  // ================= 7. 等待任务但无 PENDING 审批：409 无 approval_id =================
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：无可用审批决定测试')
  const orphanSession = await sessionIdOf(page)
  const orphanApproval = (await pendingOf(page, orphanSession))[0]
  await closeApproval(page)
  const orphanCtl = await control('/__smoke__/cancel-approval', { approval_id: orphanApproval.id })
  record('orphan-fixture-applied', orphanCtl.status === 200)
  const orphanSend = await uiApi(page, 'sendMessage', { id: orphanSession, text: '直接调用发送（无待审批）' })
  record(
    'approval-pending-without-pending-approval-409',
    !orphanSend.ok && orphanSend.status === 409 && orphanSend.data?.reason === 'approval_pending' &&
      orphanSend.data?.approval_id === undefined &&
      typeof orphanSend.data?.task_record_id === 'number' && typeof orphanSend.data?.run_id === 'number' &&
      orphanSend.data?.can_resume === false && orphanSend.data?.can_resume_reason === 'approval_cancelled' &&
      String(orphanSend.data?.detail ?? '').includes('当前轮次等待审批但没有可用的审批决定'),
    `HTTP ${orphanSend.status} reason=${orphanSend.data?.reason} can_resume=${orphanSend.data?.can_resume}/${orphanSend.data?.can_resume_reason}`,
  )
  await composer(page).fill('等待但审批缺失时发消息')
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor({ timeout: 5000 })
  await composer(page).press('Enter')
  await page.getByText('本轮正在等待审批，请先批准或拒绝').first().waitFor({ timeout: 8000 })
  await waitBar(page).waitFor({ timeout: 8000 })
  const orphanBarText = await waitBar(page).innerText()
  record(
    'orphan-waitbar-shows-backend-detail',
    orphanBarText.includes('当前轮次等待审批但没有可用的审批决定') &&
      orphanBarText.includes('取消本轮') &&
      (await waitBar(page).getByRole('button', { name: '处理审批' }).count()) === 0 &&
      (await composer(page).inputValue()) === '等待但审批缺失时发消息',
    orphanBarText.replace(/\s+/g, ' ').slice(0, 150),
  )
  await composer(page).fill('')
  await waitBar(page).getByRole('button', { name: /取消本轮/ }).click()
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10000 })
  await waitFor(async () => (await db()).tasks.find((t) => t.session_id === orphanSession)?.status === 'CANCELLED', {
    label: 'orphan task cancelled',
  })
  state = await db()
  const orphanTask = state.tasks.find((t) => t.session_id === orphanSession)
  const orphanRow = state.approvals.find((a) => a.id === orphanApproval.id)
  record(
    'cancel-waiting-without-pending-approval',
    orphanTask.status === 'CANCELLED' && orphanRow.status === 'CANCELLED' &&
      (await page.locator('.sp-chat').getByText('已取消本轮', { exact: true }).count()) === 1,
    `task=${orphanTask.status} approval=${orphanRow.status}（cancelled_approvals=0）`,
  )
  const cancelAgain = await uiApi(page, 'sendMessage', { id: orphanSession, text: '取消后再发' })
  record(
    'after-cancel-send-creates-new-turn',
    cancelAgain.ok && cancelAgain.data?.task_record_id > 0,
    `new task=${cancelAgain.data?.task_record_id}`,
  )
  // 该轮由页面 API 直接发起（不走 composer 的订阅流程），完成后只校验后端终态与消息落库
  const postCancelTaskId = cancelAgain.data?.task_record_id
  await waitFor(async () => {
    const t = (await db()).tasks.find((x) => x.id === postCancelTaskId)
    return t?.status === 'SUCCESS' && t?.outcome === 'done'
  }, { label: 'post-cancel turn finishes' })
  const postCancelDetail = await uiApi(page, 'getSession', { id: orphanSession })
  const postCancelText = (postCancelDetail.data?.messages ?? [])
    .filter((m) => String(m.role).toLowerCase() === 'assistant')
    .map((m) => JSON.stringify(m.content))
    .join(' ')
  record(
    'post-cancel-turn-completes',
    postCancelText.includes('好的，已记录。'),
    `task=${postCancelTaskId} SUCCESS`,
  )

  // ================= 8. 列表过滤与 run approvals 形状（真实后端） =================
  state = await db()
  const allApprovals = await rawList(page, { play: playId })
  const consumedLower = await rawList(page, { status: 'consumed' })
  const bogusStatus = await rawList(page, { status: 'bogus' })
  const pendingLower = await rawList(page, { status: 'pending' })
  const sessionFiltered = await rawList(page, { session: waitSession })
  const badSession = await rawList(page, { session: 'abc' })
  const runFiltered = await rawList(page, { run: approveRun })
  const frontendList = await uiApi(page, 'listApprovals', { params: { session: waitSession } })
  record(
    'list-approvals-filters',
    allApprovals.ok && allApprovals.results.length === state.approvals.length &&
      consumedLower.ok && consumedLower.results.length >= 1 &&
      consumedLower.results.every((a) => a.status === 'CONSUMED') &&
      bogusStatus.ok && bogusStatus.results.length === 0 &&
      pendingLower.ok && pendingLower.results.length === 0 &&
      sessionFiltered.ok && sessionFiltered.results.length === 1 &&
      sessionFiltered.results[0].id === waitId &&
      badSession.ok && badSession.results.length === 0 &&
      runFiltered.ok && runFiltered.results.length === 1 && runFiltered.results[0].id === approveId &&
      frontendList.ok && Array.isArray(frontendList.data) && frontendList.data.length === 1,
    `all=${allApprovals.results.length} consumed=${consumedLower.results.length} bogus=${bogusStatus.results.length} session=${sessionFiltered.results.length} run=${runFiltered.results.length}`,
  )
  const runApprovalsFinal = await uiApi(page, 'listRunApprovals', { runId: approveRun })
  const runApprovalsBogus = await uiApi(page, 'listRunApprovals', { runId: approveRun, status: 'bogus' })
  record(
    'run-approvals-ascending-and-status-filter',
    runApprovalsFinal.ok && runApprovalsFinal.data.run_id === approveRun &&
      runApprovalsFinal.data.approvals.length === 1 &&
      runApprovalsFinal.data.approvals[0].id === approveId &&
      runApprovalsFinal.data.approvals[0].status === 'CONSUMED' &&
      runApprovalsBogus.ok && runApprovalsBogus.data.approvals.length === 0,
    `count=${runApprovalsFinal.data?.approvals?.length} bogus=${runApprovalsBogus.data?.approvals?.length}`,
  )
  const nonMemberGet = await uiApi(page, 'getApproval', { id: 999999 })
  record('missing-approval-404', !nonMemberGet.ok && nonMemberGet.status === 404, `HTTP ${nonMemberGet.status}`)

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
