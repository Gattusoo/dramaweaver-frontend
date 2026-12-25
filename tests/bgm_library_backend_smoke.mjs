/**
 * 素材库 BGM 授权字段真实后端验收（change frontend-asset-library-bgm-license-consumption / 任务 5.1）。
 * VITE_USE_MOCK=false + 隔离 Django（tests/smoke_bgm_library.py，临时 sqlite + 真实序列化/权限/信封）。
 *
 * 覆盖：
 * 1. 契约：列表/创建/更新字段（license/source/attribution 透传与 trim）、公开 BGM 缺字段 400
 *    （data.errors 三字段，POST 省略 is_public 默认公开）、PATCH 清空 400、私有改公开缺字段 400→补全 200、
 *    私有 BGM 与非 BGM 公开无授权 201、匿名 401。
 * 2. 权限与可见性：owner 可见自己的私有/未授权公开；非 owner（含平台管理员）列表不含且详情/写 404；
 *    非 owner 写已授权公开 403；owner 可把未授权公开改私有。
 * 3. UI：网格/列表/抽屉展示授权字段、缺授权标记、未填写占位；公开 BGM 表单必填校验与字段聚焦；
 *    真实后端 400 data.errors 映射到表单字段（拦截改写请求触发）且保留输入；补全保存后真实落库；
 *    编辑回填与更新；owner 把未授权公开改私有；非 owner 只读（无编辑/删除入口）。
 *
 * 用法：node tests/bgm_library_backend_smoke.mjs [frontend-url] [backend-url]
 *   前置：tests/smoke_bgm_library.py 启动的隔离后端 + VITE_USE_MOCK=false 的 Vite（runner 自动起停）。
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5189'
const api = process.argv[3] ?? 'http://127.0.0.1:8022'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const modal = (page) => page.locator('.ant-modal:visible').filter({ hasText: /新增素材|编辑素材/ })
const drawer = (page) => page.locator('.ant-drawer-open')
const field = (page, label) => modal(page).getByLabel(label, { exact: true })
const errorsOf = (page) => modal(page).locator('.ant-form-item-explain-error').allInnerTexts()

async function db() {
  const res = await fetch(`${api}/__smoke__/db`)
  if (!res.ok) throw new Error(`smoke db ${res.status}`)
  return res.json()
}

async function apiLogin(username, password) {
  const res = await fetch(`${api}/api/auth/login/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  const body = await res.json().catch(() => null)
  const data = body?.data ?? body
  return { token: data?.access ?? null, refresh: data?.refresh ?? null, user: data?.user ?? null, raw: body }
}

async function beApi(token, method, path, payload) {
  const res = await fetch(`${api}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  })
  const json = await res.json().catch(() => null)
  return { status: res.status, json }
}

function listOf(res) {
  const data = res.json?.data
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.results)) return data.results
  if (Array.isArray(res.json?.results)) return res.json.results
  return []
}

async function openCreate(page) {
  await page.getByRole('button', { name: /新增素材/ }).first().click()
  await modal(page).waitFor({ timeout: 8000 })
  await modal(page).locator('.ant-modal-title').getByText('新增素材', { exact: true }).waitFor({ timeout: 5000 })
}

async function openEdit(page, name) {
  await page.getByRole('button', { name, exact: true }).click()
  await drawer(page).waitFor({ timeout: 8000 })
  await drawer(page).getByRole('button', { name: /编\s*辑/ }).click()
  await modal(page).waitFor({ timeout: 8000 })
  await modal(page).locator('.ant-modal-title').getByText('编辑素材', { exact: true }).waitFor({ timeout: 5000 })
}

async function clickSave(page) {
  await modal(page).getByRole('button', { name: /保\s*存/ }).click()
}

async function waitSaved(page) {
  await modal(page).waitFor({ state: 'hidden', timeout: 12000 })
  await page.waitForTimeout(500)
}

async function closeModal(page) {
  await modal(page).getByRole('button', { name: /取\s*消/ }).click()
  await modal(page).waitFor({ state: 'hidden', timeout: 5000 })
}

async function closeDrawer(page) {
  await drawer(page).locator('.ant-drawer-close').click()
  await drawer(page).waitFor({ state: 'hidden', timeout: 5000 })
}

async function setView(page, view) {
  await page.locator('.ant-segmented-item').nth(view === 'list' ? 1 : 0).click()
  await page.waitForTimeout(350)
}

async function openLibrary(page) {
  await page.goto(`${base}/assets?tab=public`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '公共素材库' }).waitFor({ timeout: 20000 })
  await page.locator('.sp-lib-card').first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(300)
}

const cardNamesOf = (page) => page.locator('.sp-lib-card .sp-lib-card__name').allInnerTexts()

async function newUserContext(browser, auth) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript((a) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: a.token, refreshToken: a.refresh ?? undefined, user: a.user ?? undefined },
      version: 0,
    }))
  }, auth)
  const page = await ctx.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.stack || e.message}`))
  return { ctx, page, pageErrors }
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const seed = await db()
  const PASSWORD = seed.password
  const ownerUser = seed.users.owner
  const otherUser = seed.users.other
  const adminUser = seed.users.admin
  const ids = Object.fromEntries(Object.entries(seed.items).map(([k, v]) => [k, v.id]))

  const ownerAuth = await apiLogin(ownerUser.username, PASSWORD)
  const otherAuth = await apiLogin(otherUser.username, PASSWORD)
  const adminAuth = await apiLogin(adminUser.username, PASSWORD)
  record(
    'login-all-roles',
    Boolean(ownerAuth.token && otherAuth.token && adminAuth.token),
    `owner=${ownerUser.id} other=${otherUser.id} admin=${adminUser.id} adminFlag=${adminUser.is_platform_admin}`,
  )

  // ================= 1. 真实后端契约与权限 =================
  const ownerList = await beApi(ownerAuth.token, 'GET', '/asset-library/')
  const ownerItems = listOf(ownerList)
  const ownerNames = ownerItems.map((a) => a.name)
  const authorizedItem = ownerItems.find((a) => a.id === ids.owner_public_authorized)
  record(
    'api-owner-list-visibility-and-fields',
    ownerList.status === 200 &&
      ownerNames.includes('owner 公开已授权 BGM') &&
      ownerNames.includes('owner 私有 BGM') &&
      ownerNames.includes('owner 未授权公开 BGM') &&
      ownerNames.includes('owner 公开转场') &&
      ownerNames.includes('other 公开已授权 BGM') &&
      !ownerNames.includes('other 私有 BGM') &&
      !ownerNames.includes('other 未授权公开 BGM') &&
      authorizedItem?.license === 'CC-BY-4.0' &&
      authorizedItem?.source === 'https://smoke.example.com/source/owner-authorized' &&
      authorizedItem?.attribution === 'owner 公开已授权 BGM 署名' &&
      authorizedItem?.is_public === true &&
      authorizedItem?.owner === ownerUser.id &&
      typeof authorizedItem?.created_at === 'string',
    `count=${ownerItems.length}`,
  )

  const apiMissing = await beApi(ownerAuth.token, 'POST', '/asset-library/', {
    name: 'API 缺授权 BGM', asset_type: 'BGM', file_url: 'https://smoke.example.com/api-missing.mp3', metadata: {},
  })
  const missingErrors = apiMissing.json?.data?.errors ?? {}
  record(
    'api-post-public-bgm-missing-400',
    apiMissing.status === 400 &&
      apiMissing.json?.msg === '参数校验失败' &&
      Object.keys(missingErrors).sort().join(',') === 'attribution,license,source' &&
      missingErrors.license?.[0] === '公开 BGM 素材必须填写授权信息。',
    `${apiMissing.status} ${JSON.stringify(missingErrors)}`,
  )

  const apiWhitespace = await beApi(ownerAuth.token, 'POST', '/asset-library/', {
    name: 'API 空白授权 BGM', asset_type: 'BGM', file_url: 'https://smoke.example.com/api-blank.mp3',
    metadata: {}, license: '   ', source: '\t', attribution: ' ',
  })
  record(
    'api-post-whitespace-400',
    apiWhitespace.status === 400 &&
      Object.keys(apiWhitespace.json?.data?.errors ?? {}).sort().join(',') === 'attribution,license,source',
    `${apiWhitespace.status}`,
  )

  const apiCreated = await beApi(ownerAuth.token, 'POST', '/asset-library/', {
    name: 'API 公开 BGM', asset_type: 'BGM', file_url: 'https://smoke.example.com/api-created.mp3', metadata: {},
    license: ' CC-BY-4.0 ', source: ' https://smoke.example.com/source/api-created ', attribution: ' API 创建署名 ',
  })
  const createdData = apiCreated.json?.data ?? {}
  record(
    'api-post-public-bgm-trimmed-201',
    apiCreated.status === 201 &&
      createdData.license === 'CC-BY-4.0' &&
      createdData.source === 'https://smoke.example.com/source/api-created' &&
      createdData.attribution === 'API 创建署名' &&
      createdData.is_public === true &&
      createdData.owner === ownerUser.id,
    `${apiCreated.status} ${JSON.stringify({ l: createdData.license, s: createdData.source, a: createdData.attribution })}`,
  )

  const apiPrivateBgm = await beApi(ownerAuth.token, 'POST', '/asset-library/', {
    name: 'API 私有 BGM', asset_type: 'BGM', file_url: 'https://smoke.example.com/api-private.mp3',
    metadata: {}, is_public: false,
  })
  const apiPublicTrans = await beApi(ownerAuth.token, 'POST', '/asset-library/', {
    name: 'API 公开转场', asset_type: 'TRANSITION', file_url: 'https://smoke.example.com/api-transition.mp4',
    metadata: {},
  })
  record(
    'api-private-and-non-bgm-201',
    apiPrivateBgm.status === 201 &&
      apiPrivateBgm.json?.data?.is_public === false &&
      apiPrivateBgm.json?.data?.license === '' &&
      apiPublicTrans.status === 201 &&
      apiPublicTrans.json?.data?.license === '',
    `private=${apiPrivateBgm.status} trans=${apiPublicTrans.status}`,
  )

  const apiClear = await beApi(ownerAuth.token, 'PATCH', `/asset-library/${ids.owner_public_authorized}/`, { license: '   ' })
  const afterClear = await beApi(ownerAuth.token, 'GET', `/asset-library/${ids.owner_public_authorized}/`)
  record(
    'api-patch-clear-license-400',
    apiClear.status === 400 &&
      Object.keys(apiClear.json?.data?.errors ?? {}).join(',') === 'license' &&
      (afterClear.json?.data?.license ?? '') === 'CC-BY-4.0',
    `${apiClear.status} ${JSON.stringify(apiClear.json?.data?.errors ?? {})}`,
  )

  const tempPrivateId = apiPrivateBgm.json?.data?.id
  const promoteFail = await beApi(ownerAuth.token, 'PATCH', `/asset-library/${tempPrivateId}/`, { is_public: true })
  const promoteOk = await beApi(ownerAuth.token, 'PATCH', `/asset-library/${tempPrivateId}/`, {
    is_public: true, license: 'CC0-1.0', source: 'https://smoke.example.com/source/promoted', attribution: '转公开署名',
  })
  record(
    'api-private-to-public-requires-license',
    promoteFail.status === 400 &&
      Object.keys(promoteFail.json?.data?.errors ?? {}).sort().join(',') === 'attribution,license,source' &&
      promoteOk.status === 200 &&
      promoteOk.json?.data?.is_public === true,
    `${promoteFail.status} -> ${promoteOk.status}`,
  )

  // DRF 字段格式校验：空白名称 / 非法类型 / 非法 URL（POST 与 PATCH）
  const apiBlankName = await beApi(ownerAuth.token, 'POST', '/asset-library/', {
    name: '   ', asset_type: 'BGM', file_url: 'https://smoke.example.com/api-blank-name.mp3',
    metadata: {}, license: 'CC-BY-4.0', source: 'https://smoke.example.com/s', attribution: '署名',
  })
  const apiBadType = await beApi(ownerAuth.token, 'POST', '/asset-library/', {
    name: 'API 坏类型', asset_type: 'NOPE', file_url: 'https://smoke.example.com/api-bad-type.mp3', metadata: {},
  })
  const apiBadUrl = await beApi(ownerAuth.token, 'POST', '/asset-library/', {
    name: 'API 坏地址', asset_type: 'TRANSITION', file_url: 'not-a-url', metadata: {},
  })
  const apiPatchBlankName = await beApi(ownerAuth.token, 'PATCH', `/asset-library/${ids.owner_public_authorized}/`, { name: '   ' })
  const apiPatchBadUrl = await beApi(ownerAuth.token, 'PATCH', `/asset-library/${ids.owner_public_authorized}/`, { file_url: 'not-a-url' })
  record(
    'api-field-format-400',
    apiBlankName.status === 400 && Object.keys(apiBlankName.json?.data?.errors ?? {}).join(',') === 'name' &&
      apiBadType.status === 400 && Object.keys(apiBadType.json?.data?.errors ?? {}).join(',') === 'asset_type' &&
      apiBadUrl.status === 400 && Object.keys(apiBadUrl.json?.data?.errors ?? {}).join(',') === 'file_url' &&
      apiPatchBlankName.status === 400 && Object.keys(apiPatchBlankName.json?.data?.errors ?? {}).join(',') === 'name' &&
      apiPatchBadUrl.status === 400 && Object.keys(apiPatchBadUrl.json?.data?.errors ?? {}).join(',') === 'file_url',
    `${apiBlankName.status}/${apiBadType.status}/${apiBadUrl.status}/${apiPatchBlankName.status}/${apiPatchBadUrl.status}`,
  )

  // 后端合法枚举 SFX 接受；license≤100 / source≤500 / null 拒绝（与 mock 校验对齐）
  const apiSfx = await beApi(ownerAuth.token, 'POST', '/asset-library/', {
    name: 'API 音效 SFX', asset_type: 'SFX', file_url: 'https://smoke.example.com/api-sfx.mp3', metadata: {},
  })
  const apiLongLicense = await beApi(ownerAuth.token, 'POST', '/asset-library/', {
    name: '超长协议 BGM', asset_type: 'BGM', file_url: 'https://smoke.example.com/api-long-lic.mp3', is_public: true,
    license: 'x'.repeat(101), source: 'https://smoke.example.com/s', attribution: '署名', metadata: {},
  })
  const apiLongSource = await beApi(ownerAuth.token, 'POST', '/asset-library/', {
    name: '超长来源 BGM', asset_type: 'BGM', file_url: 'https://smoke.example.com/api-long-src.mp3', is_public: true,
    license: 'CC-BY-4.0', source: 'x'.repeat(501), attribution: '署名', metadata: {},
  })
  const apiNull = await beApi(ownerAuth.token, 'POST', '/asset-library/', {
    name: 'null 字段转场', asset_type: 'TRANSITION', file_url: 'https://smoke.example.com/api-null.mp3', metadata: {},
    thumbnail_url: null, license: null, source: null, attribution: null,
  })
  record(
    'api-sfx-length-null-400',
    apiSfx.status === 201 &&
      apiSfx.json?.data?.asset_type === 'SFX' &&
      apiLongLicense.status === 400 && Object.keys(apiLongLicense.json?.data?.errors ?? {}).join(',') === 'license' &&
      apiLongSource.status === 400 && Object.keys(apiLongSource.json?.data?.errors ?? {}).join(',') === 'source' &&
      apiNull.status === 400 &&
      Object.keys(apiNull.json?.data?.errors ?? {}).sort().join(',') === 'attribution,license,source,thumbnail_url',
    `sfx=${apiSfx.status} len=${apiLongLicense.status}/${apiLongSource.status} null=${apiNull.status} keys=${Object.keys(apiNull.json?.data?.errors ?? {}).sort().join(',')}`,
  )

  // 非 owner（other / admin）：列表隐藏私有与未授权公开，详情/写 404；写已授权公开 403
  for (const [label, auth] of [['other', otherAuth], ['admin', adminAuth]]) {
    const list = listOf(await beApi(auth.token, 'GET', '/asset-library/'))
    const names = list.map((a) => a.name)
    const getPrivate = await beApi(auth.token, 'GET', `/asset-library/${ids.owner_private}/`)
    const getUnauthorized = await beApi(auth.token, 'GET', `/asset-library/${ids.owner_unauthorized_public}/`)
    const patchUnauthorized = await beApi(auth.token, 'PATCH', `/asset-library/${ids.owner_unauthorized_public}/`, { name: '越权' })
    const getAuthorized = await beApi(auth.token, 'GET', `/asset-library/${ids.owner_public_authorized}/`)
    const patchAuthorized = await beApi(auth.token, 'PATCH', `/asset-library/${ids.owner_public_authorized}/`, { name: '越权改名' })
    const deleteAuthorized = await beApi(auth.token, 'DELETE', `/asset-library/${ids.owner_public_authorized}/`)
    record(
      `api-${label}-visibility-and-permissions`,
      !names.includes('owner 私有 BGM') &&
        !names.includes('owner 未授权公开 BGM') &&
        names.includes('owner 公开已授权 BGM') &&
        getPrivate.status === 404 &&
        getUnauthorized.status === 404 &&
        patchUnauthorized.status === 404 &&
        getAuthorized.status === 200 &&
        patchAuthorized.status === 403 &&
        deleteAuthorized.status === 403,
      `get=${getPrivate.status}/${getUnauthorized.status} patch=${patchUnauthorized.status}/${patchAuthorized.status} del=${deleteAuthorized.status}`,
    )
  }

  const anonGet = await beApi(null, 'GET', '/asset-library/')
  const anonPost = await beApi(null, 'POST', '/asset-library/', {
    name: '匿名 BGM', asset_type: 'BGM', file_url: 'https://smoke.example.com/anon.mp3', metadata: {},
  })
  record('api-anonymous-401', anonGet.status === 401 && anonPost.status === 401, `get=${anonGet.status} post=${anonPost.status}`)

  // ================= 2. UI：owner =================
  const owner = await newUserContext(browser, ownerAuth)
  const page = owner.page
  await openLibrary(page)

  const ownerCards = await cardNamesOf(page)
  const ownerCard = (name) => page.locator('.sp-lib-card').filter({ hasText: name }).first()
  const authorizedLic = await ownerCard('owner 公开已授权 BGM').locator('.sp-lib-lic').innerText().catch(() => '')
  const unauthorizedLic = await ownerCard('owner 未授权公开 BGM').locator('.sp-lib-lic').innerText().catch(() => '')
  const privateLic = await ownerCard('owner 私有 BGM').locator('.sp-lib-lic').innerText().catch(() => '')
  record(
    'ui-owner-seed-display-and-visibility',
    authorizedLic === 'CC-BY-4.0' &&
      unauthorizedLic === '缺授权' &&
      privateLic === '未填写' &&
      ownerCards.includes('other 公开已授权 BGM') &&
      !ownerCards.includes('other 私有 BGM') &&
      !ownerCards.includes('other 未授权公开 BGM'),
    `auth=${authorizedLic} unauth=${unauthorizedLic} private=${privateLic} cards=${ownerCards.length}`,
  )

  await page.getByRole('button', { name: 'owner 公开已授权 BGM', exact: true }).click()
  await drawer(page).waitFor({ timeout: 8000 })
  const drawerAuthText = await drawer(page).innerText()
  const drawerAuthEdit = await drawer(page).getByRole('button', { name: /编\s*辑/ }).count()
  record(
    'ui-drawer-authorized-fields',
    ['授权协议', 'CC-BY-4.0', '来源', 'https://smoke.example.com/source/owner-authorized', '署名文案', 'owner 公开已授权 BGM 署名', '已授权'].every((t) => drawerAuthText.includes(t)) &&
      drawerAuthEdit === 1,
    drawerAuthText.replace(/\n/g, ' ').slice(0, 150),
  )
  await closeDrawer(page)

  await page.getByRole('button', { name: 'owner 未授权公开 BGM', exact: true }).click()
  await drawer(page).waitFor({ timeout: 8000 })
  const drawerUnauthText = await drawer(page).innerText()
  record(
    'ui-drawer-unauthorized-warning',
    drawerUnauthText.includes('公开 BGM 缺少授权信息') &&
      drawerUnauthText.includes('缺授权') &&
      (drawerUnauthText.match(/未填写/g) ?? []).length >= 3 &&
      (await drawer(page).getByRole('button', { name: /编\s*辑/ }).count()) === 1,
    drawerUnauthText.replace(/\n/g, ' ').slice(0, 150),
  )
  await closeDrawer(page)

  await setView(page, 'list')
  const listHeader = await page.locator('.ant-table-thead').innerText()
  const rowAuthorized = await page.locator('.ant-table-tbody tr').filter({ hasText: 'owner 公开已授权 BGM' }).first().innerText()
  const rowTransition = await page.locator('.ant-table-tbody tr').filter({ hasText: 'owner 公开转场' }).first().innerText()
  const rowUnauthorized = await page.locator('.ant-table-tbody tr').filter({ hasText: 'owner 未授权公开 BGM' }).first().innerText()
  record(
    'ui-list-license-column',
    listHeader.includes('授权') &&
      rowAuthorized.includes('CC-BY-4.0') &&
      rowTransition.includes('—') &&
      !rowTransition.includes('未填写') &&
      rowUnauthorized.includes('缺授权'),
    `${rowTransition.replace(/\s+/g, ' ').slice(0, 100)}`,
  )
  await setView(page, 'grid')

  // 表单必填校验（公开 BGM）
  await openCreate(page)
  const defaultSwitch = await modal(page).getByRole('switch').getAttribute('aria-checked')
  await field(page, '名称').fill('UI 公开 BGM')
  await field(page, '文件地址').fill('https://smoke.example.com/ui-public.mp3')
  await clickSave(page)
  await modal(page).locator('.ant-form-item-explain-error').first().waitFor({ timeout: 5000 })
  const missingUiErrors = await errorsOf(page)
  const afterMissingUi = listOf(await beApi(ownerAuth.token, 'GET', '/asset-library/')).map((a) => a.name)
  record(
    'ui-form-public-bgm-validation',
    defaultSwitch === 'true' &&
      missingUiErrors.length === 3 &&
      missingUiErrors.some((e) => e.includes('公开 BGM 必须填写授权协议')) &&
      missingUiErrors.some((e) => e.includes('公开 BGM 必须填写来源')) &&
      missingUiErrors.some((e) => e.includes('公开 BGM 必须填写署名文案')) &&
      !afterMissingUi.includes('UI 公开 BGM'),
    missingUiErrors.join(' | '),
  )

  await field(page, '授权协议').fill('   ')
  await clickSave(page)
  await page.waitForTimeout(350)
  const activeId = await page.evaluate(() => document.activeElement?.id ?? '')
  const licenseId = await field(page, '授权协议').getAttribute('id')
  record(
    'ui-whitespace-blocked-and-focused',
    activeId !== '' && activeId === licenseId && (await errorsOf(page)).some((e) => e.includes('公开 BGM 必须填写授权协议')),
    `active=${activeId} license=${licenseId}`,
  )

  // 真实后端 400 data.errors → 表单字段映射（拦截改写请求去掉授权字段，客户端校验仍通过）
  await field(page, '授权协议').fill('CC-BY-4.0')
  await field(page, '来源').fill(' https://smoke.example.com/source/ui ')
  await field(page, '署名文案').fill(' UI 署名 ')
  let intercepted = 0
  const rewriteRoute = async (route) => {
    const req = route.request()
    if (req.method() !== 'POST') return route.continue()
    intercepted += 1
    const body = JSON.parse(req.postData() || '{}')
    body.license = ''
    body.source = ''
    body.attribution = ''
    return route.continue({ postData: JSON.stringify(body) })
  }
  await page.route('**/api/asset-library/', rewriteRoute)
  await clickSave(page)
  await modal(page).getByText('公开 BGM 素材必须填写授权信息。').first().waitFor({ timeout: 10000 })
  const backendErrors = await errorsOf(page)
  const retained = {
    license: await field(page, '授权协议').inputValue(),
    source: await field(page, '来源').inputValue(),
    attribution: await field(page, '署名文案').inputValue(),
  }
  const namesAfter400 = listOf(await beApi(ownerAuth.token, 'GET', '/asset-library/')).map((a) => a.name)
  await page.unroute('**/api/asset-library/', rewriteRoute)
  record(
    'ui-backend-400-maps-fields-keeps-input',
    intercepted === 1 &&
      backendErrors.length === 3 &&
      backendErrors.every((e) => e.includes('公开 BGM 素材必须填写授权信息')) &&
      retained.license === 'CC-BY-4.0' &&
      retained.source === ' https://smoke.example.com/source/ui ' &&
      retained.attribution === ' UI 署名 ' &&
      (await modal(page).isVisible()) &&
      !namesAfter400.includes('UI 公开 BGM'),
    `intercepted=${intercepted} errors=${backendErrors.length} retained=${JSON.stringify(retained)}`,
  )

  await clickSave(page)
  await waitSaved(page)
  const backendCreated = listOf(await beApi(ownerAuth.token, 'GET', '/asset-library/')).find((a) => a.name === 'UI 公开 BGM')
  record(
    'ui-create-success-persists-backend',
    backendCreated?.license === 'CC-BY-4.0' &&
      backendCreated?.source === 'https://smoke.example.com/source/ui' &&
      backendCreated?.attribution === 'UI 署名' &&
      backendCreated?.is_public === true &&
      backendCreated?.owner === ownerUser.id,
    JSON.stringify({ l: backendCreated?.license, s: backendCreated?.source, a: backendCreated?.attribution }),
  )
  const uiCardLic = await ownerCard('UI 公开 BGM').locator('.sp-lib-lic').innerText().catch(() => '')
  record('ui-created-card-shows-license', uiCardLic === 'CC-BY-4.0', uiCardLic)

  // 编辑回填 + 更新真实落库
  await page.getByRole('button', { name: 'UI 公开 BGM', exact: true }).click()
  await drawer(page).waitFor({ timeout: 8000 })
  await drawer(page).getByRole('button', { name: /编\s*辑/ }).click()
  await modal(page).waitFor({ timeout: 8000 })
  const backfill = {
    license: await field(page, '授权协议').inputValue(),
    source: await field(page, '来源').inputValue(),
    attribution: await field(page, '署名文案').inputValue(),
  }
  await field(page, '署名文案').fill('UI 更新署名')
  await clickSave(page)
  await waitSaved(page)
  const backendEdited = listOf(await beApi(ownerAuth.token, 'GET', '/asset-library/')).find((a) => a.name === 'UI 公开 BGM')
  await page.getByRole('button', { name: 'UI 公开 BGM', exact: true }).click()
  await drawer(page).waitFor({ timeout: 8000 })
  const drawerEditedText = await drawer(page).innerText()
  await closeDrawer(page)
  record(
    'ui-edit-backfill-and-update',
    backfill.license === 'CC-BY-4.0' &&
      backfill.source === 'https://smoke.example.com/source/ui' &&
      backfill.attribution === 'UI 署名' &&
      backendEdited?.attribution === 'UI 更新署名' &&
      drawerEditedText.includes('UI 更新署名'),
    `backfill=${JSON.stringify(backfill)} after=${backendEdited?.attribution}`,
  )

  // owner 把未授权公开 BGM 改私有：公开缺授权拦截 → 关公开后保存成功
  await openEdit(page, 'owner 未授权公开 BGM')
  await clickSave(page)
  await modal(page).locator('.ant-form-item-explain-error').first().waitFor({ timeout: 5000 })
  const demoteErrors = await errorsOf(page)
  await modal(page).getByRole('switch').click()
  await clickSave(page)
  await waitSaved(page)
  const demoted = listOf(await beApi(ownerAuth.token, 'GET', '/asset-library/')).find((a) => a.id === ids.owner_unauthorized_public)
  record(
    'ui-owner-demotes-unauthorized-public',
    demoteErrors.length === 3 && demoted?.is_public === false,
    `errors=${demoteErrors.length} is_public=${demoted?.is_public}`,
  )

  // ================= 3. UI：other（非 owner） =================
  const other = await newUserContext(browser, otherAuth)
  const otherPage = other.page
  await openLibrary(otherPage)
  const otherCards = await cardNamesOf(otherPage)
  record(
    'ui-other-visibility',
    otherCards.includes('owner 公开已授权 BGM') &&
      otherCards.includes('other 私有 BGM') &&
      otherCards.includes('other 未授权公开 BGM') &&
      otherCards.includes('other 公开已授权 BGM') &&
      otherCards.includes('UI 公开 BGM') &&
      !otherCards.includes('owner 私有 BGM') &&
      !otherCards.includes('owner 未授权公开 BGM'),
    `cards=${otherCards.length}`,
  )
  const otherOthersCardText = await otherPage.locator('.sp-lib-card').filter({ hasText: 'owner 公开已授权 BGM' }).first().innerText()
  const otherOwnCardText = await otherPage.locator('.sp-lib-card').filter({ hasText: 'other 私有 BGM' }).first().innerText()
  record(
    'ui-grid-readonly-hint',
    otherOthersCardText.includes('只读') && !otherOwnCardText.includes('只读'),
    `others=${otherOthersCardText.includes('只读')} own=${otherOwnCardText.includes('只读')}`,
  )

  await otherPage.getByRole('button', { name: 'owner 公开已授权 BGM', exact: true }).click()
  await drawer(otherPage).waitFor({ timeout: 8000 })
  const otherReadonlyText = await drawer(otherPage).innerText()
  record(
    'ui-other-readonly-on-others-item',
    otherReadonlyText.includes('CC-BY-4.0') &&
      otherReadonlyText.includes('只读（仅属主可编辑）') &&
      (await drawer(otherPage).getByRole('button', { name: /编\s*辑/ }).count()) === 0 &&
      (await drawer(otherPage).getByRole('button', { name: '删除素材' }).count()) === 0,
    otherReadonlyText.replace(/\n/g, ' ').slice(0, 140),
  )
  await closeDrawer(otherPage)

  await otherPage.getByRole('button', { name: 'other 私有 BGM', exact: true }).click()
  await drawer(otherPage).waitFor({ timeout: 8000 })
  const otherPrivateText = await drawer(otherPage).innerText()
  record(
    'ui-other-owns-private-editable',
    otherPrivateText.includes('私有（不要求授权）') &&
      (otherPrivateText.match(/未填写/g) ?? []).length >= 3 &&
      (await drawer(otherPage).getByRole('button', { name: /编\s*辑/ }).count()) === 1,
    otherPrivateText.replace(/\n/g, ' ').slice(0, 140),
  )
  await closeDrawer(otherPage)

  await otherPage.getByRole('button', { name: 'other 未授权公开 BGM', exact: true }).click()
  await drawer(otherPage).waitFor({ timeout: 8000 })
  const otherUnauthText = await drawer(otherPage).innerText()
  record(
    'ui-other-sees-own-unauthorized',
    otherUnauthText.includes('公开 BGM 缺少授权信息') &&
      otherUnauthText.includes('缺授权') &&
      (await drawer(otherPage).getByRole('button', { name: /编\s*辑/ }).count()) === 1,
    otherUnauthText.replace(/\n/g, ' ').slice(0, 140),
  )
  await closeDrawer(otherPage)

  await setView(otherPage, 'list')
  const otherRowAuthorized = otherPage.locator('.ant-table-tbody tr').filter({ hasText: 'owner 公开已授权 BGM' }).first()
  const otherRowOwn = otherPage.locator('.ant-table-tbody tr').filter({ hasText: 'other 私有 BGM' }).first()
  const otherRowAuthorizedText = await otherRowAuthorized.innerText()
  const otherRowOwnText = await otherRowOwn.innerText()
  record(
    'ui-list-readonly-vs-editable',
    otherRowAuthorizedText.includes('只读') &&
      (await otherRowAuthorized.getByRole('button', { name: /编\s*辑/ }).count()) === 0 &&
      otherRowOwnText.includes('编辑') &&
      otherRowOwnText.includes('删除'),
    `authorized="${otherRowAuthorizedText.replace(/\s+/g, ' ').slice(0, 100)}" own="${otherRowOwnText.replace(/\s+/g, ' ').slice(0, 100)}"`,
  )

  // ================= 4. UI：平台管理员（无豁免） =================
  const admin = await newUserContext(browser, adminAuth)
  const adminPage = admin.page
  await openLibrary(adminPage)
  const adminCards = await cardNamesOf(adminPage)
  record(
    'ui-admin-no-exemption',
    adminCards.includes('owner 公开已授权 BGM') &&
      adminCards.includes('other 公开已授权 BGM') &&
      adminCards.includes('UI 公开 BGM') &&
      !adminCards.includes('owner 私有 BGM') &&
      !adminCards.includes('owner 未授权公开 BGM') &&
      !adminCards.includes('other 私有 BGM') &&
      !adminCards.includes('other 未授权公开 BGM'),
    `cards=${adminCards.length}`,
  )
  await adminPage.getByRole('button', { name: 'other 公开已授权 BGM', exact: true }).click()
  await drawer(adminPage).waitFor({ timeout: 8000 })
  const adminReadonlyText = await drawer(adminPage).innerText()
  record(
    'ui-admin-readonly-on-others-item',
    adminReadonlyText.includes('只读（仅属主可编辑）') &&
      (await drawer(adminPage).getByRole('button', { name: /编\s*辑/ }).count()) === 0,
  )
  await closeDrawer(adminPage)

  // ================= 5. 改私有后对其他角色隐藏 =================
  const otherGetDemoted = await beApi(otherAuth.token, 'GET', `/asset-library/${ids.owner_unauthorized_public}/`)
  const adminGetDemoted = await beApi(adminAuth.token, 'GET', `/asset-library/${ids.owner_unauthorized_public}/`)
  const otherListAfter = listOf(await beApi(otherAuth.token, 'GET', '/asset-library/')).map((a) => a.name)
  record(
    'api-demoted-hidden-from-others',
    otherGetDemoted.status === 404 &&
      adminGetDemoted.status === 404 &&
      !otherListAfter.includes('owner 未授权公开 BGM'),
    `other=${otherGetDemoted.status} admin=${adminGetDemoted.status}`,
  )

  const allErrors = [...owner.pageErrors, ...other.pageErrors, ...admin.pageErrors]
  record('no-page-errors', allErrors.length === 0, allErrors.join(' | ').slice(0, 300))
  await owner.ctx.close()
  await other.ctx.close()
  await admin.ctx.close()
} catch (err) {
  record('fatal', false, err?.stack?.slice(0, 1000) ?? String(err))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
