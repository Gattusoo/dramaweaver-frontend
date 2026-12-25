/**
 * 供应商模型工作台冒烟（mock 模式，无需后端）：覆盖 change frontend-provider-model-management 的
 * 统一抽屉（ProviderModelDrawer，§9）与原有契约行为。
 *
 * 断言分组：
 * - adapters 响应形状（1.3 drift 修正）：{count, protocols:{LLM,IMAGE,TTS,VIDEO,CUSTOM}}
 * - 导入契约：空 models 400 selection_required；legacy model_names → warnings legacy_default_type（6.2）
 * - 工作台：统计卡/搜索/类型筛选、已启用/已停用/可添加分组、unknown 先选类型、低置信、截断提示
 * - 逐行添加 + 全部添加（显式 api_protocol；全部添加跳过未选类型 unknown）
 * - 冲突：existing vs requested 差异 + 删除旧模型后回到可添加
 * - 批量启停幂等、行内开关、删除引用保护 references、参数 chip + tooltip
 * - provider test：模型下拉、回显、no_model_for_provider_type 单入口、requires_confirm 重试
 * - 协议表单：五类家族分组、能力预校验、alias 归一保存、protocol_config 仅 openai_compat
 * - custom 属主：模型管理/测试置灰 + tooltip
 *
 * 用法：node tests/provider_management_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行（npm run smoke 会自动起停）。
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5199'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function spa(page, path) {
  await page.evaluate((p) => {
    history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await page.waitForTimeout(600)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })

/** 站内 admin 会话（mock 内存库随整页刷新重置，本套件只做一次初始导航） */
async function openAdminPage() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addInitScript(() => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: {
        token: 'mock-access', refreshToken: 'mock-refresh',
        user: { id: 1, username: 'admin', email: 'admin@example.com', is_platform_admin: true },
      },
      version: 0,
    }))
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)))
  await page.goto(`${base}/admin?tab=ai-providers`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '平台供应商' }).waitFor({ timeout: 10_000 })
  await page.waitForTimeout(1500)
  return { context, page }
}

const { context, page } = await openAdminPage()
const visibleDrawer = () => page.locator('.ant-drawer-section.sp-prov-models:visible').last()
const cardOf = (name) => page.locator('article.sp-prov').filter({ hasText: name }).first()
const typeTab = async (t) => {
  await page.locator('.sp-prov-type').filter({ hasText: t }).first().click()
  await page.waitForTimeout(500)
}
const openDrawer = async (card) => {
  await card.getByRole('button', { name: '模型管理' }).click()
  await page.waitForTimeout(1100)
  return visibleDrawer()
}
const closeDrawer = async () => {
  const d = visibleDrawer()
  if (await d.count()) await d.locator('.ant-drawer-close').click()
  await page.waitForTimeout(500)
}
const statCount = async (drawer, label) => {
  const stat = drawer.locator('.sp-prov-models__stat').filter({ hasText: label }).first()
  return Number((await stat.locator('.sp-prov-models__stat-n').innerText()).trim())
}
const availableNames = (drawer) => drawer.locator('[data-available-name]').evaluateAll(
  (els) => els.map((e) => e.getAttribute('data-available-name')),
)
const setRowSelected = async (row, selected) => {
  const input = row.locator('input.ant-checkbox-input')
  if ((await input.isChecked().catch(() => false)) !== selected) await row.locator('.ant-checkbox').click()
}

