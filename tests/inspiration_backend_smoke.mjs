/**
 * 灵感库真实后端验收（frontend-inspiration-library-consumption 任务 3.2）：
 * VITE_USE_MOCK=false + 隔离 Django（tests/smoke_inspiration.py）。
 *
 * 覆盖：
 *   - 可见性：GLOBAL 全员可读；PLAY 级本剧成员可读（owner/editor/viewer）；非成员 `?play=` 空数组；
 *     管理员全量；详情不可见 404
 *   - 过滤：play（非数字空集）/category/q（content 与 category 原始值）；排序 -rating,-created_at
 *   - 权限矩阵（真实 perform_create/_check_write）：owner/editor/viewer/非成员/管理员 →
 *     GLOBAL 新建仅管理员、PLAY 级新建 owner/editor/管理员、维护按创建者本人 / GLOBAL 管理员 /
 *     PLAY 级 can_write_play（管理员对他人 PLAY 级无绕过）、删除 204、只读字段 source/used_count 被忽略
 *   - 校验 400：空/空白/缺失/超长 content、rating 0/6/3.5、非法 category、非法 play；
 *     校验先于权限（可见对象的 400 优先于 403），权限/可见性先于写校验（404 优先）
 *   - dvadmin 信封：{code,msg,page,limit,total,data} 与字段集合；分页第 1/2 页；
 *     前端 inspirationApi.list() 经 fetchAll 跨页拉全量
 *   - UI 消费真实数据：owner 列表可见性与字段、页面新建/编辑/删除、viewer 只读禁用、
 *     管理员全局视图与 28 条分页全量
 *
 * 用法：node tests/inspiration_backend_smoke.mjs <backend-url> <frontend-url>
 *   （scripts/smoke_backend_runner.mjs SUITES：args: (be, fe) => [be, fe]）
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const BACKEND = process.argv[2] ?? 'http://127.0.0.1:8018'
const FRONTEND = process.argv[3] ?? 'http://localhost:5200'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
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

const dataOf = (body) => body?.data ?? body
const rowsOf = (body) => {
  const d = body?.data
  if (Array.isArray(d)) return d
  if (Array.isArray(d?.results)) return d.results
  if (Array.isArray(d?.data)) return d.data
  return []
}
const state = async () => (await (await fetch(`${BACKEND}/__smoke__/db`)).json())
const sortedIds = (rows) => rows.map((r) => r.id).sort((a, b) => a - b)

async function injectAuth(context, auth) {
  await context.addInitScript(({ token, refreshToken, user }) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token, refreshToken, user },
      version: 0,
    }))
  }, auth)
}

// 账号与口令以 seeder 状态端点为单一来源，避免与 smoke_inspiration.py 常量漂移
const st = await state()
const PASSWORD = st.password

const owner = await login(st.users.owner.username)
const editor = await login(st.users.editor.username)
const viewer = await login(st.users.viewer.username)
const stranger = await login(st.users.stranger.username)
const admin = await login(st.users.admin.username)

const ids = st.ids
const PLAY1 = ids.play1
const PLAY2 = ids.play2
const PLAY1_TITLE = st.plays?.find((p) => p.id === PLAY1)?.title ?? ''
const SEED_IDS = Object.values(ids).filter((v) => typeof v === 'number')
const GLOBAL_IDS = [ids.g_admin_plot_twist, ids.g_admin_dialogue, ids.g_owner_scene].sort((a, b) => a - b)
const PLAY1_IDS = [ids.p1_owner_scene, ids.p1_owner_character, ids.p1_owner_dialogue].sort((a, b) => a - b)

record('seed', Boolean(PLAY1 && PLAY2 && ids.g_admin_plot_twist && ids.p1_owner_scene && ids.p2_stranger_plot), `play1=${PLAY1} play2=${PLAY2} ids=${SEED_IDS.length}`)

const FIELD_KEYS = 'category,content,created_at,id,play,rating,source,updated_at,used_count,user'

// ================= 1. 信封 / 可见性 / 排序 / 过滤 =================
const anon = await api(null, 'GET', '/inspirations/')
record('anonymous-401', anon.status === 401 && anon.body?.code === 4010, `status=${anon.status} code=${anon.body?.code} msg=${anon.body?.msg}`)

const adminList = await api(admin.token, 'GET', '/inspirations/')
const adminRows = rowsOf(adminList.body)
const adminOrder = adminRows.map((r) => r.id)
const expectedAdminOrder = [
  ids.p1_owner_scene, ids.g_admin_plot_twist, ids.p1_owner_dialogue, ids.p2_stranger_plot,
  ids.g_admin_dialogue, ids.p1_owner_character, ids.g_owner_scene, ids.p2_stranger_other,
]
const firstRow = adminRows[0]
record('envelope-and-fields',
  adminList.status === 200 && adminList.body?.code === 2000 && adminList.body?.msg === 'ok' &&
    adminList.body?.page === 1 && adminList.body?.limit === 20 && adminList.body?.total === 8 &&
    Array.isArray(adminList.body?.data) && Object.keys(firstRow ?? {}).sort().join(',') === FIELD_KEYS,
  `keys=${Object.keys(firstRow ?? {}).sort().join(',')}`)
record('admin-list-order-rating-created',
  JSON.stringify(adminOrder) === JSON.stringify(expectedAdminOrder),
  `order=${adminOrder.join(',')} expect=${expectedAdminOrder.join(',')}`)
record('row-real-fields',
  firstRow?.content === '本剧灵感：雨夜天台对峙，镜头从中景推到特写' && firstRow?.category === 'scene' &&
    firstRow?.source === 'manual' && firstRow?.rating === 5 && firstRow?.used_count === 3 &&
    firstRow?.play === PLAY1 && firstRow?.user === owner.user.id,
  JSON.stringify({ content: firstRow?.content?.slice(0, 8), category: firstRow?.category, source: firstRow?.source, rating: firstRow?.rating, used: firstRow?.used_count, play: firstRow?.play }))

const ownerList = await api(owner.token, 'GET', '/inspirations/')
const ownerRows = rowsOf(ownerList.body)
record('owner-list-visible-global-and-play1',
  ownerList.status === 200 && ownerList.body?.total === 6 &&
    JSON.stringify(sortedIds(ownerRows)) === JSON.stringify([...GLOBAL_IDS, ...PLAY1_IDS].sort((a, b) => a - b)) &&
    JSON.stringify(ownerRows.map((r) => r.id)) === JSON.stringify([ids.p1_owner_scene, ids.g_admin_plot_twist, ids.p1_owner_dialogue, ids.g_admin_dialogue, ids.p1_owner_character, ids.g_owner_scene]),
  `ids=${ownerRows.map((r) => r.id).join(',')}`)

const viewerList = await api(viewer.token, 'GET', '/inspirations/')
record('viewer-list-member-readable', viewerList.status === 200 && viewerList.body?.total === 6, `total=${viewerList.body?.total}`)

const strangerList = await api(stranger.token, 'GET', '/inspirations/')
const strangerIds = sortedIds(rowsOf(strangerList.body))
const expectedStranger = [...GLOBAL_IDS, ids.p2_stranger_plot, ids.p2_stranger_other].sort((a, b) => a - b)
record('stranger-list-global-and-play2',
  strangerList.status === 200 && strangerList.body?.total === 5 && JSON.stringify(strangerIds) === JSON.stringify(expectedStranger),
  `total=${strangerList.body?.total} ids=${strangerIds.join(',')}`)

const strangerPlay1 = await api(stranger.token, 'GET', `/inspirations/?play=${PLAY1}`)
record('nonmember-play-query-empty', strangerPlay1.status === 200 && strangerPlay1.body?.total === 0 && rowsOf(strangerPlay1.body).length === 0, `total=${strangerPlay1.body?.total}`)

const filterPlay = await api(owner.token, 'GET', `/inspirations/?play=${PLAY1}`)
record('filter-play', filterPlay.status === 200 && filterPlay.body?.total === 3 && JSON.stringify(sortedIds(rowsOf(filterPlay.body))) === JSON.stringify(PLAY1_IDS), `total=${filterPlay.body?.total}`)
const filterBadPlay = await api(owner.token, 'GET', '/inspirations/?play=abc')
record('filter-non-digit-play-empty', filterBadPlay.status === 200 && filterBadPlay.body?.total === 0, `total=${filterBadPlay.body?.total}`)
const filterCat = await api(owner.token, 'GET', '/inspirations/?category=dialogue')
record('filter-category', filterCat.status === 200 && filterCat.body?.total === 2 && JSON.stringify(sortedIds(rowsOf(filterCat.body))) === JSON.stringify([ids.g_admin_dialogue, ids.p1_owner_dialogue].sort((a, b) => a - b)), `total=${filterCat.body?.total}`)
const filterQContent = await api(owner.token, 'GET', `/inspirations/?q=${encodeURIComponent('雨夜')}`)
record('filter-q-content', filterQContent.status === 200 && filterQContent.body?.total === 1 && rowsOf(filterQContent.body)[0]?.id === ids.p1_owner_scene, `total=${filterQContent.body?.total}`)
const filterQOwner = await api(owner.token, 'GET', '/inspirations/?q=plot_twist')
const filterQAdmin = await api(admin.token, 'GET', '/inspirations/?q=plot_twist')
record('filter-q-raw-category',
  filterQOwner.status === 200 && filterQOwner.body?.total === 1 && rowsOf(filterQOwner.body)[0]?.id === ids.g_admin_plot_twist &&
    filterQAdmin.status === 200 && filterQAdmin.body?.total === 2,
  `owner=${filterQOwner.body?.total} admin=${filterQAdmin.body?.total}`)

// ================= 2. 权限矩阵（真实 perform_create / _check_write） =================
const createdOwner = await api(owner.token, 'POST', '/inspirations/', {
  play: PLAY1, category: 'scene', content: '  owner 新建的真实后端灵感  ', rating: 4,
})
const createdOwnerRow = dataOf(createdOwner.body)
record('owner-create-play1-201',
  createdOwner.status === 201 && createdOwnerRow?.play === PLAY1 && createdOwnerRow?.user === owner.user.id &&
    createdOwnerRow?.source === 'manual' && createdOwnerRow?.used_count === 0 && createdOwnerRow?.rating === 4 &&
    createdOwnerRow?.content === 'owner 新建的真实后端灵感',
  `status=${createdOwner.status} id=${createdOwnerRow?.id} content="${createdOwnerRow?.content}"`)

const ownerPlay2 = await api(owner.token, 'POST', '/inspirations/', { play: PLAY2, category: 'other', content: 'owner 越权 play2', rating: 3 })
record('owner-create-other-play-403', ownerPlay2.status === 403 && ownerPlay2.body?.msg === '对该短剧只有只读权限，不能创建灵感', `status=${ownerPlay2.status} msg=${ownerPlay2.body?.msg}`)
const ownerGlobal = await api(owner.token, 'POST', '/inspirations/', { play: null, category: 'other', content: 'owner 越权全局', rating: 3 })
record('owner-create-global-403', ownerGlobal.status === 403 && ownerGlobal.body?.msg === '仅平台管理员可创建全局灵感', `status=${ownerGlobal.status} msg=${ownerGlobal.body?.msg}`)

const createdEditor = await api(editor.token, 'POST', '/inspirations/', { play: PLAY1, category: 'dialogue', content: 'editor 新建的真实后端灵感', rating: 3 })
const createdEditorRow = dataOf(createdEditor.body)
record('editor-create-play1-201', createdEditor.status === 201 && createdEditorRow?.play === PLAY1 && createdEditorRow?.user === editor.user.id, `status=${createdEditor.status} id=${createdEditorRow?.id}`)

const viewerCreate = await api(viewer.token, 'POST', '/inspirations/', { play: PLAY1, category: 'other', content: 'viewer 越权新建', rating: 3 })
record('viewer-create-play1-403', viewerCreate.status === 403 && viewerCreate.body?.msg === '对该短剧只有只读权限，不能创建灵感', `status=${viewerCreate.status}`)
const strangerCreate = await api(stranger.token, 'POST', '/inspirations/', { play: PLAY1, category: 'other', content: 'stranger 越权新建', rating: 3 })
record('stranger-create-play1-403', strangerCreate.status === 403 && strangerCreate.body?.msg === '对该短剧只有只读权限，不能创建灵感', `status=${strangerCreate.status}`)

const adminGlobalCreate = await api(admin.token, 'POST', '/inspirations/', { play: null, category: 'other', content: '管理员新建全局真实后端', rating: 2 })
const adminGlobalRow = dataOf(adminGlobalCreate.body)
record('admin-create-global-201',
  adminGlobalCreate.status === 201 && adminGlobalRow?.play === null && adminGlobalRow?.user === admin.user.id && adminGlobalRow?.source === 'manual',
  `status=${adminGlobalCreate.status} id=${adminGlobalRow?.id}`)
const adminPlayCreate = await api(admin.token, 'POST', '/inspirations/', { play: PLAY2, category: 'other', content: '管理员为他人短剧代建', rating: 2 })
const adminPlayRow = dataOf(adminPlayCreate.body)
record('admin-create-play1-any-play-201', adminPlayCreate.status === 201 && adminPlayRow?.play === PLAY2, `status=${adminPlayCreate.status} id=${adminPlayRow?.id}`)

const adminReadP1 = await api(admin.token, 'GET', `/inspirations/${ids.p1_owner_scene}/`)
record('admin-read-invisible-play-item-200', adminReadP1.status === 200 && dataOf(adminReadP1.body)?.id === ids.p1_owner_scene, `status=${adminReadP1.status}`)
const adminPatchP1 = await api(admin.token, 'PATCH', `/inspirations/${ids.p1_owner_scene}/`, { content: '管理员越权修改他人短剧灵感', category: 'scene', rating: 5 })
record('admin-no-bypass-patch-play-403', adminPatchP1.status === 403 && adminPatchP1.body?.msg === '对该短剧只有只读权限，不能维护灵感', `status=${adminPatchP1.status} msg=${adminPatchP1.body?.msg}`)
const adminDeleteP1 = await api(admin.token, 'DELETE', `/inspirations/${ids.p1_owner_scene}/`)
record('admin-no-bypass-delete-play-403', adminDeleteP1.status === 403 && adminDeleteP1.body?.msg === '对该短剧只有只读权限，不能维护灵感', `status=${adminDeleteP1.status}`)

// GLOBAL 维护：创建者本人（owner 非管理员）放行；其他普通用户 403；管理员可维护
const ownerOwnGlobalPatch = await api(owner.token, 'PATCH', `/inspirations/${ids.g_owner_scene}/`, { content: '全局灵感：医院走廊夜戏冷光长镜头跟随（创建者维护）', category: 'scene', rating: 4 })
record('creator-patch-own-global-200', ownerOwnGlobalPatch.status === 200 && dataOf(ownerOwnGlobalPatch.body)?.rating === 4, `status=${ownerOwnGlobalPatch.status}`)
const adminPatchOtherGlobal = await api(admin.token, 'PATCH', `/inspirations/${ids.g_owner_scene}/`, { content: '全局灵感：医院走廊夜戏冷光长镜头跟随（管理员维护）', category: 'scene', rating: 3 })
record('admin-patch-global-200', adminPatchOtherGlobal.status === 200 && dataOf(adminPatchOtherGlobal.body)?.content.includes('管理员维护'), `status=${adminPatchOtherGlobal.status}`)
const ownerPatchAdminGlobal = await api(owner.token, 'PATCH', `/inspirations/${ids.g_admin_plot_twist}/`, { content: 'owner 越权改管理员全局', category: 'plot_twist', rating: 5 })
record('owner-patch-others-global-403', ownerPatchAdminGlobal.status === 403 && ownerPatchAdminGlobal.body?.msg === '仅平台管理员可维护全局灵感', `status=${ownerPatchAdminGlobal.status} msg=${ownerPatchAdminGlobal.body?.msg}`)
const editorPatchGlobal = await api(editor.token, 'PATCH', `/inspirations/${ids.g_admin_dialogue}/`, { content: 'editor 越权改全局', category: 'dialogue', rating: 4 })
record('editor-patch-global-403', editorPatchGlobal.status === 403 && editorPatchGlobal.body?.msg === '仅平台管理员可维护全局灵感', `status=${editorPatchGlobal.status}`)

// PLAY 级维护：editor 可改；viewer 403；非成员 404；只读字段被忽略
const editorPatchP1 = await api(editor.token, 'PATCH', `/inspirations/${ids.p1_owner_character}/`, {
  content: '编辑者修改：霸总说话短促，先给结论再解释', category: 'character', rating: 4, source: 'agent', used_count: 99,
})
const editorPatchRow = dataOf(editorPatchP1.body)
record('editor-patch-play-item-ro-fields-ignored',
  editorPatchP1.status === 200 && editorPatchRow?.content === '编辑者修改：霸总说话短促，先给结论再解释' &&
    editorPatchRow?.rating === 4 && editorPatchRow?.source === 'manual' && editorPatchRow?.used_count === 0,
  `status=${editorPatchP1.status} source=${editorPatchRow?.source} used=${editorPatchRow?.used_count}`)

const viewerPatchP1 = await api(viewer.token, 'PATCH', `/inspirations/${ids.p1_owner_scene}/`, { content: 'viewer 越权修改', category: 'scene', rating: 5 })
record('viewer-patch-player-item-403', viewerPatchP1.status === 403 && viewerPatchP1.body?.msg === '对该短剧只有只读权限，不能维护灵感', `status=${viewerPatchP1.status} msg=${viewerPatchP1.body?.msg}`)
const viewerDeleteP1 = await api(viewer.token, 'DELETE', `/inspirations/${ids.p1_owner_scene}/`)
record('viewer-delete-others-403', viewerDeleteP1.status === 403 && viewerDeleteP1.body?.msg === '对该短剧只有只读权限，不能维护灵感', `status=${viewerDeleteP1.status}`)

const strangerGetP1 = await api(stranger.token, 'GET', `/inspirations/${ids.p1_owner_scene}/`)
record('stranger-detail-404', strangerGetP1.status === 404 && strangerGetP1.body?.code === 4040, `status=${strangerGetP1.status} code=${strangerGetP1.body?.code} msg=${strangerGetP1.body?.msg}`)
const strangerPatchP1 = await api(stranger.token, 'PATCH', `/inspirations/${ids.p1_owner_scene}/`, { content: 'stranger 越权修改', category: 'scene', rating: 5 })
const strangerDeleteP1 = await api(stranger.token, 'DELETE', `/inspirations/${ids.p1_owner_scene}/`)
record('stranger-write-404', strangerPatchP1.status === 404 && strangerDeleteP1.status === 404, `patch=${strangerPatchP1.status} delete=${strangerDeleteP1.status}`)

// 删除：viewer 403（保留条目）→ editor 204（创建者本人；或本剧可写成员）
const viewerDeleteCreated = await api(viewer.token, 'DELETE', `/inspirations/${createdOwnerRow?.id}/`)
const afterViewerDelete = await api(owner.token, 'GET', `/inspirations/${createdOwnerRow?.id}/`)
record('viewer-delete-created-403-kept', viewerDeleteCreated.status === 403 && afterViewerDelete.status === 200, `del=${viewerDeleteCreated.status} get=${afterViewerDelete.status}`)
const editorDeleteCreated = await api(editor.token, 'DELETE', `/inspirations/${createdOwnerRow?.id}/`)
const afterEditorDelete = await api(owner.token, 'GET', `/inspirations/${createdOwnerRow?.id}/`)
record('editor-delete-creator-item-204', editorDeleteCreated.status === 204 && afterEditorDelete.status === 404, `del=${editorDeleteCreated.status} get=${afterEditorDelete.status}`)
const ownerDeleteEditorItem = await api(owner.token, 'DELETE', `/inspirations/${createdEditorRow?.id}/`)
record('owner-delete-member-item-204', ownerDeleteEditorItem.status === 204, `del=${ownerDeleteEditorItem.status}`)

// 清理管理员在权限段创建的两条记录（保持后续计数与种子一致），验证创建者本人删除 204
const adminDelGlobal = await api(admin.token, 'DELETE', `/inspirations/${adminGlobalRow?.id}/`)
const adminDelPlay = await api(admin.token, 'DELETE', `/inspirations/${adminPlayRow?.id}/`)
record('admin-delete-own-204-cleanup', adminDelGlobal.status === 204 && adminDelPlay.status === 204, `global=${adminDelGlobal.status} play=${adminDelPlay.status}`)

// ================= 3. 校验 400（DRF 文案 + dvadmin 错误信封） =================
const expectValidation = async (token, method, path, payload, field, message) => {
  const res = await api(token, method, path, payload)
  const errs = res.body?.data?.errors?.[field]
  return {
    ok: res.status === 400 && res.body?.code === 4000 && res.body?.msg === '参数校验失败' && Array.isArray(errs) && errs[0] === message,
    detail: `status=${res.status} code=${res.body?.code} msg=${res.body?.msg} ${field}=${JSON.stringify(errs)}`,
  }
}
const base = { play: PLAY1, category: 'other', content: '校验夹具内容', rating: 3 }

const vMissing = await expectValidation(owner.token, 'POST', '/inspirations/', { play: PLAY1, category: 'other', rating: 3 }, 'content', 'This field is required.')
record('validate-missing-content-400', vMissing.ok, vMissing.detail)
const vBlank = await expectValidation(owner.token, 'POST', '/inspirations/', { ...base, content: '   ' }, 'content', 'This field may not be blank.')
record('validate-blank-content-400', vBlank.ok, vBlank.detail)
const vLong = await expectValidation(owner.token, 'POST', '/inspirations/', { ...base, content: 'a'.repeat(2001) }, 'content', 'Ensure this field has no more than 2000 characters.')
record('validate-long-content-400', vLong.ok, vLong.detail)
const vRating0 = await expectValidation(owner.token, 'POST', '/inspirations/', { ...base, rating: 0 }, 'rating', '评分须为 1-5 的整数')
record('validate-rating-0-400', vRating0.ok, vRating0.detail)
const vRatingNeg = await expectValidation(owner.token, 'POST', '/inspirations/', { ...base, rating: -1 }, 'rating', 'Ensure this value is greater than or equal to 0.')
record('validate-rating-neg-400', vRatingNeg.ok, vRatingNeg.detail)
// 隔离后端为 SQLite：PositiveSmallIntegerField 上限随 DB 为 64 位（>32767 不走 max_value 校验，落到 validate_rating）
const vRatingHuge = await expectValidation(owner.token, 'POST', '/inspirations/', { ...base, rating: 32768 }, 'rating', '评分须为 1-5 的整数')
record('validate-rating-32768-400', vRatingHuge.ok, vRatingHuge.detail)
const vRating6 = await expectValidation(owner.token, 'POST', '/inspirations/', { ...base, rating: 6 }, 'rating', '评分须为 1-5 的整数')
record('validate-rating-6-400', vRating6.ok, vRating6.detail)
// 内容长度按 Unicode code point 计数（Python len）：1001 个 emoji = 1001 字（JS length 2002）应通过，2001 个应 400
const emojiContent = '😀'.repeat(1001)
const emojiCreate = await api(owner.token, 'POST', '/inspirations/', { ...base, content: emojiContent })
const emojiRow = dataOf(emojiCreate.body)
record('validate-emoji-code-point-length-201', emojiCreate.status === 201 && emojiRow?.content === emojiContent, `status=${emojiCreate.status} jsLen=${emojiContent.length}`)
if (emojiRow?.id) await api(owner.token, 'DELETE', `/inspirations/${emojiRow.id}/`)
const vEmojiTooLong = await expectValidation(owner.token, 'POST', '/inspirations/', { ...base, content: '😀'.repeat(2001) }, 'content', 'Ensure this field has no more than 2000 characters.')
record('validate-emoji-over-2000-400', vEmojiTooLong.ok, vEmojiTooLong.detail)
const vRatingFloat = await expectValidation(owner.token, 'POST', '/inspirations/', { ...base, rating: 3.5 }, 'rating', 'A valid integer is required.')
record('validate-rating-float-400', vRatingFloat.ok, vRatingFloat.detail)
const vCategory = await expectValidation(owner.token, 'POST', '/inspirations/', { ...base, category: 'nope' }, 'category', '"nope" is not a valid choice.')
record('validate-category-choice-400', vCategory.ok, vCategory.detail)
const vPlay = await expectValidation(owner.token, 'POST', '/inspirations/', { ...base, play: 999999 }, 'play', 'Invalid pk "999999" - object does not exist.')
record('validate-play-pk-400', vPlay.ok, vPlay.detail)
const vPatchBlank = await expectValidation(owner.token, 'PATCH', `/inspirations/${ids.p1_owner_scene}/`, { content: '' }, 'content', 'This field may not be blank.')
record('validate-patch-blank-400', vPatchBlank.ok, vPatchBlank.detail)
const vPatchRating = await expectValidation(owner.token, 'PATCH', `/inspirations/${ids.p1_owner_scene}/`, { content: '合法内容', rating: 0 }, 'rating', '评分须为 1-5 的整数')
record('validate-patch-rating-400', vPatchRating.ok, vPatchRating.detail)

// 校验顺序：is_valid 先于 perform_create（viewer 不可写但内容非法 → 400）；非成员 PATCH 先 404
const vViewerInvalid = await expectValidation(viewer.token, 'POST', '/inspirations/', { ...base, content: '  ' }, 'content', 'This field may not be blank.')
record('validation-before-permission-post', vViewerInvalid.ok, vViewerInvalid.detail)
const vStrangerInvalidPatch = await api(stranger.token, 'PATCH', `/inspirations/${ids.p1_owner_scene}/`, { rating: 0 })
record('stranger-invalid-patch-404-first', vStrangerInvalidPatch.status === 404, `status=${vStrangerInvalidPatch.status}`)

// 缺省字段：category 默认 other、rating 默认 3、source manual、used_count 0
const defaultsCreate = await api(owner.token, 'POST', '/inspirations/', { play: PLAY1, content: '最小字段创建默认值' })
const defaultsRow = dataOf(defaultsCreate.body)
record('defaults-category-rating',
  defaultsCreate.status === 201 && defaultsRow?.category === 'other' && defaultsRow?.rating === 3 && defaultsRow?.source === 'manual' && defaultsRow?.used_count === 0,
  `status=${defaultsCreate.status} category=${defaultsRow?.category} rating=${defaultsRow?.rating}`)
if (defaultsRow?.id) await api(owner.token, 'DELETE', `/inspirations/${defaultsRow.id}/`)

// ================= 4. 分页 + fetchAll =================
let paginationCreated = 0
for (let i = 0; i < 20; i += 1) {
  const res = await api(stranger.token, 'POST', '/inspirations/', { play: PLAY2, category: 'other', content: `分页夹具 ${i}`, rating: 2 })
  if (res.status === 201) paginationCreated += 1
}
record('pagination-seed-created', paginationCreated === 20, `created=${paginationCreated}`)

const page1 = await api(admin.token, 'GET', `/inspirations/?play=${PLAY2}&page=1`)
const page2 = await api(admin.token, 'GET', `/inspirations/?play=${PLAY2}&page=2`)
record('pagination-envelope-pages',
  page1.status === 200 && page1.body?.page === 1 && page1.body?.limit === 20 && page1.body?.total === 22 && rowsOf(page1.body).length === 20 &&
    page2.status === 200 && page2.body?.page === 2 && page2.body?.total === 22 && rowsOf(page2.body).length === 2,
  `p1=${rowsOf(page1.body).length}/${page1.body?.total} p2=${rowsOf(page2.body).length}`)
const allAfter = await api(admin.token, 'GET', '/inspirations/')
record('pagination-admin-total-28',
  allAfter.status === 200 && allAfter.body?.total === 28 && rowsOf(allAfter.body).length === 20,
  `total=${allAfter.body?.total} page1=${rowsOf(allAfter.body).length}`)

// ================= 5. UI 消费真实数据（Vite 代理 → 隔离后端） =================
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const waitRowCount = (page, n, timeout = 20000) =>
    page.waitForFunction((count) => document.body.innerText.includes(`共 ${count} 条`), n, { timeout })
  const waitBodyText = (page, text, timeout = 20000) =>
    page.waitForFunction((t) => document.body.innerText.includes(t), text, { timeout })
  const waitNoBodyText = (page, text, timeout = 20000) =>
    page.waitForFunction((t) => !document.body.innerText.includes(t), text, { timeout })
  const waitToast = (page, text) => page.getByText(text, { exact: true }).first().waitFor({ timeout: 15000 })

  // ---- owner：列表字段 + fetchAll 全量 + 页面新建 / 编辑 / 删除 ----
  const ctxOwner = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(ctxOwner, owner)
  const ownerPage = await ctxOwner.newPage()
  const ownerErrors = []
  ownerPage.on('pageerror', (e) => ownerErrors.push(e.stack || e.message || String(e)))

  // 在应用真实模块实例里调用 inspirationApi.list()：验证前端 API 消费真实后端（owner 可见 6 条）
  await ownerPage.goto(`${FRONTEND}/create`, { waitUntil: 'domcontentloaded' })
  await ownerPage.locator('a.cr-insp-link').waitFor({ timeout: 20000 })
  const fetched = await ownerPage.evaluate(async () => {
    const { inspirationApi } = await import('/src/api/inspiration.ts')
    const all = await inspirationApi.list()
    return { len: all.length, unique: new Set(all.map((r) => r.id)).size }
  })
  record('api-list-owner-via-frontend-real-backend', fetched.len === 6 && fetched.unique === 6, JSON.stringify(fetched))

  await ownerPage.goto(`${FRONTEND}/inspirations?play=${PLAY1}&scope=all`, { waitUntil: 'domcontentloaded' })
  await ownerPage.getByRole('heading', { name: '灵感库', level: 1 }).waitFor({ timeout: 20000 })
  await waitRowCount(ownerPage, 6)
  await waitBodyText(ownerPage, '全局灵感：每集结尾先抛未解问题')
  await waitNoBodyText(ownerPage, '他人短剧灵感')
  const rowScene = ownerPage.locator('tr.ant-table-row', { hasText: '本剧灵感：雨夜天台对峙' })
  const sceneText = await rowScene.innerText()
  const sceneRating = await rowScene.locator('.sp-insp-rating').getAttribute('aria-label')
  record('ui-owner-list-scope-and-fields',
    sceneText.includes('场景') && sceneText.includes('手动') && sceneText.includes(PLAY1_TITLE) &&
      sceneRating === '评分 5' && (await rowScene.locator('td').nth(4).innerText()).trim() === '3',
    `rating=${sceneRating} play=${PLAY1_TITLE}`)

  // 新建（真实 POST 201 → 刷新）
  await ownerPage.getByRole('button', { name: /新建灵感/ }).click()
  let modal = ownerPage.locator('.ant-modal:visible')
  await modal.getByText('新建灵感', { exact: true }).waitFor({ timeout: 10000 })
  const modalPlay = await modal.locator('.ant-select').first().locator('.ant-select-content').innerText()
  await modal.getByLabel('灵感内容').fill('真实后端冒烟：owner 通过页面新建的灵感')
  await modal.getByRole('combobox', { name: '灵感分类' }).click()
  await ownerPage.locator('.ant-select-dropdown:visible').getByText('角色', { exact: true }).click()
  await modal.getByLabel('评分').fill('4')
  await modal.getByRole('button', { name: /保\s*存/ }).click()
  await waitToast(ownerPage, '灵感已创建')
  await waitRowCount(ownerPage, 7)
  await waitBodyText(ownerPage, '真实后端冒烟：owner 通过页面新建的灵感')
  record('ui-owner-create-real-backend', modalPlay === PLAY1_TITLE, `defaultPlay=${modalPlay} expect=${PLAY1_TITLE}`)

  // 编辑（真实 PATCH 200 → 刷新）
  await ownerPage.locator('tr.ant-table-row', { hasText: '真实后端冒烟：owner 通过页面新建的灵感' }).getByRole('button', { name: /编\s*辑/ }).click()
  modal = ownerPage.locator('.ant-modal:visible')
  await modal.getByText('编辑灵感', { exact: true }).waitFor({ timeout: 10000 })
  await modal.getByLabel('灵感内容').fill('真实后端冒烟：owner 通过页面编辑后的灵感')
  await modal.getByLabel('评分').fill('5')
  await modal.getByRole('button', { name: /保\s*存/ }).click()
  await waitToast(ownerPage, '灵感已保存')
  await waitBodyText(ownerPage, '真实后端冒烟：owner 通过页面编辑后的灵感')
  await waitNoBodyText(ownerPage, '真实后端冒烟：owner 通过页面新建的灵感')
  const editedRating = await ownerPage.locator('tr.ant-table-row', { hasText: '真实后端冒烟：owner 通过页面编辑后的灵感' }).locator('.sp-insp-rating').getAttribute('aria-label')
  record('ui-owner-edit-real-backend', editedRating === '评分 5', `rating=${editedRating}`)

  // 删除（真实 DELETE 204 + AsyncPopconfirm → 刷新）
  const delRow = ownerPage.locator('tr.ant-table-row', { hasText: '真实后端冒烟：owner 通过页面编辑后的灵感' })
  await delRow.getByRole('button', { name: /删\s*除/ }).click()
  const pop = ownerPage.locator('.ant-popover:visible')
  await pop.getByText('删除后不可恢复，确定删除这条灵感吗？').waitFor({ timeout: 8000 })
  await pop.getByRole('button', { name: /删\s*除/ }).click()
  await waitToast(ownerPage, '灵感已删除')
  await waitRowCount(ownerPage, 6)
  await waitNoBodyText(ownerPage, '真实后端冒烟：owner 通过页面编辑后的灵感')
  record('ui-owner-delete-real-backend', true)
  record('ui-owner-no-page-errors', ownerErrors.length === 0, ownerErrors.join(' | ').slice(0, 300))
  await ctxOwner.close()

  // ---- owner（回归 review important）：/plays/ 晚于编辑弹窗打开返回时，已填内容不被重置 ----
  const ctxDelay = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(ctxDelay, owner)
  const delayPage = await ctxDelay.newPage()
  const delayErrors = []
  delayPage.on('pageerror', (e) => delayErrors.push(e.stack || e.message || String(e)))
  let delayedPlays = 0
  await delayPage.route('**/api/plays/**', async (route) => {
    delayedPlays += 1
    await new Promise((r) => setTimeout(r, 1500))
    await route.continue()
  })
  await delayPage.goto(`${FRONTEND}/inspirations?play=${PLAY1}&scope=all`, { waitUntil: 'domcontentloaded' })
  await delayPage.getByRole('heading', { name: '灵感库', level: 1 }).waitFor({ timeout: 20000 })
  await waitRowCount(delayPage, 6)
  // 灵感列表先于 /plays/ 到达：编辑本人条目（canMaintain 本人分支不依赖 plays）并立即输入
  await delayPage.locator('tr.ant-table-row', { hasText: '本剧灵感：雨夜天台对峙' }).getByRole('button', { name: /编\s*辑/ }).click()
  const delayModal = delayPage.locator('.ant-modal:visible')
  await delayModal.getByText('编辑灵感', { exact: true }).waitFor({ timeout: 10000 })
  const typed = '延迟 plays 返回期间输入的内容不应被重置'
  await delayModal.getByLabel('灵感内容').fill(typed)
  // 等 /plays/ 延迟响应落地并留出重渲染时间
  await delayPage.waitForTimeout(2200)
  const keptValue = await delayModal.getByLabel('灵感内容').inputValue()
  await delayModal.getByRole('button', { name: /取\s*消/ }).click()
  record('ui-delayed-plays-keeps-edit-input', delayedPlays >= 1 && keptValue === typed, `delayed=${delayedPlays} kept=${keptValue.slice(0, 12)}`)
  record('ui-delayed-plays-no-page-errors', delayErrors.length === 0, delayErrors.join(' | ').slice(0, 300))
  await ctxDelay.close()

  // ---- viewer：本剧成员只读（新建禁用、编辑禁用 + 原因 tooltip） ----
  const ctxViewer = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(ctxViewer, viewer)
  const viewerPage = await ctxViewer.newPage()
  await viewerPage.goto(`${FRONTEND}/inspirations?play=${PLAY1}&scope=all`, { waitUntil: 'domcontentloaded' })
  await viewerPage.getByRole('heading', { name: '灵感库', level: 1 }).waitFor({ timeout: 20000 })
  await waitRowCount(viewerPage, 6)
  const vNewDisabled = await viewerPage.getByRole('button', { name: /新建灵感/ }).isDisabled()
  const vRow = viewerPage.locator('tr.ant-table-row', { hasText: '本剧灵感：雨夜天台对峙' })
  const vEditDisabled = await vRow.getByRole('button', { name: /编\s*辑/ }).isDisabled()
  await vRow.locator('td').last().locator('.ant-space-item span').first().hover()
  const vTipShown = await viewerPage
    .locator('.ant-tooltip:visible')
    .getByText('只读成员不能维护灵感；仅创建者本人或本剧 owner/editor 可维护')
    .waitFor({ timeout: 6000 })
    .then(() => true)
    .catch(() => false)
  record('ui-viewer-readonly', vNewDisabled && vEditDisabled && vTipShown, `newDisabled=${vNewDisabled} editDisabled=${vEditDisabled} tip=${vTipShown}`)
  await ctxViewer.close()

  // ---- admin：global 视图 + 全部视图 28 条（真实分页经 fetchAll 合并） ----
  const ctxAdmin = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(ctxAdmin, admin)
  const adminPage = await ctxAdmin.newPage()
  const adminErrors = []
  adminPage.on('pageerror', (e) => adminErrors.push(e.stack || e.message || String(e)))
  await adminPage.goto(`${FRONTEND}/inspirations?scope=global`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByRole('heading', { name: '灵感库', level: 1 }).waitFor({ timeout: 20000 })
  await waitRowCount(adminPage, 3)
  await waitBodyText(adminPage, '全局灵感：医院走廊夜戏')
  const adminNewEnabled = !(await adminPage.getByRole('button', { name: /新建灵感/ }).isDisabled())
  // 管理员经 fetchAll 跨页拉全量：28 条 = 分页 2 页合并（前 20 + 后 8）
  const adminFetched = await adminPage.evaluate(async () => {
    const { inspirationApi } = await import('/src/api/inspiration.ts')
    const all = await inspirationApi.list()
    return { len: all.length, unique: new Set(all.map((r) => r.id)).size }
  })
  record('fetchall-all-pages-real-backend', adminFetched.len === 28 && adminFetched.unique === 28, JSON.stringify(adminFetched))
  // 回归（review blocker）：URL 带 play 的全局视图，管理员新建默认仍为「全局灵感（全员可读）」
  await adminPage.goto(`${FRONTEND}/inspirations?play=${PLAY1}&scope=global`, { waitUntil: 'domcontentloaded' })
  await waitRowCount(adminPage, 3)
  await adminPage.getByRole('button', { name: /新建灵感/ }).click()
  const adminModal = adminPage.locator('.ant-modal:visible')
  await adminModal.getByText('新建灵感', { exact: true }).waitFor({ timeout: 10000 })
  const adminGlobalDefault = await adminModal.locator('.ant-select').first().locator('.ant-select-content').innerText()
  await adminModal.getByRole('button', { name: /取\s*消/ }).click()
  record('ui-admin-global-scope-with-play-defaults-global', adminGlobalDefault === '全局灵感（全员可读）', `default=${adminGlobalDefault}`)
  await adminPage.goto(`${FRONTEND}/inspirations?scope=all`, { waitUntil: 'domcontentloaded' })
  await waitRowCount(adminPage, 28)
  record('ui-admin-global-and-all-28', adminNewEnabled, `newEnabled=${adminNewEnabled}`)
  // 管理员非 play1/play2 成员：/plays/ 列表不含这两部剧，所属列回落「短剧 #id」（已知 mock /plays/ 未按成员过滤的偏差见 evidence）
  const adminAllText = await adminPage.locator('body').innerText()
  record(
    'ui-admin-unlisted-play-fallback-label',
    adminAllText.includes(`短剧 #${PLAY1}`) && adminAllText.includes(`短剧 #${PLAY2}`),
    `p1=${adminAllText.includes(`短剧 #${PLAY1}`)} p2=${adminAllText.includes(`短剧 #${PLAY2}`)}`,
  )
  record('ui-admin-no-page-errors', adminErrors.length === 0, adminErrors.join(' | ').slice(0, 300))
  await ctxAdmin.close()
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
