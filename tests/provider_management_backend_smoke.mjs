/**
 * 供应商模型管理真实后端验收（change frontend-provider-model-management，tasks 7.2）。
 *
 * 前置：scripts/smoke_backend_runner.mjs 自动起隔离 Django（tests/smoke_provider_management.py，
 * 临时 sqlite + stub Celery + 本机假 OpenAI 端点，不触发付费生成）。
 *
 * 覆盖（后端代码契约，不是 mock）：
 *   - adapters 五类协议家族 + 按能力兼容视图（openai_compat 覆盖四类能力）
 *   - 发现：live 拉取、suggested_* / model_type_source / confidence、existing_models、unknown/low 置信
 *   - 导入：models 显式类型、幂等 skipped、冲突不静默覆盖、空选择 selection_required、legacy 警告
 *   - bulk：enable/disable 幂等、delete 引用保护 references、单删 409 model_in_use
 *   - provider_test：model_id 回显、model_not_found、requires_confirm（IMAGE）、no_model_for_provider_type
 *   - 供应商写侧协议：protocol_conflict / protocol_capability_mismatch / openai_compat protocol_config 保留与清空
 *   - 权限：custom 属主 403（含自有供应商——后端 IsAdminOnly 缺口）、匿名 401
 *
 * 用法：node tests/provider_management_backend_smoke.mjs <backend-url>
 */
const BACKEND = process.argv[2] ?? 'http://127.0.0.1:8016'
const PASSWORD = 'Local-ProviderMgmt-2026!'

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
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
  return { status: res.status, body, data: body?.data, msg: body?.msg }
}

async function login(username) {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await api(null, 'POST', '/auth/login/', { username, password: PASSWORD })
      if (res.data?.access) return { token: res.data.access, user: res.data.user }
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`登录失败：${username}`)
}

