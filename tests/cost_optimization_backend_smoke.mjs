/**
 * 成本优化前端消费真实后端验收（任务 4.3）：VITE_USE_MOCK=false + 隔离 Django。
 *
 * 覆盖：
 *   报告 API：权限（匿名 401 / 非平台管理员 403 / 管理员 200）；默认当月；
 *     month=YYYY-MM 分月过滤；空月零计数（cache.entries 为全局条目数，非当月）；
 *     非法 month 回退当月（后端静默回退契约）；模型按费用降序；缓存命中/命中率；
 *     批量节省估算（EPISODE_SCRIPT + payload.batch_info.batch=true，忽略干扰提案）。
 *   助手多级模型 API：PATCH small 允许无工具 LLM；medium/large 无工具 400；
 *     非 LLM 400；未知档位 400；停用模型 400；停用供应商下的启用模型 400；PATCH 合并保留未提交档位；null 删档；
 *     其他字段 PATCH 不丢三档；显式 {} 清空全部；GET 回读一致（assistant_models 真实接线）。
 *   报告 UI（平台管理员）：/dashboard/cost 成本优化页签展示真实报告四组数据与模型降序；
 *     切到上月空月 → 零计数 + 空态（缓存条目仍为全局 4）；切回当月恢复；费用总览页签仍可用。
 *   权限 UI（普通用户）：成本优化页签 403 错误态（不伪装成零数据）。
 *   配方编辑 UI（普通用户 owner）：三档选择器候选集合（small 含无工具摘要模型，medium/large 不含）；
 *     选择三档保存（PUT）→ 真实后端 GET 回读一致 → reload 回显 → 清空 small 保存后 GET 不含 small 键。
 *
 * 用法：node tests/cost_optimization_backend_smoke.mjs <frontend-url> <backend-url>
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5191'
const api = process.argv[3] ?? 'http://127.0.0.1:8018'
const EDGE = EDGE_PATH
const PASSWORD = 'Local-Cost-2026!'

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const dataOf = (body) => (body && typeof body === 'object' && 'data' in body ? body.data : body)

async function db() {
  const res = await fetch(`${api}/__smoke__/db`)
  if (!res.ok) throw new Error(`smoke db ${res.status}`)
  return res.json()
}

async function login(username) {
  const res = await fetch(`${api}/api/auth/login/`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }),
  })
  const body = await res.json()
  const data = dataOf(body)
  if (!data?.access) throw new Error(`登录失败 ${username}: ${JSON.stringify(body)}`)
  return { token: data.access, user: data.user }
}

async function apiCall(token, method, path, payload) {
  const res = await fetch(`${api}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  })
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  return { status: res.status, body, data: dataOf(body) }
}

const sameAssistant = (actual, expected) => {
  if (!actual || typeof actual !== 'object' || Array.isArray(actual)) return false
  const a = Object.fromEntries(Object.entries(actual).filter(([, v]) => v != null))
  const e = Object.fromEntries(Object.entries(expected).filter(([, v]) => v != null))
  return JSON.stringify(Object.fromEntries(Object.entries(a).sort())) === JSON.stringify(Object.fromEntries(Object.entries(e).sort()))
}

async function injectAuth(context, auth) {
  await context.addInitScript(({ token, user }) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token, refreshToken: '', user },
      version: 0,
    }))
  }, auth)
}

function monthBefore(month) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 2, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

async function pickMonth(page, value) {
  const input = page.getByLabel('成本优化统计月份')
  await input.click()
  await input.fill(value)
  await input.press('Enter')
  await page.waitForTimeout(500)
}

async function readPairs(pane, selector) {
  return pane.locator(selector).evaluateAll((nodes) => Object.fromEntries(nodes.map((el) => {
    const label = el.querySelector('dt')?.innerText?.replace(/\s+/g, ' ').trim() ?? ''
    const value = el.querySelector('dd')?.innerText?.replace(/\s+/g, ' ').trim() ?? ''
    const note = el.querySelector('.dw-kpis__note')?.innerText?.trim() ?? ''
    return [label, { value, note }]
  })))
}

async function openSelect(page, label) {
  const item = page.locator('.ant-form-item').filter({ hasText: label }).first()
  await item.locator('.ant-select').click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').first().waitFor({ timeout: 5000 })
  const options = await page.locator('.ant-select-dropdown:visible .ant-select-item-option').allInnerTexts()
  return { item, options }
}

async function pickTier(page, label, optionText) {
  const item = page.locator('.ant-form-item').filter({ hasText: label }).first()
  await item.locator('.ant-select').click()
  const dropdown = page.locator('.ant-select-dropdown:visible')
  await dropdown.locator('.ant-select-item-option').first().waitFor({ timeout: 5000 })
  await dropdown.locator('.ant-select-item-option').filter({ hasText: optionText }).first().click()
  await dropdown.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => undefined)
}

const state = await db()
const ids = state.models
const configId = state.config.id
const llmProviderId = state.llm_provider_id
const currentMonth = state.current_month
const prevMonth = monthBefore(currentMonth)
const admin = await login('smoke_cost_admin')
const owner = await login('smoke_cost_owner')

// ============ 1. 报告 API 契约 ============
const anonReport = await apiCall(null, 'GET', '/analytics/cost-optimization/report/')
record('report-anonymous-401', anonReport.status === 401, `status=${anonReport.status}`)

const ownerReport = await apiCall(owner.token, 'GET', '/analytics/cost-optimization/report/')
record('report-non-admin-403', ownerReport.status === 403,
  `status=${ownerReport.status} ${JSON.stringify(ownerReport.body).slice(0, 160)}`)

const cur = await apiCall(admin.token, 'GET', '/analytics/cost-optimization/report/')
const d = cur.data ?? {}
const expectedModels = [
  { model: 'smoke-cost-tool-a', call_count: 2, total_cost: 0.5 },
  { model: 'smoke-cost-tool-b', call_count: 1, total_cost: 0.15 },
  { model: 'smoke-cost-summary', call_count: 1, total_cost: 0.05 },
]
record('report-current-month-values',
  cur.status === 200 && d.month === currentMonth && d.total_calls === 4 && d.total_cost === 0.7 &&
    d.avg_cost_per_call === 0.175 && d.cache?.entries === 4 && d.cache?.hit_count === 10 &&
    d.cache?.hit_rate === 0.7143 &&
    d.batch?.batch_count === 2 && d.batch?.shot_count === 8 &&
    d.batch?.estimated_saved_calls === 6 && d.batch?.estimated_saved_cost === 1.05,
  JSON.stringify(d).slice(0, 400))
record('report-models-desc',
  Array.isArray(d.models) && d.models.length === 3 &&
    expectedModels.every((m, i) => d.models[i].model === m.model && d.models[i].call_count === m.call_count && d.models[i].total_cost === m.total_cost),
  JSON.stringify(d.models))

const hist = await apiCall(admin.token, 'GET', '/analytics/cost-optimization/report/?month=2020-02')
const h = hist.data ?? {}
record('report-month-filter-history',
  hist.status === 200 && h.month === '2020-02' && h.total_calls === 1 && h.total_cost === 0.2 &&
    h.avg_cost_per_call === 0.2 && h.cache?.hit_count === 5 && h.cache?.hit_rate === 0.8333 &&
    Array.isArray(h.models) && h.models.length === 1 && h.models[0].model === 'smoke-cost-legacy' && h.models[0].total_cost === 0.2 &&
    h.batch?.batch_count === 1 && h.batch?.shot_count === 3 && h.batch?.estimated_saved_calls === 2 && h.batch?.estimated_saved_cost === 0.4,
  JSON.stringify(h).slice(0, 400))
record('report-cache-entries-global-not-monthly',
  d.cache?.entries === 4 && h.cache?.entries === 4,
  `current=${d.cache?.entries} history=${h.cache?.entries}`)

const empty = await apiCall(admin.token, 'GET', '/analytics/cost-optimization/report/?month=2020-01')
const e = empty.data ?? {}
record('report-empty-month-zeros',
  empty.status === 200 && e.month === '2020-01' && e.total_calls === 0 && e.total_cost === 0 &&
    e.avg_cost_per_call === 0 && e.cache?.hit_count === 0 && e.cache?.hit_rate === 0 &&
    e.cache?.entries === 4 && Array.isArray(e.models) && e.models.length === 0 &&
    e.batch?.batch_count === 0 && e.batch?.shot_count === 0 && e.batch?.estimated_saved_calls === 0 && e.batch?.estimated_saved_cost === 0,
  JSON.stringify(e))

const invalid = await apiCall(admin.token, 'GET', '/analytics/cost-optimization/report/?month=not-a-month')
record('report-invalid-month-falls-back-current',
  invalid.status === 200 && invalid.data?.month === currentMonth && invalid.data?.total_calls === 4,
  JSON.stringify(invalid.data).slice(0, 160))

// ============ 2. 助手多级模型 API 语义（真实序列化器） ============
const cfg0 = await apiCall(owner.token, 'GET', `/agent-configs/${configId}/`)
record('config-seed-empty-assistant-models',
  cfg0.status === 200 && sameAssistant(cfg0.data?.assistant_models, {}),
  JSON.stringify(cfg0.data?.assistant_models))

const patchSmall = await apiCall(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: { small: ids.summary.id },
})
record('assistant-models-small-allows-no-tools',
  patchSmall.status === 200 && patchSmall.data?.assistant_models?.small === ids.summary.id,
  `status=${patchSmall.status} ${JSON.stringify(patchSmall.data?.assistant_models ?? patchSmall.body).slice(0, 160)}`)

const patchMediumNoTools = await apiCall(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: { medium: ids.summary.id },
})
record('assistant-models-medium-no-tools-400',
  patchMediumNoTools.status === 400 && /支持工具调用|Smoke Summary/.test(JSON.stringify(patchMediumNoTools.body)),
  `status=${patchMediumNoTools.status} ${JSON.stringify(patchMediumNoTools.body).slice(0, 200)}`)

const patchLargeImage = await apiCall(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: { large: ids.image.id },
})
record('assistant-models-non-llm-400',
  patchLargeImage.status === 400 && /须为 LLM|Smoke Image/.test(JSON.stringify(patchLargeImage.body)),
  `status=${patchLargeImage.status} ${JSON.stringify(patchLargeImage.body).slice(0, 200)}`)

const patchUnknown = await apiCall(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: { mid: ids.tool_a.id },
})
record('assistant-models-unknown-tier-400',
  patchUnknown.status === 400 && /未知档位/.test(JSON.stringify(patchUnknown.body)),
  `status=${patchUnknown.status} ${JSON.stringify(patchUnknown.body).slice(0, 200)}`)

const patchInactive = await apiCall(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: { small: ids.inactive_llm.id },
})
record('assistant-models-inactive-400',
  patchInactive.status === 400 && /停用|Smoke Inactive/.test(JSON.stringify(patchInactive.body)),
  `status=${patchInactive.status} ${JSON.stringify(patchInactive.body).slice(0, 200)}`)

const patchInactiveProvider = await apiCall(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: { small: ids.provider_off.id },
})
record('assistant-models-inactive-provider-400',
  patchInactiveProvider.status === 400 && /停用|Smoke Provider Off/.test(JSON.stringify(patchInactiveProvider.body)),
  `status=${patchInactiveProvider.status} ${JSON.stringify(patchInactiveProvider.body).slice(0, 200)}`)

const patchMerge = await apiCall(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: { medium: ids.tool_a.id },
})
const afterMerge = await apiCall(owner.token, 'GET', `/agent-configs/${configId}/`)
record('assistant-models-patch-merges-tiers',
  patchMerge.status === 200 && afterMerge.status === 200 &&
    sameAssistant(afterMerge.data?.assistant_models, { small: ids.summary.id, medium: ids.tool_a.id }),
  JSON.stringify(afterMerge.data?.assistant_models))

await apiCall(owner.token, 'PATCH', `/agent-configs/${configId}/`, { description: '改描述不应丢三档' })
const afterOther = await apiCall(owner.token, 'GET', `/agent-configs/${configId}/`)
record('assistant-models-other-field-patch-preserves-tiers',
  afterOther.status === 200 &&
    sameAssistant(afterOther.data?.assistant_models, { small: ids.summary.id, medium: ids.tool_a.id }),
  JSON.stringify(afterOther.data?.assistant_models))

const patchNull = await apiCall(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: { small: null, large: ids.tool_b.id },
})
const afterNull = await apiCall(owner.token, 'GET', `/agent-configs/${configId}/`)
record('assistant-models-null-removes-tier',
  patchNull.status === 200 && afterNull.status === 200 &&
    sameAssistant(afterNull.data?.assistant_models, { medium: ids.tool_a.id, large: ids.tool_b.id }),
  JSON.stringify(afterNull.data?.assistant_models))

const patchClearAll = await apiCall(owner.token, 'PATCH', `/agent-configs/${configId}/`, {
  assistant_models: {},
})
const afterClearAll = await apiCall(owner.token, 'GET', `/agent-configs/${configId}/`)
record('assistant-models-empty-object-clears-all',
  patchClearAll.status === 200 && afterClearAll.status === 200 &&
    sameAssistant(afterClearAll.data?.assistant_models, {}),
  JSON.stringify(afterClearAll.data?.assistant_models))

// ============ 3. 报告 UI（平台管理员） ============
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(adminCtx, admin)
  const adminPage = await adminCtx.newPage()
  const adminErrors = []
  adminPage.on('pageerror', (e) => adminErrors.push(e.stack || e.message))

  await adminPage.goto(`${base}/dashboard/cost`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByRole('heading', { name: '费用分析' }).waitFor({ timeout: 20_000 })
  await adminPage.getByRole('tab', { name: '费用总览' }).waitFor({ timeout: 10_000 })
  await adminPage.getByRole('tab', { name: '成本优化' }).click()
  const active = adminPage.locator('.ant-tabs-content-active')
  await active.getByText('月度总费用').waitFor({ timeout: 10_000 })
  await active.getByText('smoke-cost-tool-a').waitFor({ timeout: 15_000 })

  const kpis = await readPairs(active, '.dw-kpis > div')
  record('ui-report-kpis',
    kpis['月度总费用']?.value.includes('¥0.70') && kpis['月度总费用']?.note.includes(`${currentMonth} 统计`) &&
      kpis['调用次数']?.value.includes('4') && kpis['调用次数']?.value.includes('次') &&
      kpis['单次均价']?.value.includes('¥0.1750') &&
      kpis['缓存命中率']?.value.includes('71.4%'),
    JSON.stringify(kpis))

  const stats = await readPairs(active, '.ct-stats > div')
  record('ui-report-cache-card',
    stats['缓存条目']?.value === '4' && stats['当月命中']?.value === '10' && stats['命中率']?.value === '71.4%',
    JSON.stringify(stats))
  record('ui-report-batch-card',
    stats['批量提案']?.value === '2 批' && stats['覆盖镜头']?.value === '8 镜' &&
      stats['预计节省调用']?.value === '6 次' && stats['预计节省费用']?.value === '¥1.05',
    JSON.stringify(stats))

  const modelRows = await active.locator('.ant-table-tbody tr.ant-table-row').allInnerTexts()
  record('ui-report-model-table-desc',
    modelRows.length === 3 &&
      /smoke-cost-tool-a/.test(modelRows[0]) && /¥0\.50/.test(modelRows[0]) && /71\.4%/.test(modelRows[0]) &&
      /smoke-cost-tool-b/.test(modelRows[1]) && /¥0\.15/.test(modelRows[1]) && /21\.4%/.test(modelRows[1]) &&
      /smoke-cost-summary/.test(modelRows[2]) && /¥0\.05/.test(modelRows[2]) && /7\.1%/.test(modelRows[2]),
    JSON.stringify(modelRows))

  // 近 12 个月可选的空月（上月）：零计数 + 空态；缓存条目仍为全局 4（真实后端口径）
  await pickMonth(adminPage, prevMonth)
  await active.getByText('该月暂无成本数据').waitFor({ timeout: 10_000 })
  const emptyKpis = await readPairs(active, '.dw-kpis > div')
  const emptyStats = await readPairs(active, '.ct-stats > div')
  const emptyPaneText = await active.innerText()
  record('ui-report-empty-month-zero-state',
    emptyKpis['月度总费用']?.value.includes('¥0.00') && emptyKpis['调用次数']?.value.includes('0') &&
      emptyStats['缓存条目']?.value === '4' && emptyStats['当月命中']?.value === '0' &&
      emptyStats['批量提案']?.value === '0 批' &&
      emptyPaneText.includes('该月暂无模型调用记录') && emptyPaneText.includes(`${prevMonth} 统计`),
    JSON.stringify({ emptyKpis, emptyStats }))

  await pickMonth(adminPage, currentMonth)
  await active.getByText('smoke-cost-tool-a').waitFor({ timeout: 15_000 })
  record('ui-report-switch-back-current-month', (await adminPage.getByText('该月暂无成本数据').count()) === 0)

  await adminPage.getByRole('tab', { name: '费用总览' }).click()
  await adminPage.getByText('累计总费用').waitFor({ timeout: 10_000 })
  record('ui-overview-tab-still-renders', (await adminPage.getByLabel('时间范围').count()) > 0)
  record('ui-admin-no-page-errors', adminErrors.length === 0, adminErrors.slice(0, 2).join(' | '))
  await adminCtx.close()

  // ============ 4. 普通用户：报告 403 错误态 ============
  const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(ownerCtx, owner)
  const ownerPage = await ownerCtx.newPage()
  const ownerErrors = []
  ownerPage.on('pageerror', (e) => ownerErrors.push(e.stack || e.message))

  await ownerPage.goto(`${base}/dashboard/cost`, { waitUntil: 'domcontentloaded' })
  await ownerPage.getByRole('heading', { name: '费用分析' }).waitFor({ timeout: 20_000 })
  await ownerPage.getByRole('tab', { name: '成本优化' }).click()
  await ownerPage.getByText('成本优化报告加载失败').waitFor({ timeout: 15_000 })
  const ownerErrText = await ownerPage.locator('.ant-tabs-content-active').innerText()
  record('ui-non-admin-report-error-state',
    /仅平台管理员/.test(ownerErrText) && !ownerErrText.includes('该月暂无成本数据'),
    ownerErrText.slice(0, 200))

  // ============ 5. 配方编辑 UI：三档选择 / 保存 / 回读 / 清档 ============
  const providersResp = ownerPage.waitForResponse(
    (r) => r.url().includes('/api/ai-providers/') && r.request().method() === 'GET', { timeout: 15_000 },
  )
  await ownerPage.goto(`${base}/agent-configs/${configId}`, { waitUntil: 'domcontentloaded' })
  await providersResp
  await ownerPage.getByText('多级模型（成本优化）').waitFor({ timeout: 20_000 })

  const small = await openSelect(ownerPage, '轻量档 · small')
  record('ui-editor-small-includes-no-tools-llm',
    small.options.some((t) => /Smoke Summary/.test(t)) && small.options.some((t) => /Smoke Tool A/.test(t)) &&
      !small.options.some((t) => /Smoke Inactive/.test(t)) && !small.options.some((t) => /Smoke Provider Off/.test(t)),
    JSON.stringify(small.options))
  await ownerPage.keyboard.press('Escape')
  await ownerPage.locator('.ant-select-dropdown:visible').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => undefined)

  const medium = await openSelect(ownerPage, '标准档 · medium')
  record('ui-editor-medium-only-tool-llm',
    !medium.options.some((t) => /Smoke Summary/.test(t)) && medium.options.some((t) => /Smoke Tool A/.test(t)) &&
      !medium.options.some((t) => /Smoke Provider Off/.test(t)),
    JSON.stringify(medium.options))
  await ownerPage.keyboard.press('Escape')
  await ownerPage.locator('.ant-select-dropdown:visible').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => undefined)

  const large = await openSelect(ownerPage, '复杂档 · large')
  record('ui-editor-large-only-tool-llm',
    !large.options.some((t) => /Smoke Summary/.test(t)) && large.options.some((t) => /Smoke Tool B/.test(t)) &&
      !large.options.some((t) => /Smoke Provider Off/.test(t)),
    JSON.stringify(large.options))
  await ownerPage.keyboard.press('Escape')
  await ownerPage.locator('.ant-select-dropdown:visible').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => undefined)

  await pickTier(ownerPage, '轻量档 · small', 'Smoke Summary')
  await pickTier(ownerPage, '标准档 · medium', 'Smoke Tool A')
  await pickTier(ownerPage, '复杂档 · large', 'Smoke Tool B')
  const saveStatus = ownerPage.locator('.sp-save-bar [role="status"]')
  await saveStatus.filter({ hasText: '有未保存的修改' }).waitFor({ timeout: 5_000 })
  await ownerPage.locator('.sp-save-bar').getByRole('button', { name: /保\s*存/ }).click()
  await ownerPage.getByText('配方已保存').first().waitFor({ timeout: 15_000 })
  await saveStatus.filter({ hasText: '所有修改已保存' }).waitFor({ timeout: 15_000 })

  const afterUiSave = await apiCall(owner.token, 'GET', `/agent-configs/${configId}/`)
  record('ui-editor-save-persists-tiers',
    afterUiSave.status === 200 &&
      sameAssistant(afterUiSave.data?.assistant_models, {
        small: ids.summary.id, medium: ids.tool_a.id, large: ids.tool_b.id,
      }),
    JSON.stringify(afterUiSave.data?.assistant_models))

  await ownerPage.reload({ waitUntil: 'domcontentloaded' })
  await ownerPage.getByText('多级模型（成本优化）').waitFor({ timeout: 20_000 })
  await ownerPage.locator('.ant-form-item').filter({ hasText: '轻量档 · small' })
    .locator('.ant-select-content').filter({ hasText: 'Smoke Summary' }).waitFor({ timeout: 10_000 })
  const echoTexts = await ownerPage.locator('.ant-form-item')
    .filter({ hasText: /轻量档 · small|标准档 · medium|复杂档 · large/ })
    .locator('.ant-select-content').allInnerTexts()
  record('ui-editor-reload-echo',
    echoTexts.some((t) => /Smoke Summary/.test(t)) && echoTexts.some((t) => /Smoke Tool A/.test(t)) &&
      echoTexts.some((t) => /Smoke Tool B/.test(t)),
    JSON.stringify(echoTexts))

  await pickTier(ownerPage, '轻量档 · small', '不使用')
  await saveStatus.filter({ hasText: '有未保存的修改' }).waitFor({ timeout: 5_000 })
  await ownerPage.locator('.sp-save-bar').getByRole('button', { name: /保\s*存/ }).click()
  await ownerPage.getByText('配方已保存').first().waitFor({ timeout: 15_000 })
  await saveStatus.filter({ hasText: '所有修改已保存' }).waitFor({ timeout: 15_000 })
  const afterClear = await apiCall(owner.token, 'GET', `/agent-configs/${configId}/`)
  const clearedAm = afterClear.data?.assistant_models
  record('ui-editor-clear-tier-drops-key',
    afterClear.status === 200 && clearedAm && !('small' in clearedAm) &&
      sameAssistant(clearedAm, { medium: ids.tool_a.id, large: ids.tool_b.id }),
    JSON.stringify(clearedAm))

  // 停用供应商后 reload 既有配方：当前值（主 LLM / 助手模型 / 两档）仍须回显模型名（disabled 当前值项）
  const offProvider = await apiCall(admin.token, 'PATCH', `/ai-providers/${llmProviderId}/`, { is_active: false })
  await ownerPage.reload({ waitUntil: 'domcontentloaded' })
  await ownerPage.getByText('多级模型（成本优化）').waitFor({ timeout: 20_000 })
  const staleLocator = ownerPage.locator('.ant-form-item')
    .filter({ hasText: /LLM · 大语言模型|助手模型|标准档 · medium|复杂档 · large/ })
    .locator('.ant-select-content')
  await staleLocator.filter({ hasText: 'Smoke Tool B' }).waitFor({ timeout: 10_000 })
  const staleTexts = await staleLocator.allInnerTexts()
  record('ui-editor-stale-provider-selection-echo',
    offProvider.status === 200 && staleTexts.length === 4 &&
      staleTexts.filter((t) => /Smoke Tool A/.test(t)).length === 3 &&
      staleTexts.some((t) => /Smoke Tool B/.test(t)) &&
      staleTexts.every((t) => /供应商已停用/.test(t)),
    `${offProvider.status} ${JSON.stringify(staleTexts)}`)
  await apiCall(admin.token, 'PATCH', `/ai-providers/${llmProviderId}/`, { is_active: true })

  record('ui-owner-no-page-errors', ownerErrors.length === 0, ownerErrors.slice(0, 2).join(' | '))
  await ownerCtx.close()
} catch (err) {
  record('unexpected-exception', false, `${err?.stack ?? String(err)}`)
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
