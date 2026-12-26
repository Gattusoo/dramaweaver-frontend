/**
 * 执行审批前端消费冒烟（mock 模式，无需后端，change frontend-policy-approvals-consumption）。
 *
 * 覆盖：
 * 1. 批准：200 弹层自动打开（工具/风险/参数摘要/hash/有效期倒计时/审批意见）→ 批准 → 恢复执行 →
 *    CONSUMED（无 SSE 的消费结果由 done 后收尾刷新拉取）；记忆写入成功；历史只读弹层禁用。
 * 2. 拒绝：reason 回传模型（tool_result is_error approval_rejected）；不出现失败提示；历史只读。
 * 3. 等待审批：running_task_id=null / waiting_task_id 存在 / session.pending_approval.can_decide 恒 false
 *    （后端序列化器缺 context 的 quirk）但付款方 UI 仍可审批；关闭弹层后等待条可重新打开；
 *    等待中发消息 409 approval_pending（不创建新轮次、保留输入、不自动批准）；SPA 刷新重放；
 *    等待条取消本轮展示 cancelled_approvals 并转 CANCELLED。
 * 4. 弹层取消本轮入口；409 稳定文案（policy_changed / invalidated / expired / consumed / not_pending）；
 *    expected_args_hash 不匹配保持 PENDING；权限撤销/预算耗尽触发上下文校验失败作废；
 *    审批已记录但 resume.ok=false（批准/拒绝）用失败告警覆盖成功文案，关闭后历史重开仍为失败告警；
 *    resume.ok=false 且 reason='running' 不算失败告警。
 * 5. 过期：倒计时归零触发惰性过期，只读且不能再批准/拒绝；再次提交返回 approval_expired；
 *    等待中 409 后关闭弹层到期自动过期，等待条自动隐藏、不残留在旧轮次，后续新轮次结束不复现。
 * 6. 非付款方只读（成员 viewer）+ 付款方校验 403 approval_payer_mismatch；非成员 404。
 * 7. 重复 approval_required 幂等（不重复弹层/不重复条目）；列表过滤（status 大小写 / 非法值空 / session）。
 *
 * 用法：node tests/approval_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行（由 scripts/smoke_mock.mjs 启动）。
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5199'
const EDGE = EDGE_PATH
const PLAY_ID = 6
const ADMIN = { id: 1, username: 'admin', email: 'a@b.c', is_platform_admin: true }
const VIEWER = { id: 8, username: 'viewer8', email: 'v8@example.com', is_platform_admin: false }

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const composer = (page) => page.locator('#sp-composer-input')
const dialog = (page) => page.locator('.ant-modal:visible').filter({ hasText: '执行审批' })
const waitBar = (page) => page.locator('.sp-approval-wait')

async function spa(page, path) {
  await page.evaluate((p) => {
    history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await page.waitForTimeout(500)
}

async function approvalDialog(page) {
  await dialog(page).waitFor({ timeout: 10_000 })
  await dialog(page).locator('.ant-modal-title').getByText('执行审批', { exact: true }).waitFor({ timeout: 5_000 })
}

async function closeApproval(page) {
  await dialog(page).locator('.sp-approval-dialog__actions').getByRole('button', { name: /关\s*闭/ }).click()
  await dialog(page).waitFor({ state: 'hidden', timeout: 5_000 })
}

async function sendApprovalPrompt(page, prompt) {
  await composer(page).fill(prompt)
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor({ timeout: 5_000 })
  await composer(page).press('Enter')
  await page.waitForFunction(() => document.querySelector('#sp-composer-input')?.value === '', null, { timeout: 5_000 })
  await approvalDialog(page)
}

async function newSession(page) {
  if ((await dialog(page).count()) > 0) await closeApproval(page)
  await page.getByRole('button', { name: '新会话' }).click()
  await page.getByText('想怎么改「真假千金：豪门风云」？').waitFor({ timeout: 5_000 })
}

async function listMock(page) {
  return page.evaluate(() => window.__spApprovalMock.list())
}

async function currentApproval(page, id) {
  const all = await listMock(page)
  return all.find((a) => a.id === id) ?? null
}

async function apiCall(page, action, payload = {}) {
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

async function switchUser(page, user) {
  await page.evaluate(async (u) => {
    const raw = JSON.parse(localStorage.getItem('shortplay-auth'))
    raw.state.user = u
    localStorage.setItem('shortplay-auth', JSON.stringify(raw))
    const { useAuthStore } = await import('/src/stores/authStore.ts')
    useAuthStore.setState({ user: u })
  }, user)
  await page.waitForTimeout(200)
}

async function openApprovalsTab(page) {
  await page.getByRole('tab', { name: /审批/ }).click()
  await page.locator('.sp-canvas .ant-tabs-content-active .sp-approval-inbox').waitFor({ timeout: 5_000 })
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript((u) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', refreshToken: 'mock-refresh', user: u },
      version: 0,
    }))
    localStorage.setItem('sp-mock-turn-step-ms', '150')
  }, ADMIN)
  const page = await ctx.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.stack || e.message}`))

  await page.goto(`${base}/studio/${PLAY_ID}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '真假千金：豪门风云', exact: true }).waitFor({ timeout: 15_000 })
  await composer(page).waitFor({ timeout: 10_000 })

  // 初始空态：审批页签存在且无记录
  await openApprovalsTab(page)
  await page.getByText('本会话还没有执行审批记录', { exact: false }).waitFor({ timeout: 5_000 })
  record('inbox-empty-state', (await page.getByText('本会话还没有执行审批记录', { exact: false }).count()) === 1)
  await page.getByRole('tab', { name: '内容' }).click()

  // ================= 1. 批准：弹层 → 恢复 → CONSUMED → 记忆写入 =================
  const APPROVE_PROMPT = '请保存记忆：女主当众反击设定'
  await sendApprovalPrompt(page, APPROVE_PROMPT)
  const dlgText = await dialog(page).innerText()
  record('dialog-auto-open', true, 'approval_required 到达后自动弹出审批层')
  record(
    'dialog-risk-args-hash-countdown',
    dlgText.includes('更新长期记忆') && dlgText.includes('memory_save') &&
      dlgText.includes('高风险') && dlgText.includes('写入数据') && dlgText.includes('执行前确认') &&
      dlgText.includes('单次授权') && dlgText.includes('该工具执行前需要你的确认') &&
      dlgText.includes('参数摘要') && dlgText.includes('参数哈希') &&
      /剩余 \d{2}:\d{2}/.test(dlgText),
    dlgText.replace(/\s+/g, ' ').slice(0, 160),
  )
  const approveBtn = dialog(page).getByRole('button', { name: /批\s*准/ })
  const rejectBtn = dialog(page).getByRole('button', { name: /拒\s*绝/ })
  record(
    'dialog-payer-actions-enabled',
    !(await approveBtn.isDisabled()) && !(await rejectBtn.isDisabled()) &&
      (await dialog(page).getByRole('button', { name: /取消本轮/ }).count()) === 1,
    '付款方 PENDING：批准/拒绝/取消本轮可用',
  )
  // 等待条先由 pendingApproval 渲染，轮次号随 session meta 刷新补齐：等两段都在再断言，避免瞬时态抖动
  await waitBar(page).filter({ hasText: /轮次 #\d+/ }).waitFor({ timeout: 10_000 })
  const barText = await waitBar(page).innerText()
  record(
    'waiting-bar-visible',
    barText.includes('当前轮次等待审批：更新长期记忆') && barText.includes('审批 #') && barText.includes('轮次 #') &&
      barText.includes('有效期至') && barText.includes('处理审批') && barText.includes('取消本轮') &&
      (await page.getByRole('button', { name: '停止' }).count()) === 0,
    barText.replace(/\s+/g, ' ').slice(0, 140),
  )

  let approvals = await listMock(page)
  let cur = approvals.find((a) => a.session === Number(new URL(page.url()).searchParams.get('session')))
  const approveId = cur.id
  const approveSession = cur.session
  const approveRun = cur.run
  const approveHash = cur.args_hash
  record(
    'approval-contract-fields',
    cur.status === 'PENDING' && cur.payer === ADMIN.id && cur.requested_by === ADMIN.id &&
      cur.tool_name === 'memory_save' && cur.stage === 'execution' && cur.scope === 'once' &&
      /^[0-9a-f]{64}$/.test(approveHash) && String(cur.args_summary?.content ?? '').includes(APPROVE_PROMPT) &&
      typeof cur.run === 'number' && typeof cur.session === 'number' && typeof cur.play === 'number',
    `id=${cur.id} run=${cur.run} hash=${approveHash.slice(0, 12)}…`,
  )

  // 会话 quirk：pending_approval.can_decide 恒 false；running_task_id=null；waiting_task_id 存在
  const detailWait = await apiCall(page, 'getSession', { id: approveSession })
  const meta = detailWait.data
  record(
    'session-waiting-metadata',
    meta.running_task_id === null && typeof meta.waiting_task_id === 'number' &&
      meta.pending_approval?.id === approveId && meta.pending_approval?.can_decide === false,
    `running_task_id=${meta.running_task_id} waiting_task_id=${meta.waiting_task_id} can_decide=${meta.pending_approval?.can_decide}`,
  )
  const gotApproval = await apiCall(page, 'getApproval', { id: approveId })
  record(
    'approval-detail-can-decide-accurate',
    gotApproval.ok && gotApproval.data.can_decide === true && gotApproval.data.id === approveId,
    'GET /approvals/{id}/ can_decide=true（付款方）',
  )
  record('payer-can-decide-fallback', !(await approveBtn.isDisabled()), 'session.pending_approval.can_decide=false 兜底仍可审批')

  // 批准
  await dialog(page).getByLabel('审批意见').fill('同意写入记忆')
  await approveBtn.click()
  await dialog(page).waitFor({ state: 'hidden', timeout: 10_000 })
  await page.locator('.sp-chat').getByText('已完成「更新长期记忆」。', { exact: true }).waitFor({ timeout: 15_000 })
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10_000 })
  const approveRecord = await currentApproval(page, approveId)
  record(
    'approve-consumed-with-reason',
    approveRecord.status === 'CONSUMED' && approveRecord.decision_reason === '同意写入记忆' &&
      approveRecord.decided_by === ADMIN.id && Boolean(approveRecord.consumed_at),
    `status=${approveRecord.status} reason=${approveRecord.decision_reason}`,
  )
  const memoryRes = await apiCall(page, 'getMemory', { playId: PLAY_ID })
  record(
    'approve-writes-memory',
    memoryRes.ok && String(memoryRes.data?.content ?? '').includes(APPROVE_PROMPT),
    String(memoryRes.data?.content ?? '').slice(0, 80),
  )
  const afterConsume = await apiCall(page, 'approve', {
    id: approveId,
    body: { expected_args_hash: approveHash, reason: '重复批准' },
  })
  record(
    'duplicate-approve-consumed-409',
    !afterConsume.ok && afterConsume.status === 409 && afterConsume.data?.reason === 'approval_consumed',
    `HTTP ${afterConsume.status} reason=${afterConsume.data?.reason}`,
  )

  // 审批页签：待审批清空，历史折叠可展开，只读弹层禁用操作
  await openApprovalsTab(page)
  await page.locator('.sp-approval-item[data-status="CONSUMED"]').waitFor({ state: 'attached', timeout: 10_000 })
  const tabText = await page.locator('.sp-canvas .ant-tabs-content-active').innerText()
  const historyOpen = await page.locator('.sp-approval-inbox__history').evaluate((el) => el.hasAttribute('open'))
  record(
    'inbox-history-collapsed',
    tabText.includes('当前没有待审批的操作。') && tabText.includes('历史审批 · 1') && !historyOpen,
    tabText.replace(/\s+/g, ' ').slice(0, 160),
  )
  await page.locator('.sp-approval-inbox__history summary').click()
  const historyText = await page.locator('.sp-canvas .ant-tabs-content-active').innerText()
  record('inbox-history-expanded', historyText.includes('已执行，不可操作') && historyText.includes('已执行'), historyText.replace(/\s+/g, ' ').slice(0, 140))
  await page.locator('.sp-approval-item[data-status="CONSUMED"]').getByRole('button', { name: /查\s*看/ }).click()
  await approvalDialog(page)
  const consumedDlg = await dialog(page).innerText()
  record(
    'history-readonly-dialog',
    consumedDlg.includes('已批准并执行') && consumedDlg.includes('已批准并执行') &&
      (await dialog(page).getByRole('button', { name: /批\s*准/ }).isDisabled()) &&
      (await dialog(page).getByRole('button', { name: /拒\s*绝/ }).isDisabled()) &&
      (await dialog(page).getByLabel('审批意见').isDisabled()) &&
      (await dialog(page).getByRole('button', { name: /取消本轮/ }).count()) === 0,
    'CONSUMED 只读：批准/拒绝/意见禁用，无取消本轮',
  )
  await closeApproval(page)
  await page.getByRole('tab', { name: '内容' }).click()

  // ================= 2. 拒绝：不显示失败，reason 回传模型 =================
  await newSession(page)
  await sendApprovalPrompt(page, '请直接写入记忆：拒绝测试')
  const rejectApproval = (await listMock(page)).find((a) => a.session === Number(new URL(page.url()).searchParams.get('session')))
  const rejectId = rejectApproval.id
  const rejectSession = rejectApproval.session
  await dialog(page).getByLabel('审批意见').fill('这条不需要写入')
  await dialog(page).getByRole('button', { name: /拒\s*绝/ }).click()
  await dialog(page).waitFor({ state: 'hidden', timeout: 10_000 })
  await page.locator('.sp-chat').getByText('已收到拒绝，未执行该操作。', { exact: true }).waitFor({ timeout: 15_000 })
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10_000 })
  const rejectRecord = await currentApproval(page, rejectId)
  record(
    'reject-state-reason',
    rejectRecord.status === 'REJECTED' && rejectRecord.decision_reason === '这条不需要写入' &&
      rejectRecord.decided_by === ADMIN.id && rejectRecord.consumed_at === null,
    `status=${rejectRecord.status} reason=${rejectRecord.decision_reason}`,
  )
  const rejectChat = await page.locator('.sp-chat').innerText()
  await page.locator('.sp-chat .sp-plan__summary').click()
  const rejectChatExpanded = await page.locator('.sp-chat').innerText()
  record(
    'reject-no-failure-ui',
    (await page.locator('.sp-chat__error').count()) === 0 && !rejectChat.includes('失败') &&
      rejectChatExpanded.includes('已拒绝') && !rejectChatExpanded.includes('失败') &&
      (await waitBar(page).count()) === 0,
    rejectChatExpanded.replace(/\s+/g, ' ').slice(-180),
  )
  const rejectDetail = await apiCall(page, 'getSession', { id: rejectSession })
  const rejectToolMsg = (rejectDetail.data?.messages ?? []).find((m) => m.role === 'tool')
  const rejectResultText = JSON.stringify(rejectToolMsg?.content ?? '')
  record(
    'reject-reason-forwarded-to-model',
    rejectResultText.includes('approval_rejected') && rejectResultText.includes('这条不需要写入') &&
      rejectResultText.includes('"is_error":true'),
    rejectResultText.slice(0, 120),
  )
  const rejectAgain = await apiCall(page, 'reject', { id: rejectId, body: { reason: '再拒绝' } })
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
      (await dialog(page).getByRole('button', { name: /拒\s*绝/ }).isDisabled()) &&
      (await dialog(page).getByLabel('审批意见').isDisabled()),
    'REJECTED 只读弹层不出现「失败」',
  )
  await closeApproval(page)
  await page.getByRole('tab', { name: '内容' }).click()

  // ================= 3. 等待审批：409 approval_pending / 重放 / 等待条取消 =================
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：等待审批测试')
  const waitApproval = (await listMock(page)).find((a) => a.session === Number(new URL(page.url()).searchParams.get('session')))
  const waitId = waitApproval.id
  const waitSession = waitApproval.session
  const waitExpires = waitApproval.expires_at
  await closeApproval(page)
  record(
    'dialog-close-keeps-waiting-bar',
    (await waitBar(page).isVisible()) && (await page.getByRole('button', { name: '停止' }).count()) === 0,
    '关闭弹层后等待条保留、不进入运行态',
  )
  // 等待条「处理审批」重新打开
  await waitBar(page).getByRole('button', { name: '处理审批' }).click()
  await approvalDialog(page)
  record('waiting-bar-reopen-dialog', (await dialog(page).getByRole('button', { name: /批\s*准/ }).isEnabled()))
  await closeApproval(page)

  const msgsBefore = (await apiCall(page, 'getSession', { id: waitSession })).data.messages.length
  await composer(page).fill('等待期间发的消息')
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor({ timeout: 5_000 })
  await composer(page).press('Enter')
  await page.getByText('本轮正在等待审批，请先批准或拒绝').waitFor({ timeout: 5_000 })
  const keptInput = await composer(page).inputValue()
  const msgsAfter = (await apiCall(page, 'getSession', { id: waitSession })).data.messages.length
  const stillPending = await currentApproval(page, waitId)
  record(
    'ui-send-while-waiting-409',
    keptInput === '等待期间发的消息' && msgsAfter === msgsBefore && stillPending.status === 'PENDING' &&
      (await page.locator('.sp-chat__error').count()) === 0,
    `输入保留，消息数 ${msgsBefore}→${msgsAfter}，审批仍 PENDING`,
  )
  await composer(page).fill('')
  const apiSend = await apiCall(page, 'sendMessage', { id: waitSession, text: '直接调用发送' })
  record(
    'api-approval-pending-409-fields',
    !apiSend.ok && apiSend.status === 409 && apiSend.data?.reason === 'approval_pending' &&
      apiSend.data?.approval_id === waitId && typeof apiSend.data?.task_record_id === 'number' &&
      apiSend.data?.tool_name === 'memory_save' && apiSend.data?.expires_at === waitExpires,
    `HTTP ${apiSend.status} reason=${apiSend.data?.reason} tool=${apiSend.data?.tool_name}`,
  )
  record('send-while-waiting-no-auto-approve', (await currentApproval(page, waitId)).status === 'PENDING')

  // SPA 离开再返回：从会话/审批列表重建弹层与等待条，不重复创建
  await spa(page, `/plays/${PLAY_ID}`)
  await page.getByRole('button', { name: '创作助手' }).waitFor({ timeout: 10_000 })
  await spa(page, `/studio/${PLAY_ID}?session=${waitSession}`)
  await composer(page).waitFor({ timeout: 10_000 })
  await approvalDialog(page)
  record(
    'replay-reopens-dialog-from-pending',
    (await waitBar(page).isVisible()) && (await waitBar(page).innerText()).includes(`审批 #${waitId}`) &&
      (await apiCall(page, 'listApprovals', { params: { session: waitSession } })).data.length === 1 &&
      (await currentApproval(page, waitId)).expires_at === waitExpires,
    '重放后自动重建弹层+等待条，审批记录不重复、有效期不变',
  )
  await closeApproval(page)
  await waitBar(page).getByRole('button', { name: /取消本轮/ }).click()
  await page.getByText('已取消本轮，作废 1 条待审批').first().waitFor({ timeout: 10_000 })
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10_000 })
  const cancelledByBar = await currentApproval(page, waitId)
  record(
    'cancel-waiting-via-bar',
    cancelledByBar.status === 'CANCELLED' && (await page.getByRole('button', { name: '停止' }).count()) === 0,
    `status=${cancelledByBar.status} reason=${cancelledByBar.decision_reason}`,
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
  await page.getByRole('tab', { name: '内容' }).click()
  const approveCancelled = await apiCall(page, 'approve', { id: waitId, body: { expected_args_hash: waitApproval.args_hash } })
  record(
    'approve-cancelled-not-pending-409',
    !approveCancelled.ok && approveCancelled.status === 409 && approveCancelled.data?.reason === 'approval_not_pending',
    `HTTP ${approveCancelled.status} reason=${approveCancelled.data?.reason}`,
  )

  // ================= 4. 弹层取消本轮 / 409 稳定文案 / hash 不匹配 / 上下文失效 =================
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：弹层取消测试')
  const dialogCancelId = (await listMock(page)).find(
    (a) => a.session === Number(new URL(page.url()).searchParams.get('session')),
  ).id
  await dialog(page).getByRole('button', { name: /取消本轮/ }).click()
  await dialog(page).waitFor({ state: 'hidden', timeout: 10_000 })
  await page.getByText('已取消本轮，作废 1 条待审批').first().waitFor({ timeout: 10_000 })
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10_000 })
  record(
    'cancel-waiting-via-dialog',
    (await currentApproval(page, dialogCancelId)).status === 'CANCELLED',
    '弹层「取消本轮」展示 cancelled_approvals 并关闭弹层/等待条',
  )

  // hash 不匹配 + 注入 409 approval_policy_changed：稳定文案、保留输入、不自动重试
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：稳定文案测试')
  const stableApproval = (await listMock(page)).find(
    (a) => a.session === Number(new URL(page.url()).searchParams.get('session')),
  )
  const stableId = stableApproval.id
  const badHash = await apiCall(page, 'approve', {
    id: stableId,
    body: { expected_args_hash: '0'.repeat(64), reason: '错误 hash' },
  })
  record(
    'hash-mismatch-keeps-pending',
    !badHash.ok && badHash.status === 409 && badHash.data?.reason === 'approval_invalidated' &&
      (await currentApproval(page, stableId)).status === 'PENDING',
    `HTTP ${badHash.status} reason=${badHash.data?.reason}，状态保持 PENDING`,
  )
  await page.evaluate(() => {
    window.__spApprovalMock.failNextDecide = {
      status: 409,
      body: { detail: '审批策略已变化，请重新发起', reason: 'approval_policy_changed' },
    }
  })
  await dialog(page).getByLabel('审批意见').fill('策略变化测试')
  await dialog(page).getByRole('button', { name: /批\s*准/ }).click()
  await dialog(page).locator('.ant-alert-error').waitFor({ timeout: 10_000 })
  const errText = await dialog(page).locator('.ant-alert-error').innerText()
  const afterFail = await currentApproval(page, stableId)
  record(
    'policy-changed-error-copy',
    errText.includes('审批策略已变化，请重新发起') && afterFail.status === 'PENDING' &&
      (await dialog(page).getByLabel('审批意见').inputValue()) === '策略变化测试',
    `错误条「${errText.trim()}」，状态仍 PENDING，输入保留`,
  )
  record(
    'policy-changed-no-auto-retry',
    (await page.locator('.sp-chat').getByText('已完成「更新长期记忆」。', { exact: true }).count()) === 0,
  )
  // 再次点击（故障注入一次性）：成功恢复
  await dialog(page).getByRole('button', { name: /批\s*准/ }).click()
  await dialog(page).waitFor({ state: 'hidden', timeout: 10_000 })
  await page.locator('.sp-chat').getByText('已完成「更新长期记忆」。', { exact: true }).waitFor({ timeout: 15_000 })
  record('retry-after-policy-error-succeeds', (await currentApproval(page, stableId)).status === 'CONSUMED')

  // 上下文失效：审批等待期间付款方被降为 viewer → approval_invalidated + CANCELLED
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：权限撤销测试')
  const revokeApproval = (await listMock(page)).find(
    (a) => a.session === Number(new URL(page.url()).searchParams.get('session')),
  )
  const revokeId = revokeApproval.id
  await page.evaluate((pid) => window.__spApprovalMock.setMemberRole(pid, 1, 'viewer'), PLAY_ID)
  await dialog(page).getByLabel('审批意见').fill('权限撤销时提交')
  await dialog(page).getByRole('button', { name: /批\s*准/ }).click()
  await dialog(page).locator('.ant-alert-error').waitFor({ timeout: 10_000 })
  const revokeErr = await dialog(page).locator('.ant-alert-error').innerText()
  await page.waitForFunction(
    (id) => window.__spApprovalMock.list().find((a) => a.id === id)?.status === 'CANCELLED',
    revokeId,
    { timeout: 5_000 },
  )
  await dialog(page).getByText('审批已作废').first().waitFor({ timeout: 10_000 })
  const revokeAfter = await currentApproval(page, revokeId)
  const revokeDlgText = await dialog(page).innerText()
  record(
    'context-revoked-invalidated',
    revokeErr.includes('审批参数或上下文已变化，请重新发起') &&
      revokeAfter.status === 'CANCELLED' && revokeAfter.decision_reason.includes('approval_permission_revoked') &&
      revokeDlgText.includes('审批已作废'),
    `错误条「${revokeErr.trim()}」；状态 ${revokeAfter.status}`,
  )
  await page.evaluate((pid) => window.__spApprovalMock.setMemberRole(pid, 1, 'owner'), PLAY_ID)
  await dialog(page).waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => undefined)
  if ((await dialog(page).count()) > 0) await closeApproval(page)

  // 上下文失效（预算耗尽）：等待期间会话超过 max_cost → approval_budget_exceeded
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：预算耗尽测试')
  const budgetSession = Number(new URL(page.url()).searchParams.get('session'))
  const budgetApproval = (await listMock(page)).find((a) => a.session === budgetSession)
  await page.evaluate((sid) => window.__spApprovalMock.setSessionCost(sid, '0.060000'), budgetSession)
  await dialog(page).getByRole('button', { name: /批\s*准/ }).click()
  await dialog(page).locator('.ant-alert-error').waitFor({ timeout: 10_000 })
  const budgetErr = await dialog(page).locator('.ant-alert-error').innerText()
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10_000 })
  await dialog(page).getByText('审批已作废').first().waitFor({ timeout: 10_000 })
  const budgetAfter = await currentApproval(page, budgetApproval.id)
  record(
    'context-budget-exceeded-invalidated',
    budgetErr.includes('审批参数或上下文已变化，请重新发起') &&
      budgetAfter.status === 'CANCELLED' &&
      budgetAfter.decision_reason.includes('approval_budget_exceeded'),
    `error「${budgetErr.trim()}」 status=${budgetAfter.status} reason=${budgetAfter.decision_reason}`,
  )
  await closeApproval(page)

  // 审批已记录但恢复失败（resume.ok=false）：批准/拒绝都不显示“正在恢复/已继续”的成功文案
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：批准恢复失败测试')
  const resumeFailApproveId = (await listMock(page)).find(
    (a) => a.session === Number(new URL(page.url()).searchParams.get('session')),
  ).id
  await page.evaluate(() => { window.__spApprovalMock.failNextResume = 'missing_run_spec' })
  await dialog(page).getByRole('button', { name: /批\s*准/ }).click()
  await dialog(page).locator('.ant-alert-error').waitFor({ timeout: 10_000 })
  const rfApproveErr = await dialog(page).locator('.ant-alert-error').innerText()
  const rfApproveWarn = await dialog(page).locator('.ant-alert-warning').innerText()
  const rfApproveDlg = await dialog(page).innerText()
  record(
    'resume-failed-approve-warning-copy',
    rfApproveErr.includes('审批已记录；缺少运行契约，本轮未恢复。') &&
      rfApproveWarn.includes('已批准，但未能恢复执行') &&
      !rfApproveDlg.includes('助手正在恢复执行') &&
      (await currentApproval(page, resumeFailApproveId)).status === 'APPROVED',
    `error「${rfApproveErr.trim()}」 warning「${rfApproveWarn.replace(/\s+/g, ' ').slice(0, 60)}」`,
  )
  record(
    'resume-failed-approve-waitbar-hidden',
    (await waitBar(page).count()) === 0 && (await dialog(page).getByRole('button', { name: /批\s*准/ }).isDisabled()),
    '等待条消失，弹层保持打开且不可重复批准',
  )
  await closeApproval(page)

  // 关闭弹层后从「审批」页签历史重开：会话内记住 resume 失败原因，仍显示失败告警而非成功文案
  await openApprovalsTab(page)
  await page
    .locator(`.sp-approval-item[data-approval-id="${resumeFailApproveId}"]`)
    .waitFor({ state: 'attached', timeout: 10_000 })
  const rfHistoryOpen = await page.locator('.sp-approval-inbox__history').evaluate((el) => el.hasAttribute('open'))
  if (!rfHistoryOpen) await page.locator('.sp-approval-inbox__history summary').click()
  await page
    .locator(`.sp-approval-item[data-approval-id="${resumeFailApproveId}"]`)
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
  await page.getByRole('tab', { name: '内容' }).click()

  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：拒绝恢复失败测试')
  const resumeFailRejectId = (await listMock(page)).find(
    (a) => a.session === Number(new URL(page.url()).searchParams.get('session')),
  ).id
  await page.evaluate(() => { window.__spApprovalMock.failNextResume = 'incompatible' })
  await dialog(page).getByRole('button', { name: /拒\s*绝/ }).click()
  await dialog(page).locator('.ant-alert-error').waitFor({ timeout: 10_000 })
  const rfRejectErr = await dialog(page).locator('.ant-alert-error').innerText()
  const rfRejectWarn = await dialog(page).locator('.ant-alert-warning').innerText()
  const rfRejectDlg = await dialog(page).innerText()
  record(
    'resume-failed-reject-warning-copy',
    rfRejectErr.includes('审批已记录；运行上下文已变化，本轮未恢复。') &&
      rfRejectWarn.includes('已拒绝，但未能恢复执行') &&
      !rfRejectDlg.includes('助手已收到拒绝结果并继续处理') &&
      (await currentApproval(page, resumeFailRejectId)).status === 'REJECTED',
    `error「${rfRejectErr.trim()}」 warning「${rfRejectWarn.replace(/\s+/g, ' ').slice(0, 60)}」`,
  )
  record('resume-failed-reject-waitbar-hidden', (await waitBar(page).count()) === 0)
  await closeApproval(page)

  // resume.ok=false 但 reason='running'：本轮已在运行、无需重复恢复，不应显示「未能恢复执行」告警
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：恢复返回 running 测试')
  const resumeRunningId = (await listMock(page)).find(
    (a) => a.session === Number(new URL(page.url()).searchParams.get('session')),
  ).id
  await page.evaluate(() => { window.__spApprovalMock.failNextResume = 'running' })
  await dialog(page).getByRole('button', { name: /批\s*准/ }).click()
  await dialog(page).locator('.ant-alert-error').waitFor({ timeout: 10_000 })
  const runningErr = await dialog(page).locator('.ant-alert-error').innerText()
  const runningDlg = await dialog(page).innerText()
  record(
    'resume-running-not-failure-warning',
    runningErr.includes('审批已记录；本轮正在运行，无需重复恢复。') &&
      !runningDlg.includes('未能恢复执行') &&
      (await dialog(page).locator('.ant-alert-warning').count()) === 0 &&
      (await currentApproval(page, resumeRunningId)).status === 'APPROVED',
    `error「${runningErr.trim()}」`,
  )
  await closeApproval(page)

  // ================= 5. 过期：倒计时归零 → 只读 → 再次提交 approval_expired =================
  await newSession(page)
  await page.evaluate(() => localStorage.setItem('sp-mock-approval-ttl', '1'))
  await sendApprovalPrompt(page, '请保存记忆：过期测试')
  const expApproval = (await listMock(page)).find(
    (a) => a.session === Number(new URL(page.url()).searchParams.get('session')),
  )
  const expId = expApproval.id
  const expSession = expApproval.session
  await page.locator('.ant-modal:visible').getByText('审批已过期', { exact: true }).first().waitFor({ timeout: 10_000 })
  await waitBar(page).waitFor({ state: 'hidden', timeout: 10_000 })
  await page.getByText('审批已过期，本轮已结束，未执行该操作').first().waitFor({ timeout: 10_000 })
  await page.waitForTimeout(200)
  const expDlg = await dialog(page).innerText()
  record(
    'expired-readonly-dialog',
    expDlg.includes('该审批只读，不能再批准或拒绝') &&
      (await dialog(page).getByRole('button', { name: /批\s*准/ }).isDisabled()) &&
      (await dialog(page).getByRole('button', { name: /拒\s*绝/ }).isDisabled()) &&
      (await dialog(page).getByLabel('审批意见').isDisabled()) &&
      (await dialog(page).getByRole('button', { name: /取消本轮/ }).count()) === 0,
    '倒计时归零后只读：按钮禁用、无取消本轮',
  )
  record(
    'expired-waiting-ends',
    (await waitBar(page).count()) === 0 && (await page.getByRole('button', { name: '停止' }).count()) === 0 &&
      (await page.getByText('审批已过期，本轮已结束，未执行该操作').count()) > 0,
    '等待条/运行态结束，展示过期提示',
  )
  record('expired-state-persisted', (await currentApproval(page, expId)).status === 'EXPIRED')
  await closeApproval(page)
  await openApprovalsTab(page)
  await page.locator('.sp-approval-inbox__history summary').click()
  const expiredItem = page.locator('.sp-approval-item[data-status="EXPIRED"]').first()
  record(
    'expired-item-readonly',
    (await expiredItem.innerText()).includes('已过期，不可操作') &&
      (await expiredItem.getByRole('button', { name: /^审\s*批$/ }).count()) === 0 &&
      (await expiredItem.getByRole('button', { name: /查\s*看/ }).count()) === 1,
  )
  await expiredItem.getByRole('button', { name: /查\s*看/ }).click()
  await approvalDialog(page)
  record('expired-reopen-readonly', (await dialog(page).innerText()).includes('该审批只读，不能再批准或拒绝'))
  await closeApproval(page)
  await page.getByRole('tab', { name: '内容' }).click()
  const expDetail = await apiCall(page, 'getSession', { id: expSession })
  record(
    'expired-session-cleared-waiting',
    expDetail.data?.waiting_task_id === null && expDetail.data?.pending_approval === null,
    `waiting_task_id=${expDetail.data?.waiting_task_id} pending_approval=${expDetail.data?.pending_approval}`,
  )
  const expApprove = await apiCall(page, 'approve', { id: expId, body: { expected_args_hash: expApproval.args_hash } })
  record(
    'approve-already-expired-409',
    !expApprove.ok && expApprove.status === 409 && expApprove.data?.reason === 'approval_not_pending',
    `已 EXPIRED 再批准：HTTP ${expApprove.status} reason=${expApprove.data?.reason}（后端 decide 非 PENDING 口径）`,
  )

  // 首次提交即过期（PENDING 且 expires_at 已过、尚无惰性过期刷新）→ 409 approval_expired
  // 只回拨 expires_at 不触发惰性过期：模拟后端时钟刚跨过有效期、前端定时器尚未刷新的窗口
  await page.evaluate(() => localStorage.removeItem('sp-mock-approval-ttl'))
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：首次过期提交测试')
  const pastApproval = (await listMock(page)).find(
    (a) => a.session === Number(new URL(page.url()).searchParams.get('session')),
  )
  await closeApproval(page)
  // 等本轮收尾刷新（finalizeTurn → loadApprovals→run approvals / getSession）落地后再回拨 expires_at；
  // 确定性由 mock 的 manualExpiryIds 标记保证：回拨后迟到的 GET 惰性过期不会抢先翻转该审批
  // （具体抢跑请求未从日志确证，见 changes/frontend-acceptance-guardrails/design.md）；标记由 decide 过期优先分支 / expireNow / expireAll / reset 清理
  await page.waitForFunction(() => window.__spApprovalMock.inflight() === 0, null, { timeout: 5_000 })
  const pastMarked = await page.evaluate((id) => window.__spApprovalMock.markExpiryPassed(id), pastApproval.id)
  const pastApprove = await apiCall(page, 'approve', {
    id: pastApproval.id,
    body: { expected_args_hash: pastApproval.args_hash, reason: '过期后批准' },
  })
  const pastRecord = await currentApproval(page, pastApproval.id)
  record(
    'approve-past-expiry-409-expired',
    pastMarked === true && !pastApprove.ok && pastApprove.status === 409 && pastApprove.data?.reason === 'approval_expired' &&
      pastRecord.status === 'EXPIRED' && pastRecord.decision_reason === '审批已过期',
    `marked=${pastMarked} HTTP ${pastApprove.status} reason=${pastApprove.data?.reason} status=${pastRecord.status}`,
  )
  await page.evaluate(() => localStorage.removeItem('sp-mock-approval-ttl'))

  // ============ 5b. 等待中 409 后审批过期：等待条自动消失、无残留取消入口；新轮次结束后不复现 ============
  await page.evaluate(() => localStorage.setItem('sp-mock-approval-ttl', '5'))
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：409 过期自动刷新测试')
  const staleSession = Number(new URL(page.url()).searchParams.get('session'))
  const staleApproval = (await listMock(page)).find((a) => a.session === staleSession)
  await closeApproval(page)
  await composer(page).fill('等待中发的消息（触发409）')
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor({ timeout: 5_000 })
  await composer(page).press('Enter')
  await page.getByText('本轮正在等待审批，请先批准或拒绝').waitFor({ timeout: 5_000 })
  await waitBar(page).waitFor({ timeout: 5_000 })
  const barWhilePending = await waitBar(page).innerText()
  record(
    'wait-409-sets-waiting-bar',
    barWhilePending.includes(`审批 #${staleApproval.id}`) && barWhilePending.includes('取消本轮'),
    barWhilePending.replace(/\s+/g, ' ').slice(0, 120),
  )
  // TTL=5s：关闭弹层不点任何审批入口，等待条定时器到期触发刷新 → 惰性过期 → 清掉 409 等待信息
  await waitBar(page).waitFor({ state: 'hidden', timeout: 20_000 })
  await page.getByText('审批已过期，本轮已结束，未执行该操作').first().waitFor({ timeout: 5_000 })
  const staleAfter = await currentApproval(page, staleApproval.id)
  record(
    'wait-409-expiry-auto-hides-bar',
    staleAfter.status === 'EXPIRED' &&
      (await page.locator('.sp-approval-wait').count()) === 0 &&
      (await dialog(page).count()) === 0,
    `status=${staleAfter.status}，未打开弹层/未手动刷新，等待条自动隐藏`,
  )
  record(
    'wait-409-expiry-no-stale-cancel',
    (await page.getByRole('button', { name: /取消本轮/ }).count()) === 0 &&
      (await page.getByRole('button', { name: '处理审批' }).count()) === 0,
  )
  await page.evaluate(() => localStorage.removeItem('sp-mock-approval-ttl'))
  // 后续新轮次结束（running=false）后，旧 409 的等待信息不得让等待条复现
  await composer(page).fill('过期后继续聊')
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor({ timeout: 5_000 })
  await composer(page).press('Enter')
  await page.locator('.sp-chat').getByText('过期后继续聊', { exact: true }).first().waitFor({ timeout: 8_000 })
  await page.waitForFunction(
    () => Boolean(document.querySelector('button[aria-label="发送"]') && !document.querySelector('button[aria-label="停止"]')),
    null,
    { timeout: 15_000 },
  )
  await page.waitForTimeout(800)
  record(
    'wait-409-next-turn-bar-not-reappear',
    (await page.locator('.sp-approval-wait').count()) === 0 &&
      (await page.getByRole('button', { name: '停止' }).count()) === 0,
    '新轮次完成（running=false）后等待条不复现',
  )

  // ================= 6. 非付款方只读 + 付款方校验 403 + 非成员 404 =================
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：非付款方测试')
  const payerApproval = (await listMock(page)).find(
    (a) => a.session === Number(new URL(page.url()).searchParams.get('session')),
  )
  const payerId = payerApproval.id
  const payerSession = payerApproval.session
  const payerHash = payerApproval.args_hash
  await closeApproval(page)
  await page.evaluate(({ pid, uid }) => window.__spApprovalMock.setMemberRole(pid, uid, 'viewer'), { pid: PLAY_ID, uid: VIEWER.id })
  await switchUser(page, VIEWER)
  await spa(page, `/plays/${PLAY_ID}`)
  await page.getByRole('button', { name: '创作助手' }).waitFor({ timeout: 10_000 })
  await spa(page, `/studio/${PLAY_ID}?session=${payerSession}`)
  await composer(page).waitFor({ timeout: 10_000 })
  await approvalDialog(page).catch(() => undefined)
  if ((await dialog(page).count()) > 0) {
    const viewerDlg = await dialog(page).innerText()
    record(
      'non-payer-dialog-readonly',
      viewerDlg.includes('仅付款方可审批') &&
        (await dialog(page).getByRole('button', { name: /批\s*准/ }).isDisabled()) &&
        (await dialog(page).getByRole('button', { name: /拒\s*绝/ }).isDisabled()) &&
        (await dialog(page).getByRole('button', { name: /取消本轮/ }).count()) === 0,
      'viewer 打开待审批：只读提示，批准/拒绝禁用，无取消本轮',
    )
    await closeApproval(page)
  } else {
    record('non-payer-dialog-readonly', false, 'viewer 刷新后未打开只读审批弹层')
  }
  await openApprovalsTab(page)
  const viewerItem = page.locator(`.sp-approval-item[data-approval-id="${payerId}"]`)
  const viewerItemText = await viewerItem.innerText()
  record(
    'non-payer-inbox-actionable-hidden',
    viewerItemText.includes('仅付款方可审批') &&
      (await viewerItem.getByRole('button', { name: /查\s*看/ }).count()) === 1 &&
      (await viewerItem.getByRole('button', { name: /^审\s*批$/ }).count()) === 0,
    viewerItemText.replace(/\s+/g, ' ').slice(0, 120),
  )
  if ((await dialog(page).count()) === 0) await viewerItem.getByRole('button', { name: /查\s*看/ }).click()
  await approvalDialog(page)
  record(
    'non-payer-dialog-from-inbox-readonly',
    (await dialog(page).innerText()).includes('仅付款方可审批') &&
      (await dialog(page).getByRole('button', { name: /批\s*准/ }).isDisabled()),
  )
  await closeApproval(page)
  const payer403 = await apiCall(page, 'approve', { id: payerId, body: { expected_args_hash: payerHash, reason: '越权' } })
  const payer403Reject = await apiCall(page, 'reject', { id: payerId, body: { reason: '越权拒绝' } })
  const visibleToViewer = await apiCall(page, 'getApproval', { id: payerId })
  record(
    'payer-mismatch-403',
    !payer403.ok && payer403.status === 403 && payer403.data?.reason === 'approval_payer_mismatch' &&
      !payer403Reject.ok && payer403Reject.status === 403 && payer403Reject.data?.reason === 'approval_payer_mismatch' &&
      visibleToViewer.ok && visibleToViewer.data?.can_decide === false &&
      (await currentApproval(page, payerId)).status === 'PENDING',
    `approve/reject HTTP ${payer403.status} reason=${payer403.data?.reason}；viewer 可读且 can_decide=false`,
  )
  // 移出成员 → 404；非成员不可见
  await page.evaluate(({ pid, uid }) => window.__spApprovalMock.setMemberRole(pid, uid, null), { pid: PLAY_ID, uid: VIEWER.id })
  const nonMemberGet = await apiCall(page, 'getApproval', { id: payerId })
  const nonMemberApprove = await apiCall(page, 'approve', { id: payerId, body: { reason: '非成员' } })
  const nonMemberList = await apiCall(page, 'listApprovals', { params: { session: payerSession } })
  record(
    'non-member-404',
    !nonMemberGet.ok && nonMemberGet.status === 404 &&
      !nonMemberApprove.ok && nonMemberApprove.status === 404 &&
      nonMemberList.ok && nonMemberList.data.length === 0,
    `get/approve 404；list 不可见`,
  )
  // 切回付款方并取消等待中的轮次（清理状态）
  await switchUser(page, ADMIN)
  await spa(page, `/studio/${PLAY_ID}?session=${payerSession}`)
  await composer(page).waitFor({ timeout: 5_000 })
  if ((await waitBar(page).count()) > 0) {
    await waitBar(page).getByRole('button', { name: /取消本轮/ }).click()
    await page.getByText('已取消本轮，作废 1 条待审批').first().waitFor({ timeout: 10_000 })
  }
  record('payer-restored-cancel-cleanup', (await currentApproval(page, payerId)).status === 'CANCELLED')

  // ================= 7. 重复 approval_required 幂等 + API 列表过滤 =================
  await page.evaluate(() => localStorage.setItem('sp-mock-dup-approval-event', '1'))
  await newSession(page)
  await sendApprovalPrompt(page, '请保存记忆：重复事件测试')
  await page.waitForTimeout(700)
  const dupSession = Number(new URL(page.url()).searchParams.get('session'))
  const dupList = (await apiCall(page, 'listApprovals', { params: { session: dupSession } })).data ?? []
  const openModalCount = await page.locator('.ant-modal:visible').filter({ hasText: '执行审批' }).count()
  record(
    'duplicate-approval-required-idempotent',
    openModalCount === 1 && dupList.length === 1 && dupList[0].status === 'PENDING',
    `弹层 ${openModalCount} 个；审批记录 ${dupList.length} 条`,
  )
  await page.evaluate(() => localStorage.removeItem('sp-mock-dup-approval-event'))
  await closeApproval(page)
  const dupCancel = await page.evaluate(async () => {
    const { assistantApi } = await import('/src/api/assistant.ts')
    const sid = Number(new URL(location.href).searchParams.get('session'))
    return assistantApi.cancel(sid)
  })
  record(
    'duplicate-session-cancel-response',
    dupCancel?.status === 'CANCELLED' && dupCancel?.cancelled_approvals === 1,
    `cancelled_approvals=${dupCancel?.cancelled_approvals}`,
  )

  // API 列表过滤与 run 审批
  const all = await apiCall(page, 'listApprovals', {})
  const consumed = await apiCall(page, 'listApprovals', { params: { status: 'consumed' } })
  const bogus = await apiCall(page, 'listApprovals', { params: { status: 'not-a-status' } })
  const rawBadSession = await apiCall(page, 'rawList', { params: { session: 'abc' } })
  const rawBadStatus = await apiCall(page, 'rawList', { params: { status: 'bogus' } })
  const rawLength = (r) => {
    const rows = r.data?.results ?? r.data?.data ?? r.data
    return Array.isArray(rows) ? rows.length : -1
  }
  const runList = await apiCall(page, 'listRunApprovals', { runId: approveRun })
  const approveSessionList = await apiCall(page, 'listApprovals', { params: { session: approveSession } })
  record(
    'list-approvals-filters',
    all.ok && all.data.length >= 8 &&
      consumed.ok && consumed.data.length >= 1 && consumed.data.every((a) => a.status === 'CONSUMED') &&
      bogus.ok && bogus.data.length === 0 &&
      rawBadSession.ok && rawLength(rawBadSession) === 0 &&
      rawBadStatus.ok && rawLength(rawBadStatus) === 0 &&
      approveSessionList.ok && approveSessionList.data.length === 1 && approveSessionList.data[0].id === approveId,
    `all=${all.data?.length} consumed=${consumed.data?.length} bogus=${bogus.data?.length} rawBadSession=${rawLength(rawBadSession)} rawBadStatus=${rawLength(rawBadStatus)} session=${approveSessionList.data?.length}`,
  )
  record(
    'run-approvals-shape',
    runList.ok && runList.data?.run_id === approveRun && runList.data?.approvals?.length === 1 &&
      runList.data.approvals[0].id === approveId && runList.data.approvals[0].can_decide === false,
    `run=${approveRun} approvals=${runList.data?.approvals?.length}`,
  )

  if (pageErrors.length) record('no-page-errors', false, pageErrors.slice(0, 3).join(' | '))
  else record('no-page-errors', true, '页面无 pageerror')
} catch (e) {
  record('uncaught-exception', false, String(e?.stack || e))
  console.error(e)
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n审批 mock smoke：${results.length - failed.length}/${results.length} 通过`)
if (failed.length) {
  for (const f of failed) console.log(`  FAIL ${f.name}${f.detail ? ` — ${f.detail}` : ''}`)
  process.exit(1)
}
