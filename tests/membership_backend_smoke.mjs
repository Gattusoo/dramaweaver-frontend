/**
 * 剧内成员体系真实后端验收（tasks 5.1–5.4）：VITE_USE_MOCK=false + 隔离 Django。
 *
 * 前置：
 *   <backend-python> -I tests/smoke_membership.py <backend-root> 8011
 *   VITE_USE_MOCK=false VITE_PROXY_TARGET=http://127.0.0.1:8011 npx vite --port 5187 --strictPort
 *
 * 覆盖：
 *   5.1 owner 邀请 editor/viewer → 接受 → 权限矩阵；移除后对方会话只读、待处理提案作废
 *   5.2 转让发起不改 owner → 对方接受后 created_by/成员行/审计正确
 *   5.3 平台管理员业务列表为空但审核/冻结端点可用；审核/冻结/解冻写 AuditLog；冻结后 4003
 *   附加 mock 掩盖缺陷回归：members / my_invitations 的 {data:[...]} 内层信封在页面上正确解包
 *
 * 用法：node tests/membership_backend_smoke.mjs <backend-url> <frontend-url>
 */
import { chromium } from 'playwright-core'

const BACKEND = process.argv[2] ?? 'http://127.0.0.1:8011'
const FRONTEND = process.argv[3] ?? 'http://localhost:5187'
const PASSWORD = 'Local-Membership-2026!'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function login(username) {
  const res = await fetch(`${BACKEND}/api/auth/login/`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }),
  })
  const body = await res.json()
  const data = body?.data
  if (!data?.access) throw new Error(`登录失败 ${username}: ${JSON.stringify(body)}`)
  return { token: data.access, user: data.user, body }
}

