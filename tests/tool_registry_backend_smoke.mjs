/**
 * 工具注册表与市场真实后端验收（tasks 5.4）：VITE_USE_MOCK=false + 隔离 Django（tests/smoke_tools.py）。
 *
 * 覆盖：
 *   我的工具 REST：列表可见性（自己 + verified OFFICIAL；管理员全量且他人源码不回显）、
 *     创建/五类静态检查 400/非管理员建 OFFICIAL 403、乐观锁 409、启停、试运行成功与沙箱失败、
 *     作者/管理员/他人权限矩阵、无 retrieve 端点（405）。
 *   审核流：送审→管理员队列→verify/reject（note 必填）→revoke（note 必填）；非管理员 403；
 *     作者/管理员经 list 可读驳回/下架原因（show_review_note 上下文）。
 *   市场：分类/关键词过滤、评分 upsert 与两位小数均分、自评 400、不可见 404、文档 Markdown
 *     （不含源码）、复制式安装幂等/副本名冲突 409/非市场条目 409。
 *   对话调用链路：脚本化模型收到注册表工具 spec → tool_use → 真实沙箱 → tool_result 回填 →
 *     收尾文本；chain_tools 触发执行审批 → approve 恢复 → 两步链结果。
 *   UI：我的工具/市场/审核工作台消费真实数据。
 *
 * 用法：node tests/tool_registry_backend_smoke.mjs <frontend-url> <backend-url>
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const FRONTEND = process.argv[2] ?? 'http://localhost:5198'
const BACKEND = process.argv[3] ?? 'http://127.0.0.1:8018'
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
const toolsOf = (body) => dataOf(body)?.tools ?? []
const state = async () => (await (await fetch(`${BACKEND}/__smoke__/db`)).json())

async function waitFor(fn, { timeout = 30_000, interval = 300, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = await fn()
    if (value) return value
    await new Promise((resolve) => setTimeout(resolve, interval))
  }
  throw new Error(`等待超时：${label}`)
}

async function injectAuth(context, auth) {
  await context.addInitScript(({ token, refreshToken, user }) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token, refreshToken, user },
      version: 0,
    }))
  }, auth)
}

// 账号与口令以 seeder 状态端点为单一来源
const st = await state()
const owner = await login(st.users.owner.username, st.password)
const other = await login(st.users.other.username, st.password)
const admin = await login(st.users.admin.username, st.password)
const OWNER = owner.user.id
const ids = st.ids

record('seed', Boolean(ids?.play && ids?.official_stats && ids?.official_conflict && ids?.other_private),
  `play=${ids?.play} official=${ids?.official_stats}/${ids?.official_conflict} tools=${st.tools.length}`)

// ================= 1. 列表可见性 =================
const listOwner = await api(owner.token, 'GET', '/assistant/tools/')
const ownerNames = toolsOf(listOwner.body).map((t) => t.tool_name).sort()
record('tools-owner-list-visible',
  listOwner.status === 200 && dataOf(listOwner.body)?.enabled === true &&
    JSON.stringify(ownerNames) === JSON.stringify(['smoke_official_conflict', 'smoke_official_stats']),
  `names=${ownerNames.join(',')}`)

const listOther = await api(other.token, 'GET', '/assistant/tools/')
const otherNames = toolsOf(listOther.body).map((t) => t.tool_name).sort()
record('tools-other-list-visible',
  listOther.status === 200 &&
    otherNames.includes('smoke_official_stats') &&
    otherNames.includes('smoke_official_conflict') &&
    otherNames.includes('smoke_other_private'),
  `names=${otherNames.join(',')}`)

const listAdmin = await api(admin.token, 'GET', '/assistant/tools/')
const adminRows = toolsOf(listAdmin.body)
const adminOtherPrivate = adminRows.find((t) => t.tool_name === 'smoke_other_private')
const adminStats = adminRows.find((t) => t.id === ids.official_stats)
record('tools-admin-list-all',
  listAdmin.status === 200 && adminRows.length === st.tools.length &&
    Boolean(adminOtherPrivate) &&
    adminOtherPrivate?.handler_code === null &&
    typeof adminStats?.handler_code === 'string',
  `count=${adminRows.length} other_private_handler=${adminOtherPrivate?.handler_code === null ? 'null' : 'visible'}`)

const ownerStatsRow = toolsOf(listOwner.body).find((t) => t.id === ids.official_stats)
record('tools-fields-and-source-hiding',
  ownerStatsRow?.tool_type === 'OFFICIAL' && ownerStatsRow?.is_verified === true &&
    ownerStatsRow?.is_active === true && ownerStatsRow?.handler_code === null &&
    ownerStatsRow?.installed_from == null && ownerStatsRow?.version === 1,
  JSON.stringify({ type: ownerStatsRow?.tool_type, handler: ownerStatsRow?.handler_code }))

const noRetrieve = await api(owner.token, 'GET', `/assistant/tools/${ids.official_stats}/`)
record('tools-no-retrieve-405', noRetrieve.status === 405, `status=${noRetrieve.status}`)

// ================= 2. 创建与静态检查 =================
const TOOL_CODE = "def run(args):\n    text = args.get('text', '')\n    return {'chars': len(text)}"
const create = await api(owner.token, 'POST', '/assistant/tools/', {
  tool_name: 'smoke_word_count', category: 'text', description: '统计文本字符数（真实后端联调）',
  input_schema: { type: 'object', properties: { text: { type: 'string', maxLength: 200 } }, required: ['text'] },
  handler_code: TOOL_CODE,
})
const wordTool = dataOf(create.body)
record('tools-create-valid',
  create.status === 201 && wordTool?.tool_name === 'smoke_word_count' &&
    wordTool?.tool_type === 'CUSTOM' && wordTool?.is_active === false && wordTool?.version === 1 &&
    typeof wordTool?.handler_code === 'string',
  `status=${create.status} id=${wordTool?.id} active=${wordTool?.is_active}`)
record('tools-create-mine-true',
  wordTool?.mine === true && wordTool?.my_rating === null,
  `mine=${wordTool?.mine} my_rating=${wordTool?.my_rating}`)

const duplicate = await api(owner.token, 'POST', '/assistant/tools/', {
  tool_name: 'smoke_word_count', description: '重复名', input_schema: {}, handler_code: TOOL_CODE,
})
record('tools-create-duplicate-400', duplicate.status === 400, `status=${duplicate.status}`)

const badName = await api(owner.token, 'POST', '/assistant/tools/', {
  tool_name: 'Bad-Name', description: '非法名', input_schema: {}, handler_code: TOOL_CODE,
})
record('tools-create-bad-name-400', badName.status === 400, `status=${badName.status}`)

const badImport = await api(owner.token, 'POST', '/assistant/tools/', {
  tool_name: 'smoke_bad_import', description: '非白名单 import', input_schema: {},
  handler_code: "import os\ndef run(args):\n    return {'x': 1}",
})
record('tools-create-import-not-allowed-400', badImport.status === 400, `status=${badImport.status}`)

const missingRun = await api(owner.token, 'POST', '/assistant/tools/', {
  tool_name: 'smoke_missing_run', description: '缺 run', input_schema: {}, handler_code: 'x = 1',
})
record('tools-create-missing-run-400', missingRun.status === 400, `status=${missingRun.status}`)

const undeclaredRequired = await api(owner.token, 'POST', '/assistant/tools/', {
  tool_name: 'smoke_bad_schema', description: 'required 未声明', input_schema: { type: 'object', required: ['text'] },
  handler_code: TOOL_CODE,
})
record('tools-create-required-undeclared-400', undeclaredRequired.status === 400,
  `status=${undeclaredRequired.status}`)

const officialByUser = await api(owner.token, 'POST', '/assistant/tools/', {
  tool_name: 'smoke_owner_official', description: '普通用户建官方工具', input_schema: {},
  handler_code: 'def run(args):\n    return {}', tool_type: 'OFFICIAL',
})
record('tools-create-official-nonadmin-403', officialByUser.status === 403, `status=${officialByUser.status}`)

const otherCreate = await api(other.token, 'POST', '/assistant/tools/', {
  tool_name: 'smoke_other_created', description: 'other 创建的工具', input_schema: {},
  handler_code: 'def run(args):\n    return {}',
})
const otherTool = dataOf(otherCreate.body)
record('tools-create-other', otherCreate.status === 201 && Boolean(otherTool?.id),
  `status=${otherCreate.status} id=${otherTool?.id}`)

const ownerListAfterOther = await api(owner.token, 'GET', '/assistant/tools/')
const ownerNamesAfterOther = toolsOf(ownerListAfterOther.body).map((t) => t.tool_name)
const otherListAfterOwnerCreate = await api(other.token, 'GET', '/assistant/tools/')
const otherNamesAfterOwnerCreate = toolsOf(otherListAfterOwnerCreate.body).map((t) => t.tool_name)
record('tools-cross-user-custom-invisibility',
  ownerListAfterOther.status === 200 &&
    !ownerNamesAfterOther.includes('smoke_other_private') &&
    !ownerNamesAfterOther.includes('smoke_other_created') &&
    otherListAfterOwnerCreate.status === 200 &&
    !otherNamesAfterOwnerCreate.includes('smoke_word_count'),
  `owner_sees=${ownerNamesAfterOther.join(',')} other_sees=${otherNamesAfterOwnerCreate.join(',')}`)

const ownerListForMine = await api(owner.token, 'GET', '/assistant/tools/')
const ownedWordRow = toolsOf(ownerListForMine.body).find((t) => t.id === wordTool?.id)
const officialStatsInOwnerList = toolsOf(ownerListForMine.body).find((t) => t.id === ids.official_stats)
record('tools-list-mine-context',
  ownerListForMine.status === 200 && ownedWordRow?.mine === true &&
    ownedWordRow?.my_rating === null && officialStatsInOwnerList?.mine === false &&
    ownerListForMine.body?.data?.tools?.find((t) => t.id === wordTool?.id)?.handler_code != null,
  JSON.stringify({ ownMine: ownedWordRow?.mine, officialMine: officialStatsInOwnerList?.mine }))

// ================= 3. 作者/管理员/他人权限矩阵 =================
const patchOther = await api(owner.token, 'PATCH', `/assistant/tools/${otherTool?.id}/`, {
  expected_version: 1, description: '越权修改',
})
record('tools-owner-cannot-patch-other-403', patchOther.status === 403, `status=${patchOther.status}`)

const deleteOther = await api(owner.token, 'DELETE', `/assistant/tools/${otherTool?.id}/`)
record('tools-owner-cannot-delete-other-403', deleteOther.status === 403, `status=${deleteOther.status}`)

const tryOther = await api(owner.token, 'POST', `/assistant/tools/${otherTool?.id}/try_run/`, { args: {} })
record('tools-owner-cannot-tryrun-other-403', tryOther.status === 403, `status=${tryOther.status}`)

const submitOther = await api(owner.token, 'POST', `/assistant/tools/${otherTool?.id}/submit/`, { note: '越权送审' })
record('tools-owner-cannot-submit-other-403', submitOther.status === 403, `status=${submitOther.status}`)

const patchOfficial = await api(owner.token, 'PATCH', `/assistant/tools/${ids.official_stats}/`, {
  expected_version: 1, description: '越权改官方',
})
record('tools-owner-cannot-patch-official-403', patchOfficial.status === 403, `status=${patchOfficial.status}`)

// ================= 4. 乐观锁更新 =================
const updateOk = await api(owner.token, 'PATCH', `/assistant/tools/${wordTool?.id}/`, {
  expected_version: 1, description: '统计文本字符数（v2）',
})
const updated = dataOf(updateOk.body)
record('tools-update-optimistic',
  updateOk.status === 200 && updated?.version === 2 && updated?.description.includes('v2') &&
    typeof updated?.handler_code === 'string' && updated?.mine === true && updated?.my_rating === null,
  `status=${updateOk.status} version=${updated?.version} mine=${updated?.mine}`)

const stale = await api(owner.token, 'PATCH', `/assistant/tools/${wordTool?.id}/`, {
  expected_version: 1, description: '过期版本',
})
record('tools-update-stale-409', stale.status === 409 && /版本冲突/.test(JSON.stringify(stale.body)),
  `status=${stale.status}`)

const missingExpected = await api(owner.token, 'PATCH', `/assistant/tools/${wordTool?.id}/`, {
  description: '缺 expected_version',
})
record('tools-update-missing-expected-400', missingExpected.status === 400,
  `status=${missingExpected.status}`)

const adminEditOther = await api(admin.token, 'PATCH', `/assistant/tools/${otherTool?.id}/`, {
  expected_version: 1, description: '管理员修订 other 工具',
})
const adminEdited = dataOf(adminEditOther.body)
record('tools-admin-edit-other-preserves-handler',
  adminEditOther.status === 200 && adminEdited?.version === 2 &&
    typeof adminEdited?.handler_code === 'string' && adminEdited.handler_code.includes('def run') &&
    adminEdited?.mine === false,
  `status=${adminEditOther.status} handler=${typeof adminEdited?.handler_code} mine=${adminEdited?.mine}`)

// ================= 5. 启停与试运行 =================
const activate = await api(owner.token, 'POST', `/assistant/tools/${wordTool?.id}/activate/`)
record('tools-activate',
  activate.status === 200 && dataOf(activate.body)?.is_active === true &&
    dataOf(activate.body)?.mine === true && dataOf(activate.body)?.my_rating === null,
  `status=${activate.status} active=${dataOf(activate.body)?.is_active} mine=${dataOf(activate.body)?.mine}`)

const tryRun = await api(owner.token, 'POST', `/assistant/tools/${wordTool?.id}/try_run/`, {
  args: { text: '你好世界' },
})
const tryData = dataOf(tryRun.body)
record('tools-try-run-success',
  tryRun.status === 200 && tryData?.ok === true && tryData?.result?.chars === 4,
  JSON.stringify(tryData))

const tryArgsBad = await api(owner.token, 'POST', `/assistant/tools/${wordTool?.id}/try_run/`, { args: 'not-object' })
record('tools-try-run-args-not-object-400', tryArgsBad.status === 400, `status=${tryArgsBad.status}`)

const createBad = await api(owner.token, 'POST', '/assistant/tools/', {
  tool_name: 'smoke_bad_sandbox', category: 'text', description: '沙箱失败夹具', input_schema: {},
  handler_code: "def run(args):\n    raise ValueError('boom')",
})
const badSandboxTool = dataOf(createBad.body)
await api(owner.token, 'POST', `/assistant/tools/${badSandboxTool?.id}/activate/`)
const tryBad = await api(owner.token, 'POST', `/assistant/tools/${badSandboxTool?.id}/try_run/`, { args: {} })
const tryBadData = dataOf(tryBad.body)
record('tools-try-run-sandbox-failure',
  createBad.status === 201 && tryBad.status === 200 && tryBadData?.ok === false &&
    /沙箱执行失败/.test(tryBadData?.error ?? ''),
  `status=${tryBad.status} error=${String(tryBadData?.error).slice(0, 60)}`)

const deactivate = await api(owner.token, 'POST', `/assistant/tools/${wordTool?.id}/deactivate/`)
record('tools-deactivate',
  deactivate.status === 200 && dataOf(deactivate.body)?.is_active === false &&
    dataOf(deactivate.body)?.mine === true && dataOf(deactivate.body)?.my_rating === null,
  `status=${deactivate.status} active=${dataOf(deactivate.body)?.is_active} mine=${dataOf(deactivate.body)?.mine}`)
await api(owner.token, 'POST', `/assistant/tools/${wordTool?.id}/activate/`)

// ================= 6. 审核流 =================
const submit = await api(owner.token, 'POST', `/assistant/tools/${wordTool?.id}/submit/`, {
  note: '请审核字数统计工具',
})
record('tools-submit', submit.status === 200 && dataOf(submit.body)?.target === wordTool?.id,
  `status=${submit.status}`)

const queueAdmin = await api(admin.token, 'GET', '/assistant/tools/reviews/')
const queueRow = toolsOf(queueAdmin.body).find((t) => t.id === wordTool?.id)
record('tools-review-queue-admin',
  queueAdmin.status === 200 && queueRow?.submit_note === '请审核字数统计工具' &&
    typeof queueRow?.submitted_at === 'string' && queueRow?.mine === false &&
    typeof queueRow?.handler_code === 'string',
  `status=${queueAdmin.status} submit_note=${queueRow?.submit_note} mine=${queueRow?.mine}`)

const queueOwner = await api(owner.token, 'GET', '/assistant/tools/reviews/')
const queueOther = await api(other.token, 'GET', '/assistant/tools/reviews/')
record('tools-review-queue-nonadmin-403',
  queueOwner.status === 403 && queueOther.status === 403,
  `owner=${queueOwner.status} other=${queueOther.status}`)

const verifyByOwner = await api(owner.token, 'POST', `/assistant/tools/${wordTool?.id}/verify/`, { note: '' })
record('tools-verify-nonadmin-403', verifyByOwner.status === 403, `status=${verifyByOwner.status}`)

const verify = await api(admin.token, 'POST', `/assistant/tools/${wordTool?.id}/verify/`, {
  note: '试运行通过',
})
record('tools-verify',
  verify.status === 200 && dataOf(verify.body)?.is_verified === true &&
    dataOf(verify.body)?.mine === false && dataOf(verify.body)?.my_rating === null &&
    typeof dataOf(verify.body)?.handler_code === 'string',
  `status=${verify.status} verified=${dataOf(verify.body)?.is_verified} mine=${dataOf(verify.body)?.mine}`)

const queueAfterVerify = await api(admin.token, 'GET', '/assistant/tools/reviews/')
record('tools-review-queue-cleared-after-verify',
  queueAfterVerify.status === 200 &&
    !toolsOf(queueAfterVerify.body).some((t) => t.id === wordTool?.id),
  `status=${queueAfterVerify.status} queue=${toolsOf(queueAfterVerify.body).map((t) => t.tool_name).join(',')}`)

const rejectOfficial = await api(admin.token, 'POST', `/assistant/tools/${ids.official_stats}/reject/`, {
  note: '已验证条目不能驳回',
})
record('tools-reject-verified-400',
  rejectOfficial.status === 400 && /已验证/.test(JSON.stringify(rejectOfficial.body)),
  `status=${rejectOfficial.status}`)

const createReject = await api(owner.token, 'POST', '/assistant/tools/', {
  tool_name: 'smoke_reject_me', category: 'text', description: '驳回流夹具', input_schema: {},
  handler_code: 'def run(args):\n    return {}',
})
const rejectTool = dataOf(createReject.body)
await api(owner.token, 'POST', `/assistant/tools/${rejectTool?.id}/submit/`, { note: '待驳回' })
const rejectNoNote = await api(admin.token, 'POST', `/assistant/tools/${rejectTool?.id}/reject/`, {})
record('tools-reject-note-required-400',
  createReject.status === 201 && rejectNoNote.status === 400,
  `status=${rejectNoNote.status}`)

const reject = await api(admin.token, 'POST', `/assistant/tools/${rejectTool?.id}/reject/`, {
  note: '缺少边界说明',
})
const rejected = dataOf(reject.body)
record('tools-reject',
  reject.status === 200 && rejected?.is_verified === false && rejected?.is_active === false &&
    rejected?.review_action === 'REJECT' && rejected?.review_note === '缺少边界说明',
  JSON.stringify({ action: rejected?.review_action, note: rejected?.review_note }))

const ownerListAfterReject = await api(owner.token, 'GET', '/assistant/tools/')
const rejectRowOwner = toolsOf(ownerListAfterReject.body).find((t) => t.id === rejectTool?.id)
const adminListAfterReject = await api(admin.token, 'GET', '/assistant/tools/')
const rejectRowAdmin = toolsOf(adminListAfterReject.body).find((t) => t.id === rejectTool?.id)
record('tools-author-and-admin-list-review-note',
  ownerListAfterReject.status === 200 && rejectRowOwner?.review_action === 'REJECT' &&
    rejectRowOwner?.review_note === '缺少边界说明' && rejectRowOwner?.mine === true &&
    adminListAfterReject.status === 200 && rejectRowAdmin?.review_action === 'REJECT' &&
    rejectRowAdmin?.review_note === '缺少边界说明' && rejectRowAdmin?.mine === false &&
    rejectRowAdmin?.handler_code === null,
  JSON.stringify({
    owner: [rejectRowOwner?.review_action, rejectRowOwner?.review_note, rejectRowOwner?.mine],
    admin: [rejectRowAdmin?.review_action, rejectRowAdmin?.review_note, rejectRowAdmin?.mine, rejectRowAdmin?.handler_code],
  }))

// ================= 7. 市场：评分 / 文档 / 过滤 =================
const marketInitial = await api(owner.token, 'GET', '/assistant/tools/marketplace/')
const marketStats0 = toolsOf(marketInitial.body).find((t) => t.id === ids.official_stats)
const marketConflict0 = toolsOf(marketInitial.body).find((t) => t.id === ids.official_conflict)
record('marketplace-initial',
  marketInitial.status === 200 && dataOf(marketInitial.body)?.enabled === true &&
    marketStats0?.avg_rating === null && marketStats0?.rating_count === 0 &&
    marketStats0?.install_count === 0 && marketStats0?.has_docs === true &&
    marketStats0?.my_rating === null && marketStats0?.mine === false &&
    marketConflict0?.has_docs === false &&
    !toolsOf(marketInitial.body).some((t) => t.id === wordTool?.id || t.id === ids.other_private),
  JSON.stringify({ avg: marketStats0?.avg_rating, my_rating: marketStats0?.my_rating,
    has_docs: marketStats0?.has_docs,
    official_only: !toolsOf(marketInitial.body).some((t) => t.id === wordTool?.id || t.id === ids.other_private) }))

const docsOwner = await api(owner.token, 'GET', `/assistant/tools/${ids.official_stats}/docs/`)
const docsText = dataOf(docsOwner.body)?.doc ?? ''
record('tools-docs-market-visible',
  docsOwner.status === 200 && docsText.includes('smoke_official_stats') &&
    docsText.includes('| `text` | string | 是 |') && !docsText.includes('def run') &&
    !docsText.includes('len(text)'),
  `status=${docsOwner.status} len=${docsText.length}`)

const docsPrivateOther = await api(other.token, 'GET', `/assistant/tools/${ids.other_private}/docs/`)
const docsPrivateOwner = await api(owner.token, 'GET', `/assistant/tools/${ids.other_private}/docs/`)
record('tools-docs-visibility',
  docsPrivateOther.status === 200 && docsPrivateOwner.status === 404,
  `other=${docsPrivateOther.status} owner=${docsPrivateOwner.status}`)

const rateOther = await api(other.token, 'POST', `/assistant/tools/${ids.official_stats}/rate/`, {
  rating: 5, comment: '好用',
})
record('tools-rate-upsert-other',
  rateOther.status === 200 && dataOf(rateOther.body)?.avg_rating === '5.00',
  `avg=${dataOf(rateOther.body)?.avg_rating}`)

const rateOwner = await api(owner.token, 'POST', `/assistant/tools/${ids.official_stats}/rate/`, {
  rating: 4, comment: '不错',
})
record('tools-rate-owner-avg', rateOwner.status === 200 && dataOf(rateOwner.body)?.avg_rating === '4.50',
  `avg=${dataOf(rateOwner.body)?.avg_rating}`)

const rateUpdate = await api(owner.token, 'POST', `/assistant/tools/${ids.official_stats}/rate/`, {
  rating: 3, comment: '',
})
const rateUpdateData = dataOf(rateUpdate.body)
record('tools-rate-upsert-overwrites',
  rateUpdate.status === 200 && rateUpdateData?.rating === 3 &&
    rateUpdateData?.comment === '' && rateUpdateData?.avg_rating === '4.00' &&
    Object.keys(rateUpdateData ?? {}).sort().join(',') === 'avg_rating,comment,rating',
  `avg=${rateUpdateData?.avg_rating} keys=${Object.keys(rateUpdateData ?? {}).sort().join(',')}`)

const marketAfterRate = await api(owner.token, 'GET', '/assistant/tools/marketplace/')
const statsRated = toolsOf(marketAfterRate.body).find((t) => t.id === ids.official_stats)
record('marketplace-rating-aggregate',
  marketAfterRate.status === 200 &&
    statsRated?.avg_rating === '4.00' && statsRated?.rating_count === 2,
  JSON.stringify({ status: marketAfterRate.status, avg: statsRated?.avg_rating, count: statsRated?.rating_count }))
const marketOtherAfterRate = await api(other.token, 'GET', '/assistant/tools/marketplace/')
const statsOtherRated = toolsOf(marketOtherAfterRate.body).find((t) => t.id === ids.official_stats)
record('marketplace-my-rating-context',
  marketAfterRate.status === 200 && marketOtherAfterRate.status === 200 &&
    statsRated?.my_rating === 3 && statsOtherRated?.my_rating === 5 &&
    statsRated?.mine === false && statsRated?.handler_code === null &&
    statsRated?.review_action === null && statsRated?.review_note === null &&
    Object.prototype.hasOwnProperty.call(statsRated ?? {}, 'handler_code'),
  JSON.stringify({
    owner: { my_rating: statsRated?.my_rating, mine: statsRated?.mine,
      handler: statsRated?.handler_code, review: [statsRated?.review_action, statsRated?.review_note] },
    other: { my_rating: statsOtherRated?.my_rating },
  }))

for (const [name, payload] of [
  ['zero', { rating: 0 }],
  ['six', { rating: 6 }],
  ['string', { rating: '5' }],
  ['long-comment', { rating: 5, comment: 'x'.repeat(201) }],
]) {
  const res = await api(owner.token, 'POST', `/assistant/tools/${ids.official_stats}/rate/`, payload)
  record(`tools-rate-invalid-${name}-400`, res.status === 400, `status=${res.status}`)
}

const rateSelf = await api(admin.token, 'POST', `/assistant/tools/${ids.official_stats}/rate/`, { rating: 5 })
record('tools-rate-self-400', rateSelf.status === 400 && /自己/.test(JSON.stringify(rateSelf.body)),
  `status=${rateSelf.status}`)

const rateInvisible = await api(owner.token, 'POST', `/assistant/tools/${ids.other_private}/rate/`, { rating: 5 })
record('tools-rate-invisible-404', rateInvisible.status === 404, `status=${rateInvisible.status}`)

const rateMissing = await api(owner.token, 'POST', '/assistant/tools/999999/rate/', { rating: 5 })
record('tools-rate-missing-404', rateMissing.status === 404, `status=${rateMissing.status}`)

const marketText = await api(owner.token, 'GET', '/assistant/tools/marketplace/?category=text')
const marketUtility = await api(owner.token, 'GET', '/assistant/tools/marketplace/?category=utility')
record('marketplace-category-filter',
  marketText.status === 200 && marketUtility.status === 200 &&
    toolsOf(marketText.body).every((t) => t.category === 'text') &&
    toolsOf(marketText.body).some((t) => t.id === ids.official_stats) &&
    !toolsOf(marketText.body).some((t) => t.id === wordTool?.id) &&
    toolsOf(marketUtility.body).some((t) => t.id === ids.official_conflict) &&
    !toolsOf(marketUtility.body).some((t) => t.id === ids.official_stats),
  `text=${toolsOf(marketText.body).length} utility=${toolsOf(marketUtility.body).length}`)

const marketSearch = await api(owner.token, 'GET', '/assistant/tools/marketplace/?q=stats')
const marketSearchNone = await api(owner.token, 'GET', '/assistant/tools/marketplace/?q=不存在的工具')
record('marketplace-search',
  marketSearch.status === 200 && marketSearchNone.status === 200 &&
    toolsOf(marketSearch.body).some((t) => t.id === ids.official_stats) &&
    toolsOf(marketSearchNone.body).length === 0 && dataOf(marketSearchNone.body)?.enabled === true,
  `hit=${toolsOf(marketSearch.body).length} miss=${toolsOf(marketSearchNone.body).length}`)

// ================= 8. 复制式安装 =================
const install = await api(owner.token, 'POST', `/assistant/tools/${ids.official_stats}/marketplace/install/`)
const installData = dataOf(install.body)
const copyName = `smoke_official_stats__u${OWNER}`
record('tools-install-first',
  install.status === 201 && installData?.installed === true &&
    installData?.tool?.tool_name === copyName && installData?.tool?.tool_type === 'CUSTOM' &&
    installData?.tool?.installed_from === ids.official_stats && installData?.tool?.is_active === false &&
    typeof installData?.tool?.handler_code === 'string',
  `status=${install.status} copy=${installData?.tool?.tool_name}`)

const installAgain = await api(owner.token, 'POST', `/assistant/tools/${ids.official_stats}/marketplace/install/`)
record('tools-install-idempotent',
  installAgain.status === 200 && dataOf(installAgain.body)?.installed === false &&
    dataOf(installAgain.body)?.id === installData?.id,
  `status=${installAgain.status} installed=${dataOf(installAgain.body)?.installed}`)

const ownerListCopies = await api(owner.token, 'GET', '/assistant/tools/')
const otherListCopies = await api(other.token, 'GET', '/assistant/tools/')
record('tools-install-copy-visible-to-owner-only',
  ownerListCopies.status === 200 && otherListCopies.status === 200 &&
    toolsOf(ownerListCopies.body).some((t) => t.tool_name === copyName) &&
    !toolsOf(otherListCopies.body).some((t) => t.tool_name === copyName),
  `owner=${ownerListCopies.status} other=${otherListCopies.status}`)

const copyActivate = await api(owner.token, 'POST', `/assistant/tools/${installData?.id}/activate/`)
const copyTry = await api(owner.token, 'POST', `/assistant/tools/${installData?.id}/try_run/`, {
  args: { text: '副本' },
})
record('tools-install-copy-usable',
  copyActivate.status === 200 && dataOf(copyActivate.body)?.is_active === true &&
    copyTry.status === 200 && dataOf(copyTry.body)?.result?.chars === 2,
  `try=${JSON.stringify(dataOf(copyTry.body))}`)

const blockerName = `smoke_official_conflict__u${OWNER}`
const createBlocker = await api(owner.token, 'POST', '/assistant/tools/', {
  tool_name: blockerName, description: '占位同名副本', input_schema: {},
  handler_code: 'def run(args):\n    return {}',
})
const installConflict = await api(owner.token, 'POST', `/assistant/tools/${ids.official_conflict}/marketplace/install/`)
record('tools-install-name-conflict-409',
  createBlocker.status === 201 && installConflict.status === 409 &&
    /改名/.test(JSON.stringify(installConflict.body)),
  `status=${installConflict.status} body=${JSON.stringify(installConflict.body).slice(0, 80)}`)

const installNonOfficial = await api(owner.token, 'POST', `/assistant/tools/${wordTool?.id}/marketplace/install/`)
record('tools-install-non-official-409', installNonOfficial.status === 409, `status=${installNonOfficial.status}`)

const installMissing = await api(owner.token, 'POST', '/assistant/tools/999999/marketplace/install/')
record('tools-install-missing-404', installMissing.status === 404, `status=${installMissing.status}`)

const marketAfterInstall = await api(owner.token, 'GET', '/assistant/tools/marketplace/')
const statsInstalled = toolsOf(marketAfterInstall.body).find((t) => t.id === ids.official_stats)
record('marketplace-install-count',
  marketAfterInstall.status === 200 && statsInstalled?.install_count === 1,
  `status=${marketAfterInstall.status} install_count=${statsInstalled?.install_count}`)

// ================= 9. 管理员官方工具生命周期 =================
const adminOfficial = await api(admin.token, 'POST', '/assistant/tools/', {
  tool_name: 'smoke_admin_official', category: 'utility', description: '管理员直建官方工具',
  input_schema: {}, handler_code: 'def run(args):\n    return {"admin": True}', tool_type: 'OFFICIAL',
})
const adminOfficialData = dataOf(adminOfficial.body)
record('tools-admin-create-official',
  adminOfficial.status === 201 && adminOfficialData?.tool_type === 'OFFICIAL' &&
    adminOfficialData?.is_verified === false,
  `status=${adminOfficial.status} id=${adminOfficialData?.id}`)

const marketBeforeAdminVerify = await api(owner.token, 'GET', '/assistant/tools/marketplace/?q=admin_official')
record('marketplace-excludes-unverified-official',
  marketBeforeAdminVerify.status === 200 && dataOf(marketBeforeAdminVerify.body)?.enabled === true &&
    toolsOf(marketBeforeAdminVerify.body).length === 0,
  `status=${marketBeforeAdminVerify.status} count=${toolsOf(marketBeforeAdminVerify.body).length}`)

const adminOfficialVerify = await api(admin.token, 'POST', `/assistant/tools/${adminOfficialData?.id}/verify/`, {
  note: '管理员自建并验证',
})
const marketWithAdmin = await api(owner.token, 'GET', '/assistant/tools/marketplace/?q=admin_official')
record('tools-admin-official-marketplace',
  adminOfficialVerify.status === 200 && dataOf(adminOfficialVerify.body)?.is_verified === true &&
    marketWithAdmin.status === 200 &&
    toolsOf(marketWithAdmin.body).some((t) => t.id === adminOfficialData?.id),
  `verify=${adminOfficialVerify.status} market=${marketWithAdmin.status}/${toolsOf(marketWithAdmin.body).length}`)

const marketAdminMine = await api(admin.token, 'GET', '/assistant/tools/marketplace/?q=admin_official')
const marketAdminMineRow = toolsOf(marketAdminMine.body).find((t) => t.id === adminOfficialData?.id)
const marketOwnerMineRow = toolsOf(marketWithAdmin.body).find((t) => t.id === adminOfficialData?.id)
record('marketplace-mine-and-handler-context',
  marketAdminMine.status === 200 && marketAdminMineRow?.mine === true &&
    marketAdminMineRow?.my_rating === null &&
    Object.prototype.hasOwnProperty.call(marketAdminMineRow ?? {}, 'handler_code') &&
    marketAdminMineRow?.handler_code === null &&
    marketAdminMineRow?.review_action === null && marketAdminMineRow?.review_note === null &&
    marketOwnerMineRow?.mine === false && marketOwnerMineRow?.handler_code === null,
  JSON.stringify({
    admin: { mine: marketAdminMineRow?.mine, my_rating: marketAdminMineRow?.my_rating,
      handler: marketAdminMineRow?.handler_code, review: marketAdminMineRow?.review_note },
    owner: { mine: marketOwnerMineRow?.mine, handler: marketOwnerMineRow?.handler_code },
  }))

const revokeNoNote = await api(admin.token, 'POST', `/assistant/tools/${adminOfficialData?.id}/revoke/`, {})
record('tools-revoke-note-required-400', revokeNoNote.status === 400, `status=${revokeNoNote.status}`)

const revoke = await api(admin.token, 'POST', `/assistant/tools/${adminOfficialData?.id}/revoke/`, {
  note: '联调下架',
})
const revoked = dataOf(revoke.body)
const marketAfterRevoke = await api(owner.token, 'GET', '/assistant/tools/marketplace/?q=admin_official')
record('tools-revoke',
  revoke.status === 200 && revoked?.is_verified === false && revoked?.is_active === false &&
    revoked?.review_action === 'REVOKE' && revoked?.review_note === '联调下架' &&
    marketAfterRevoke.status === 200 && dataOf(marketAfterRevoke.body)?.enabled === true &&
    toolsOf(marketAfterRevoke.body).length === 0,
  `status=${revoke.status} market=${marketAfterRevoke.status}/${toolsOf(marketAfterRevoke.body).length}`)

const revokeByOwner = await api(owner.token, 'POST', `/assistant/tools/${ids.official_stats}/revoke/`, { note: 'x' })
record('tools-revoke-nonadmin-403', revokeByOwner.status === 403, `status=${revokeByOwner.status}`)

// ================= 10. 对话内调用链路 =================
const sessionCreate = await api(owner.token, 'POST', '/assistant/sessions/', { play_id: ids.play })
const sessionId = dataOf(sessionCreate.body)?.id
record('assistant-session-create', sessionCreate.status === 201 && Boolean(sessionId),
  `status=${sessionCreate.status} session=${sessionId}`)

const directMsg = await api(owner.token, 'POST', `/assistant/sessions/${sessionId}/messages/`, {
  text: '直接调用字数统计工具',
})
record('assistant-direct-message-202', directMsg.status === 202, `status=${directMsg.status}`)

const directObserved = await waitFor(async () => {
  const db = await state()
  const entry = db.observed.find((e) => e.mode === 'direct' && e.tool_results.length)
  const final = db.messages.some((m) => m.session_id === sessionId &&
    JSON.stringify(m.content).includes('统计完成：4 字'))
  return entry && final ? { entry, db } : null
}, { label: 'direct turn' })

const directTools = directObserved.db.observed.find((e) => e.mode === 'direct')?.tools ?? []
record('assistant-registry-tools-exposed',
  directTools.includes('smoke_word_count') && directTools.includes('chain_tools'),
  `tools=${directTools.filter((n) => n.startsWith('smoke_') || n === 'chain_tools').join(',')}`)

const directFirst = directObserved.db.observed.find((e) => e.mode === 'direct' && !e.tool_results.length)
const wordSpec = (directFirst?.tool_specs ?? []).find((s) => s.name === 'smoke_word_count')
record('assistant-tool-spec-fields-exposed',
  wordSpec?.description?.includes('统计文本字符数') &&
    wordSpec?.input_schema?.properties?.text?.type === 'string',
  JSON.stringify({ desc: Boolean(wordSpec?.description), schema: Boolean(wordSpec?.input_schema) }))

const directResult = directObserved.entry.tool_results.find((r) => r && r.chars === 4)
record('assistant-direct-tool-result', Boolean(directResult), JSON.stringify(directObserved.entry.tool_results))

// chain_tools：创建两步并启用，模型调用触发执行审批
for (const [name, code] of [
  ['smoke_chain_first', "def run(args):\n    return {'n': 1}"],
  ['smoke_chain_second', "def run(args):\n    return {'n': args['prev']['n'] + 1}"],
]) {
  const created = await api(owner.token, 'POST', '/assistant/tools/', {
    tool_name: name, category: 'chain', description: `${name} 链式步骤`, input_schema: {},
    handler_code: code,
  })
  const createdData = dataOf(created.body)
  await api(owner.token, 'POST', `/assistant/tools/${createdData?.id}/activate/`)
  record(`tools-create-chain-${name}`, created.status === 201, `status=${created.status}`)
}

const chainMsg = await api(owner.token, 'POST', `/assistant/sessions/${sessionId}/messages/`, {
  text: '链式调用两个工具',
})
record('assistant-chain-message-202', chainMsg.status === 202, `status=${chainMsg.status}`)

let pending
try {
  pending = await waitFor(async () => {
    const data = dataOf((await api(owner.token, 'GET', `/assistant/sessions/${sessionId}/`)).body)
    return data?.pending_approval ?? null
  }, { label: 'chain approval', timeout: 15_000 })
} catch (err) {
  const db = await state()
  console.log('CHAIN DEBUG ' + JSON.stringify({
    chainMsg: chainMsg.body,
    tasks: db.tasks,
    approvals: db.approvals,
    sessions: db.sessions,
    observed: db.observed,
    messages: db.messages,
    chainTools: db.tools.filter((t) => t.tool_name.startsWith('smoke_chain')),
  }, null, 2).slice(0, 6000))
  throw err
}
record('assistant-chain-waiting-approval',
  pending?.tool_name === 'chain_tools' && pending?.status === 'PENDING',
  `approval=${pending?.id} tool=${pending?.tool_name} status=${pending?.status}`)

const approve = await api(owner.token, 'POST', `/assistant/approvals/${pending?.id}/approve/`, {})
record('assistant-chain-approve', approve.status === 200,
  `status=${approve.status} resume=${JSON.stringify(dataOf(approve.body)?.resume).slice(0, 100)}`)

const chainObserved = await waitFor(async () => {
  const db = await state()
  const entry = db.observed.find((e) => e.mode === 'chain' &&
    e.tool_results.some((r) => r && r.completed))
  const final = db.messages.some((m) => m.session_id === sessionId &&
    JSON.stringify(m.content).includes('链式完成：2 步'))
  return entry && final ? { entry, db } : null
}, { label: 'chain turn' })

const chainResult = chainObserved.entry.tool_results.find((r) => r && r.completed)
record('assistant-chain-result',
  JSON.stringify(chainResult?.completed) === JSON.stringify([{ n: 1 }, { n: 2 }]) &&
    chainResult?.steps === 2,
  JSON.stringify(chainResult))

const chainSpec = (chainObserved.db.observed
  .find((e) => e.mode === 'chain' && !e.tool_results.length)?.tool_specs ?? [])
  .find((s) => s.name === 'chain_tools')
record('assistant-chain-tool-spec-exposed',
  Boolean(chainSpec?.input_schema?.properties?.chain),
  JSON.stringify({ has_chain_schema: Boolean(chainSpec?.input_schema?.properties?.chain) }))

// 让管理员审核页有真实待审条目
const uiPending = await api(owner.token, 'POST', '/assistant/tools/', {
  tool_name: 'smoke_ui_pending', category: 'text', description: '审核页 UI 夹具', input_schema: {},
  handler_code: 'def run(args):\n    return {}',
})
const uiPendingData = dataOf(uiPending.body)
await api(owner.token, 'POST', `/assistant/tools/${uiPendingData?.id}/submit/`, { note: 'UI 待审' })

// ================= 11. UI 消费真实数据 =================
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(ctx, owner)
  const page = await ctx.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.stack || e.message || String(e)))

  await page.goto(`${FRONTEND}/settings?tab=tools&sub=mine`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '我的工具' }).waitFor({ timeout: 20_000 })
  await page.getByText('smoke_word_count', { exact: false }).first().waitFor({ timeout: 15_000 })
  const toolsText = await page.locator('body').innerText()
  record('ui-tools-real-backend',
    toolsText.includes('smoke_word_count') && toolsText.includes('smoke_official_stats') &&
      !toolsText.includes('smoke_other_private') && !toolsText.includes('smoke_other_created'),
    '自己的工具 + 已验证官方可见，他人私有不可见')

  await page.goto(`${FRONTEND}/settings?tab=tools&sub=marketplace`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '工具市场' }).waitFor({ timeout: 20_000 })
  await page.getByText('smoke_official_stats', { exact: false }).first().waitFor({ timeout: 15_000 })
  const marketText2 = await page.locator('body').innerText()
  record('ui-marketplace-real-backend',
    marketText2.includes('4.00') && marketText2.includes('2 人评分') &&
      marketText2.includes('已安装 1 次'),
    '均分/评分人数/安装数来自真实后端')

  await page.goto(`${FRONTEND}/admin?tab=tool-reviews`, { waitUntil: 'domcontentloaded' })
  await page.getByText('仅平台管理员可访问', { exact: false }).first().waitFor({ timeout: 15_000 })
  record('ui-review-nonadmin', true, '非管理员显示权限提示')

  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(adminCtx, admin)
  const adminPage = await adminCtx.newPage()
  const adminErrors = []
  adminPage.on('pageerror', (e) => adminErrors.push(e.stack || e.message || String(e)))
  await adminPage.goto(`${FRONTEND}/admin?tab=tool-reviews`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByRole('heading', { name: '工具审核' }).waitFor({ timeout: 20_000 })
  await adminPage.getByText('smoke_ui_pending', { exact: false }).first().waitFor({ timeout: 15_000 })
  const adminText = await adminPage.locator('body').innerText()
  record('ui-review-admin-real-backend',
    adminText.includes('smoke_ui_pending') && adminText.includes('UI 待审'),
    '审核队列展示送审条目与附注')
  pageErrors.push(...adminErrors)

  record('no-page-errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
