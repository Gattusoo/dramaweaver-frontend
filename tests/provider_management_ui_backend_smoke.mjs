/**
 * 供应商模型管理前端 + 真实后端浏览器冒烟（change frontend-provider-model-management）。
 *
 * 与 provider_management_backend_smoke.mjs（纯 API）互补：本套件走真实浏览器 + 非 mock Vite，
 * 验证前端实际发出的导入 payload 与真实后端校验/持久化一致（review finding：跨能力族模型）
 *
 * 1. 发现：live 目录同时含 LLM 与 IMAGE 建议类型（聚合供应商）
 * 2. 导入：UI 必须显式提交 api_protocol（五类协议，openai_compat 覆盖四类能力）；
 *    provider 默认协议不同族时，缺省会被判 protocol_capability_mismatch
 * 3. 逐行添加后刷新：刚导入行进入「已启用」分组、从「可添加」消失
 * 4. 权限：custom 属主的「模型管理/测试连接」置灰
 *
 * 用法：node tests/provider_management_ui_backend_smoke.mjs <frontend-url> <backend-url>
 * 前置：npm run smoke:backend -- --test provider_management_ui_backend_smoke.mjs
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5187'
const PASSWORD = 'Local-ProviderMgmt-2026!'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

async function setSession(page, username) {
  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  const auth = await page.evaluate(async ({ u, p }) => {
    const res = await fetch('/api/auth/login/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: u, password: p }),
    })
    const body = await res.json()
    return body?.data ?? body
  }, { u: username, p: PASSWORD })
  if (!auth?.access) throw new Error(`登录失败：${username}`)
  await page.evaluate(([token, user]) => localStorage.setItem('shortplay-auth', JSON.stringify({
    state: { token, user }, version: 0,
  })), [auth.access, auth.user ?? { id: 1, username, is_platform_admin: username === 'smoke_admin' }])
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  // ---------- admin：发现 + 导入跨能力族模型 ----------
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await adminContext.newPage()
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)))
  await setSession(page, 'smoke_admin')
  await page.goto(`${base}/admin?tab=ai-providers`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '平台供应商' }).waitFor({ timeout: 15_000 })
  await page.waitForTimeout(800)

  const providerId = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const list = await http.get('/ai-providers/')
    const items = Array.isArray(list) ? list : (list?.results ?? [])
    return items.find((p) => p.name === '隔离 LLM 供应商')?.id
  })
  if (!providerId) throw new Error('找不到隔离 LLM 供应商种子')

  await page.locator('.sp-prov-type').filter({ hasText: 'LLM' }).first().click()
  await page.waitForTimeout(600)
  const card = page.locator('article.sp-prov').filter({ hasText: '隔离 LLM 供应商' }).first()
  await card.getByRole('button', { name: '模型管理' }).click()
  await page.waitForTimeout(1500)
  const drawer = page.locator('.ant-drawer-section.sp-prov-models:visible').last()
  const discoverText = await drawer.innerText()
  record('ui-discover-live-cross-family-model',
    discoverText.includes('实时拉取') && discoverText.includes('fake-image-1') && discoverText.includes('fake-gpt-4o-mini'),
    discoverText.slice(0, 120).replace(/\n/g, ' '))

  // 捕获 UI 实际传给 API 的 payload（mock/真实均走同一 gatewayApi 方法）
  await page.evaluate(async () => {
    const { gatewayApi } = await import('/src/api/resources.ts')
    const original = gatewayApi.importProviderModels.bind(gatewayApi)
    gatewayApi.importProviderModels = async (...args) => {
      window.__providerImportPayload = { models: args[1] }
      return original(...args)
    }
  })
  await drawer.locator('[data-available-name="fake-image-1"]').getByRole('button', { name: /添\s*加/ }).click()
  await page.waitForTimeout(2500)
  const payload = await page.evaluate(() => window.__providerImportPayload)
  const payloadItems = payload?.models ?? []
  const imageItem = payloadItems.find((m) => m.model_name === 'fake-image-1')
  record('ui-import-payload-includes-protocol',
    Boolean(imageItem) && imageItem.model_type === 'IMAGE' && imageItem.api_protocol === 'openai_compat',
    JSON.stringify(payloadItems.filter((m) => ['fake-image-1', 'fake-gpt-4o-mini'].includes(m.model_name))))

  const imported = await page.evaluate(async ({ pid, name }) => {
    const { http } = await import('/src/api/client.ts')
    const info = await http.get(`/ai-gateway/providers/${pid}/models/`)
    return (info.existing_models ?? []).find((m) => m.model_name === name)
  }, { pid: providerId, name: 'fake-image-1' })
  record('ui-import-cross-family-model-real-backend',
    imported?.model_type === 'IMAGE' && imported?.api_protocol === 'openai_compat' && imported?.is_active === true,
    JSON.stringify(imported))

  const availableImageCount = await drawer.locator('[data-available-name="fake-image-1"]').count()
  const activeImageText = await drawer.locator('[data-section="active"] [data-model-name="fake-image-1"]').innerText().catch(() => '')
  record('ui-discover-refresh-after-import',
    availableImageCount === 0 && activeImageText.includes('fake-image-1'),
    `available=${availableImageCount} / active=${activeImageText.replace(/\n/g, ' ').slice(0, 100)}`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  await adminContext.close()

  // ---------- custom 属主：自助入口置灰 ----------
  const ownerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const ownerPage = await ownerContext.newPage()
  await setSession(ownerPage, 'smoke_owner')
  await ownerPage.goto(`${base}/settings?tab=providers`, { waitUntil: 'networkidle' })
  await ownerPage.getByRole('heading', { name: '自定义供应商', exact: true }).waitFor({ timeout: 15_000 })
  await ownerPage.waitForTimeout(800)
  const ownerCard = ownerPage.locator('article.sp-prov').filter({ hasText: '属主自定义供应商' }).first()
  const disabled = {
    manage: await ownerCard.getByRole('button', { name: '模型管理' }).isDisabled(),
    test: await ownerCard.getByRole('button', { name: /测试连接/ }).isDisabled(),
  }
  record('ui-custom-owner-self-service-disabled', disabled.manage && disabled.test, JSON.stringify(disabled))
  await ownerContext.close()
} catch (err) {
  record('fatal', false, err?.stack?.slice(0, 600) ?? String(err))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
