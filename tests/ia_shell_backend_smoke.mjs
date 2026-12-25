/**
 * IA Phase 1 壳层真实后端验收（tasks 3.2）：VITE_USE_MOCK=false + 隔离 Django。
 *
 * 覆盖权限矩阵与失败语义：
 * 1. API：未登录 401；普通用户 403/404（管理端点、平台供应商、他人 custom、声线写、他人素材、非成员剧）；
 *    平台管理员 200/写路径可用但不绕过剧内成员权限（非成员剧 404、业务列表为空）
 * 2. UI 普通用户：管理 hub 403 Result 且不发管理请求；设置 hub 只显示平台目录 + 本人 custom；
 *    不请求管理员状态端点；声线只读；公共素材仅 owner 可编辑
 * 3. UI 平台管理员：管理 hub 平台供应商可管理；看板嵌入无页头；非成员剧 404 Result
 * 4. UI 未登录访客：hub 只给登录提示；/ai-providers 不发供应商列表请求
 * 5. 旧路由 /ai-providers、/dashboard/cost 真实后端重定向仍生效
 *
 * 用法：node tests/ia_shell_backend_smoke.mjs <backend-url> <frontend-url>
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const BACKEND = process.argv[2] ?? 'http://127.0.0.1:8023'
const FRONTEND = process.argv[3] ?? 'http://localhost:5187'
const PASSWORD = 'Local-IaShell-2026!'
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
  return { status: res.status, body: await res.json().catch(() => null) }
}

const rowsOf = (body) => (Array.isArray(body?.data) ? body.data : (body?.data?.results ?? []))
const innerRows = (body) => (Array.isArray(body?.data?.data) ? body.data.data : rowsOf(body))
const seed = await (await fetch(`${BACKEND}/__smoke__/db`)).json()
const providerId = (name) => seed.providers.find((p) => p.name === name)?.id
const ids = {
  platform: providerId('IA Platform LLM'),
  user_custom: providerId('IA User Custom'),
  other_custom: providerId('IA Other Custom'),
}
const userAssetId = seed.assets.find((a) => a.name === 'IA User Transition')?.id
const otherAssetId = seed.assets.find((a) => a.name === 'IA Other Transition')?.id
const assetIds = { user: userAssetId, other: otherAssetId }
const seedVoiceId = seed.voices.find((v) => v.name === 'IA Smoke Voice')?.id
const playRow = seed.plays.find((p) => p.title === 'IA 隔离冒烟剧')
const playId = playRow?.id

const admin = await login('smoke_ia_admin')
const user = await login('smoke_ia_user')
const other = await login('smoke_ia_other')

// ================= 1. API 权限矩阵（真实后端 401/403/404） =================
record('api-guest-401',
  (await api(null, 'GET', '/ai-providers/')).status === 401 &&
    (await api(null, 'GET', `/plays/${playId}/`)).status === 401 &&
    (await api(null, 'GET', '/voice-profiles/')).status === 401 &&
    (await api(null, 'GET', '/admin/wallets/')).status === 401)

const userProviders = await api(user.token, 'GET', '/ai-providers/?limit=100')
const userProviderRows = rowsOf(userProviders.body)
record('api-user-provider-visibility',
  userProviders.status === 200 &&
    userProviderRows.some((p) => p.id === ids.platform) &&
    userProviderRows.some((p) => p.id === ids.user_custom) &&
    !userProviderRows.some((p) => p.id === ids.other_custom) &&
    userProviderRows.every((p) => p.visibility === 'platform' || p.created_by === seed.users.smoke_ia_user.id),
  JSON.stringify(userProviderRows.map((p) => [p.name, p.visibility])))

record('api-user-provider-write-matrix',
  (await api(user.token, 'PATCH', `/ai-providers/${ids.platform}/`, { name: 'hacked' })).status === 403 &&
    (await api(user.token, 'PATCH', `/ai-providers/${ids.other_custom}/`, { name: 'stolen' })).status === 404 &&
    (await api(user.token, 'PATCH', `/ai-providers/${ids.user_custom}/`, { name: 'IA User Custom' })).status === 200)
record('api-admin-provider-write',
  (await api(admin.token, 'PATCH', `/ai-providers/${ids.platform}/`, { name: 'IA Platform LLM' })).status === 200)

record('api-user-admin-endpoints-403',
  (await api(user.token, 'GET', '/admin/wallets/')).status === 403 &&
    (await api(user.token, 'GET', '/ai-gateway/status/')).status === 403 &&
    (await api(user.token, 'GET', '/assistant/tools/reviews/')).status === 403 &&
    (await api(user.token, 'GET', '/analytics/cost-optimization/report/')).status === 403)
record('api-admin-endpoints-200',
  (await api(admin.token, 'GET', '/admin/wallets/')).status === 200 &&
    (await api(admin.token, 'GET', '/ai-gateway/status/')).status === 200 &&
    (await api(admin.token, 'GET', '/assistant/tools/reviews/')).status === 200 &&
    (await api(admin.token, 'GET', '/analytics/cost-optimization/report/')).status === 200)

const userVoiceList = await api(user.token, 'GET', '/voice-profiles/')
record('api-voice-read-open-write-admin',
  userVoiceList.status === 200 &&
    rowsOf(userVoiceList.body).some((v) => v.id === seedVoiceId) &&
    (await api(user.token, 'POST', '/voice-profiles/', {
      name: 'IA Forbidden Voice', gender: 'MALE', provider: ids.platform, voice_id: 'ia-voice-forbidden',
    })).status === 403)
const adminVoiceCreate = await api(admin.token, 'POST', '/voice-profiles/', {
  name: 'IA Admin Voice', gender: 'MALE', provider: ids.platform, voice_id: 'ia-voice-admin',
})
const adminVoiceId = adminVoiceCreate.body?.data?.id
const adminVoiceDelete = adminVoiceId ? await api(admin.token, 'DELETE', `/voice-profiles/${adminVoiceId}/`) : { status: 0 }
record('api-voice-admin-write', adminVoiceCreate.status === 201 && adminVoiceDelete.status === 204,
  `create=${adminVoiceCreate.status} delete=${adminVoiceDelete.status}`)

record('api-asset-library-owner-only-write',
  (await api(user.token, 'GET', `/asset-library/${assetIds.other}/`)).status === 200 &&
    (await api(user.token, 'PATCH', `/asset-library/${assetIds.other}/`, { name: 'hacked' })).status === 403 &&
    (await api(user.token, 'DELETE', `/asset-library/${assetIds.other}/`)).status === 403 &&
    (await api(user.token, 'PATCH', `/asset-library/${assetIds.user}/`, { metadata: { duration: 1.6 } })).status === 200)

const userPlay = await api(user.token, 'GET', `/plays/${playId}/`)
const otherPlay = await api(other.token, 'GET', `/plays/${playId}/`)
const adminPlay = await api(admin.token, 'GET', `/plays/${playId}/`)
record('api-play-membership-404-admin-not-bypass',
  userPlay.status === 200 && otherPlay.status === 404 && adminPlay.status === 404,
  `user=${userPlay.status} other=${otherPlay.status} admin=${adminPlay.status}`)
record('api-play-list-server-filtered',
  rowsOf((await api(user.token, 'GET', '/plays/')).body).some((p) => p.id === playId) &&
    innerRows((await api(admin.token, 'GET', '/plays/')).body).length === 0 &&
    rowsOf((await api(other.token, 'GET', '/plays/')).body).length === 0)

// ================= 2. 浏览器 UI 权限矩阵 =================
async function newPage(browser, auth) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  if (auth) {
    await context.addInitScript((a) => {
      localStorage.setItem('shortplay-auth', JSON.stringify({
        state: { token: a.token, refreshToken: a.refreshToken, user: a.user },
        version: 0,
      }))
    }, auth)
  } else {
    await context.addInitScript(() => localStorage.removeItem('shortplay-auth'))
  }
  const page = await context.newPage()
  const errors = []
  const requests = []
  page.on('pageerror', (e) => errors.push(e.stack || e.message || String(e)))
  page.on('request', (req) => requests.push({ method: req.method(), url: req.url() }))
  return { context, page, errors, requests }
}

const apiHits = (requests, fragment, method) =>
  requests.filter((r) => r.url.includes(`/api${fragment}`) && (!method || r.method === method))

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  // ---------- 普通用户 ----------
  const userPage = await newPage(browser, user)
  await userPage.page.goto(`${FRONTEND}/admin?tab=wallets`, { waitUntil: 'domcontentloaded' })
  await userPage.page.getByText('仅平台管理员可访问').waitFor({ timeout: 15_000 })
  record('ui-user-admin-hub-403',
    (await userPage.page.getByRole('tab', { name: '钱包管理' }).count()) === 0 &&
      apiHits(userPage.requests, '/admin/wallets/').length === 0,
    `walletsReq=${apiHits(userPage.requests, '/admin/wallets/').length}`)

  userPage.requests.length = 0
  await userPage.page.goto(`${FRONTEND}/settings?tab=providers`, { waitUntil: 'domcontentloaded' })
  await userPage.page.getByRole('heading', { name: '自定义供应商' }).waitFor({ timeout: 15_000 })
  const platformCard = userPage.page.locator('article').filter({ hasText: 'IA Platform LLM' }).first()
  await platformCard.waitFor({ timeout: 15_000 })
  const ownCard = userPage.page.locator('article').filter({ hasText: 'IA User Custom' }).first()
  await ownCard.waitFor({ timeout: 10_000 })
  record('ui-user-settings-providers',
    (await platformCard.innerText()).includes('只读') &&
      (await platformCard.getByRole('button', { name: /配\s*置/ }).count()) === 0 &&
      (await ownCard.getByRole('button', { name: /配\s*置/ }).count()) === 1 &&
      (await userPage.page.getByText('IA Other Custom').count()) === 0)
  record('ui-user-no-admin-status-request',
    apiHits(userPage.requests, '/ai-gateway/status/').length === 0 &&
      (await userPage.page.locator('.ant-message-notice').count()) === 0,
    `statusReq=${apiHits(userPage.requests, '/ai-gateway/status/').length}`)

  await userPage.page.goto(`${FRONTEND}/ai-providers`, { waitUntil: 'domcontentloaded' })
  await userPage.page.waitForURL(/\/settings\?tab=providers$/, { timeout: 10_000 })
  await userPage.page.getByRole('heading', { name: '自定义供应商' }).waitFor({ timeout: 15_000 })
  record('ui-user-old-ai-providers-redirect', true, userPage.page.url())

  await userPage.page.goto(`${FRONTEND}/assets?tab=voices`, { waitUntil: 'domcontentloaded' })
  await userPage.page.getByRole('heading', { name: '声线管理' }).waitFor({ timeout: 15_000 })
  await userPage.page.getByText('IA Smoke Voice', { exact: false }).first().waitFor({ timeout: 15_000 })
  await userPage.page.getByText('只读', { exact: true }).first().waitFor({ timeout: 10_000 })
  await userPage.page.locator('.sp-voice button[aria-label$="的更多操作"]').first().click()
  const voiceMenu = userPage.page.locator('.ant-dropdown:visible')
  await voiceMenu.waitFor({ timeout: 4000 })
  const voiceMenuText = await voiceMenu.innerText()
  await userPage.page.keyboard.press('Escape')
  record('ui-user-voice-readonly',
    (await userPage.page.getByRole('button', { name: /新增声线/ }).count()) === 0 &&
      voiceMenuText.includes('复制 voice_id') && !voiceMenuText.includes('编辑') && !voiceMenuText.includes('删除'))

  await userPage.page.goto(`${FRONTEND}/assets?tab=public`, { waitUntil: 'domcontentloaded' })
  await userPage.page.getByRole('heading', { name: '公共素材库' }).waitFor({ timeout: 15_000 })
  await userPage.page.getByRole('button', { name: 'IA Other Transition', exact: true }).waitFor({ timeout: 15_000 })
  await userPage.page.getByRole('button', { name: 'IA Other Transition', exact: true }).click()
  const otherDrawer = userPage.page.locator('.ant-drawer-open').last()
  await otherDrawer.waitFor({ timeout: 10_000 })
  const otherDrawerText = await otherDrawer.innerText()
  record('ui-user-asset-other-readonly',
    otherDrawerText.includes('只读（仅属主可编辑）') &&
      (await otherDrawer.getByRole('button', { name: /编\s*辑/ }).count()) === 0 &&
      (await otherDrawer.getByRole('button', { name: '删除素材' }).count()) === 0)
  await otherDrawer.locator('.ant-drawer-close').click()
  await userPage.page.locator('.ant-drawer-open').waitFor({ state: 'hidden', timeout: 5000 })
  await userPage.page.getByRole('button', { name: 'IA User Transition', exact: true }).click()
  const ownDrawer = userPage.page.locator('.ant-drawer-open').last()
  await ownDrawer.waitFor({ timeout: 10_000 })
  record('ui-user-asset-own-editable',
    (await ownDrawer.getByRole('button', { name: /编\s*辑/ }).count()) === 1 &&
      (await ownDrawer.getByRole('button', { name: '删除素材' }).count()) === 1)
  await ownDrawer.locator('.ant-drawer-close').click()
  record('ui-user-no-pageerror', userPage.errors.length === 0, userPage.errors.slice(0, 2).join(' | '))

  // ---------- 平台管理员 ----------
  const adminPage = await newPage(browser, admin)
  await adminPage.page.goto(`${FRONTEND}/admin?tab=ai-providers`, { waitUntil: 'domcontentloaded' })
  await adminPage.page.getByRole('heading', { name: '平台供应商' }).waitFor({ timeout: 15_000 })
  const adminPlatformCard = adminPage.page.locator('article').filter({ hasText: 'IA Platform LLM' }).first()
  await adminPlatformCard.waitFor({ timeout: 15_000 })
  record('ui-admin-platform-provider-manageable',
    (await adminPlatformCard.getByRole('button', { name: /配\s*置/ }).count()) === 1 &&
      (await adminPage.page.getByText('IA Other Custom').count()) === 0 &&
      (await adminPage.page.getByText('IA User Custom').count()) === 0 &&
      apiHits(adminPage.requests, '/ai-gateway/status/').length > 0,
    `statusReq=${apiHits(adminPage.requests, '/ai-gateway/status/').length}`)

  await adminPage.page.goto(`${FRONTEND}/ai-providers`, { waitUntil: 'domcontentloaded' })
  await adminPage.page.waitForURL(/\/admin\?tab=ai-providers$/, { timeout: 10_000 })
  await adminPage.page.getByRole('heading', { name: '平台供应商' }).waitFor({ timeout: 15_000 })
  record('ui-admin-old-ai-providers-redirect', true, adminPage.page.url())

  await adminPage.page.goto(`${FRONTEND}/admin?tab=dashboard&view=cost`, { waitUntil: 'domcontentloaded' })
  await adminPage.page.getByRole('tab', { name: '费用总览' }).waitFor({ timeout: 20_000 })
  await adminPage.page.getByText('累计总费用').waitFor({ timeout: 15_000 })
  record('ui-admin-dashboard-embedded',
    (await adminPage.page.getByRole('heading', { name: '费用分析' }).count()) === 0 &&
      (await adminPage.page.getByRole('navigation', { name: '看板切换' }).count()) === 1)

  await adminPage.page.goto(`${FRONTEND}/plays/${playId}`, { waitUntil: 'domcontentloaded' })
  await adminPage.page.getByText('短剧不存在或已删除').waitFor({ timeout: 15_000 })
  record('ui-admin-nonmember-play-404', (await adminPage.page.getByText(playRow.title).count()) === 0)

  await adminPage.page.goto(`${FRONTEND}/assets?tab=voices`, { waitUntil: 'domcontentloaded' })
  await adminPage.page.getByRole('heading', { name: '声线管理' }).waitFor({ timeout: 15_000 })
  record('ui-admin-voice-manageable', (await adminPage.page.getByRole('button', { name: /新增声线/ }).count()) === 1)
  record('ui-admin-no-pageerror', adminPage.errors.length === 0, adminPage.errors.slice(0, 2).join(' | '))

  // ---------- 未登录访客 ----------
  const guestPage = await newPage(browser, null)
  await guestPage.page.goto(`${FRONTEND}/admin?tab=review`, { waitUntil: 'domcontentloaded' })
  await guestPage.page.getByText('请先登录', { exact: false }).first().waitFor({ timeout: 15_000 })
  record('ui-guest-admin-login-prompt',
    (await guestPage.page.getByRole('heading', { name: '管理员审核' }).count()) === 0 &&
      apiHits(guestPage.requests, '/admin/').length === 0 &&
      apiHits(guestPage.requests, '/ai-providers/').length === 0)

  guestPage.requests.length = 0
  await guestPage.page.goto(`${FRONTEND}/settings?tab=wallet`, { waitUntil: 'domcontentloaded' })
  await guestPage.page.getByText('请先登录', { exact: false }).first().waitFor({ timeout: 15_000 })
  record('ui-guest-settings-login-prompt',
    apiHits(guestPage.requests, '/ai-providers/').length === 0 &&
      apiHits(guestPage.requests, '/voice-profiles/').length === 0 &&
      apiHits(guestPage.requests, '/asset-library/').length === 0 &&
      apiHits(guestPage.requests, '/wallet/').length === 0)

  guestPage.requests.length = 0
  await guestPage.page.goto(`${FRONTEND}/assets?tab=voices`, { waitUntil: 'domcontentloaded' })
  await guestPage.page.getByText('请先登录', { exact: false }).first().waitFor({ timeout: 15_000 })
  record('ui-guest-assets-login-prompt',
    apiHits(guestPage.requests, '/voice-profiles/').length === 0 &&
      apiHits(guestPage.requests, '/asset-library/').length === 0)

  guestPage.requests.length = 0
  await guestPage.page.goto(`${FRONTEND}/ai-providers`, { waitUntil: 'domcontentloaded' })
  await guestPage.page.waitForURL(/\/settings\?tab=providers$/, { timeout: 10_000 })
  await guestPage.page.getByText('请先登录', { exact: false }).first().waitFor({ timeout: 15_000 })
  record('ui-guest-ai-providers-no-provider-request',
    apiHits(guestPage.requests, '/ai-providers/').length === 0 &&
      apiHits(guestPage.requests, '/ai-gateway/status/').length === 0 &&
      (await guestPage.page.getByRole('heading', { name: '自定义供应商' }).count()) === 0,
    `providerReq=${apiHits(guestPage.requests, '/ai-providers/').length}`)
  record('ui-guest-no-pageerror', guestPage.errors.length === 0, guestPage.errors.slice(0, 2).join(' | '))

  await Promise.all([userPage.context.close(), adminPage.context.close(), guestPage.context.close()])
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
