/**
 * 用户凭证与自定义供应商真实后端验收（tasks 6.1–6.4）：VITE_USE_MOCK=false + 隔离 Django。
 *
 * 前置：
 *   <backend-python> -I tests/smoke_credentials.py <backend-root> 8013
 *   VITE_USE_MOCK=false VITE_PROXY_TARGET=http://127.0.0.1:8013 npx vite --port 5187 --strictPort
 *
 * 覆盖：
 *   6.1 凭证 CRUD / 只回 key_last4 / 管理员与第三人不可见（404）/ 重复与 platform 拒绝；
 *       verify 真实请求 fake 端点（200→通过、401→鉴权失败），last_verified_at 回写。
 *   6.2 custom 仅 HTTPS 可建（http 400）、platform 行普通用户 PATCH 403、他人 custom 不可见；
 *       配方引用他人私有模型 400；凭证绑定他人供应商 400。
 *   6.3 annotate_chain_with_source：platform→platform、custom+凭证→credential（服务费率），
 *       无凭证节点被剔除；AIProvider 读回 service_fee_per_call（source/price_points 仍未暴露）；
 *       生产 AIGateway 调用（fake adapter）同步消费 service_fee 事件落 FEE 流水（同凭证多次独立 ref_id）。
 *   附加：AgentConfig assistant_models 三档接线（PATCH/GET 回读、未知档位/他人模型拒绝、null 清档）。
 *   6.4 结果回写任务/PROGRESS（脚本外完成）。
 *
 * 用法：node tests/credentials_backend_smoke.mjs <backend-url> <frontend-url>
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const BACKEND = process.argv[2] ?? 'http://127.0.0.1:8013'
const FRONTEND = process.argv[3] ?? 'http://localhost:5187'
const PASSWORD = 'Local-Cred-2026!'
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
const rowsOf = (body) => (Array.isArray(body?.data) ? body.data : (body?.data?.results ?? []))
const hasKey = (obj, key) => Object.prototype.hasOwnProperty.call(obj ?? {}, key)
const PROVIDER_FIELDS = ['id', 'name', 'visibility', 'created_by', 'base_url', 'has_key', 'models']

async function injectAuth(context, auth) {
  await context.addInitScript(({ token, refreshToken, user }) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token, refreshToken, user },
      version: 0,
    }))
  }, auth)
}

const owner = await login('smoke_cred_owner')
const other = await login('smoke_cred_other')
const admin = await login('smoke_cred_admin')
const OWNER = owner.user.id
const OTHER = other.user.id

const st = await state()
const byName = (name) => st.providers.find((p) => p.name === name)
const PLATFORM = byName('Smoke Platform LLM')
const OWNER_OK = byName('Owner Fake OK')
const OWNER_FAIL = byName('Owner Fake 401')
const OTHER_PROVIDER = byName('Other Private LLM')
const modelByName = (name) => st.models.find((m) => m.model_name === name)
const PLATFORM_MODEL = modelByName('smoke-platform')
const OWNER_MODEL = modelByName('smoke-owner')
const OTHER_MODEL = modelByName('smoke-other')
const credOf = (providerId, userId = OWNER) => st.credentials.find((c) => c.provider === providerId && c.user === userId)
const OWNER_MAIN = credOf(OWNER_OK.id)
const OWNER_FAIL_CRED = credOf(OWNER_FAIL.id)
const OTHER_CRED = credOf(OTHER_PROVIDER.id, OTHER)

record('seed：平台/owner/other 供应商与凭证就位',
  Boolean(PLATFORM && OWNER_OK && OWNER_FAIL && OTHER_PROVIDER && OWNER_MAIN && OWNER_FAIL_CRED && OTHER_CRED),
  JSON.stringify({ PLATFORM: PLATFORM?.id, OWNER_OK: OWNER_OK?.id, OWNER_FAIL: OWNER_FAIL?.id, OTHER: OTHER_PROVIDER?.id }))

// ================= 6.2 供应商可见性 / 权限 =================
const ownerProviders = await api(owner.token, 'GET', '/ai-providers/?limit=100')
const ownerRows = rowsOf(ownerProviders.body)
record('6.2 普通用户供应商列表 = platform + 自己的 custom',
  ownerProviders.status === 200 &&
    ownerRows.some((p) => p.id === PLATFORM.id) &&
    ownerRows.some((p) => p.id === OWNER_OK.id) &&
    !ownerRows.some((p) => p.id === OTHER_PROVIDER.id) &&
    ownerRows.every((p) => p.visibility === 'platform' || p.created_by === OWNER),
  JSON.stringify(ownerRows.map((p) => [p.name, p.visibility, p.created_by])))
record('6.2 供应商读取不含平台 Key（只有 has_key）',
  ownerRows.every((p) => !hasKey(p, 'api_key_encrypted') || p.api_key_encrypted == null) &&
    ownerRows.find((p) => p.id === PLATFORM.id)?.has_key === true)
record('计费 3.1 AIProvider 读回 service_fee_per_call：platform=null、custom=5（只读披露）',
  ownerRows.find((p) => p.id === PLATFORM.id)?.service_fee_per_call === null &&
    ownerRows.find((p) => p.id === OWNER_OK.id)?.service_fee_per_call === 5,
  JSON.stringify(ownerRows.map((p) => [p.name, p.service_fee_per_call])))

const patchPlatform = await api(owner.token, 'PATCH', `/ai-providers/${PLATFORM.id}/`, { name: 'hacked' })
record('6.2 普通用户改 platform 行 403（对象权限先于 serializer）',
  patchPlatform.status === 403 &&
    /平台管理员/.test(JSON.stringify(patchPlatform.body?.data ?? patchPlatform.body?.msg ?? '')),
  `status=${patchPlatform.status} ${JSON.stringify(patchPlatform.body).slice(0, 160)}`)

const createPlatform = await api(owner.token, 'POST', '/ai-providers/', {
  name: 'Owner Platform Attempt', provider_type: 'LLM', adapter_type: 'openai',
  base_url: 'https://api.owner.example.com/v1', visibility: 'platform', api_key_encrypted: 'sk-x',
})
record('6.2 普通用户建 platform 行 400（visibility 字段可读）',
  createPlatform.status === 400 && /平台管理员/.test(JSON.stringify(createPlatform.body?.data?.errors?.visibility ?? '')),
  JSON.stringify(createPlatform.body).slice(0, 200))

const createHttp = await api(owner.token, 'POST', '/ai-providers/', {
  name: 'Owner HTTP Custom', provider_type: 'LLM', adapter_type: 'custom_openai',
  base_url: 'http://api.owner.example.com/v1', visibility: 'custom',
})
record('6.2 custom 非 HTTPS 400（base_url 字段可读）',
  createHttp.status === 400 && /https/.test(JSON.stringify(createHttp.body?.data?.errors?.base_url ?? '')),
  JSON.stringify(createHttp.body).slice(0, 200))

const createCustom = await api(owner.token, 'POST', '/ai-providers/', {
  name: 'Smoke API Custom', provider_type: 'LLM', adapter_type: 'custom_openai',
  base_url: 'https://api.smoke.example.com/v1', visibility: 'custom', priority: 50,
})
const API_CUSTOM = createCustom.body?.data
record('6.2 普通用户建 custom（HTTPS）201：created_by=本人、无平台 Key',
  createCustom.status === 201 && API_CUSTOM?.visibility === 'custom' && API_CUSTOM?.created_by === OWNER &&
    API_CUSTOM?.has_key === false && !hasKey(API_CUSTOM, 'api_key_encrypted') &&
    PROVIDER_FIELDS.every((f) => hasKey(API_CUSTOM, f)),
  JSON.stringify({ status: createCustom.status, id: API_CUSTOM?.id, created_by: API_CUSTOM?.created_by, has_key: API_CUSTOM?.has_key }))

const otherPatchOwner = await api(other.token, 'PATCH', `/ai-providers/${API_CUSTOM?.id}/`, { name: 'stolen' })
record('6.2 他人 PATCH 我的 custom → 404（queryset 不可见）', otherPatchOwner.status === 404, `status=${otherPatchOwner.status}`)

// 配方引用他人私有模型（后端 2026-11-25 已接入 is_model_usable_for_user）
const crossConfig = await api(owner.token, 'POST', '/agent-configs/', {
  name: '跨用户私有模型验收', description: 'owner gate probe', llm_model_id: OTHER_MODEL.id,
})
record('6.2 配方引用他人私有模型被拒 400',
  crossConfig.status === 400 &&
    /其他用户的私有供应商/.test(JSON.stringify(crossConfig.body?.data?.errors?.llm_model_id ?? crossConfig.body)),
  `status=${crossConfig.status} ${JSON.stringify(crossConfig.body).slice(0, 160)}`)
if (crossConfig.status === 201) {
  await api(owner.token, 'DELETE', `/agent-configs/${crossConfig.body.data.id}/`)
}

// ================= 6.1 凭证 CRUD / 只写不读 =================
const ownerList = await api(owner.token, 'GET', '/user-credentials/')
const ownerCreds = rowsOf(ownerList.body)
record('6.1 属主凭证列表只回 key_last4，不回明文/密文',
  ownerList.status === 200 && ownerCreds.length === 2 &&
    ownerCreds.every((c) => c.key_last4 && !hasKey(c, 'api_key') && !hasKey(c, 'encrypted_key')) &&
    !JSON.stringify(ownerCreds).includes('sk-owner-main'),
  JSON.stringify(ownerCreds.map((c) => ({ id: c.id, provider: c.provider, last4: c.key_last4 }))))

const ownerDetail = await api(owner.token, 'GET', `/user-credentials/${OWNER_MAIN.id}/`)
record('6.1 属主读单条：key_last4 正确、无 api_key 字段',
  ownerDetail.status === 200 && ownerDetail.body?.data?.key_last4 === '9f3c' &&
    !hasKey(ownerDetail.body?.data, 'api_key') && !JSON.stringify(ownerDetail.body).includes('sk-owner-main'),
  JSON.stringify(ownerDetail.body?.data))

const adminList = await api(admin.token, 'GET', '/user-credentials/')
record('6.1 管理员凭证列表只含自己的（空）', adminList.status === 200 && rowsOf(adminList.body).length === 0,
  `total=${adminList.body?.total}`)
record('6.1 管理员读他人凭证 404', (await api(admin.token, 'GET', `/user-credentials/${OWNER_MAIN.id}/`)).status === 404)
record('6.1 第三人读他人凭证 404', (await api(other.token, 'GET', `/user-credentials/${OWNER_MAIN.id}/`)).status === 404)
record('6.1 第三人删他人凭证 404', (await api(other.token, 'DELETE', `/user-credentials/${OWNER_MAIN.id}/`)).status === 404)

const createCred = await api(owner.token, 'POST', '/user-credentials/', {
  provider: API_CUSTOM?.id, label: 'API 验收', api_key: 'sk-owner-api-5555',
})
const API_CRED = createCred.body?.data
record('6.1 新建凭证 201：只回末 4 位',
  createCred.status === 201 && API_CRED?.key_last4 === '5555' && API_CRED?.provider === API_CUSTOM?.id &&
    !hasKey(API_CRED, 'api_key') && !JSON.stringify(createCred.body).includes('sk-owner-api-5555'),
  JSON.stringify(createCred.body?.data))

const duplicateCred = await api(owner.token, 'POST', '/user-credentials/', {
  provider: OWNER_OK.id, api_key: 'sk-dup',
})
const stDup = await state()
record('6.1 同一供应商重复凭证 400（字段文案「已存在」，不再 500）',
  duplicateCred.status === 400 &&
    /已存在/.test(JSON.stringify(duplicateCred.body?.data?.errors?.provider ?? duplicateCred.body)),
  `status=${duplicateCred.status} ${JSON.stringify(duplicateCred.body).slice(0, 160)}`)
record('6.1 重复请求未落库第二条凭证',
  stDup.credentials.filter((c) => c.user === OWNER && c.provider === OWNER_OK.id).length === 1)

const platformCred = await api(owner.token, 'POST', '/user-credentials/', {
  provider: PLATFORM.id, api_key: 'sk-x',
})
record('6.1 platform 供应商不接受用户凭证 400',
  platformCred.status === 400 && /custom/.test(JSON.stringify(platformCred.body?.data?.errors?.provider ?? '')),
  JSON.stringify(platformCred.body).slice(0, 160))

const verifyOk = await api(owner.token, 'POST', `/user-credentials/${OWNER_MAIN.id}/verify/`)
record('6.1 verify 成功端点：ok=true 且回写 last_verified_at',
  verifyOk.status === 200 && verifyOk.body?.data?.ok === true && Boolean(verifyOk.body?.data?.last_verified_at),
  JSON.stringify(verifyOk.body?.data))

const verifyFail = await api(owner.token, 'POST', `/user-credentials/${OWNER_FAIL_CRED.id}/verify/`)
record('6.1 verify 401：ok=false，分类文案为鉴权失败，仍回写时间',
  verifyFail.status === 200 && verifyFail.body?.data?.ok === false &&
    /鉴权失败/.test(verifyFail.body?.data?.reason ?? '') && Boolean(verifyFail.body?.data?.last_verified_at),
  JSON.stringify(verifyFail.body?.data))

const stAfterVerify = await state()
record('6.1 落库为密文（不含明文），last_verified_at 非空',
  stAfterVerify.credentials.every((c) => c.encrypted_contains_plaintext === false) &&
    stAfterVerify.credentials.filter((c) => [OWNER_MAIN.id, OWNER_FAIL_CRED.id].includes(c.id))
      .every((c) => Boolean(c.last_verified_at)))

const patchCred = await api(owner.token, 'PATCH', `/user-credentials/${API_CRED.id}/`, {
  label: '改备注', is_active: false,
})
record('6.1 编辑 label/启停 200', patchCred.status === 200 &&
  patchCred.body?.data?.label === '改备注' && patchCred.body?.data?.is_active === false,
  JSON.stringify(patchCred.body?.data))

// ================= 6.3 来源标注 / 无凭证跳过 =================
const annotate = async (userId, modelId, providerIds) => {
  const res = await fetch(`${BACKEND}/__smoke__/annotate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId, model_id: modelId, provider_ids: providerIds }),
  })
  return { status: res.status, body: await res.json() }
}
const ann = await annotate(OWNER, PLATFORM_MODEL.id, [PLATFORM.id, OWNER_OK.id, OTHER_PROVIDER.id, OWNER_FAIL.id])
record('6.3 platform→platform；custom+启用凭证→credential(服务费率 5)；无凭证/他人节点剔除',
  ann.status === 200 && ann.body.length === 3 &&
    ann.body[0].provider_id === PLATFORM.id && ann.body[0].source === 'platform' && ann.body[0].price_points === null &&
    ann.body[1].provider_id === OWNER_OK.id && ann.body[1].source === 'credential' && ann.body[1].price_points === 5 &&
    ann.body[2].provider_id === OWNER_FAIL.id && ann.body[2].source === 'credential' &&
    !ann.body.some((n) => n.provider_id === OTHER_PROVIDER.id),
  JSON.stringify(ann.body))

const annOtherOnly = await annotate(OWNER, OTHER_MODEL.id, [OTHER_PROVIDER.id])
record('6.3 他人 custom 无属主凭证 → 节点被剔除', annOtherOnly.status === 200 && annOtherOnly.body.length === 0,
  JSON.stringify(annOtherOnly.body))

// ================= 6.3 服务费事件生产消费（AIGateway.call → 信号实时消费） =================
// 真实 AIGateway + 生产信号/消费链，adapter 替换为本地 fake（不触网、不触发付费生成）。
const gatewayCall = async (userId, modelId, prompt) => {
  const res = await fetch(`${BACKEND}/__smoke__/gateway-call`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId, model_id: modelId, prompt }),
  })
  let body = null
  try { body = await res.json() } catch { body = null }
  return { status: res.status, body }
}
const walletBefore = await api(owner.token, 'GET', '/wallet/')
const walletBeforeData = walletBefore.body?.data
const entryIdsBefore = new Set((walletBeforeData?.entries ?? []).map((e) => e.id))

const gw1 = await gatewayCall(OWNER, OWNER_MODEL.id, 'service fee call 1')
const gw2 = await gatewayCall(OWNER, OWNER_MODEL.id, 'service fee call 2')
const walletAfter = await api(owner.token, 'GET', '/wallet/')
const walletAfterData = walletAfter.body?.data
const newEntriesAfterGateway = (walletAfterData?.entries ?? []).filter((e) => !entryIdsBefore.has(e.id))
const feeRefIds = new Set(newEntriesAfterGateway.map((e) => e.ref_id))
record('6.3 生产网关调用同步消费 service_fee 事件（同凭证两次 → 两条 FEE、独立 ref_id、队列清空）',
  walletBefore.status === 200 && walletAfter.status === 200 && gw1.status === 200 && gw2.status === 200 &&
    gw1.body?.text === 'smoke-ok' && gw2.body?.text === 'smoke-ok' &&
    gw1.body?.queued_events === 0 && gw2.body?.queued_events === 0 &&
    newEntriesAfterGateway.length === 2 &&
    newEntriesAfterGateway.every((e) => e.type === 'fee' && e.amount === -5 &&
      e.ref_kind === `service_fee:${OWNER_OK.id}` && /^[0-9a-f]{32}$/.test(e.ref_id) &&
      e.note === 'task=-') &&
    feeRefIds.size === 2 &&
    walletAfterData?.balance === walletBeforeData?.balance - 10,
  JSON.stringify({
    gw1: { status: gw1.status, body: gw1.body },
    gw2: { status: gw2.status, body: gw2.body },
    before: walletBeforeData?.balance, after: walletAfterData?.balance,
    fees: newEntriesAfterGateway.map((e) => [e.type, e.amount, e.ref_kind, e.ref_id, e.note]),
  }))

const gwPlatform = await gatewayCall(OWNER, PLATFORM_MODEL.id, 'platform route call')
const walletAfterPlatform = await api(owner.token, 'GET', '/wallet/')
const walletAfterPlatformData = walletAfterPlatform.body?.data
const newEntriesAfterPlatform = (walletAfterPlatformData?.entries ?? [])
  .filter((e) => !entryIdsBefore.has(e.id) && !newEntriesAfterGateway.some((f) => f.id === e.id))
record('6.3 platform 路由调用不产生服务费/不落事件',
  gwPlatform.status === 200 && gwPlatform.body?.text === 'smoke-ok' &&
    gwPlatform.body?.queued_events === 0 &&
    walletAfterPlatform.status === 200 &&
    newEntriesAfterPlatform.length === 0 &&
    walletAfterPlatformData?.balance === walletAfterData?.balance,
  JSON.stringify({
    gw: { status: gwPlatform.status, body: gwPlatform.body },
    balance: walletAfterPlatformData?.balance,
    newEntries: newEntriesAfterPlatform.length,
  }))

// 后端 2026-11-25：凭证 serializer 校验 provider.created_by → 不能再为他人私有供应商建凭证
const crossCred = await api(owner.token, 'POST', '/user-credentials/', {
  provider: OTHER_PROVIDER.id, label: '越权绑定探针', api_key: 'sk-cross-probe',
})
record('6.3 为他人私有供应商创建凭证被拒 400',
  crossCred.status === 400 &&
    /只能为自己的自定义供应商/.test(JSON.stringify(crossCred.body?.data?.errors?.provider ?? crossCred.body)),
  `status=${crossCred.status} ${JSON.stringify(crossCred.body).slice(0, 140)}`)
if (crossCred.status === 201) {
  await api(owner.token, 'DELETE', `/user-credentials/${crossCred.body.data.id}/`)
}

const ownConfig = await api(owner.token, 'POST', '/agent-configs/', {
  name: '来源标注消费探针', llm_model_id: OWNER_MODEL.id,
})
const configId = ownConfig.body?.data?.id
const ownConfigGet = ownConfig.status === 201
  ? await api(owner.token, 'GET', `/agent-configs/${configId}/`)
  : { status: 0, body: null }
const configJson = JSON.stringify(ownConfigGet.body)
record('6.3 消费端点仍未暴露 source/price_points（service_fee_per_call 已由供应商端点提供）',
  ownConfigGet.status === 200 && !configJson.includes('"source"') && !configJson.includes('"price_points"'),
  `status=${ownConfigGet.status}`)

// ================= assistant_models 三档接线（后端 2026-11-24 已完成） =================
record('接线 1.2 未配置 assistant_models 回显 {}',
  ownConfigGet.status === 200 && JSON.stringify(ownConfigGet.body?.data?.assistant_models) === '{}',
  JSON.stringify(ownConfigGet.body?.data?.assistant_models))

const patchTiers = await api(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: { small: PLATFORM_MODEL.id, medium: OWNER_MODEL.id },
})
record('接线 1.1 PATCH 三档 200 且回显一致（platform + 本人有凭证 custom）',
  patchTiers.status === 200 &&
    patchTiers.body?.data?.assistant_models?.small === PLATFORM_MODEL.id &&
    patchTiers.body?.data?.assistant_models?.medium === OWNER_MODEL.id,
  `status=${patchTiers.status} ${JSON.stringify(patchTiers.body?.data?.assistant_models)}`)
const getTiers = await api(owner.token, 'GET', `/agent-configs/${configId}/`)
record('接线 1.2 GET 回读三档一致',
  getTiers.status === 200 &&
    getTiers.body?.data?.assistant_models?.small === PLATFORM_MODEL.id &&
    getTiers.body?.data?.assistant_models?.medium === OWNER_MODEL.id,
  JSON.stringify(getTiers.body?.data?.assistant_models))

const patchOther = await api(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  description: '改描述不丢三档',
})
const getAfterOther = await api(owner.token, 'GET', `/agent-configs/${configId}/`)
record('接线 1.2 PATCH 其他字段不丢失 assistant_models',
  patchOther.status === 200 &&
    getAfterOther.body?.data?.assistant_models?.small === PLATFORM_MODEL.id &&
    getAfterOther.body?.data?.assistant_models?.medium === OWNER_MODEL.id,
  JSON.stringify(getAfterOther.body?.data?.assistant_models))

const unknownTier = await api(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: { mid: PLATFORM_MODEL.id },
})
record('接线 1.1 未知档位 mid → 400',
  unknownTier.status === 400 && /未知档位/.test(JSON.stringify(unknownTier.body)),
  `status=${unknownTier.status} ${JSON.stringify(unknownTier.body).slice(0, 140)}`)

const otherTier = await api(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: { small: OTHER_MODEL.id },
})
record('接线 1.1 他人私有模型档位 → 400',
  otherTier.status === 400 && /其他用户的私有供应商/.test(JSON.stringify(otherTier.body)),
  `status=${otherTier.status} ${JSON.stringify(otherTier.body).slice(0, 140)}`)

const clearTier = await api(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: { small: null, medium: null },
})
const getCleared = await api(owner.token, 'GET', `/agent-configs/${configId}/`)
// 契约依据：后端 apps/creation/serializers/agent.py:221-240 —— PATCH 按档合并，
// null = 删除该档；全部删除后回传 {}（回退单档），不是保留 null 键。
const clearedTiers = getCleared.body?.data?.assistant_models
record('接线 1.1 null 删除档位后 GET 回传 {}（回退单档语义）',
  clearTier.status === 200 &&
    clearedTiers !== null && typeof clearedTiers === 'object' && !Array.isArray(clearedTiers) &&
    Object.keys(clearedTiers).length === 0,
  `status=${clearTier.status} ${JSON.stringify(clearedTiers)}`)

// 显式 {} = 清空全部档位（后端 test_empty_object_clears_all_tiers 固化语义）
const setTierAgain = await api(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: { small: PLATFORM_MODEL.id },
})
const clearAllTiers = await api(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: {},
})
const getClearedAll = await api(owner.token, 'GET', `/agent-configs/${configId}/`)
const allTiers = getClearedAll.body?.data?.assistant_models
record('接线 1.1 显式 {} 清空全部档位',
  setTierAgain.status === 200 && clearAllTiers.status === 200 &&
    allTiers !== null && typeof allTiers === 'object' && !Array.isArray(allTiers) &&
    Object.keys(allTiers).length === 0,
  `set=${setTierAgain.status} clear=${clearAllTiers.status} ${JSON.stringify(allTiers)}`)

if (ownConfig.status === 201) await api(owner.token, 'DELETE', `/agent-configs/${configId}/`)

// 删除凭证后重新注解：先把 6.1 停用的凭证重新启用，确认有凭证时节点存在
const reactivate = await api(owner.token, 'PATCH', `/user-credentials/${API_CRED.id}/`, { is_active: true })
record('6.3 凭证重新启用', reactivate.status === 200 && reactivate.body?.data?.is_active === true,
  JSON.stringify(reactivate.body?.data))
const annBeforeDelete = await annotate(OWNER, OWNER_MODEL.id, [API_CUSTOM.id])
record('6.3 属主 custom 有凭证 → credential 节点',
  annBeforeDelete.status === 200 && annBeforeDelete.body.length === 1 &&
    annBeforeDelete.body[0].source === 'credential',
  JSON.stringify(annBeforeDelete.body))

// 清理 API 凭证，留给 UI 重建
record('6.1 删除凭证 204 且此后 404',
  (await api(owner.token, 'DELETE', `/user-credentials/${API_CRED.id}/`)).status === 204 &&
    (await api(owner.token, 'GET', `/user-credentials/${API_CRED.id}/`)).status === 404)

const annAfterDelete = await annotate(OWNER, OWNER_MODEL.id, [API_CUSTOM.id])
record('6.3 删除凭证后重新注解 → 节点被剔除',
  annAfterDelete.status === 200 && annAfterDelete.body.length === 0,
  JSON.stringify(annAfterDelete.body))

// ================= UI（普通用户 / 管理员） =================
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(ownerCtx, owner)
  const page = await ownerCtx.newPage()
  const ownerErrors = []
  const statusRequests = []
  page.on('pageerror', (e) => ownerErrors.push(e.stack || e.message || String(e)))
  page.on('request', (req) => {
    if (req.url().includes('/api/ai-gateway/status/')) statusRequests.push(req.url())
  })
  const rowWith = (text) => page.locator('tr').filter({ hasText: text })

  await page.goto(`${FRONTEND}/settings?tab=providers&sub=credentials`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '我的凭证' }).waitFor({ timeout: 15_000 })
  await rowWith('Owner Fake OK').waitFor({ timeout: 15_000 })
  record('UI 6.1 属主凭证列表显示末 4 位、无明文',
    (await rowWith('Owner Fake OK').innerText()).includes('****9f3c') &&
      !(await page.locator('body').innerText()).includes('sk-owner-main-9f3c'))
  record('UI 6.1 列表不含第三人凭证', (await page.getByText('Other Private LLM').count()) === 0)

  // 重新为 API Custom 添加凭证（上一段已删除）
  await page.getByRole('button', { name: '添加凭证' }).click()
  const credModal = page.locator('.ant-modal:visible')
  await credModal.waitFor()
  await credModal.getByLabel('供应商').click()
  await page.locator('.ant-select-dropdown:visible').getByText(/Smoke API Custom/).click()
  await credModal.getByLabel('备注').fill('UI 验收')
  await credModal.locator('input[placeholder="sk-..."]').fill('sk-ui-1234')
  await credModal.getByRole('button', { name: /保\s*存/ }).click()
  await page.getByText('凭证已添加').waitFor({ timeout: 10_000 })
  await rowWith('Smoke API Custom').waitFor({ timeout: 10_000 })
  record('UI 6.1 新建凭证 → 只显示 ****1234',
    (await rowWith('Smoke API Custom').innerText()).includes('****1234'))

  await rowWith('Owner Fake OK').getByRole('button', { name: /校\s*验/ }).click()
  await page.getByText(/校验通过/).waitFor({ timeout: 15_000 })
  record('UI 6.1 verify 通过（真实后端请求 fake 200 端点）', true)

  // 供应商页：平台只读、自己的 custom 可管理、来源标签
  await page.goto(`${FRONTEND}/settings?tab=providers`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '自定义供应商' }).waitFor({ timeout: 15_000 })
  const platformCard = page.locator('article').filter({ hasText: 'Smoke Platform LLM' }).first()
  await platformCard.waitFor({ timeout: 15_000 })
  record('UI 6.2 platform 行只读：有「只读」、无「配置」',
    (await platformCard.innerText()).includes('只读') &&
      (await platformCard.getByRole('button', { name: /配\s*置/ }).count()) === 0)
  record('UI 4.1 platform 节点标注「平台按量计价」', (await platformCard.innerText()).includes('平台按量计价'))
  const ownerCard = page.locator('article').filter({ hasText: 'Owner Fake OK' })
  await ownerCard.waitFor({ timeout: 10_000 })
  record('UI 6.2 自己的 custom 可管理且有「我的渠道」标注',
    (await ownerCard.getByRole('button', { name: /配\s*置/ }).count()) === 1 &&
      (await ownerCard.innerText()).includes('我的渠道'))
  record('UI 6.2 看不到他人私有供应商', (await page.getByText('Other Private LLM').count()) === 0)
  record('UI 6.2 普通用户不请求管理员状态端点', statusRequests.length === 0, `requests=${statusRequests.length}`)

  // 新建 custom：http 被前端拦；https 成功；建好后未配凭证 → 不可用标注
  await page.getByRole('button', { name: '接入自定义供应商' }).click()
  const provModal = page.locator('.ant-modal:visible')
  await provModal.waitFor()
  await provModal.getByLabel('名称').fill('UI Visitor Custom')
  await provModal.getByLabel('Base URL').fill('http://api.ui.example.com/v1')
  await provModal.getByRole('button', { name: /保\s*存/ }).click()
  await page.getByText('自定义供应商仅支持公网 HTTPS 地址').waitFor({ timeout: 5000 })
  record('UI 6.2 custom 非 HTTPS 前端拦截', true)
  await provModal.getByLabel('Base URL').fill('https://api.ui.example.com/v1')
  await provModal.getByRole('button', { name: /保\s*存/ }).click()
  await page.getByText('供应商配置已保存').waitFor({ timeout: 10_000 })
  const uiCard = page.locator('article').filter({ hasText: 'UI Visitor Custom' })
  await uiCard.waitFor({ timeout: 10_000 })
  record('UI 4.1 新建 custom 无凭证 → 「未配置凭证 · 不可用」',
    (await uiCard.innerText()).includes('未配置凭证'))

  // 为新供应商加凭证 → 再回供应商页应变为「我的渠道」
  await page.goto(`${FRONTEND}/settings?tab=providers&sub=credentials`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '我的凭证' }).waitFor({ timeout: 15_000 })
  await page.getByRole('button', { name: '添加凭证' }).click()
  await credModal.waitFor()
  await credModal.getByLabel('供应商').click()
  await page.locator('.ant-select-dropdown:visible').getByText(/UI Visitor Custom/).click()
  await credModal.getByLabel('备注').fill('UI custom key')
  await credModal.locator('input[placeholder="sk-..."]').fill('sk-ui-custom-4242')
  await credModal.getByRole('button', { name: /保\s*存/ }).click()
  await page.getByText('凭证已添加').waitFor({ timeout: 10_000 })
  await page.goto(`${FRONTEND}/settings?tab=providers`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '自定义供应商' }).waitFor({ timeout: 15_000 })
  const uiCard2 = page.locator('article').filter({ hasText: 'UI Visitor Custom' })
  await uiCard2.waitFor({ timeout: 10_000 })
  await page.waitForFunction(() => {
    const card = [...document.querySelectorAll('article')].find((el) => el.textContent?.includes('UI Visitor Custom'))
    return card?.textContent?.includes('我的渠道')
  }, undefined, { timeout: 10_000 })
  record('UI 4.1 添加凭证后 custom 标注「我的渠道」', (await uiCard2.innerText()).includes('我的渠道'))

  // 配方编辑器（新建）：模型从可见供应商派生 → 可选平台 + 自己 custom，看不到他人私有模型；
  // 降级链标注「我的渠道」。保存配方走真实 AgentConfig API。
  await page.goto(`${FRONTEND}/agent-configs/new`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '新建配方' }).waitFor({ timeout: 15_000 })
  await page.locator('#llm_model_id').click()
  const llmDropdown = page.locator('.ant-select-dropdown:visible')
  await llmDropdown.waitFor()
  const llmOptions = llmDropdown.locator('.ant-select-item-option')
  await llmOptions.filter({ hasText: 'Smoke Platform' }).first().waitFor({ timeout: 10_000 })
  await llmOptions.filter({ hasText: 'Smoke Owner' }).first().waitFor({ timeout: 10_000 })
  const llmText = await llmDropdown.innerText()
  record('UI 6.3 配方模型来源 = 可见供应商（含自己 custom，不含他人私有）',
    llmText.includes('Smoke Owner') && !llmText.includes('Smoke Other'), llmText.slice(0, 200))
  await llmOptions.filter({ hasText: 'Smoke Platform' }).first().click()
  await page.getByLabel('名称').fill('UI 凭证配方验收')

  const failoverSelect = page.getByLabel('添加 LLM 降级模型').first()
  await failoverSelect.click()
  const failoverDropdown = page.locator('.ant-select-dropdown:visible').last()
  await failoverDropdown.locator('.ant-select-item-option').filter({ hasText: 'Smoke Owner · Owner Fake OK' }).first().click()
  const failoverList = page.locator('[aria-label="LLM 降级链"]').first()
  await failoverList.getByText(/我的渠道/).waitFor({ timeout: 10_000 })
  record('UI 4.1 配方降级链对自己 custom 标注「我的渠道」', true)

  await page.getByRole('button', { name: /保\s*存/ }).click()
  await page.getByText('配方已创建').waitFor({ timeout: 15_000 })
  await page.waitForURL(/\/agent-configs\/\d+$/, { timeout: 10_000 })
  record('UI 5.3 选用 custom 模型并保存配方成功（真实 AgentConfig API）', true)
  record('UI 普通用户无 pageerror', ownerErrors.length === 0, ownerErrors.slice(0, 2).join(' | '))
  await ownerCtx.close()

  // 管理员：平台目录可管理、凭证列表不含他人
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(adminCtx, admin)
  const adminPage = await adminCtx.newPage()
  const adminErrors = []
  const adminStatusRequests = []
  adminPage.on('pageerror', (e) => adminErrors.push(e.stack || e.message || String(e)))
  adminPage.on('request', (req) => {
    if (req.url().includes('/api/ai-gateway/status/')) adminStatusRequests.push(req.url())
  })
  await adminPage.goto(`${FRONTEND}/admin?tab=ai-providers`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByRole('heading', { name: '平台供应商' }).waitFor({ timeout: 15_000 })
  const adminPlatformCard = adminPage.locator('article').filter({ hasText: 'Smoke Platform LLM' }).first()
  await adminPlatformCard.waitFor({ timeout: 15_000 })
  record('UI 6.2 管理员可管理 platform 行', (await adminPlatformCard.getByRole('button', { name: /配\s*置/ }).count()) === 1)
  record('UI 管理员视图会请求状态端点', adminStatusRequests.length > 0, `requests=${adminStatusRequests.length}`)
  record('UI 管理员平台视图不混入他人 custom', (await adminPage.getByText('Other Private LLM').count()) === 0)

  await adminPage.goto(`${FRONTEND}/settings?tab=providers&sub=credentials`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByRole('heading', { name: '我的凭证' }).waitFor({ timeout: 15_000 })
  record('UI 6.1 管理员凭证页不含他人凭证',
    (await adminPage.getByText('****9f3c').count()) === 0 && (await adminPage.getByText('Owner Fake OK').count()) === 0)
  record('UI 管理员无 pageerror', adminErrors.length === 0, adminErrors.slice(0, 2).join(' | '))
  await adminCtx.close()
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