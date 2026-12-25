/**
 * 成本优化前端消费冒烟（mock 模式，无需后端，change frontend-cost-optimization-consumption）。
 *
 * 覆盖：
 * 1. 费用分析页内页签：费用总览保持原样 + 成本优化页签（月度总量/缓存/批量节省/模型分布）；
 *    切页签时仅费用总览显示范围日期控件；月份切到空月显示零计数 + 空态，切回当月恢复数据。
 * 2. 权限：非平台管理员访问成本优化报告 403 → 页面错误态，不伪装成零数据。
 * 3. API：报告端点 month 参数 / 非法月份回退当月 / 模型降序 / 缓存与批量估算口径。
 * 4. AgentConfig 多级模型：small 可选无工具 LLM、medium/large 仅工具模型；UI 保存回显；
 *    清空档位不提交 null；mock PATCH null 删除该档、{} 清空全部、未知档位 400。
 *
 * 用法：node tests/cost_optimization_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行（或由 scripts/smoke_mock.mjs 启动）。
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5199'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const ADMIN = { id: 1, username: 'admin', email: 'a@b.c', is_platform_admin: true }
const USER = { id: 7, username: 'visitor7', email: 'v7@example.com', is_platform_admin: false }

async function injectAuth(context, user) {
  await context.addInitScript((u) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', refreshToken: 'mock-refresh', user: u },
      version: 0,
    }))
  }, user)
}

function monthOffset(offset = 0) {
  const d = new Date()
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1))
  return `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, '0')}`
}

async function pickMonth(page, value) {
  const input = page.getByLabel('成本优化统计月份')
  await input.click()
  await input.fill(value)
  await input.press('Enter')
  await page.waitForTimeout(500)
}

async function spa(page, path) {
  await page.evaluate((p) => {
    history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await page.waitForTimeout(400)
}

async function selectTier(page, label, optionText) {
  const item = page.locator('.ant-form-item').filter({ hasText: label }).first()
  await item.locator('.ant-select').click()
  const dropdown = page.locator('.ant-select-dropdown:visible')
  await dropdown.waitFor({ timeout: 5000 })
  if (optionText === '__first_tool__') {
    await dropdown.locator('.ant-select-item-option').nth(1).click()
  } else {
    await dropdown.locator('.ant-select-item-option').filter({ hasText: optionText }).first().click()
  }
  await dropdown.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => undefined)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(context, ADMIN)
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))

  // ================= 1. 费用分析：页内页签 + 成本优化报告 =================
  await page.goto(`${base}/dashboard/cost`, { waitUntil: 'domcontentloaded' })
  await page.waitForURL(/\/admin\?tab=dashboard&view=cost/, { timeout: 10_000 })
  await page.getByRole('link', { name: '费用分析' }).waitFor({ timeout: 15_000 })
  record('admin-dashboard-embedded-no-pageheader', (await page.getByRole('heading', { name: '费用分析' }).count()) === 0)
  await page.getByRole('tab', { name: '费用总览' }).waitFor({ timeout: 10_000 })
  await page.getByRole('tab', { name: '成本优化' }).waitFor({ timeout: 10_000 })
  record('cost-page-tabs', (await page.getByRole('tab', { name: '费用总览' }).count()) === 1 && (await page.getByRole('tab', { name: '成本优化' }).count()) === 1)
  record('overview-keeps-range-picker', (await page.getByLabel('时间范围').count()) > 0)

  await page.getByRole('tab', { name: '成本优化' }).click()
  await page.getByText('月度总费用').waitFor({ timeout: 10_000 })
  await page.locator('.ant-tabs-content-active').getByText('flux.1-dev').waitFor({ timeout: 10_000 })
  const optText = await page.locator('.ant-tabs-content-active').innerText()
  record('report-hides-range-picker', (await page.getByLabel('时间范围').count()) === 0)
  record('report-kpi-totals', optText.includes('¥47.50') && optText.includes('6') && optText.includes('¥7.9167') && optText.includes('83.3%'), optText.slice(0, 200))
  record('report-cache-card', optText.includes('缓存条目') && optText.includes('12') && optText.includes('当月命中') && optText.includes('30') && optText.includes('83.3%'))
  record('report-batch-card', optText.includes('批量提案') && optText.includes('2 批') && optText.includes('8 镜') && optText.includes('6 次') && optText.includes('¥47.50'))
  const modelRows = await page.locator('.ant-tabs-content-active .ant-table-tbody tr.ant-table-row').allInnerTexts()
  record('report-model-table-desc', modelRows.length === 2 && /flux\.1-dev/.test(modelRows[0]) && /deepseek-v3/.test(modelRows[1]), JSON.stringify(modelRows))

  // 切到上月（mock 空月）→ 零计数 + 空态；切回当月恢复
  const currentMonth = monthOffset(0)
  const previousMonth = monthOffset(-1)
  await pickMonth(page, previousMonth)
  await page.getByText('该月暂无成本数据').waitFor({ timeout: 10_000 })
  const emptyText = await page.locator('.ant-tabs-content-active').innerText()
  record('report-empty-month-zero-state',
    emptyText.includes('¥0.00') && emptyText.includes('该月暂无模型调用记录') && emptyText.includes(`${previousMonth} 统计`) &&
      emptyText.includes('缓存条目') && emptyText.includes('12'),
    emptyText.slice(0, 220))
  await pickMonth(page, currentMonth)
  await page.locator('.ant-tabs-content-active').getByText('flux.1-dev').waitFor({ timeout: 10_000 })
  record('report-switch-back-current-month', (await page.getByText('该月暂无成本数据').count()) === 0)

  // API 契约：不传 month = 当月；非法 month 回退当月；合法旧月零计数
  const reportApi = await page.evaluate(async () => {
    const { analyticsApi } = await import('/src/api/resources.ts')
    const current = await analyticsApi.costOptimizationReport()
    const empty = await analyticsApi.costOptimizationReport('2020-01')
    const invalid = await analyticsApi.costOptimizationReport('not-a-month')
    const shortMonth = await analyticsApi.costOptimizationReport('2020-2')
    const zeroYear = await analyticsApi.costOptimizationReport('0000-01')
    return { current, empty, invalid, shortMonth, zeroYear }
  })
  record('report-api-default-month',
    reportApi.current.month === currentMonth && reportApi.current.total_calls === 6 &&
      reportApi.current.models[0].model === 'flux.1-dev' && reportApi.current.models[0].total_cost === 32.5,
    JSON.stringify(reportApi.current))
  record('report-api-empty-month',
    reportApi.empty.month === '2020-01' && reportApi.empty.total_calls === 0 && reportApi.empty.total_cost === 0 &&
      reportApi.empty.models.length === 0 && reportApi.empty.cache.hit_rate === 0 &&
      reportApi.empty.cache.entries === 12,
    JSON.stringify(reportApi.empty))
  record('report-api-invalid-month-fallback', reportApi.invalid.month === currentMonth && reportApi.invalid.total_calls === 6, reportApi.invalid.month)
  // 与后端 analytics.py 切片解析同口径：2020-2 → 2020-02；0000-01 越界回退当月
  record('report-api-month-slice-parity',
    reportApi.shortMonth.month === '2020-02' && reportApi.shortMonth.total_calls === 0 &&
      reportApi.zeroYear.month === currentMonth && reportApi.zeroYear.total_calls === 6,
    `${reportApi.shortMonth.month}/${reportApi.zeroYear.month}`)

  // 月份默认值与可选边界必须走 UTC（后端 TIME_ZONE=UTC 分桶）：东八区 12-01 00:30 本地新月、UTC 仍是 11 月
  const utcMonthCheck = await page.evaluate(async () => {
    const { utcMonthKey, recentUtcMonthKeys } = await import('/src/utils/month.ts')
    const boundary = new Date('2026-12-01T00:30:00+08:00')
    return {
      boundary: utcMonthKey(boundary),
      before: utcMonthKey(new Date('2026-11-30T23:30:00+08:00')),
      months: recentUtcMonthKeys(12, boundary),
    }
  })
  record('utc-month-helper-boundary',
    utcMonthCheck.boundary === '2026-11' && utcMonthCheck.before === '2026-11' &&
      utcMonthCheck.months.length === 12 && utcMonthCheck.months[0] === '2026-11' &&
      utcMonthCheck.months[11] === '2025-12',
    JSON.stringify(utcMonthCheck))

  await page.getByRole('tab', { name: '费用总览' }).click()
  await page.getByText('累计总费用').waitFor({ timeout: 10_000 })
  record('overview-restored-range-picker', (await page.getByLabel('时间范围').count()) > 0)

  // ================= 2. 非平台管理员：成本优化报告 403 错误态 =================
  const userCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(userCtx, USER)
  const userPage = await userCtx.newPage()
  const userErrors = []
  userPage.on('pageerror', (e) => userErrors.push(e.message))
  await userPage.goto(`${base}/dashboard/cost`, { waitUntil: 'domcontentloaded' })
  await userPage.waitForURL(/\/admin\?tab=dashboard&view=cost/, { timeout: 10_000 })
  await userPage.getByText('仅平台管理员可访问').waitFor({ timeout: 15_000 })
  record('non-admin-admin-hub-403',
    (await userPage.getByText('仅平台管理员可访问').count()) > 0 &&
      (await userPage.getByText('成本优化报告加载失败').count()) === 0,
    userPage.url())
  const nonAdminStatus = await userPage.evaluate(async () => {
    const { analyticsApi } = await import('/src/api/resources.ts')
    try { await analyticsApi.costOptimizationReport() } catch (e) { return e.response?.status }
    return 0
  })
  record('non-admin-report-api-403', nonAdminStatus === 403, String(nonAdminStatus))
  record('non-admin-no-page-errors', userErrors.length === 0, userErrors.slice(0, 2).join(' | '))
  await userCtx.close()

  // ================= 3. AgentConfig 多级模型：API 语义 =================
  const apiChecks = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const { aiProviderApi } = await import('/src/api/resources.ts')
    const out = {}
    const cfg = await http.get('/agent-configs/2/')
    out.seed = cfg.assistant_models
    const patched = await http.patch('/agent-configs/2/', { assistant_models: { small: null } })
    out.afterNullSmall = patched.assistant_models
    const cleared = await http.patch('/agent-configs/2/', { assistant_models: {} })
    out.afterClear = cleared.assistant_models
    const noToolsSmall = await http.patch('/agent-configs/2/', { assistant_models: { small: 8 } })
    out.smallNoTools = noToolsSmall.assistant_models
    out.noToolsSmallOk = true
    let errors = {}
    try { await http.patch('/agent-configs/2/', { assistant_models: { medium: 8 } }) } catch (e) { errors.mediumNoTools = e.response?.status }
    try { await http.patch('/agent-configs/2/', { assistant_models: { mid: 1 } }) } catch (e) { errors.unknownTier = e.response?.status }
    try { await http.put('/agent-configs/2/', { name: cfg.name, assistant_models: { small: 5 } }) } catch (e) { errors.nonLlm = e.response?.status }
    out.errors = errors
    // 恢复种子三档，供后续运行时校验与 UI 场景使用
    const restored = await http.put('/agent-configs/2/', { assistant_models: { small: 8, medium: 2, large: 2 } })
    out.restored = restored.assistant_models

    // 模型删除引用保护：assistant_models 存的是数字 pk，删除被引用模型必须 blocked
    out.deleteReferenced = await http.post('/ai-models/bulk/', { action: 'delete', ids: [8] })

    // 运行时模型表校验：导入新 LLM 后可保存；禁用后拒绝；旧档位停用不影响 null 删档
    const imp = await http.post('/ai-gateway/providers/2/models/import/', {
      models: [{ model_name: 'smoke-cost-import-llm', model_type: 'LLM' }],
    })
    const providers = await aiProviderApi.list()
    const tempModel = providers.find((p) => p.id === 2)?.models?.find((m) => m.model_name === 'smoke-cost-import-llm')
    out.imported = { imported: imp.imported, id: tempModel?.id ?? null }
    if (tempModel) {
      const importPatch = await http.patch('/agent-configs/2/', { assistant_models: { small: tempModel.id } })
      out.importedPatch = importPatch.assistant_models
      await http.patch('/agent-configs/2/', { assistant_models: { medium: 1 } })
      // 同时停用 small 的临时模型与旧档位 medium=1，验证 PATCH 只校验 incoming（null 删 small 不应被旧档位阻塞）
      await http.post('/ai-models/bulk/', { action: 'disable', ids: [tempModel.id, 1] })
      try { await http.patch('/agent-configs/2/', { assistant_models: { small: tempModel.id } }); out.disabledRejected = 0 } catch (e) { out.disabledRejected = e.response?.status }
      const nullWhileOldDisabled = await http.patch('/agent-configs/2/', { assistant_models: { small: null } })
      out.nullWhileOldDisabled = nullWhileOldDisabled.assistant_models
      await http.post('/ai-models/bulk/', { action: 'enable', ids: [1] })
      const delTemp = await http.post('/ai-models/bulk/', { action: 'delete', ids: [tempModel.id] })
      out.tempDeleted = delTemp.deleted
    }

    // 停用供应商 2 后，其启用模型保存必须 400；恢复启用
    await http.patch('/ai-providers/2/', { is_active: false })
    try { await http.patch('/agent-configs/2/', { assistant_models: { small: 8 } }); out.providerOffRejected = 0 } catch (e) { out.providerOffRejected = e.response?.status }
    await http.patch('/ai-providers/2/', { is_active: true })

    // PUT 整体替换：省略档位丢弃；null 键原样保留（后端 JSONField 整体替换）
    const putReplaced = await http.put('/agent-configs/2/', { assistant_models: { small: 8 } })
    out.putReplaced = putReplaced.assistant_models
    const putNull = await http.put('/agent-configs/2/', { assistant_models: { small: null, medium: 2 } })
    out.putNull = putNull.assistant_models

    const restoredFinal = await http.put('/agent-configs/2/', { assistant_models: { small: 8, medium: 2, large: 2 } })
    out.restoredFinal = restoredFinal.assistant_models
    return out
  })
  record('agent-config-mock-seed-tiers', JSON.stringify(apiChecks.seed) === JSON.stringify({ small: 8, medium: 2, large: 2 }), JSON.stringify(apiChecks.seed))
  record('agent-config-patch-null-merges', JSON.stringify(apiChecks.afterNullSmall) === JSON.stringify({ medium: 2, large: 2 }), JSON.stringify(apiChecks.afterNullSmall))
  record('agent-config-patch-empty-clears-all', JSON.stringify(apiChecks.afterClear) === '{}', JSON.stringify(apiChecks.afterClear))
  record('agent-config-small-allows-no-tools', apiChecks.noToolsSmallOk && JSON.stringify(apiChecks.smallNoTools) === JSON.stringify({ small: 8 }), JSON.stringify(apiChecks.smallNoTools))
  record('agent-config-validation-400s',
    apiChecks.errors.mediumNoTools === 400 && apiChecks.errors.unknownTier === 400 && apiChecks.errors.nonLlm === 400,
    JSON.stringify(apiChecks.errors))
  record('agent-config-restore-tiers', JSON.stringify(apiChecks.restored) === JSON.stringify({ small: 8, medium: 2, large: 2 }), JSON.stringify(apiChecks.restored))
  record('agent-config-delete-referenced-model-blocked',
    !apiChecks.deleteReferenced.deleted.includes(8) &&
      apiChecks.deleteReferenced.blocked.some((b) => b.id === 8 && b.references?.some((r) => r.config_id === 2 && r.field === 'assistant_models.small')),
    JSON.stringify(apiChecks.deleteReferenced))
  record('mock-imported-model-validated-live',
    apiChecks.imported.imported.includes('smoke-cost-import-llm') && typeof apiChecks.imported.id === 'number' &&
      apiChecks.importedPatch?.small === apiChecks.imported.id && apiChecks.disabledRejected === 400 &&
      JSON.stringify(apiChecks.nullWhileOldDisabled) === JSON.stringify({ medium: 1, large: 2 }) &&
      apiChecks.tempDeleted?.includes(apiChecks.imported.id),
    JSON.stringify({ imported: apiChecks.imported, patch: apiChecks.importedPatch, disabled: apiChecks.disabledRejected, null: apiChecks.nullWhileOldDisabled, deleted: apiChecks.tempDeleted }))
  record('agent-config-provider-off-rejected', apiChecks.providerOffRejected === 400, String(apiChecks.providerOffRejected))
  record('agent-config-put-replace-and-null-parity',
    JSON.stringify(apiChecks.putReplaced) === JSON.stringify({ small: 8 }) &&
      JSON.stringify(apiChecks.putNull) === JSON.stringify({ small: null, medium: 2 }) &&
      JSON.stringify(apiChecks.restoredFinal) === JSON.stringify({ small: 8, medium: 2, large: 2 }),
    JSON.stringify({ replaced: apiChecks.putReplaced, putNull: apiChecks.putNull, final: apiChecks.restoredFinal }))

  // ================= 4. AgentConfig UI：三档选择 / 保存 / 回显 / 清档 =================
  await page.goto(`${base}/agent-configs/1`, { waitUntil: 'domcontentloaded' })
  await page.getByText('多级模型（成本优化）').waitFor({ timeout: 15_000 })
  record('editor-multitier-section', (await page.getByText('多级模型（成本优化）').count()) === 1)

  // small 候选包含无工具的 GPT-4.1-mini；medium 候选不包含
  const smallItem = page.locator('.ant-form-item').filter({ hasText: '轻量档 · small' }).first()
  await smallItem.locator('.ant-select').click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').first().waitFor({ timeout: 5000 })
  const smallOptions = await page.locator('.ant-select-dropdown:visible .ant-select-item-option').allInnerTexts()
  record('editor-small-lists-no-tools-llm',
    smallOptions.some((t) => /GPT-4.1-mini/.test(t)) && !smallOptions.some((t) => /Qwen-Max/.test(t)),
    JSON.stringify(smallOptions))
  await page.keyboard.press('Escape')
  await page.locator('.ant-select-dropdown:visible').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => undefined)

  const mediumItem = page.locator('.ant-form-item').filter({ hasText: '标准档 · medium' }).first()
  await mediumItem.locator('.ant-select').click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').first().waitFor({ timeout: 5000 })
  const mediumOptions = await page.locator('.ant-select-dropdown:visible .ant-select-item-option').allInnerTexts()
  record('editor-medium-only-tool-llm', mediumOptions.every((t) => !/GPT-4.1-mini/.test(t) && !/Qwen-Max/.test(t)) && mediumOptions.some((t) => /DeepSeek-V3/.test(t)), JSON.stringify(mediumOptions))
  await page.keyboard.press('Escape')
  await page.locator('.ant-select-dropdown:visible').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => undefined)

  await selectTier(page, '轻量档 · small', 'GPT-4.1-mini')
  await selectTier(page, '标准档 · medium', 'GPT-4o')
  await selectTier(page, '复杂档 · large', 'DeepSeek-V3')
  const saveStatus = page.locator('.sp-save-bar [role="status"]')
  await saveStatus.filter({ hasText: '有未保存的修改' }).waitFor({ timeout: 5_000 })
  await page.locator('.sp-save-bar').getByRole('button', { name: /保\s*存/ }).click()
  // mock 适配器是页内合成响应，没有真实网络事件；以保存完成后状态文本从「有未保存」回到「已保存」为准
  await saveStatus.filter({ hasText: '所有修改已保存' }).waitFor({ timeout: 10_000 })
  await page.getByText('配方已保存').first().waitFor({ timeout: 10_000 })
  const savedAfterUi = await page.evaluate(async () => {
    const { agentConfigApi } = await import('/src/api/resources.ts')
    return (await agentConfigApi.get(1)).assistant_models
  })
  record('editor-ui-save-tiers', JSON.stringify(savedAfterUi) === JSON.stringify({ small: 8, medium: 2, large: 1 }), JSON.stringify(savedAfterUi))

  // mock 状态在内存中：用 SPA 路由离开再进入验证回显（整页 reload 会重置 mock 种子）
  await spa(page, '/settings?tab=assistant&sub=agent-configs')
  await spa(page, '/agent-configs/1')
  await page.getByText('多级模型（成本优化）').waitFor({ timeout: 15_000 })
  // antd v6 Select 用 .ant-select-content 承载已选值（不是 v5 的 .ant-select-selection-item）
  await page.locator('.ant-form-item').filter({ hasText: '轻量档 · small' }).locator('.ant-select-content').filter({ hasText: 'GPT-4.1-mini' }).waitFor({ timeout: 10_000 })
  const echoTexts = await page.locator('.ant-form-item').filter({ hasText: /轻量档 · small|标准档 · medium|复杂档 · large/ }).locator('.ant-select-content').allInnerTexts()
  record('editor-ui-reload-echo', echoTexts.some((t) => /GPT-4.1-mini/.test(t)) && echoTexts.some((t) => /GPT-4o/.test(t)) && echoTexts.some((t) => /DeepSeek-V3/.test(t)), JSON.stringify(echoTexts))

  await selectTier(page, '轻量档 · small', '不使用')
  await saveStatus.filter({ hasText: '有未保存的修改' }).waitFor({ timeout: 5_000 })
  await page.locator('.sp-save-bar').getByRole('button', { name: /保\s*存/ }).click()
  await saveStatus.filter({ hasText: '所有修改已保存' }).waitFor({ timeout: 10_000 })
  await page.getByText('配方已保存').first().waitFor({ timeout: 10_000 })
  const clearedAfterUi = await page.evaluate(async () => {
    const { agentConfigApi } = await import('/src/api/resources.ts')
    return (await agentConfigApi.get(1)).assistant_models
  })
  record('editor-ui-clear-tier-drops-key', JSON.stringify(clearedAfterUi) === JSON.stringify({ medium: 2, large: 1 }), JSON.stringify(clearedAfterUi))

  // 停用供应商 2 后重开既有配方 /agent-configs/2：主 LLM 与三档当前值（均在停用供应商下）仍须回显模型名，
  // 不能因候选过滤后 value 不在 options 中而显示空白（disabled 当前值回显项）
  await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    await http.patch('/ai-providers/2/', { is_active: false })
  })
  await spa(page, '/agent-configs/2')
  await page.getByText('多级模型（成本优化）').waitFor({ timeout: 15_000 })
  const staleLocator = page.locator('.ant-form-item')
    .filter({ hasText: /LLM · 大语言模型|轻量档 · small|标准档 · medium|复杂档 · large/ })
    .locator('.ant-select-content')
  await staleLocator.filter({ hasText: 'GPT-4.1-mini' }).waitFor({ timeout: 10_000 })
  const staleTexts = await staleLocator.allInnerTexts()
  record('editor-ui-stale-provider-selection-echo',
    staleTexts.length === 4 &&
      staleTexts.filter((t) => /GPT-4o/.test(t)).length === 3 &&
      staleTexts.some((t) => /GPT-4\.1-mini/.test(t)) &&
      staleTexts.every((t) => /供应商已停用/.test(t)),
    JSON.stringify(staleTexts))
  await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    await http.patch('/ai-providers/2/', { is_active: true })
  })

  record('no-page-errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '))
  await context.close()
} catch (e) {
  record('unexpected-exception', false, `${e?.stack ?? String(e)}`)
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