async function api(token, method, path, payload) {
  const res = await fetch(`${BACKEND}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  })
  return { status: res.status, body: await res.json().catch(() => null) }
}

async function state() {
  const res = await fetch(`${BACKEND}/__smoke__/db`)
  return res.json()
}

const listOf = (body) => (Array.isArray(body?.data) ? body.data : body?.data?.results ?? [])
const innerList = (body) => body?.data?.data
const findPlay = (st, id) => st.plays.find((p) => p.id === id)
const findMember = (st, playId, userId) => st.members.find((m) => m.play_id === playId && m.user_id === userId)
const audits = (st, playId, action) => st.audit.filter((a) => a.play_id === playId && (!action || a.action === action))

const owner = await login('smoke_owner')
const editor = await login('smoke_editor')
const viewer = await login('smoke_viewer')
const stranger = await login('smoke_stranger')
const admin = await login('smoke_admin')

record('login: 用户载荷只有 is_platform_admin（无 role）',
  admin.user?.is_platform_admin === true && owner.user?.is_platform_admin === false && !('role' in owner.user),
  `owner=${JSON.stringify(owner.user)}`)

const st0 = await state()
const seed = st0.plays[0]
const uid = (u) => u.user.id

// ================= 5.1 邀请 / 接受 / 权限矩阵 / 移除 =================
const inviteEditor = await api(owner.token, 'POST', `/plays/${seed.id}/invite/`, { user_ids: [uid(editor)], role: 'editor' })
record('5.1 invite editor 201', inviteEditor.status === 201 && inviteEditor.body?.data?.detail?.includes('待对方接受'),
  JSON.stringify(inviteEditor.body).slice(0, 100))
const inviteViewer = await api(owner.token, 'POST', `/plays/${seed.id}/invite/`, { user_ids: [uid(viewer)], role: 'viewer' })
record('5.1 invite viewer 201', inviteViewer.status === 201, JSON.stringify(inviteViewer.body).slice(0, 80))

const pendingEditor = await api(editor.token, 'GET', `/plays/${seed.id}/`)
record('5.1 邀请待接受：被邀人无访问权（404）', pendingEditor.status === 404, `status=${pendingEditor.status}`)

const invEditor = await api(editor.token, 'GET', '/plays/invitations/')
const invEditorRows = innerList(invEditor.body)
record('5.1 invitations 内层 {data:[...]} 数组', Array.isArray(invEditorRows) && invEditorRows.some((i) => i.play === seed.id && i.role === 'editor'),
  JSON.stringify(invEditorRows).slice(0, 120))
const invViewer = await api(viewer.token, 'GET', '/plays/invitations/')
const invViewerRows = innerList(invViewer.body)
const editorInv = invEditorRows.find((i) => i.play === seed.id)
const viewerInv = invViewerRows.find((i) => i.play === seed.id)
const acceptEditor = await api(editor.token, 'POST', '/plays/invitations/accept/', { invitation_id: editorInv.id })
const acceptViewer = await api(viewer.token, 'POST', '/plays/invitations/accept/', { invitation_id: viewerInv.id })
record('5.1 接受邀请生效', acceptEditor.status === 200 && acceptViewer.status === 200,
  `${acceptEditor.body?.data?.detail} / ${acceptViewer.body?.data?.detail}`)

const membersViewer = await api(viewer.token, 'GET', `/plays/${seed.id}/members/`)
const memberRows = innerList(membersViewer.body)
record('5.1 成员端点 {data:[...]}（viewer 可读）', membersViewer.status === 200 && Array.isArray(memberRows) && memberRows.length === 3,
  JSON.stringify(memberRows).slice(0, 140))

const matrix = {
  editorPlay: (await api(editor.token, 'GET', `/plays/${seed.id}/`)).status,
  viewerPlay: (await api(viewer.token, 'GET', `/plays/${seed.id}/`)).status,
  strangerPlay: (await api(stranger.token, 'GET', `/plays/${seed.id}/`)).status,
  adminPlay: (await api(admin.token, 'GET', `/plays/${seed.id}/`)).status,
  adminList: listOf((await api(admin.token, 'GET', '/plays/')).body).length,
  strangerMembers: (await api(stranger.token, 'GET', `/plays/${seed.id}/members/`)).status,
  adminMembers: (await api(admin.token, 'GET', `/plays/${seed.id}/members/`)).status,
}
const ep = await api(owner.token, 'POST', '/episodes/', { play: seed.id, episode_number: 1, title: '第1集', synopsis: 'x' })
const episodeId = ep.body?.data?.id
const editorPatch = await api(editor.token, 'PATCH', `/episodes/${episodeId}/`, { title: '编辑改标题' })
const viewerPatch = await api(viewer.token, 'PATCH', `/episodes/${episodeId}/`, { title: '只读改标题' })
const strangerPatch = await api(stranger.token, 'PATCH', `/episodes/${episodeId}/`, { title: '非成员改标题' })
const adminPatch = await api(admin.token, 'PATCH', `/episodes/${episodeId}/`, { title: '管理员改标题' })
record('5.1 权限矩阵：view = active 成员',
  matrix.editorPlay === 200 && matrix.viewerPlay === 200 && matrix.strangerPlay === 404 && matrix.adminPlay === 404,
  JSON.stringify(matrix))
record('5.1 权限矩阵：write = owner/editor',
  editorPatch.status === 200 && [403, 404].includes(viewerPatch.status) && [403, 404].includes(strangerPatch.status) && [403, 404].includes(adminPatch.status),
  `editor=${editorPatch.status} viewer=${viewerPatch.status} stranger=${strangerPatch.status} admin=${adminPatch.status}`)
record('5.1 平台管理员无业务读权（members/列表）',
  matrix.strangerMembers === 404 && matrix.adminMembers === 404 && matrix.adminList === 0,
  `strangerMembers=${matrix.strangerMembers} adminMembers=${matrix.adminMembers} adminList=${matrix.adminList}`)

const remove = await api(owner.token, 'POST', `/plays/${seed.id}/members/remove/`, { user_ids: [uid(editor)] })
const afterRemove = await state()
record('5.1 移除成员返回 removed', remove.status === 200 && JSON.stringify(remove.body?.data?.removed) === JSON.stringify([uid(editor)]),
  JSON.stringify(remove.body?.data).slice(0, 80))
record('5.1 移除后成员行 status=removed', findMember(afterRemove, seed.id, uid(editor))?.status === 'removed',
  JSON.stringify(findMember(afterRemove, seed.id, uid(editor))))
record('5.1 移除后待处理提案 STALE', afterRemove.proposals.find((p) => p.play_id === seed.id && p.session__user_id === uid(editor))?.status === 'STALE',
  JSON.stringify(afterRemove.proposals))
const removedAccess = await api(editor.token, 'PATCH', `/episodes/${episodeId}/`, { title: '移除后写入' })
const removedRead = await api(editor.token, 'GET', `/plays/${seed.id}/`)
record('5.1 移除后会话只读（读/写均拒绝）', removedRead.status === 404 && [403, 404].includes(removedAccess.status),
  `read=${removedRead.status} write=${removedAccess.status}`)
record('5.1 移除写审计', audits(afterRemove, seed.id, 'member_remove').length === 1,
  JSON.stringify(audits(afterRemove, seed.id, 'member_remove').map((a) => a.target_id)))

// 后端 2026-11-25：被移除成员重新受邀→接受，成员行就地激活（单行模型，不再 500）
const reinvite = await api(owner.token, 'POST', `/plays/${seed.id}/invite/`, { user_ids: [uid(editor)], role: 'editor' })
const reinviteId = reinvite.body?.data?.invitations?.[0]?.id
record('5.1 被移除成员可重新受邀 201', reinvite.status === 201 && Number.isInteger(reinviteId),
  JSON.stringify(reinvite.body).slice(0, 120))
const reaccept = await api(editor.token, 'POST', '/plays/invitations/accept/', { invitation_id: reinviteId })
record('5.1 重新接受邀请 200（修复前 500）', reaccept.status === 200,
  `status=${reaccept.status} ${JSON.stringify(reaccept.body).slice(0, 120)}`)
const afterReaccept = await state()
const rejoinRows = afterReaccept.members.filter((m) => m.play_id === seed.id && m.user_id === uid(editor))
record('5.1 重新加入成员行单行就地激活（role=editor）',
  rejoinRows.length === 1 && rejoinRows[0].status === 'active' && rejoinRows[0].role === 'editor',
  JSON.stringify(rejoinRows))
const acceptAudits = audits(afterReaccept, seed.id, 'member_accept')
const editorAcceptTargets = acceptAudits
  .map((a) => String(a.target_id))
  .filter((t) => t === String(editorInv.id) || t === String(reinviteId))
record('5.1 editor 两次接受各写独立审计（target 不同；viewer 接受另计）',
  editorAcceptTargets.length === 2 && new Set(editorAcceptTargets).size === 2,
  `editor=${JSON.stringify(editorAcceptTargets)} all=${JSON.stringify(acceptAudits.map((a) => a.target_id))}`)

// 再次移除后以 viewer 重新加入：角色以最新邀请为准
await api(owner.token, 'POST', `/plays/${seed.id}/members/remove/`, { user_ids: [uid(editor)] })
const reinviteViewer = await api(owner.token, 'POST', `/plays/${seed.id}/invite/`, { user_ids: [uid(editor)], role: 'viewer' })
const reacceptViewer = await api(editor.token, 'POST', '/plays/invitations/accept/', {
  invitation_id: reinviteViewer.body?.data?.invitations?.[0]?.id,
})
const afterRejoinViewer = await state()
const rejoinViewerRows = afterRejoinViewer.members.filter((m) => m.play_id === seed.id && m.user_id === uid(editor))
record('5.1 重新加入角色以最新邀请为准（editor→viewer）',
  reacceptViewer.status === 200 && rejoinViewerRows.length === 1 &&
    rejoinViewerRows[0].status === 'active' && rejoinViewerRows[0].role === 'viewer',
  JSON.stringify(rejoinViewerRows))

// ================= 5.2 属主转让 =================
const play2Resp = await api(owner.token, 'POST', '/plays/', {
  title: '转让冒烟剧', synopsis: 'owner -> editor', genre: '霸总', total_episodes: 1,
  audit_mode: 'KEY_CHECKPOINTS', redo_granularity: 'SHOT', consistency_mode: 'NONE',
})
const play2 = play2Resp.body?.data
const inv2 = await api(owner.token, 'POST', `/plays/${play2.id}/invite/`, { user_ids: [uid(editor)], role: 'editor' })
const editorInv2 = (await innerList((await api(editor.token, 'GET', '/plays/invitations/')).body)).find((i) => i.play === play2.id)
await api(editor.token, 'POST', '/plays/invitations/accept/', { invitation_id: editorInv2.id })
const transfer = await api(owner.token, 'POST', `/plays/${play2.id}/transfer-ownership/`, { to_user: uid(editor) })
const afterRequest = await state()
record('5.2 转让发起成功（创建待接受邀请）', transfer.status === 200 && transfer.body?.data?.invitation_id > 0,
  JSON.stringify(transfer.body?.data))
record('5.2 发起阶段不改 owner', findPlay(afterRequest, play2.id)?.created_by_id === uid(owner),
  `created_by=${findPlay(afterRequest, play2.id)?.created_by_id}`)
record('5.2 发起写审计', audits(afterRequest, play2.id, 'ownership_transfer_request').length === 1,
  JSON.stringify(audits(afterRequest, play2.id, 'ownership_transfer_request').map((a) => a.target_id)))
const ownerTransfers = (await innerList((await api(editor.token, 'GET', '/plays/invitations/')).body)).filter((i) => i.play === play2.id && i.role === 'owner')
const acceptTransfer = await api(editor.token, 'POST', '/plays/invitations/accept/', { invitation_id: ownerTransfers[0].id })
const afterAccept = await state()
record('5.2 对方接受后 created_by 变更', acceptTransfer.status === 200 && findPlay(afterAccept, play2.id)?.created_by_id === uid(editor),
  `created_by=${findPlay(afterAccept, play2.id)?.created_by_id}`)
record('5.2 接受后成员行互换（editor→owner / 旧 owner→editor）',
  findMember(afterAccept, play2.id, uid(editor))?.role === 'owner' && findMember(afterAccept, play2.id, uid(owner))?.role === 'editor',
  JSON.stringify(afterAccept.members.filter((m) => m.play_id === play2.id)))
record('5.2 接受写审计（含 from/to）',
  audits(afterAccept, play2.id, 'ownership_transfer').some((a) => String(a.detail?.from_user) === String(uid(owner)) && String(a.detail?.to_user) === String(uid(editor))),
  JSON.stringify(audits(afterAccept, play2.id, 'ownership_transfer').map((a) => a.detail)))
record('5.2 旧 owner 降为 editor 仍可写', (await api(owner.token, 'PATCH', `/episodes/${episodeId}/`, { title: '旧 owner 以编辑身份写入' })).status === 200)

// ================= 5.3 平台管理员审核 / 冻结 =================
const play3Resp = await api(owner.token, 'POST', '/plays/', {
  title: '冻结冒烟剧', synopsis: 'freeze -> 4003', genre: '重生', total_episodes: 1,
  audit_mode: 'KEY_CHECKPOINTS', redo_granularity: 'SHOT', consistency_mode: 'NONE',
})
const play3 = play3Resp.body?.data
await api(owner.token, 'POST', '/episodes/', { play: play3.id, episode_number: 1, title: '第1集', synopsis: 'x' })

const reviewDenied = await api(owner.token, 'GET', `/admin/plays/${play3.id}/review/`)
const review1 = await api(admin.token, 'GET', `/admin/plays/${play3.id}/review/`)
record('5.3 审核端点仅平台管理员（普通 owner 403）', reviewDenied.status === 403, `owner=${reviewDenied.status}`)
record('5.3 管理员审核快照可用', review1.status === 200 && review1.body?.data?.id === play3.id && review1.body?.data?.frozen_reason === '',
  `status=${review1.status} frozen=${JSON.stringify(review1.body?.data?.frozen_reason)}`)

const freeze = await api(admin.token, 'POST', `/admin/plays/${play3.id}/freeze/`, { reason: '冒烟：内容待整改' })
const afterFreeze = await state()
record('5.3 冻结成功且快照回显原因', freeze.status === 200 && findPlay(afterFreeze, play3.id)?.frozen_reason === '冒烟：内容待整改',
  JSON.stringify(freeze.body?.data))
record('5.3 审核/冻结写审计', audits(afterFreeze, play3.id, 'play_review').length >= 1 && audits(afterFreeze, play3.id, 'play_freeze').length === 1,
  JSON.stringify(audits(afterFreeze, play3.id).map((a) => a.action)))
const startFrozen = await api(owner.token, 'POST', `/plays/${play3.id}/start/`)
const publishFrozen = await api(owner.token, 'POST', `/plays/${play3.id}/publish/`, {})
record('5.3 冻结后 start/publish → 4003 + play_frozen',
  startFrozen.status === 403 && startFrozen.body?.code === 4003 && startFrozen.body?.reason === 'play_frozen'
  && publishFrozen.status === 403 && publishFrozen.body?.code === 4003,
  `start=${startFrozen.status}/${startFrozen.body?.code}/${startFrozen.body?.reason} publish=${publishFrozen.status}/${publishFrozen.body?.code}`)
const adminPlayAccess = await api(admin.token, 'GET', `/plays/${play3.id}/`)
record('5.3 冻结不解锁管理员业务访问', adminPlayAccess.status === 404, `status=${adminPlayAccess.status}`)

const unfreeze = await api(admin.token, 'POST', `/admin/plays/${play3.id}/unfreeze/`, {})
const afterUnfreeze = await state()
record('5.3 解冻恢复且写审计', unfreeze.status === 200 && findPlay(afterUnfreeze, play3.id)?.frozen_reason === '' && audits(afterUnfreeze, play3.id, 'play_unfreeze').length === 1,
  JSON.stringify(audits(afterUnfreeze, play3.id).map((a) => a.action)))
// 供 UI toast 断言保持冻结
await api(admin.token, 'POST', `/admin/plays/${play3.id}/freeze/`, { reason: '冒烟：前端 4003 提示' })

// ================= UI（真实后端 + 非 mock 前端）=================
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const makeContext = async ({ token, user }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addInitScript(([t, u]) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: t, refreshToken: 'unused', user: u }, version: 0 }))
  }, [token, user])
  return context
}
try {
  // owner：成员页读的是专用端点（回归 {data:[...]} 内层信封）
  const ownerCtx = await makeContext(owner)
  const ownerPage = await ownerCtx.newPage()
  const ownerErrors = []
  ownerPage.on('pageerror', (e) => ownerErrors.push(e.message))
  await ownerPage.goto(`${FRONTEND}/plays/${seed.id}/access`, { waitUntil: 'domcontentloaded' })
  await ownerPage.getByText('当前成员', { exact: false }).first().waitFor({ timeout: 15000 })
  const ownerBody = await ownerPage.locator('#main-content').innerText()
  record('ui: 成员页渲染真实成员行（owner）', ownerBody.includes('smoke_owner') && ownerBody.includes('smoke_viewer'),
    ownerBody.slice(0, 120).replace(/\n/g, ' | '))
  record('ui: owner 可见邀请与转让卡片', ownerBody.includes('邀请成员') && ownerBody.includes('属主转让'))
  record('ui: owner 无页面异常', ownerErrors.length === 0, ownerErrors.join('; ').slice(0, 120))
  await ownerCtx.close()

  // viewer：成员页只读（成员端点可读，管理操作不可见）
  const viewerCtx = await makeContext(viewer)
  const viewerPage = await viewerCtx.newPage()
  await viewerPage.goto(`${FRONTEND}/plays/${seed.id}/access`, { waitUntil: 'domcontentloaded' })
  await viewerPage.getByText('当前成员', { exact: false }).first().waitFor({ timeout: 15000 })
  const viewerBody = await viewerPage.locator('#main-content').innerText()
  record('ui: viewer 成员页只读', viewerBody.includes('smoke_viewer') && !viewerBody.includes('邀请成员') && viewerBody.includes('仅属主可管理成员与转让'),
    viewerBody.slice(0, 120).replace(/\n/g, ' | '))
  await viewerCtx.close()

  // stranger：作品列表为空 + 待接受邀请卡片可显示并接受（回归 my_invitations 内层信封）
  await api(owner.token, 'POST', `/plays/${seed.id}/invite/`, { user_ids: [uid(stranger)], role: 'viewer' })
  const strangerCtx = await makeContext(stranger)
  const strangerPage = await strangerCtx.newPage()
  await strangerPage.goto(`${FRONTEND}/plays`, { waitUntil: 'domcontentloaded' })
  await strangerPage.getByText('待接受的邀请', { exact: false }).first().waitFor({ timeout: 15000 })
  // 卡片标题先于邀请数据渲染（loading 态），等剧名出现后再断言正文
  await strangerPage.getByText(seed.title, { exact: false }).first().waitFor({ timeout: 15000 })
  const strangerBody = await strangerPage.locator('#main-content').innerText()
  record('ui: 非成员作品列表为空（服务端过滤）', strangerBody.includes('暂无短剧') || (await strangerPage.locator('.sp-work-grid > li').count()) === 0,
    strangerBody.slice(0, 100).replace(/\n/g, ' | '))
  record('ui: 邀请卡片显示剧名', strangerBody.includes(seed.title), strangerBody.slice(0, 160).replace(/\n/g, ' | '))
  await strangerPage.getByRole('button', { name: '接受邀请' }).first().click()
  await strangerPage.waitForURL(new RegExp(`/plays/${seed.id}$`), { timeout: 15000 })
  const afterUiAccept = await state()
  record('ui: 接受邀请后成为 viewer 成员', findMember(afterUiAccept, seed.id, uid(stranger))?.role === 'viewer' && findMember(afterUiAccept, seed.id, uid(stranger))?.status === 'active',
    JSON.stringify(findMember(afterUiAccept, seed.id, uid(stranger))))
  await strangerCtx.close()

  // admin：菜单入口 + 审核快照渲染 + 业务列表为空
  const adminCtx = await makeContext(admin)
  const adminPage = await adminCtx.newPage()
  await adminPage.goto(`${FRONTEND}/create`, { waitUntil: 'domcontentloaded' })
  await sleep(800)
  await adminPage.locator('nav.sp-rail button[aria-haspopup="menu"]').click()
  await adminPage.locator('.ant-dropdown-menu').first().waitFor({ state: 'visible', timeout: 5000 })
  const adminMenu = await adminPage.locator('.ant-dropdown-menu').first().innerText()
  record('ui: 平台管理员可见管理员审核菜单', adminMenu.includes('管理员审核'), adminMenu.replace(/\n/g, ' | '))
  await adminPage.keyboard.press('Escape')
  await adminPage.goto(`${FRONTEND}/plays`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByText('我的作品', { exact: false }).first().waitFor({ timeout: 15000 })
  await sleep(600)
  const adminCards = await adminPage.locator('.sp-work-grid > li').count()
  record('ui: 平台管理员业务列表为空', adminCards === 0, `cards=${adminCards}`)
  await adminPage.goto(`${FRONTEND}/admin/review`, { waitUntil: 'domcontentloaded' })
  await adminPage.locator('input[placeholder="例如：3"]').fill(String(play3.id))
  await adminPage.getByRole('button', { name: '加载审核快照' }).click()
  await adminPage.getByText(play3.title, { exact: false }).first().waitFor({ timeout: 15000 })
  const reviewBody = await adminPage.locator('#main-content').innerText()
  record('ui: 审核快照渲染冻结原因', reviewBody.includes('该作品已被冻结') && reviewBody.includes('冒烟：前端 4003 提示'),
    reviewBody.slice(0, 140).replace(/\n/g, ' | '))
  await adminCtx.close()

  // owner：冻结剧点「启动生成」→ toast 展示后端冻结原因
  const frozenCtx = await makeContext(owner)
  const frozenPage = await frozenCtx.newPage()
  await frozenPage.goto(`${FRONTEND}/plays/${play3.id}`, { waitUntil: 'domcontentloaded' })
  const startBtn = frozenPage.getByRole('button', { name: '启动生成' })
  await startBtn.waitFor({ timeout: 15000 })
  await startBtn.click()
  await sleep(700)
  const toast = await frozenPage.locator('.ant-message').innerText().catch(() => '')
  record('ui: 冻结后启动 toast 展示 4003 原因', toast.includes('冻结'), toast.replace(/\n/g, ' | ').slice(0, 120))
  await frozenCtx.close()
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)