try {
  const admin = await login('smoke_admin')
  const owner = await login('smoke_owner')

  // ---- 供应商/模型定位（隔离种子按名字取 id，不硬编码） ----
  const provList = await api(admin.token, 'GET', '/ai-providers/')
  const providers = provList.data ?? []
  const llm = providers.find((p) => p.name === '隔离 LLM 供应商')
  const image = providers.find((p) => p.name === '隔离图像供应商')
  const custom = providers.find((p) => p.name === '属主自定义供应商')
  if (!llm || !image || !custom) throw new Error(`种子供应商缺失：${JSON.stringify(providers.map((p) => p.name))}`)
  const modelList = await api(admin.token, 'GET', '/ai-models/')
  const models = modelList.data ?? []
  const modelOf = (providerId, name) => models.find((m) => m.provider === providerId && m.model_name === name)
  const referenced = modelOf(llm.id, 'ref-model')
  const imageModel = modelOf(image.id, 'fake-image-1')
  if (!referenced || !imageModel) throw new Error('种子模型缺失')

  // ---------- adapters：五类协议家族 + 按能力兼容视图 ----------
  const adapters = await api(admin.token, 'GET', '/ai-gateway/adapters/')
  const protocols = adapters.data?.protocols ?? {}
  const families = adapters.data?.families ?? []
  record('adapters: 200 + 五类协议家族',
    adapters.status === 200 && adapters.data?.count === 5
      && families.map((f) => f.family).join(',') === 'openai_compat,openai_responses,anthropic_messages,gemini_generate,custom'
      && ['LLM', 'IMAGE', 'TTS', 'VIDEO'].every((f) => Array.isArray(protocols[f]))
      && (protocols.LLM ?? []).some((p) => p.protocol === 'openai_compat')
      && (families.find((f) => f.family === 'openai_compat')?.types ?? []).length === 4,
    JSON.stringify({ count: adapters.data?.count, families: families.map((f) => f.family) }))

  // ---------- 发现：live + suggested_* + existing_models ----------
  const disc = await api(admin.token, 'GET', `/ai-gateway/providers/${llm.id}/models/`)
  const discData = disc.data ?? {}
  const rows = discData.models ?? []
  const rowOf = (name) => rows.find((m) => m.model_name === name)
  record('discover: live + existing/existing_models',
    disc.status === 200 && discData.source === 'live'
      && (discData.existing ?? []).includes('fake-gpt-4o')
      && (discData.existing_models ?? []).some((m) => m.model_name === 'fake-gpt-4o'
        && ['model_name', 'model_type', 'api_protocol', 'is_active'].every((k) => k in m))
      && 'models_truncated' in discData,
    JSON.stringify({ source: discData.source, existing: discData.existing }))
  record('discover: suggested_* 契约字段齐全',
    rows.length > 0 && rows.every((m) => ['suggested_model_type', 'suggested_protocol', 'model_type_source', 'confidence'].every((k) => k in m)),
    JSON.stringify(rows.slice(0, 2)))
  const unknownRow = rowOf('mystery-model-x')
  record('discover: unknown 类型不默认 LLM',
    unknownRow?.model_type === null && unknownRow?.model_type_source === 'unknown'
      && unknownRow?.confidence === 'none' && unknownRow?.suggested_protocol === null,
    JSON.stringify(unknownRow))
  const lowRow = rowOf('fake-gpt-4o-mini')
  record('discover: 名称启发式低置信',
    lowRow?.model_type_source === 'name_heuristic' && lowRow?.confidence === 'low' && lowRow?.suggested_model_type === 'LLM',
    JSON.stringify(lowRow && { src: lowRow.model_type_source, conf: lowRow.confidence, type: lowRow.suggested_model_type }))

  // ---------- 导入：显式 models / 幂等 / 冲突 / 空选择 / legacy ----------
  const imp1 = await api(admin.token, 'POST', `/ai-gateway/providers/${llm.id}/models/import/`,
    { models: [{ model_name: 'fake-gpt-4o-mini', model_type: 'LLM' }] })
  record('import: 显式类型导入', imp1.status === 200 && (imp1.data?.imported ?? []).includes('fake-gpt-4o-mini'),
    JSON.stringify(imp1.data))
  const imp2 = await api(admin.token, 'POST', `/ai-gateway/providers/${llm.id}/models/import/`,
    { models: [{ model_name: 'fake-gpt-4o-mini', model_type: 'LLM' }] })
  record('import: 幂等 skipped', imp2.status === 200 && (imp2.data?.imported ?? []).length === 0
    && (imp2.data?.skipped ?? []).includes('fake-gpt-4o-mini'), JSON.stringify(imp2.data))
  const impConflict = await api(admin.token, 'POST', `/ai-gateway/providers/${llm.id}/models/import/`,
    { models: [{ model_name: 'fake-gpt-4o', model_type: 'IMAGE', api_protocol: 'openai_images' }] })
  const conflict = (impConflict.data?.conflicts ?? [])[0]
  record('import: 冲突不静默覆盖', impConflict.status === 200
    && conflict?.model_name === 'fake-gpt-4o'
    && conflict?.existing?.model_type === 'LLM' && conflict?.requested?.model_type === 'IMAGE',
    JSON.stringify(conflict))
  const impEmpty = await api(admin.token, 'POST', `/ai-gateway/providers/${llm.id}/models/import/`, { models: [] })
  record('import: 空选择 400 selection_required',
    impEmpty.status === 400 && String(impEmpty.msg).startsWith('selection_required'), String(impEmpty.msg))
  const impLegacy = await api(admin.token, 'POST', `/ai-gateway/providers/${llm.id}/models/import/`,
    { model_names: ['fake-gpt-4o'] })
  record('import: legacy model_names 警告 legacy_default_type',
    impLegacy.status === 200 && (impLegacy.data?.warnings ?? []).includes('legacy_default_type'),
    JSON.stringify(impLegacy.data))

  // 导入 mystery-model-x 供删除测试（无引用 → 可删）
  await api(admin.token, 'POST', `/ai-gateway/providers/${llm.id}/models/import/`,
    { models: [{ model_name: 'mystery-model-x', model_type: 'LLM' }] })
  const modelList2 = await api(admin.token, 'GET', '/ai-models/')
  const models2 = modelList2.data ?? []
  const mini = models2.find((m) => m.provider === llm.id && m.model_name === 'fake-gpt-4o-mini')
  const mystery = models2.find((m) => m.provider === llm.id && m.model_name === 'mystery-model-x')
  if (!mini || !mystery) throw new Error('导入后的模型未落库')

  // ---------- bulk：启停幂等 + 删除保护 ----------
  const disable = await api(admin.token, 'POST', '/ai-models/bulk/', { ids: [mini.id], action: 'disable' })
  const miniAfterDisable = await api(admin.token, 'GET', `/ai-models/${mini.id}/`)
  const enable = await api(admin.token, 'POST', '/ai-models/bulk/', { ids: [mini.id], action: 'enable' })
  const miniAfterEnable = await api(admin.token, 'GET', `/ai-models/${mini.id}/`)
  record('bulk: disable/enable 幂等',
    disable.status === 200 && (disable.data?.updated ?? []).includes(mini.id)
      && miniAfterDisable.data?.is_active === false
      && enable.status === 200 && (enable.data?.updated ?? []).includes(mini.id)
      && miniAfterEnable.data?.is_active === true,
    JSON.stringify({ disable: disable.data, before: miniAfterDisable.data?.is_active, enable: enable.data, after: miniAfterEnable.data?.is_active }))

  const deleteFree = await api(admin.token, 'POST', '/ai-models/bulk/', { ids: [mystery.id], action: 'delete' })
  record('bulk: 无引用删除成功', deleteFree.status === 200 && (deleteFree.data?.deleted ?? []).includes(mystery.id),
    JSON.stringify(deleteFree.data))

  const deleteRef = await api(admin.token, 'POST', '/ai-models/bulk/', { ids: [referenced.id], action: 'delete' })
  const blocked = (deleteRef.data?.blocked ?? [])[0]
  record('bulk: 引用保护 blocked references',
    deleteRef.status === 200 && blocked?.id === referenced.id
      && (blocked?.references ?? []).some((r) => r.field === 'llm_model' && r.config_name === '隔离引用配方'),
    JSON.stringify(blocked))

  const deleteSingle = await api(admin.token, 'DELETE', `/ai-models/${referenced.id}/`)
  record('single delete: 409 model_in_use + references',
    deleteSingle.status === 409 && String(deleteSingle.msg).startsWith('model_in_use')
      && (deleteSingle.body?.references ?? []).some((r) => r.field === 'llm_model'),
    JSON.stringify({ status: deleteSingle.status, msg: deleteSingle.msg, refs: deleteSingle.body?.references }))

  // ---------- provider_test：回显 / requires_confirm / no_model ----------
  const testOk = await api(admin.token, 'POST', `/ai-gateway/providers/${llm.id}/test/`, { model_id: mini.id })
  record('test: model_id 回显 + 真实 HTTP 成功',
    testOk.status === 200 && testOk.data?.success === true && testOk.data?.model_id === mini.id
      && testOk.data?.model_name === 'fake-gpt-4o-mini' && testOk.data?.model_type === 'LLM'
      && testOk.data?.api_protocol === 'openai_compat',
    JSON.stringify(testOk.data))

  const testWrongModel = await api(admin.token, 'POST', `/ai-gateway/providers/${llm.id}/test/`, { model_id: imageModel.id })
  record('test: 他供应商模型 400 model_not_found',
    testWrongModel.status === 400 && String(testWrongModel.msg).startsWith('model_not_found'), String(testWrongModel.msg))

  const testImage = await api(admin.token, 'POST', `/ai-gateway/providers/${image.id}/test/`, {})
  record('test: IMAGE 无 confirm_cost → requires_confirm（不发真实调用）',
    testImage.status === 200 && testImage.data?.success === false && testImage.data?.requires_confirm === true
      && testImage.data?.model_type === 'IMAGE',
    JSON.stringify(testImage.data))

  const testNoModel = await api(admin.token, 'POST', `/ai-gateway/providers/${custom.id}/test/`, {})
  record('test: 无匹配模型 → no_model_for_provider_type',
    testNoModel.status === 200 && testNoModel.data?.success === false
      && String(testNoModel.data?.error).startsWith('no_model_for_provider_type'),
    JSON.stringify(testNoModel.data))

  // ---------- 供应商写侧协议契约 ----------
  const baseProvider = { name: '协议契约行', provider_type: 'LLM', base_url: 'https://api.example.com/v1', is_active: true, priority: 5 }
  const conflictWrite = await api(admin.token, 'POST', '/ai-providers/',
    { ...baseProvider, adapter_type: 'deepseek', api_protocol: 'anthropic_messages' })
  record('provider write: protocol_conflict 400',
    conflictWrite.status === 400 && String(conflictWrite.msg).startsWith('protocol_conflict'), String(conflictWrite.msg))

  const mismatchWrite = await api(admin.token, 'POST', '/ai-providers/',
    { ...baseProvider, api_protocol: 'bfl_async' })
  record('provider write: protocol_capability_mismatch 400',
    mismatchWrite.status === 400 && String(mismatchWrite.msg).startsWith('protocol_capability_mismatch'), String(mismatchWrite.msg))

  const customWrite = await api(admin.token, 'POST', '/ai-providers/', {
    ...baseProvider, adapter_type: 'custom_openai', api_protocol: 'custom_openai',
    protocol_config: { chat_path: '/v1/chat/completions' },
  })
  record('provider write: openai_compat + protocol_config 回显',
    customWrite.status === 201 && customWrite.data?.api_protocol === 'openai_compat'
      && customWrite.data?.protocol_config?.chat_path === '/v1/chat/completions',
    JSON.stringify({ status: customWrite.status, msg: customWrite.msg, data: customWrite.data && { protocol: customWrite.data.api_protocol, config: customWrite.data.protocol_config } }))

  // 编辑保存（前端表单形态）：protocol_config 以 openai_compat 为键时必须保留
  const editConfigWrite = await api(admin.token, 'PATCH', `/ai-providers/${customWrite.data?.id}/`, {
    api_protocol: 'openai_compat', protocol_config: { chat_path: '/v1/chat/completions' },
  })
  record('provider write: 编辑 openai_compat 保留 protocol_config',
    editConfigWrite.status === 200 && editConfigWrite.data?.api_protocol === 'openai_compat'
      && editConfigWrite.data?.protocol_config?.chat_path === '/v1/chat/completions',
    JSON.stringify({ status: editConfigWrite.status, msg: editConfigWrite.msg, data: editConfigWrite.data && { protocol: editConfigWrite.data.api_protocol, config: editConfigWrite.data.protocol_config } }))

  const switchWrite = await api(admin.token, 'PATCH', `/ai-providers/${customWrite.data?.id}/`,
    { api_protocol: 'anthropic_messages', protocol_config: {} })
  record('provider write: 切回非 openai_compat 清空 protocol_config',
    switchWrite.status === 200 && switchWrite.data?.api_protocol === 'anthropic_messages'
      && Object.keys(switchWrite.data?.protocol_config ?? {}).length === 0,
    JSON.stringify({ status: switchWrite.status, msg: switchWrite.msg, data: switchWrite.data && { protocol: switchWrite.data.api_protocol, config: switchWrite.data.protocol_config } }))

  // 前端表单实际形态：只提交 api_protocol，不提交 legacy adapter_type（design D2.5）
  const protocolOnlyWrite = await api(admin.token, 'POST', '/ai-providers/', {
    ...baseProvider, name: '仅协议写入行', api_protocol: 'openai_compat',
  })
  record('provider write: 仅 api_protocol 创建（前端表单形态）',
    protocolOnlyWrite.status === 201 && protocolOnlyWrite.data?.api_protocol === 'openai_compat',
    JSON.stringify({ status: protocolOnlyWrite.status, msg: protocolOnlyWrite.msg, data: protocolOnlyWrite.data && { protocol: protocolOnlyWrite.data.api_protocol, adapter: protocolOnlyWrite.data.adapter_type } }))

  // ---------- 权限：custom 属主 403（含自有供应商——后端 5.6 缺口）/ 匿名 401 ----------
  const ownerAdapters = await api(owner.token, 'GET', '/ai-gateway/adapters/')
  const ownerDiscover = await api(owner.token, 'GET', `/ai-gateway/providers/${llm.id}/models/`)
  const ownerOwnDiscover = await api(owner.token, 'GET', `/ai-gateway/providers/${custom.id}/models/`)
  const ownerImport = await api(owner.token, 'POST', `/ai-gateway/providers/${llm.id}/models/import/`,
    { models: [{ model_name: 'x', model_type: 'LLM' }] })
  const ownerBulk = await api(owner.token, 'POST', '/ai-models/bulk/', { ids: [mini.id], action: 'disable' })
  const ownerTest = await api(owner.token, 'POST', `/ai-gateway/providers/${llm.id}/test/`, {})
  record('permission: custom 属主 adapters/discovery/import/bulk/test 全 403',
    ownerAdapters.status === 403 && ownerDiscover.status === 403 && ownerImport.status === 403
      && ownerBulk.status === 403 && ownerTest.status === 403,
    JSON.stringify([ownerAdapters.status, ownerDiscover.status, ownerImport.status, ownerBulk.status, ownerTest.status]))
  record('permission: 自有 custom 供应商自助发现仍 403（后端 tasks 5.6 缺口证据）',
    ownerOwnDiscover.status === 403, String(ownerOwnDiscover.status))

  const anonAdapters = await api(null, 'GET', '/ai-gateway/adapters/')
  const anonDiscover = await api(null, 'GET', `/ai-gateway/providers/${llm.id}/models/`)
  const anonBulk = await api(null, 'POST', '/ai-models/bulk/', { ids: [1], action: 'disable' })
  const anonTest = await api(null, 'POST', `/ai-gateway/providers/${llm.id}/test/`, {})
  record('permission: 匿名 401',
    anonAdapters.status === 401 && anonDiscover.status === 401 && anonBulk.status === 401 && anonTest.status === 401,
    JSON.stringify([anonAdapters.status, anonDiscover.status, anonBulk.status, anonTest.status]))
} catch (err) {
  record('fatal', false, err?.stack?.slice(0, 800) ?? String(err))
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
