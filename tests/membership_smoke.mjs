/**
 * 剧内成员体系消费冒烟（mock 模式，无需后端）：
 *
 * 1. 成员 API：members 列表含 owner 行；invite 999 → 400 用户不存在；
 *    invite 12 → 201 待接受；myInvitations 可见；accept → 200 后 play.members 变化。
 * 2. 移除：owner 不可移除（400 提示走转让）；移除普通成员成功（动态取实际加入的成员）。
 * 3. 转让：对非 editor 目标 400；对 editor 目标发起成功（发起阶段 created_by 不变）。
 * 3b. 邀请限制：成员数达上限（20）再邀请 → 429；过期邀请接受 → 409。
 * 4. 冻结 4003：admin freeze 后 start → 403 code=4003；client 拦截器文案含「冻结」；解冻恢复。
 * 5. 管理员审核快照：GET /admin/plays/{id}/review/ 返回 frozen_reason 与结构。
 * 6. 旧端点已退役：authorize/revoke 路由不存在（mock 网络层 404 或无匹配）。
 *
 * 用法：node tests/membership_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行。
 */
import { chromium } from 'playwright-core'

const base = process.argv[2] ?? 'http://localhost:5199'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addInitScript(() => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', refreshToken: 'mock-refresh', user: { id: 1, username: 'admin', email: 'a@b.c', is_platform_admin: true } },
      version: 0,
    }))
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))

  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })

  // ---- 应用内单例 API（与页面共享 mock 适配器）----
  const api = await page.evaluate(async () => {
    const { http, isFrozenError } = await import('/src/api/client.ts')
    return { hasHttp: !!http, hasIsFrozenError: typeof isFrozenError === 'function' }
  })
  record('api-module-loaded', api.hasHttp && api.hasIsFrozenError)

  // ---- 1. 成员 API 基本面 ----
  const members1 = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    return await http.get('/plays/1/members/')
  })
  record('members-owner-row', Array.isArray(members1?.data ?? members1) && (members1?.data ?? members1).some((m) => m.role === 'owner'),
    JSON.stringify(members1).slice(0, 80))

  // invite 999 → 400 用户不存在
  const inviteBad = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    try { await http.post('/plays/1/invite/', { user_ids: [999], role: 'viewer' }); return { ok: true } }
    catch (e) { return { ok: false, status: e?.response?.status, data: e?.response?.data } }
  })
  record('invite-unknown-user-400', !inviteBad.ok && inviteBad.status === 400, JSON.stringify(inviteBad.data)?.slice(0, 60))

  // invite 12 → 201 待接受
  const inviteOk = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    try { return { ok: true, body: await http.post('/plays/1/invite/', { user_ids: [12], role: 'editor' }) } }
    catch (e) { return { ok: false, status: e?.response?.status, data: e?.response?.data } }
  })
  record('invite-editor-201', inviteOk.ok && inviteOk.body?.detail?.includes('待对方接受'), JSON.stringify(inviteOk.body).slice(0, 80))

  // 待接受阶段：被邀人尚未成为成员（无访问权）
  const pendingMembers = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    return (await http.get('/plays/1/members/')).data
  })
  record('invite-pending-no-access', Array.isArray(pendingMembers) && pendingMembers.length === 1 && !pendingMembers.some((m) => m.user === 12),
    `members=${pendingMembers.length} 含12=${pendingMembers.some((m) => m.user === 12)}`)

  // myInvitations 可见该邀请
  const invList = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    return await http.get('/plays/invitations/')
  })
  const invRows = invList?.data ?? invList
  record('my-invitations-visible', Array.isArray(invRows) && invRows.length > 0, JSON.stringify(invRows).slice(0, 100))

  // accept → 200 后 play.members 增加成员行
  const accepted = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const list = (await http.get('/plays/invitations/'))?.data
    const inv = list[0]
    try {
      const body = await http.post('/plays/invitations/accept/', { invitation_id: inv.id })
      const play = await http.get(`/plays/${inv.play}/`)
      return { ok: true, body, memberCount: play.members.length, lastRole: play.members[play.members.length - 1]?.role }
    } catch (e) { return { ok: false, status: e?.response?.status, data: e?.response?.data } }
  })
  record('accept-invitation-joins', accepted.ok && accepted.memberCount === 2 && accepted.lastRole === 'editor',
    `members=${accepted.memberCount} lastRole=${accepted.lastRole}`)

  // ---- 2. 移除 ----
  const removeOwner = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    try { await http.post('/plays/1/members/remove/', { user_ids: [1] }); return { ok: true } }
    catch (e) { return { ok: false, status: e?.response?.status, data: e?.response?.data } }
  })
  record('remove-owner-400', !removeOwner.ok && removeOwner.status === 400 && JSON.stringify(removeOwner.data).includes('转让'),
    JSON.stringify(removeOwner.data).slice(0, 60))

  const removeMember = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    try {
      // 被邀人加入的 id 由邀请里的 invitee 决定，动态取非 owner 行，避免写死 id
      const members = (await http.get('/plays/1/members/')).data
      const target = members.find((m) => m.role !== 'owner')
      const body = await http.post('/plays/1/members/remove/', { user_ids: [target.user] })
      const play = await http.get('/plays/1/')
      return { ok: true, target: target.user, removed: body.removed, memberCount: play.members.length }
    } catch (e) { return { ok: false, status: e?.response?.status, data: e?.response?.data } }
  })
  record('remove-member-works', removeMember.ok && removeMember.removed?.includes(removeMember.target) && removeMember.memberCount === 1,
    `target=${removeMember.target} removed=${JSON.stringify(removeMember.removed)} members=${removeMember.memberCount}`)

  // ---- 3. 转让：非 editor 400；先造一个 editor（invite+accept）再发起 ----
  const transferBad = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    try { await http.post('/plays/1/transfer-ownership/', { to_user: 99 }); return { ok: true } }
    catch (e) { return { ok: false, status: e?.response?.status, data: e?.response?.data } }
  })
  record('transfer-non-editor-400', !transferBad.ok && transferBad.status === 400, JSON.stringify(transferBad.data).slice(0, 60))

  const transferFlow = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    await http.post('/plays/1/invite/', { user_ids: [12], role: 'editor' })
    const inv = (await http.get('/plays/invitations/'))?.data?.find((i) => i.play === 1 && i.role === 'editor')
    await http.post('/plays/invitations/accept/', { invitation_id: inv.id })
    const before = await http.get('/plays/1/')
    const editor = before.members.find((m) => m.role === 'editor')
    const result = await http.post('/plays/1/transfer-ownership/', { to_user: editor.user })
    const after = await http.get('/plays/1/')
    // 发起阶段不改 owner（后端 D6：接受时才改写 created_by）
    return { ok: true, toUser: editor.user, invitationId: result.invitation_id, ownerBefore: before.created_by, ownerAfter: after.created_by, ownerRowRole: after.members.find((m) => m.user === 1)?.role }
  })
  record('transfer-request-pending', transferFlow.ok && transferFlow.ownerBefore === transferFlow.ownerAfter,
    `to=${transferFlow.toUser} invitation=${transferFlow.invitationId} owner 不变=${transferFlow.ownerBefore === transferFlow.ownerAfter}`)

  // ---- 3b. 邀请限制 ----
  // 成员上限 20：补足 active 成员后再邀请 → 429
  const memberLimit = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    try {
      const membersNow = (await http.get('/plays/1/members/')).data.length
      let nextId = 100
      for (let n = membersNow; n < 20; n++) {
        const r = await http.post('/plays/1/invite/', { user_ids: [nextId++], role: 'viewer' })
        await http.post('/plays/invitations/accept/', { invitation_id: r.invitations[0].id })
      }
      const full = (await http.get('/plays/1/members/')).data.length
      try {
        await http.post('/plays/1/invite/', { user_ids: [nextId], role: 'viewer' })
        return { limited: false, full }
      } catch (e) { return { limited: true, full, status: e?.response?.status } }
    } catch (e) { return { limited: false, error: e?.response?.data } }
  })
  record('member-limit-429', memberLimit.limited && memberLimit.status === 429, `members=${memberLimit.full} status=${memberLimit.status}`)

  // 过期邀请接受 → 409（用 play 2，避免受 play 1 上限影响）
  const expiredInvite = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const r = await http.post('/plays/2/invite/', { user_ids: [301], role: 'viewer' })
    const realNow = Date.now
    Date.now = () => realNow() + 30 * 86400_000
    try {
      await http.post('/plays/invitations/accept/', { invitation_id: r.invitations[0].id })
      return { blocked: false }
    } catch (e) { return { blocked: true, status: e?.response?.status } }
    finally { Date.now = realNow }
  })
  record('expired-invitation-409', expiredInvite.blocked && expiredInvite.status === 409, `status=${expiredInvite.status}`)

  // ---- 4. 冻结 4003 ----
  const frozenFlow = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    await http.post('/admin/plays/3/freeze/', { reason: '冒烟测试冻结' })
    try { await http.post('/plays/3/start/', {}); return { startBlocked: false } }
    catch (e) {
      const { isFrozenError } = await import('/src/api/client.ts')
      return { startBlocked: true, status: e?.response?.status, code: e?.response?.data?.code, reason: e?.response?.data?.reason, isFrozen: isFrozenError(e) }
    }
  })
  record('frozen-start-403-4003', frozenFlow.startBlocked && frozenFlow.status === 403 && frozenFlow.code === 4003 && frozenFlow.isFrozen,
    `status=${frozenFlow.status} code=${frozenFlow.code} isFrozen=${frozenFlow.isFrozen}`)

  // 客户端拦截器 toast 文案（真实 DOM 断言）：冻结状态下页面点启动按钮 → 出现含「冻结」的提示
  await page.evaluate(() => {
    window.history.pushState({}, '', '/plays/3')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await sleep(800)
  const startBtn = page.locator('button', { hasText: '启动' }).first()
  let frozenToast = false
  if (await startBtn.count()) {
    await startBtn.click()
    await sleep(400)
    frozenToast = (await page.locator('.ant-message, .ant-notification').innerText().catch(() => ''))?.includes('冻结')
  }
  record('frozen-toast-visible', frozenToast, '启动按钮触发 4003 后 toast 含「冻结」')

  // 解冻恢复
  const unfreeze = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    await http.post('/admin/plays/3/unfreeze/', {})
    try { return { ok: (await http.post('/plays/3/start/', {})) != null } } catch { return { ok: false } }
  })
  record('unfreeze-restores', unfreeze.ok, '解冻后 start 不再 4003')

  // ---- 5. 管理员审核快照 ----
  const review = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    await http.post('/admin/plays/3/freeze/', { reason: '快照展示用' })
    const snap = await http.get('/admin/plays/3/review/')
    await http.post('/admin/plays/3/unfreeze/', {})
    return snap
  })
  record('admin-review-snapshot', review?.id === 3 && typeof review.frozen_reason === 'string' && Array.isArray(review.episodes) && typeof review.scene_count === 'number',
    `frozen_reason=${JSON.stringify(review?.frozen_reason)} episodes=${review?.episodes?.length} scenes=${review?.scene_count}`)

  // ---- 6. 旧端点退役：authorize/revoke 无路由（mock 网络层报无匹配错误）----
  const legacy = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    try { await http.post('/plays/1/authorize/', { user_ids: [2] }); return { gone: false } }
    catch (e) { return { gone: true, status: e?.response?.status } }
  })
  record('legacy-authorize-gone', legacy.gone, `status=${legacy.status}`)

  // 页面无未捕获异常
  record('no-page-errors', errors.length === 0, errors.join('; ').slice(0, 120))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
if (failed.length) process.exit(1)
