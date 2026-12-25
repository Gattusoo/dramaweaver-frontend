/**
 * 用户凭证与自定义供应商消费冒烟（mock 模式，无需后端）：
 *
 * 1. 管理员：凭证列表只回末 4 位；添加/校验/编辑换 Key/停用/删除。
 * 2. 普通用户：只看到自己的凭证；所有自定义供应商已绑定时给出提示；平台目录只读、
 *    不请求管理员状态端点；可接入自己的 custom 供应商并再添加凭证。
 * 3. API 层：他人/平台行写操作 403、custom 非 HTTPS 400、platform 创建 400、
 *    重复凭证 400、供应商列表按 visibility+created_by 过滤。
 *
 * 用法：node tests/credentials_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行。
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

async function spa(page, path) {
  await page.evaluate((p) => {
    history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await page.waitForTimeout(350)
}

async function setMockUser(page, user) {
  await page.evaluate((u) => {
    const mock = window.__spBillingMock
    if (!mock) throw new Error('billing mock 未加载')
    mock.setUser(u)
  }, user)
}

const rowWith = (page, text) => page.locator('tr').filter({ hasText: text })

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  // ---------------- 管理员 ----------------
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(adminCtx, ADMIN)
  const page = await adminCtx.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.stack || e.message}`))

  await page.goto(`${base}/settings/credentials`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '我的凭证' }).waitFor({ timeout: 10_000 })
  await rowWith(page, 'Qwen').waitFor({ timeout: 10_000 })
  record('admin-credential-list-masked', (await rowWith(page, 'Qwen').innerText()).includes('****9f3c'))
  record('admin-credential-sees-only-own', (await page.getByText('我的通义千问').count()) === 0)

  // 添加凭证（SiliconFlow 尚未绑定）
  await page.getByRole('button', { name: '添加凭证' }).first().click()
  const modal = page.locator('.ant-modal:visible')
  await modal.waitFor()
  await modal.getByLabel('供应商').click()
  await page.locator('.ant-select-dropdown:visible').getByText(/SiliconFlow/).click()
  await modal.getByLabel('备注').fill('冒烟 Key')
  await modal.locator('input[placeholder="sk-..."]').fill('sk-mock-1234')
  await modal.getByRole('button', { name: /保\s*存/ }).click()
  await page.getByText('凭证已添加').waitFor({ timeout: 8000 })
  const newRow = rowWith(page, 'SiliconFlow')
  await newRow.waitFor({ timeout: 8000 })
  await page.locator('.ant-modal:visible').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => undefined)
  record('credential-created-last4-only', (await newRow.innerText()).includes('****1234'))
  const visibleText = await page.locator('body').innerText()
  const inputValues = await page.locator('input').evaluateAll((els) => els.map((e) => e.value))
  record('credential-no-plaintext-in-dom', !visibleText.includes('sk-mock-1234') && !inputValues.includes('sk-mock-1234'))

  // 校验通过
  await newRow.getByRole('button', { name: /校\s*验/ }).click()
  await page.getByText(/校验通过/).waitFor({ timeout: 8000 })
  record('credential-verify-success', true)

  // 编辑换 Key → 校验失败（bad0 末四位）
  await newRow.getByRole('button', { name: /编\s*辑/ }).click()
  await modal.waitFor()
  const providerSelectDisabled = await modal.getByLabel('供应商').isDisabled()
  record('credential-edit-provider-locked', providerSelectDisabled)
  await modal.getByLabel('备注').fill('换 Key 冒烟')
  await modal.locator('input[placeholder="留空保持不变"]').fill('sk-mock-bad0')
  await modal.getByRole('button', { name: /保\s*存/ }).click()
  await page.getByText('凭证已更新').waitFor({ timeout: 8000 })
  await rowWith(page, 'SiliconFlow').getByRole('button', { name: /校\s*验/ }).click()
  await page.getByText(/校验未通过：鉴权失败/).waitFor({ timeout: 8000 })
  record('credential-verify-failure-keeps-row', (await rowWith(page, 'SiliconFlow').count()) === 1)

  // 停用 / 启用（停用需确认：引用该供应商的降级节点会不可用）
  await rowWith(page, 'SiliconFlow').getByRole('switch').click()
  await page.locator('.ant-modal-confirm:visible').getByRole('button', { name: /停\s*用/ }).click()
  await page.getByText('凭证已停用').waitFor({ timeout: 8000 })
  await rowWith(page, 'SiliconFlow').getByText('已停用').waitFor({ timeout: 5000 })
  record('credential-toggle-off', true)
  await rowWith(page, 'SiliconFlow').getByRole('switch').click()
  await page.getByText('凭证已启用').waitFor({ timeout: 8000 })

  // 删除
  await rowWith(page, 'SiliconFlow').getByRole('button', { name: /删\s*除/ }).click()
  await page.locator('.ant-modal-confirm:visible').getByRole('button', { name: /删\s*除/ }).click()
  await page.getByText('凭证已删除').waitFor({ timeout: 8000 })
  await rowWith(page, 'SiliconFlow').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => undefined)
  record('credential-deleted', (await rowWith(page, 'SiliconFlow').count()) === 0)

  // /ai-providers 角色分流：管理员进管理 hub 的平台供应商 tab
  await spa(page, '/ai-providers')
  await page.waitForURL(/\/admin\?tab=ai-providers/, { timeout: 5000 })
  await page.getByRole('heading', { name: '平台供应商' }).waitFor({ timeout: 10_000 })
  record('admin-ai-providers-redirect-platform', true, page.url())

  // 来源标注：设置 hub 自定义供应商 tab；Qwen 有启用凭证 →「我的渠道」；SiliconFlow 刚删凭证 →「未配置凭证」
  await spa(page, '/settings?tab=providers')
  await page.getByRole('heading', { name: '自定义供应商' }).waitFor({ timeout: 10_000 })
  const qwenCard = page.locator('article').filter({ hasText: 'Qwen' }).first()
  await qwenCard.waitFor({ timeout: 10_000 })
  await qwenCard.getByText(/我的渠道/).waitFor({ timeout: 8000 })
  record('provider-source-credential-tag', true)
  const sfCard = page.locator('article').filter({ hasText: 'SiliconFlow' })
  await sfCard.waitFor({ timeout: 5000 })
  await sfCard.getByText(/未配置凭证/).waitFor({ timeout: 8000 })
  record('provider-source-missing-credential-tag', true)

  // 配方降级链：Qwen-Max（provider=Qwen custom）标注「我的渠道」
  await spa(page, '/agent-configs/1')
  await page.getByRole('heading', { name: /编辑配方/ }).waitFor({ timeout: 10_000 })
  const failover = page.locator('[aria-label="LLM 降级链"]')
  await failover.waitFor({ timeout: 10_000 })
  await failover.getByText(/我的渠道/).waitFor({ timeout: 8000 })
  record('agent-config-failover-source-credential', true)
  await adminCtx.close()

  // ---------------- 普通用户 ----------------
  const userCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(userCtx, USER)
  const userPage = await userCtx.newPage()
  const userErrors = []
  userPage.on('pageerror', (e) => userErrors.push(e.stack || e.message || String(e)))
  const statusRequests = []
  userPage.on('request', (req) => {
    if (req.url().includes('/api/ai-gateway/status/')) statusRequests.push(req.url())
  })

  await userPage.goto(`${base}/settings`, { waitUntil: 'domcontentloaded' })
  await userPage.getByRole('heading', { name: '设置' }).waitFor({ timeout: 10_000 })
  // 先访问钱包触发 mock 路由模块加载（settings 页不发请求，billing mock 尚未初始化）
  await spa(userPage, '/wallet')
  await userPage.getByText('可用余额', { exact: true }).waitFor({ timeout: 10_000 })
  await setMockUser(userPage, USER)
  await spa(userPage, '/settings/credentials')
  await rowWith(userPage, '我的通义千问').waitFor({ timeout: 10_000 })
  record('user-sees-own-credential-only', (await userPage.getByText('****a1b2').count()) === 1 && (await userPage.getByText('****9f3c').count()) === 0)
  record('user-no-admin-credential', !(await userPage.locator('tbody').innerText()).includes('主账号'))

  // 所有 custom 供应商已绑定 → 弹窗提示
  await userPage.getByRole('button', { name: '添加凭证' }).first().click()
  await userPage.getByText('所有自定义供应商都已绑定凭证').waitFor({ timeout: 5000 })
  record('credential-all-bound-hint', true)
  await userPage.locator('.ant-modal:visible').getByRole('button', { name: /取\s*消/ }).click()

  // 校验自己的凭证
  await rowWith(userPage, '我的通义千问').getByRole('button', { name: /校\s*验/ }).click()
  await userPage.getByText(/校验通过/).waitFor({ timeout: 8000 })
  record('user-verify-own-credential', true)

  // 供应商页：/ai-providers 普通用户分流到设置 hub；平台只读、看不到他人 custom、不请求状态端点
  await spa(userPage, '/ai-providers')
  await userPage.waitForURL(/\/settings\?tab=providers/, { timeout: 5000 })
  await userPage.getByRole('heading', { name: '自定义供应商' }).waitFor({ timeout: 10_000 })
  const deepseekCard = userPage.locator('article').filter({ hasText: 'DeepSeek' }).first()
  await deepseekCard.waitFor({ timeout: 10_000 })
  record('provider-platform-readonly', (await deepseekCard.innerText()).includes('只读') && (await deepseekCard.getByRole('button', { name: /配\s*置/ }).count()) === 0)
  record('provider-other-custom-hidden', (await userPage.getByText('Qwen', { exact: true }).count()) === 0)
  const ownCard = userPage.locator('article').filter({ hasText: '我的通义千问' })
  await ownCard.waitFor({ timeout: 5000 })
  record('provider-own-custom-manageable', (await ownCard.getByRole('button', { name: /配\s*置/ }).count()) === 1)
  record('provider-no-status-request', statusRequests.length === 0, `requests=${statusRequests.length}`)

  // 编辑自己的 custom：Key 不在供应商表单
  await ownCard.getByRole('button', { name: /配\s*置/ }).click()
  const editModal = userPage.locator('.ant-modal:visible')
  await editModal.waitFor()
  record('provider-custom-form-key-delegated', (await editModal.getByText('由「我的凭证」管理（只写不读）').count()) === 1)
  record('provider-edit-visibility-locked', await editModal.getByLabel('可见性').isDisabled())
  await editModal.getByRole('button', { name: /取\s*消/ }).click()

  // 接入自定义供应商：先 http 被前端拦，再 https 成功
  await userPage.getByRole('button', { name: '接入自定义供应商' }).click()
  const newModal = userPage.locator('.ant-modal:visible')
  await newModal.waitFor()
  await newModal.getByLabel('名称').fill('Visitor Flow')
  await newModal.getByLabel('Base URL').fill('http://api.visitor.example.com/v1')
  await newModal.getByRole('button', { name: /保\s*存/ }).click()
  await userPage.getByText('自定义供应商仅支持公网 HTTPS 地址').waitFor({ timeout: 5000 })
  record('provider-custom-http-blocked', true)
  await newModal.getByLabel('Base URL').fill('https://api.visitor.example.com/v1')
  await newModal.getByRole('button', { name: /保\s*存/ }).click()
  await userPage.getByText('供应商配置已保存').waitFor({ timeout: 8000 })
  await userPage.locator('article').filter({ hasText: 'Visitor Flow' }).waitFor({ timeout: 8000 })
  record('provider-custom-created', true)

  // 新供应商 → 凭证页添加
  await spa(userPage, '/settings/credentials')
  await userPage.getByRole('button', { name: '添加凭证' }).first().click()
  const credModal = userPage.locator('.ant-modal:visible')
  await credModal.waitFor()
  await credModal.getByLabel('供应商').click()
  await userPage.locator('.ant-select-dropdown:visible').getByText(/Visitor Flow/).click()
  await credModal.getByLabel('备注').fill('visitor 冒烟')
  await credModal.locator('input[placeholder="sk-..."]').fill('sk-visitor-9999')
  await credModal.getByRole('button', { name: /保\s*存/ }).click()
  await userPage.getByText('凭证已添加').waitFor({ timeout: 8000 })
  await rowWith(userPage, '****9999').waitFor({ timeout: 8000 })
  record('user-credential-created', (await rowWith(userPage, '****9999').count()) === 1)

  // API 层权限
  const api = await userPage.evaluate(async () => {
    window.__spBillingMock?.setUser({ id: 7, username: 'visitor7', is_platform_admin: false })
    const { http, getErrorMessage } = await import('/src/api/client.ts')
    const out = {}
    const capture = async (key, fn) => {
      try { out[key] = { ok: true, data: await fn() } }
      catch (e) { out[key] = { ok: false, status: e?.response?.status, msg: getErrorMessage(e, '?') } }
    }
    await capture('patchPlatform', () => http.patch('/ai-providers/1/', { name: 'hacked' }))
    await capture('createPlatform', () => http.post('/ai-providers/', { name: 'P', provider_type: 'LLM', base_url: 'https://x.example.com', visibility: 'platform' }))
    await capture('createHttpCustom', () => http.post('/ai-providers/', { name: 'C', provider_type: 'LLM', base_url: 'http://x.example.com', visibility: 'custom' }))
    await capture('listProviders', () => http.get('/ai-providers/?page=1'))
    await capture('listCredentials', () => http.get('/user-credentials/?page=1'))
    await capture('credentialOnPlatform', () => http.post('/user-credentials/', { provider: 1, api_key: 'sk-x' }))
    await capture('credentialDuplicate', () => http.post('/user-credentials/', { provider: 8, api_key: 'sk-x' }))
    return out
  })
  record('api-platform-patch-403', api.patchPlatform?.status === 403, JSON.stringify(api.patchPlatform))
  record('api-platform-create-400', api.createPlatform?.status === 400 && /平台管理员/.test(api.createPlatform?.msg ?? ''), JSON.stringify(api.createPlatform))
  record('api-custom-http-400', api.createHttpCustom?.status === 400 && /https/.test(api.createHttpCustom?.msg ?? ''), JSON.stringify(api.createHttpCustom))
  record('api-provider-list-filtered',
    api.listProviders?.ok && api.listProviders.data.results.every((p) => p.visibility === 'platform' || p.created_by === 7) &&
    !api.listProviders.data.results.some((p) => p.id === 3 || p.id === 9),
    JSON.stringify(api.listProviders.data?.results?.map((p) => [p.id, p.visibility, p.created_by])))
  record('api-credential-list-own', api.listCredentials?.ok && api.listCredentials.data.results.every((c) => c.user === 7), JSON.stringify(api.listCredentials.data?.results?.map((c) => c.user)))
  record('api-credential-platform-400', api.credentialOnPlatform?.status === 400 && /custom/.test(api.credentialOnPlatform?.msg ?? ''), JSON.stringify(api.credentialOnPlatform))
  record('api-credential-duplicate-400', api.credentialDuplicate?.status === 400 && /已存在/.test(api.credentialDuplicate?.msg ?? ''), JSON.stringify(api.credentialDuplicate))

  record('user-no-page-errors', userErrors.length === 0, userErrors.slice(0, 2).join(' | '))
  record('admin-no-page-errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '))
  await userCtx.close()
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