try {
  // ---------- 1.3 adapters 形状（五类协议家族 + 按能力兼容视图） ----------
  const adaptersShape = await page.evaluate(async () => {
    const { gatewayApi } = await import('/src/api/resources.ts')
    const r = await gatewayApi.adapters()
    const compat = (r.families ?? []).find((f) => f.family === 'openai_compat')
    return {
      count: r.count,
      families: (r.families ?? []).map((f) => f.family),
      llm: (r.protocols?.LLM ?? []).map((x) => x.protocol),
      compatTypes: compat?.types ?? [],
    }
  })
  record('adapters-shape-five-families', adaptersShape.count === 5
    && adaptersShape.families.join(',') === 'openai_compat,openai_responses,anthropic_messages,gemini_generate,custom'
    && adaptersShape.llm.includes('openai_compat')
    && ['LLM', 'IMAGE', 'TTS', 'VIDEO'].every((t) => adaptersShape.compatTypes.includes(t)),
  JSON.stringify(adaptersShape))

  // ---------- 6.2 导入契约：空选择 400 / legacy 警告 / existing_models 形状 ----------
  const contract = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const emptyDetail = await http.post('/ai-gateway/providers/1/models/import/', { models: [] })
      .then(() => '').catch((e) => e?.response?.data?.detail ?? String(e))
    const legacy = await http.post('/ai-gateway/providers/1/models/import/', { model_names: ['deepseek-r1'] })
    const mismatchDetail = await http.post('/ai-gateway/providers/1/models/import/', {
      models: [{ model_name: 'deepseek-v3', model_type: 'LLM', api_protocol: 'bfl_async' }],
    }).then(() => '').catch((e) => e?.response?.data?.detail ?? String(e))
    const info = await http.get('/ai-gateway/providers/1/models/')
    // D-034 发现来源按协议家族判定：openai_compat 家族任意 provider_type 实时拉取；
    // custom 家族实现（种子 5：sd_comfyui → comfyui_workflow）无标准目录端点 → static。
    const imageProbe = await (async () => {
      const created = await http.post('/ai-providers/', {
        name: '发现来源探针', provider_type: 'IMAGE', base_url: 'https://api.probe.example.com/v1',
        api_protocol: 'openai_compat', is_active: true, priority: 9,
      })
      try {
        return (await http.get(`/ai-gateway/providers/${created.id}/models/`)).source
      } finally {
        await http.delete(`/ai-providers/${created.id}/`)
      }
    })()
    const customStaticSource = (await http.get('/ai-gateway/providers/5/models/')).source
    return {
      emptyDetail,
      legacyImported: legacy.imported,
      legacyWarnings: legacy.warnings,
      mismatchDetail,
      suggestedKeys: (info.models ?? []).every((m) => ['suggested_model_type', 'suggested_protocol', 'model_type_source', 'confidence'].every((k) => k in m)),
      existingShape: (info.existing_models ?? []).every((m) => ['model_name', 'model_type', 'api_protocol', 'is_active'].every((k) => k in m)),
      unknown: (info.models ?? []).find((m) => m.model_name === 'ds-experimental-9'),
      imageProbeSource: imageProbe,
      customStaticSource,
    }
  })
  record('import-empty-selection-required', String(contract.emptyDetail).startsWith('selection_required'), String(contract.emptyDetail))
  record('import-legacy-warning', contract.legacyImported.includes('deepseek-r1') && contract.legacyWarnings.includes('legacy_default_type'), JSON.stringify(contract.legacyWarnings))
  record('import-protocol-family-mismatch-400', String(contract.mismatchDetail).startsWith('protocol_capability_mismatch'), String(contract.mismatchDetail))
  record('discover-contract-shape', contract.suggestedKeys && contract.existingShape, JSON.stringify({ suggested: contract.suggestedKeys, existing: contract.existingShape }))
  record('discover-unknown-model-null-type', contract.unknown?.model_type === null && contract.unknown?.model_type_source === 'unknown', JSON.stringify(contract.unknown))
  record('discover-source-openai-compat-image-live', contract.imageProbeSource === 'live', String(contract.imageProbeSource))
  record('discover-source-custom-family-static', contract.customStaticSource === 'static', String(contract.customStaticSource))

  // 注意：上面的 legacy 导入已把 deepseek-r1 以 LLM/openai_compat 导入；下面先删除，保持「未导入」起点
  await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const info = await http.get('/ai-gateway/providers/1/models/')
    const r1 = (info.existing_models ?? []).find((m) => m.model_name === 'deepseek-r1')
    if (r1) {
      const list = await http.get('/ai-providers/')
      const items = Array.isArray(list) ? list : (list?.results ?? [])
      const p = items.find((x) => x.id === 1)
      const model = (p?.models ?? []).find((m) => m.model_name === 'deepseek-r1')
      if (model) await http.post('/ai-models/bulk/', { ids: [model.id], action: 'delete' })
    }
  })

  // ---------- 9.1 工作台渲染：身份/统计/分组 ----------
  await typeTab('LLM')
  let drawer = await openDrawer(cardOf('DeepSeek'))
  let text = await drawer.innerText()
  record('drawer-identity-and-source', text.includes('DeepSeek') && text.includes('实时拉取') && text.includes('openai_compat'),
    text.slice(0, 100).replace(/\n/g, ' '))
  record('drawer-stats-initial', await statCount(drawer, '已启用') === 1
    && await statCount(drawer, '已停用') === 0
    && await statCount(drawer, '可添加') === 6
    && await statCount(drawer, '冲突') === 0,
    `${await statCount(drawer, '已启用')}/${await statCount(drawer, '已停用')}/${await statCount(drawer, '可添加')}/${await statCount(drawer, '冲突')}`)
  record('drawer-sections-active-available',
    (await drawer.locator('[data-section="active"] [data-model-name="deepseek-v3"]').count()) === 1
      && (await drawer.locator('[data-section="available"] [data-available-name]').count()) === 6)
  record('drawer-existing-protocol-inherit', text.includes('继承 provider'))
  record('drawer-low-confidence-tagged', text.includes('低置信'))
  record('drawer-unknown-tagged', text.includes('待确认'))

  // unknown 行：未选类型时添加禁用
  const unknownRow = drawer.locator('[data-available-name="ds-experimental-9"]')
  const unknownAdd = unknownRow.getByRole('button', { name: /添\s*加/ })
  record('drawer-unknown-type-disabled-until-selected', await unknownAdd.isDisabled())

  // 搜索：键入 qwen 后只剩两条可添加，已启用行被过滤
  await drawer.locator('.sp-prov-models__search input').fill('qwen')
  await page.waitForTimeout(400)
  record('drawer-search-filter',
    (await availableNames(drawer)).join(',') === 'qwen-max,qwen-plus'
      && (await drawer.locator('[data-model-name="deepseek-v3"]').count()) === 0,
    (await availableNames(drawer)).join(','))
  await drawer.locator('.sp-prov-models__search input').fill('')
  await page.waitForTimeout(400)

  // 类型筛选：图像 → 无可添加；恢复全部
  await drawer.locator('.ant-segmented-item').filter({ hasText: '图像' }).first().click()
  await page.waitForTimeout(400)
  const imageFilteredEmpty = (await availableNames(drawer)).length === 0
    && (await drawer.locator('[data-section="available"] .sp-prov-models__empty').count()) === 1
  await drawer.locator('.ant-segmented-item').filter({ hasText: '全部' }).first().click()
  await page.waitForTimeout(400)
  record('drawer-type-filter', imageFilteredEmpty)

  // 统计卡当筛选器：点击「可添加」只显示可添加分组
  await drawer.locator('.sp-prov-models__stat').filter({ hasText: '可添加' }).first().click()
  await page.waitForTimeout(300)
  const statFiltered = (await drawer.locator('[data-section="active"]').count()) === 0
    && (await drawer.locator('[data-section="available"]').count()) === 1
  await drawer.locator('.sp-prov-models__stat').filter({ hasText: '可添加' }).first().click()
  await page.waitForTimeout(300)
  record('drawer-stat-card-filter', statFiltered && (await drawer.locator('[data-section="active"]').count()) === 1)

  // 视觉证据：桌面 1440×900 + 移动 390×844（tasks 9.6/9.8；统一在工作台 smoke 内截取）
  const shotDir = 'test-results/visual-provider-workbench'
  mkdirSync(shotDir, { recursive: true })
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined))
  await page.screenshot({ path: `${shotDir}/desktop__drawer.png` })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(700)
  await page.screenshot({ path: `${shotDir}/mobile__drawer.png` })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(500)
  writeFileSync(`${shotDir}/manifest.json`, JSON.stringify({
    change: 'frontend-provider-model-management',
    capturedAt: new Date().toISOString(),
    shots: [
      { name: 'desktop__drawer', viewport: '1440x900', path: 'desktop__drawer.png' },
      { name: 'mobile__drawer', viewport: '390x844', path: 'mobile__drawer.png' },
    ],
  }, null, 2) + '\n')
  record('drawer-visual-shots', true, `${shotDir}/manifest.json`)

  // 刷新 = 重拉供应商列表 + discovery；只刷新服务端数据，不提交本地未保存编辑
  await drawer.getByRole('button', { name: /刷\s*新/ }).click()
  await page.waitForTimeout(900)
  const refreshMsg = await page.locator('.ant-message').innerText().catch(() => '')
  record('drawer-refresh-reloads-both', refreshMsg.includes('已重新拉取供应商与模型列表')
    && await statCount(drawer, '已启用') === 1 && await statCount(drawer, '可添加') === 6, refreshMsg.replace(/\n/g, ' '))

  // ---------- 9.2 逐行添加：payload 必带 api_protocol ----------
  await page.evaluate(async () => {
    const { gatewayApi } = await import('/src/api/resources.ts')
    window.__providerImportPayloads = []
    const original = gatewayApi.importProviderModels.bind(gatewayApi)
    gatewayApi.importProviderModels = async (...args) => {
      window.__providerImportPayloads.push({ models: args[1] })
      return original(...args)
    }
  })
  await drawer.locator('[data-available-name="gpt-4o-mini"]').getByRole('button', { name: /添\s*加/ }).click()
  await page.waitForTimeout(1500)
  const firstPayload = (await page.evaluate(() => window.__providerImportPayloads))[0]
  record('drawer-add-one-payload-protocol',
    firstPayload?.models?.length === 1
      && firstPayload.models[0].model_name === 'gpt-4o-mini'
      && firstPayload.models[0].model_type === 'LLM'
      && firstPayload.models[0].api_protocol === 'openai_compat',
    JSON.stringify(firstPayload))
  drawer = visibleDrawer()
  text = await drawer.innerText()
  record('drawer-add-one-refreshes',
    (await drawer.locator('[data-section="active"] [data-model-name="gpt-4o-mini"]').count()) === 1
      && (await drawer.locator('[data-available-name="gpt-4o-mini"]').count()) === 0
      && text.includes('已导入') && text.includes('gpt-4o-mini'),
    text.slice(0, 120).replace(/\n/g, ' '))

  // ---------- 9.2 全部添加：跳过未选类型 unknown ----------
  const allBtn = drawer.getByRole('button', { name: /全部添加/ })
  record('drawer-add-all-count-excludes-unknown', /全部添加（4）/.test(await allBtn.innerText()), await allBtn.innerText())
  await allBtn.click()
  await page.waitForTimeout(1500)
  const allPayload = (await page.evaluate(() => window.__providerImportPayloads))[1]
  const allNames = (allPayload?.models ?? []).map((m) => m.model_name).sort()
  record('drawer-add-all-skips-unknown',
    allNames.join(',') === 'deepseek-r1,gpt-4o,qwen-max,qwen-plus'
      && allPayload.models.every((m) => typeof m.api_protocol === 'string' && m.api_protocol.length > 0),
    JSON.stringify(allPayload))
  drawer = visibleDrawer()
  record('drawer-add-all-refresh-available',
    (await availableNames(drawer)).join(',') === 'ds-experimental-9'
      && await statCount(drawer, '可添加') === 1
      && await statCount(drawer, '已启用') === 6,
    `${(await availableNames(drawer)).join(',')} / ${await statCount(drawer, '可添加')} / ${await statCount(drawer, '已启用')}`)

  // unknown 选类型后可添加
  await unknownRow.locator('.ant-select').click()
  await page.waitForTimeout(400)
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '文本' }).first().click()
  await page.waitForTimeout(400)
  record('drawer-unknown-type-enabled-after-select', await unknownRow.getByRole('button', { name: /添\s*加/ }).isEnabled())
  await unknownRow.getByRole('button', { name: /添\s*加/ }).click()
  await page.waitForTimeout(1500)
  drawer = visibleDrawer()
  record('drawer-unknown-add-succeeds',
    (await drawer.locator('[data-section="active"] [data-model-name="ds-experimental-9"]').count()) === 1
      && (await availableNames(drawer)).length === 0)
  record('drawer-result-five-sections',
    (await drawer.innerText()).includes('已导入') && (await drawer.innerText()).includes('跳过')
      && (await drawer.innerText()).includes('失败') && (await drawer.innerText()).includes('冲突')
      && (await drawer.innerText()).includes('警告'))

  // ---------- 9.3 批量启停幂等 + 行内开关 ----------
  await setRowSelected(drawer.locator('[data-model-name="deepseek-v3"]'), true)
  await setRowSelected(drawer.locator('[data-model-name="gpt-4o-mini"]'), true)
  await page.waitForTimeout(200)
  await drawer.getByRole('button', { name: /^停\s*用$/ }).click()
  await page.waitForTimeout(1200)
  drawer = visibleDrawer()
  record('drawer-bulk-disable',
    (await drawer.locator('[data-section="inactive"] [data-model-name="deepseek-v3"]').count()) === 1
      && await statCount(drawer, '已停用') === 2,
    `inactive=${await statCount(drawer, '已停用')}`)
  await drawer.getByRole('button', { name: /^启\s*用$/ }).click()
  await page.waitForTimeout(1200)
  drawer = visibleDrawer()
  record('drawer-bulk-enable-idempotent',
    (await drawer.locator('[data-section="active"] [data-model-name="deepseek-v3"]').count()) === 1
      && await statCount(drawer, '已停用') === 0)

  // 行内 Switch：停用再启用 gpt-4o
  await drawer.locator('[data-model-name="gpt-4o"] .ant-switch').click()
  await page.waitForTimeout(1200)
  drawer = visibleDrawer()
  const switchedOff = (await drawer.locator('[data-section="inactive"] [data-model-name="gpt-4o"]').count()) === 1
  await drawer.locator('[data-section="inactive"] [data-model-name="gpt-4o"] .ant-switch').click()
  await page.waitForTimeout(1200)
  drawer = visibleDrawer()
  record('drawer-row-switch-toggle',
    switchedOff && (await drawer.locator('[data-section="active"] [data-model-name="gpt-4o"]').count()) === 1)

  // ---------- 9.3 删除引用保护 ----------
  await setRowSelected(drawer.locator('[data-model-name="deepseek-v3"]'), true)
  await setRowSelected(drawer.locator('[data-model-name="gpt-4o-mini"]'), true)
  await page.waitForTimeout(200)
  await drawer.getByRole('button', { name: /^删\s*除$/ }).click()
  await page.waitForTimeout(400)
  await page.locator('.ant-popover:visible').getByRole('button', { name: /^删\s*除$/ }).click()
  await page.waitForTimeout(1500)
  drawer = visibleDrawer()
  const afterDelete = await drawer.innerText()
  record('drawer-delete-references',
    afterDelete.includes('霸总短剧生产配方 v1 → llm_model') && afterDelete.includes('llm_failover'),
    (afterDelete.match(/删除被引用[\s\S]{0,160}/) ?? [''])[0].replace(/\n/g, ' '))
  record('drawer-delete-unreferenced-removed',
    (await drawer.locator('[data-model-name="gpt-4o-mini"]').count()) === 0
      && (await drawer.locator('[data-model-name="deepseek-v3"]').count()) === 1)
  await closeDrawer()

  // ---------- 9.4 冲突：过期快照导入 → 差异 → 删除旧模型回到可添加 ----------
  drawer = await openDrawer(cardOf('OpenAI'))
  record('drawer-truncated-notice', (await drawer.innerText()).includes('列表被截断'))
  await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    return http.post('/ai-gateway/providers/2/models/import/', {
      models: [{ model_name: 'deepseek-r1', model_type: 'IMAGE', api_protocol: 'openai_images' }],
    })
  })
  await drawer.locator('[data-available-name="deepseek-r1"]').getByRole('button', { name: /添\s*加/ }).click()
  await page.waitForTimeout(1500)
  drawer = visibleDrawer()
  const conflictRow = drawer.locator('[data-conflict="deepseek-r1"]')
  const conflictText = await conflictRow.innerText()
  record('drawer-conflict-diff',
    (await conflictRow.count()) === 1
      && conflictText.includes('已存在') && conflictText.includes('图像') && conflictText.includes('openai_compat')
      && conflictText.includes('文本') && conflictText.includes('openai_compat')
      && await statCount(drawer, '冲突') === 1,
    conflictText.replace(/\n/g, ' ').slice(0, 200))
  await conflictRow.getByRole('button', { name: '删除旧模型' }).click()
  await page.waitForTimeout(400)
  await page.locator('.ant-popover:visible').getByRole('button', { name: /^删\s*除$/ }).click()
  await page.waitForTimeout(1800)
  drawer = visibleDrawer()
  record('drawer-conflict-delete-old',
    (await drawer.locator('[data-conflict="deepseek-r1"]').count()) === 0
      && (await drawer.locator('[data-available-name="deepseek-r1"]').count()) === 1
      && await statCount(drawer, '冲突') === 0,
    `available=${(await availableNames(drawer)).join(',')}`)
  await closeDrawer()

  // ---------- 9.3 参数 chip + tooltip（TTS） ----------
  await typeTab('TTS')
  drawer = await openDrawer(cardOf('CosyVoice'))
  const paramsChip = drawer.locator('.sp-prov-models__params').first()
  const paramsText = await paramsChip.innerText()
  record('drawer-parameters-chip', /voice_id/.test(paramsText) && /response_format/.test(paramsText) && /speed/.test(paramsText), paramsText)
  await paramsChip.hover()
  await paramsChip.dispatchEvent('mouseover')
  await page.waitForTimeout(800)
  const tip = (await page.locator('.ant-tooltip').allInnerTexts()).join(' || ')
  record('drawer-parameters-tooltip',
    tip.includes('voice_id: string') && tip.includes('response_format: enum') && tip.includes('default mp3'),
    tip.replace(/\n/g, ' | '))
  await closeDrawer()
  await typeTab('LLM')

  // ---------- 4.1/4.2 provider test：模型下拉 + 回显 + 单入口引导 ----------
  const dsCard = cardOf('DeepSeek')
  await dsCard.locator('.sp-prov__test-combo .ant-select').click()
  await page.waitForTimeout(400)
  const testOptions = await page.locator('.ant-select-dropdown:visible .ant-select-item-option').allInnerTexts()
  record('test-model-selector-options', testOptions.includes('DeepSeek-V3') && testOptions.includes('DeepSeek-R1'), testOptions.join(' | '))
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'DeepSeek-R1' }).first().click()
  await page.waitForTimeout(300)
  await dsCard.getByRole('button', { name: /测试连接/ }).click()
  await page.waitForTimeout(900)
  let confirmTitle = await page.locator('.ant-modal:visible .ant-modal-confirm-title').last().innerText()
  let confirmBody = await page.locator('.ant-modal:visible .ant-modal-confirm-content').last().innerText()
  record('test-result-echo-render', confirmTitle.includes('DeepSeek 连接成功')
    && confirmBody.includes('deepseek-r1') && confirmBody.includes('openai_compat') && confirmBody.includes('LLM'),
    `${confirmTitle} / ${confirmBody}`)
  await page.locator('.ant-modal:visible .ant-modal-confirm-btns button').last().click()
  await page.waitForTimeout(500)

  // 选中的模型被删除后，ProviderCard 下拉必须回退「自动（默认）」，避免继续发送失效 model_id
  drawer = await openDrawer(dsCard)
  await setRowSelected(drawer.locator('[data-model-name="deepseek-r1"]'), true)
  await drawer.getByRole('button', { name: /^删\s*除$/ }).click()
  await page.waitForTimeout(400)
  await page.locator('.ant-popover:visible').getByRole('button', { name: /^删\s*除$/ }).click()
  await page.waitForTimeout(1500)
  await closeDrawer()
  await page.waitForTimeout(1000)
  const dsTestSelectText = await dsCard.locator('.sp-prov__test-combo .ant-select').evaluate((el) => el.textContent ?? '')
  record('test-model-select-resets-after-model-removed', dsTestSelectText.includes('自动（默认）'), dsTestSelectText.trim())

  // SiliconFlow 是自定义供应商：切到设置 hub 的 providers tab 验证
  await spa(page, '/settings?tab=providers')
  await page.getByRole('heading', { name: '自定义供应商' }).waitFor({ timeout: 10_000 })
  await typeTab('LLM')
  await cardOf('SiliconFlow').getByRole('button', { name: /测试连接/ }).click()
  await page.waitForTimeout(900)
  confirmTitle = await page.locator('.ant-modal:visible .ant-modal-confirm-title').last().innerText()
  const guideBtnTexts = await page.locator('.ant-modal:visible .ant-modal-confirm-content').last().getByRole('button').allInnerTexts()
  record('test-no-model-guide-single-entry',
    confirmTitle.includes('没有与默认类型匹配的启用模型')
      && guideBtnTexts.length === 1 && guideBtnTexts[0].replace(/\s/g, '') === '模型管理',
    `${confirmTitle} / ${guideBtnTexts.join('|')}`)
  await page.locator('.ant-modal:visible .ant-modal-confirm-content').last().getByRole('button', { name: /模型管理/ }).click()
  await page.waitForTimeout(1200)
  const guideDrawer = visibleDrawer()
  record('test-no-model-guide-opens-drawer',
    (await guideDrawer.count()) === 1 && (await guideDrawer.innerText()).includes('SiliconFlow'))
  await closeDrawer()

  // 回到管理 hub 平台供应商继续平台行测试
  await spa(page, '/admin?tab=ai-providers')
  await page.getByRole('heading', { name: '平台供应商' }).waitFor({ timeout: 10_000 })
  await page.waitForTimeout(600)

  // 4.3 requires_confirm：IMAGE 测试确认后带 confirm_cost 重发
  await typeTab('IMAGE')
  await cardOf('Flux').getByRole('button', { name: /测试连接/ }).click()
  await page.waitForTimeout(900)
  confirmTitle = await page.locator('.ant-modal:visible .ant-modal-confirm-title').last().innerText()
  record('test-requires-confirm-prompt', confirmTitle.includes('测试会产生真实调用费用'), confirmTitle)
  await page.getByRole('button', { name: /继续测试/ }).click()
  await page.waitForTimeout(1200)
  confirmTitle = await page.locator('.ant-modal:visible .ant-modal-confirm-title').last().innerText()
  confirmBody = await page.locator('.ant-modal:visible .ant-modal-confirm-content').last().innerText()
  record('test-requires-confirm-retry-with-confirm-cost', confirmTitle.includes('Flux 连接成功') && confirmBody.includes('flux.1-dev'), `${confirmTitle} / ${confirmBody}`)
  await page.locator('.ant-modal:visible .ant-modal-confirm-btns button').last().click()
  await page.waitForTimeout(500)

  // ---------- 5.1 协议分组选项 ----------
  await typeTab('LLM')
  await page.getByRole('button', { name: /新增供应商/ }).click()
  await page.waitForTimeout(800)
  let formModal = page.locator('.ant-modal:visible').last()
  await formModal.locator('#adapter_type').click()
  await page.waitForTimeout(500)
  const groupTexts = await page.locator('.ant-select-dropdown:visible .ant-select-item-group').allInnerTexts()
  const optionTexts = await page.locator('.ant-select-dropdown:visible .ant-select-item-option').allInnerTexts()
  record('form-protocol-grouped-options', groupTexts.includes('OpenAI 兼容')
    && optionTexts.some((t) => t.includes('openai_compat') && t.includes('OpenAI 兼容')),
    `${groupTexts.join('/')} :: ${optionTexts.slice(0, 4).join(' | ')}`)
  await formModal.locator('#adapter_type').fill('kling_async')
  await page.waitForTimeout(600)
  const customGroups = await page.locator('.ant-select-dropdown:visible .ant-select-item-group').allInnerTexts()
  const customOptions = await page.locator('.ant-select-dropdown:visible .ant-select-item-option').allInnerTexts()
  record('form-protocol-custom-family', customGroups.includes('自定义协议')
    && customOptions.some((t) => t.includes('kling_async')), `${customGroups.join('/')} :: ${customOptions.join(' | ')}`)

  // ---------- 5.4 协议能力预校验（LLM provider + IMAGE-only 协议） ----------
  // 用键盘选择而不是点虚拟列表 DOM：全量套件跑在浏览器高负载时，
  // rc-virtual-list 可能因列表收缩/滚动位置不在视口内而不渲染目标 option，导致点选超时。
  await formModal.locator('#adapter_type').fill('bfl_async')
  await page.waitForTimeout(500)
  await formModal.locator('#adapter_type').press('ArrowDown')
  await formModal.locator('#adapter_type').press('Enter')
  await page.waitForTimeout(400)
  const selectedProtocol = await formModal.locator('#adapter_type')
    .evaluate((el) => el.closest('.ant-select')?.innerText ?? '').catch(() => '')
  record('form-protocol-image-selected', selectedProtocol.includes('bfl_async'), selectedProtocol)
  await formModal.locator('#name').fill('冒烟供应商')
  await formModal.locator('#base_url').fill('https://api.example.com/v1')
  await formModal.locator('#api_key').fill('sk-test')
  await formModal.getByRole('button', { name: /保\s*存/ }).click()
  await page.waitForTimeout(700)
  const msgText = await page.locator('.ant-message').innerText().catch(() => '')
  const protocolValue = await formModal.locator('#adapter_type').inputValue().catch(() => '')
  record('form-protocol-family-mismatch-prevalidate', msgText.includes('仅支持 IMAGE 能力'),
    `msg=${msgText} / protocol=${protocolValue}`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)

  // ---------- 5.2 alias 迁移提示 + 保存只提交归一协议 ----------
  await typeTab('VIDEO')
  await cardOf('Kling').getByRole('button', { name: /配\s*置/ }).click()
  await page.waitForTimeout(800)
  formModal = page.locator('.ant-modal:visible').last()
  const aliasText = await formModal.innerText()
  record('form-alias-migration-hint', aliasText.includes('将归一为协议 kling_async'),
    (aliasText.match(/当前存储值[\s\S]{0,80}/) ?? [''])[0].replace(/\n/g, ' '))
  // 类级回归：协议值（非 legacy alias）也要命中特殊填写提示
  await formModal.locator('#adapter_type').fill('kling_async')
  await page.waitForTimeout(500)
  await formModal.locator('#adapter_type').press('ArrowDown')
  await formModal.locator('#adapter_type').press('Enter')
  await page.waitForTimeout(400)
  const protocolValueText = await formModal.innerText()
  record('form-field-extra-protocol-value', protocolValueText.includes('access_key:secret_key'),
    (protocolValueText.match(/填 access_key[\s\S]{0,50}/) ?? [''])[0].replace(/\n/g, ' '))
  // 类级回归：本地 alias 映射必须与后端 protocols.py PROTOCOL_ALIASES 一致（含 custom 系列历史别名）
  const aliasMap = await page.evaluate(async () => {
    const { normalizeProtocol } = await import('/src/pages/console/ai-providers/protocols.ts')
    const keys = ['openai', 'deepseek', 'gemini', 'siliconflow', 'kling', 'hailuo', 'flux', 'sd_comfyui', 'custom_openai', 'custom_openai_image', 'custom_openai_tts']
    return Object.fromEntries(keys.map((k) => [k, normalizeProtocol(k)]))
  })
  record('form-protocol-alias-map',
    aliasMap.openai === 'openai_compat' && aliasMap.deepseek === 'openai_compat' && aliasMap.siliconflow === 'openai_compat'
      && aliasMap.gemini === 'openai_compat'
      && aliasMap.kling === 'kling_async' && aliasMap.hailuo === 'hailuo_async' && aliasMap.flux === 'bfl_async'
      && aliasMap.sd_comfyui === 'comfyui_workflow'
      && aliasMap.custom_openai === 'openai_compat'
      && aliasMap.custom_openai_image === 'openai_compat' && aliasMap.custom_openai_tts === 'openai_compat',
    JSON.stringify(aliasMap))
  // 类级回归：历史脏数据（LLM provider 存了仅 IMAGE 的协议）导入时必须回退 openai_compat，
  // 不能把不匹配的 provider 默认协议原样提交（否则后端 protocol_capability_mismatch 400）。
  const dirtyFallback = await page.evaluate(async () => {
    const { importProtocolFor } = await import('/src/pages/console/ai-providers/protocols.ts')
    return importProtocolFor(
      { provider_type: 'LLM', api_protocol: 'bfl_async' },
      { model_name: 'dirty-model', suggested_model_type: 'LLM', suggested_protocol: null },
      'LLM',
    )
  })
  record('drawer-import-protocol-fallback-dirty-provider', dirtyFallback === 'openai_compat', dirtyFallback)
  await formModal.getByRole('button', { name: /保\s*存/ }).click()
  await page.waitForTimeout(1500)
  const saved = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/ai-providers/')
    const items = Array.isArray(l) ? l : (l?.results ?? [])
    const p = items.find((x) => x.id === 7)
    return { adapter_type: p?.adapter_type, api_protocol: p?.api_protocol, protocol_config: p?.protocol_config }
  })
  // 保存只提交归一后的 api_protocol：mock 的 legacy adapter_type 保持原值 'kling' 不被改写
  record('form-save-submits-normalized-protocol', saved.api_protocol === 'kling_async' && saved.adapter_type === 'kling', JSON.stringify(saved))
  // 重开编辑：显式 api_protocol 优先于 legacy adapter_type 展示（读侧 drift 兜底）
  await cardOf('Kling').getByRole('button', { name: /配\s*置/ }).click()
  await page.waitForTimeout(800)
  const reopenedModal = page.locator('.ant-modal:visible').last()
  const reopenedProtocol = await reopenedModal.locator('#adapter_type').evaluate(
    (el) => el.closest('.ant-select')?.textContent ?? '',
  )
  const reopenedText = await reopenedModal.innerText().catch(() => '')
  record('form-edit-prefers-explicit-api-protocol', reopenedProtocol.includes('kling_async'),
    `select=${JSON.stringify(reopenedProtocol.trim())} / modal=${reopenedText.slice(0, 100).replace(/\n/g, ' ')}`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)

  // ---------- 5.3 protocol_config 仅 openai_compat（SiliconFlow 在设置 hub 自定义供应商） ----------
  await spa(page, '/settings?tab=providers')
  await page.getByRole('heading', { name: '自定义供应商' }).waitFor({ timeout: 10_000 })
  await typeTab('LLM')
  await cardOf('SiliconFlow').getByRole('button', { name: /配\s*置/ }).click()
  await page.waitForTimeout(800)
  formModal = page.locator('.ant-modal:visible').last()
  const configBox = formModal.locator('#protocol_config')
  const configValue = (await configBox.count()) ? await configBox.inputValue() : ''
  record('form-protocol-config-openai-compat', (await configBox.count()) === 1 && configValue.includes('chat_path'), configValue.slice(0, 80))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  // 非 openai_compat 协议（Kling VIDEO）不显示路径覆盖编辑器（回到管理 hub 平台供应商）
  await spa(page, '/admin?tab=ai-providers')
  await page.getByRole('heading', { name: '平台供应商' }).waitFor({ timeout: 10_000 })
  await page.waitForTimeout(600)
  await typeTab('VIDEO')
  await cardOf('Kling').getByRole('button', { name: /配\s*置/ }).click()
  await page.waitForTimeout(800)
  record('form-protocol-config-hidden-other', (await page.locator('.ant-modal:visible').last().locator('#protocol_config').count()) === 0)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)

  // ---------- 9.5 custom 属主：模型管理/测试置灰 + tooltip ----------
  await context.close()
  const ownerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ownerContext.addInitScript(() => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: {
        token: 'mock-access', refreshToken: 'mock-refresh',
        user: { id: 1, username: 'owner', email: 'owner@example.com', is_platform_admin: false },
      },
      version: 0,
    }))
  })
  const ownerPage = await ownerContext.newPage()
  await ownerPage.goto(`${base}/ai-providers`, { waitUntil: 'networkidle' })
  await ownerPage.waitForURL(/\/settings\?tab=providers/, { timeout: 10_000 })
  await ownerPage.getByRole('heading', { name: '自定义供应商' }).waitFor({ timeout: 10_000 })
  await ownerPage.waitForTimeout(1500)
  const ownerCard = ownerPage.locator('article.sp-prov').filter({ hasText: 'SiliconFlow' }).first()
  const manageDisabled = await ownerCard.getByRole('button', { name: '模型管理' }).isDisabled()
  const testDisabled = await ownerCard.getByRole('button', { name: /测试连接/ }).isDisabled()
  record('drawer-entry-single-button', (await ownerCard.getByRole('button', { name: '获取模型' }).count()) === 0)
  record('mgmt-custom-owner-disabled', manageDisabled)
  record('test-custom-owner-disabled', testDisabled)
  await ownerCard.locator('.sp-prov__gate').filter({ hasText: '模型管理' }).hover()
  await ownerCard.locator('.sp-prov__gate').filter({ hasText: '模型管理' }).dispatchEvent('mouseover')
  await ownerPage.waitForTimeout(800)
  const ownerTip = (await ownerPage.locator('.ant-tooltip').allInnerTexts()).join(' || ')
  record('custom-owner-tooltip', ownerTip.includes('自助管理待后端开放'), ownerTip.replace(/\n/g, ' | '))
  await ownerContext.close()
} catch (err) {
  record('fatal', false, err?.stack?.slice(0, 600) ?? String(err))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
