/**
 * 素材库 BGM 授权字段消费冒烟（mock 模式，无需后端，change frontend-asset-library-bgm-license-consumption）。
 *
 * 覆盖：
 * 1. 展示：网格 BGM 授权协议/缺授权标记、详情抽屉三字段与占位（未填写）/授权状态、列表视图「授权」列。
 * 2. 表单：新建默认 BGM + 公开；公开 BGM 缺字段/纯空白阻止提交并定位字段、不落库；
 *    补全保存、编辑回填、清空必填字段拦截；私有 BGM 无授权可保存、非 BGM 公开无授权可保存；
 *    私有补全授权后改公开；提交前 trim。
 * 3. mock API：公开 BGM 缺字段 400（data.errors 三字段）/省略 is_public 默认公开校验/
 *    PATCH 清空字段 400/私有改公开缺字段 400/匿名 401/成功响应字段透传。
 * 4. 可见性：未授权公开 BGM 与私有 BGM 对非 owner（含平台管理员）列表不含、详情/写 404；
 *    非 owner 写已授权公开条目 403；owner 可见自己的未授权公开与私有条目并可改私有；
 *    UI 非 owner 只读（无编辑/删除入口）、owner 可编辑。
 *
 * 用法：node tests/asset_library_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行（由 scripts/smoke_mock.mjs 启动）。
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5199'
const EDGE = EDGE_PATH
const ADMIN = { id: 1, username: 'admin', email: 'a@b.c', is_platform_admin: true }
const OTHER = { id: 9, username: 'other9', email: 'o9@example.com', is_platform_admin: false }

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const modal = (page) => page.locator('.ant-modal:visible').filter({ hasText: /新增素材|编辑素材/ })
// antd 6 Drawer 关闭后 portal 根节点（.ant-drawer，fixed inset:0）仍留在 DOM，用 -open 类判断开关
const drawer = (page) => page.locator('.ant-drawer-open')
const field = (page, label) => modal(page).getByLabel(label, { exact: true })
const errorsOf = (page) => modal(page).locator('.ant-form-item-explain-error').allInnerTexts()

async function spa(page, path) {
  await page.evaluate((p) => {
    history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await page.waitForTimeout(450)
}

async function switchUser(page, user) {
  await page.evaluate(async (u) => {
    const raw = JSON.parse(localStorage.getItem('shortplay-auth'))
    raw.state.user = u
    localStorage.setItem('shortplay-auth', JSON.stringify(raw))
    const { useAuthStore } = await import('/src/stores/authStore.ts')
    useAuthStore.setState({ user: u })
    window.__spBillingMock?.setUser(u)
  }, user)
  await page.waitForTimeout(200)
}

async function apiCall(page, action, payload = {}) {
  return page.evaluate(
    async ({ action, payload }) => {
      const { assetLibraryApi } = await import('/src/api/resources.ts')
      const { http } = await import('/src/api/client.ts')
      try {
        if (action === 'list') return { ok: true, data: await assetLibraryApi.list() }
        if (action === 'create') return { ok: true, data: await assetLibraryApi.create(payload) }
        if (action === 'update') return { ok: true, data: await assetLibraryApi.update(payload.id, payload.data) }
        if (action === 'get') return { ok: true, data: await http.get(`/asset-library/${payload.id}/`) }
        if (action === 'patch') return { ok: true, data: await http.patch(`/asset-library/${payload.id}/`, payload.data) }
        if (action === 'delete') return { ok: true, data: await http.delete(`/asset-library/${payload.id}/`) }
        throw new Error(`unknown action ${action}`)
      } catch (e) {
        const r = e?.response
        return { ok: false, status: r?.status, data: r?.data }
      }
    },
    { action, payload },
  )
}

const byName = (list, name) => list.find((a) => a.name === name)

async function openCreate(page) {
  await page.getByRole('button', { name: /新增素材/ }).first().click()
  await modal(page).waitFor({ timeout: 5000 })
  await modal(page).locator('.ant-modal-title').getByText('新增素材', { exact: true }).waitFor({ timeout: 3000 })
}

async function openEdit(page, name) {
  await page.getByRole('button', { name, exact: true }).click()
  await drawer(page).waitFor({ timeout: 5000 })
  await drawer(page).getByRole('button', { name: /编\s*辑/ }).click()
  await modal(page).waitFor({ timeout: 5000 })
  await modal(page).locator('.ant-modal-title').getByText('编辑素材', { exact: true }).waitFor({ timeout: 3000 })
}

async function clickSave(page) {
  await modal(page).getByRole('button', { name: /保\s*存/ }).click()
}

async function waitSaved(page) {
  await modal(page).waitFor({ state: 'hidden', timeout: 8000 })
  await page.waitForTimeout(350)
}

async function closeModal(page) {
  await modal(page).getByRole('button', { name: /取\s*消/ }).click()
  await modal(page).waitFor({ state: 'hidden', timeout: 5000 })
}

async function closeDrawer(page) {
  await drawer(page).locator('.ant-drawer-close').click()
  await drawer(page).waitFor({ state: 'hidden', timeout: 5000 })
}

async function refreshLibrary(page) {
  await spa(page, '/create')
  await spa(page, '/assets?tab=public')
  await page.getByRole('heading', { name: '公共素材库' }).waitFor({ timeout: 10_000 })
  // 固定 sleep 在并发/慢机器上会读到尚未渲染完成的空列表：等待首张卡片出现再断言
  await page.locator('.sp-lib-card').first().waitFor({ timeout: 10_000 })
}

async function setView(page, view) {
  // Segmented：grid / list
  await page.locator('.ant-segmented-item').nth(view === 'list' ? 1 : 0).click()
  await page.waitForTimeout(300)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript((u) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', refreshToken: 'mock-refresh', user: u },
      version: 0,
    }))
  }, ADMIN)
  const page = await ctx.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.stack || e.message}`))

  await page.goto(`${base}/assets?tab=public`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '公共素材库' }).waitFor({ timeout: 10_000 })
  await page.locator('.sp-lib-card').first().waitFor({ timeout: 10_000 })

  // ---------- 1. 展示 ----------
  const seedBgmCard = page.locator('.sp-lib-card').filter({ hasText: '紧张悬疑 BGM' }).first()
  const seedLicText = await seedBgmCard.locator('.sp-lib-lic').innerText().catch(() => '')
  record('seed-grid-bgm-shows-license', seedLicText === 'CC-BY-4.0', seedLicText)

  await page.getByRole('button', { name: '紧张悬疑 BGM', exact: true }).click()
  await drawer(page).waitFor({ timeout: 5000 })
  const drawerText = await drawer(page).innerText()
  record(
    'seed-drawer-shows-license-fields',
    ['授权协议', 'CC-BY-4.0', '来源', '内置素材库（Mock 示例）', '署名文案', '紧张悬疑 BGM · 示例署名', '已授权'].every((t) => drawerText.includes(t)),
    drawerText.replace(/\n/g, ' ').slice(0, 160),
  )
  await closeDrawer(page)

  await page.getByRole('button', { name: '闪白转场', exact: true }).click()
  await drawer(page).waitFor({ timeout: 5000 })
  const nonBgmText = await drawer(page).innerText()
  const placeholderCount = (nonBgmText.match(/未填写/g) ?? []).length
  record('seed-drawer-non-bgm-placeholders', placeholderCount >= 3 && !nonBgmText.includes('已授权'), `未填写×${placeholderCount}`)
  await closeDrawer(page)

  // 注入一条 100 字符 license 的公开 BGM，验证列表「授权」列省略号不溢出
  await page.evaluate(() =>
    window.__spAssetLibraryMock?.inject({
      name: '长协议 BGM',
      asset_type: 'BGM',
      file_url: 'https://example.test/long-license.mp3',
      is_public: true,
      owner: 1,
      license: `CC-BY-4.0-${'X'.repeat(90)}`,
      source: 'https://example.test/long-src',
      attribution: '长协议署名',
    }),
  )
  await refreshLibrary(page)

  await setView(page, 'list')
  const headerText = await page.locator('.ant-table-thead').innerText()
  const bgmRowText = await page.locator('.ant-table-tbody tr').filter({ hasText: '紧张悬疑 BGM' }).first().innerText()
  const transRowText = await page.locator('.ant-table-tbody tr').filter({ hasText: '闪白转场' }).first().innerText()
  record(
    'list-view-license-column',
    headerText.includes('授权') && bgmRowText.includes('CC-BY-4.0') && transRowText.includes('—') && !transRowText.includes('未填写'),
    `${headerText.replace(/\s+/g, ' ')} / ${transRowText.replace(/\s+/g, ' ').slice(0, 120)}`,
  )
  const ellipsis = await page.evaluate(() => {
    const ths = [...document.querySelectorAll('.ant-table-thead th')]
    const idx = ths.findIndex((th) => th.textContent?.includes('授权'))
    const rows = [...document.querySelectorAll('.ant-table-tbody tr')]
    const row = rows.find((r) => r.textContent?.includes('长协议 BGM'))
    const td = row?.querySelectorAll('td')[idx]
    const span = td?.querySelector('.sp-lib-lic')
    if (!td || !span) return null
    const cs = getComputedStyle(span)
    const tr = td.getBoundingClientRect()
    const sr = span.getBoundingClientRect()
    return {
      display: cs.display,
      overflow: cs.overflow,
      textOverflow: cs.textOverflow,
      within: sr.right <= tr.right + 1,
      truncated: span.scrollWidth > span.clientWidth,
    }
  })
  record(
    'list-long-license-ellipsis',
    ellipsis?.display === 'inline-block' &&
      ellipsis.overflow === 'hidden' &&
      ellipsis.textOverflow === 'ellipsis' &&
      ellipsis.within &&
      ellipsis.truncated,
    JSON.stringify(ellipsis),
  )
  await setView(page, 'grid')

  // ---------- 2. 表单校验与创建 ----------
  await openCreate(page)
  const defaultSwitch = await modal(page).getByRole('switch').getAttribute('aria-checked')
  const defaultModalText = await modal(page).innerText()
  record('create-defaults-bgm-public', defaultModalText.includes('BGM') && defaultSwitch === 'true', `switch=${defaultSwitch}`)

  await field(page, '名称').fill('   ')
  await field(page, '文件地址').fill('https://example.test/smoke-public.mp3')
  await clickSave(page)
  await modal(page).locator('.ant-form-item-explain-error').first().waitFor({ timeout: 5000 })
  const blankNameErrors = await errorsOf(page)
  record('ui-name-whitespace-blocked', blankNameErrors.some((e) => e.includes('请填写名称')), blankNameErrors.join(' | '))

  await field(page, '名称').fill('冒烟公开 BGM')
  await clickSave(page)
  await modal(page).getByText('公开 BGM 必须填写授权协议').first().waitFor({ timeout: 5000 })
  await page.waitForTimeout(200)
  const missingErrors = await errorsOf(page)
  const afterMissing = await apiCall(page, 'list')
  record(
    'create-public-bgm-missing-blocked',
    missingErrors.length === 3 &&
      missingErrors.some((e) => e.includes('公开 BGM 必须填写授权协议')) &&
      missingErrors.some((e) => e.includes('公开 BGM 必须填写来源')) &&
      missingErrors.some((e) => e.includes('公开 BGM 必须填写署名文案')) &&
      !byName(afterMissing.data, '冒烟公开 BGM'),
    missingErrors.join(' | '),
  )

  await field(page, '授权协议').fill('   ')
  await clickSave(page)
  await page.waitForTimeout(300)
  const activeId = await page.evaluate(() => document.activeElement?.id ?? '')
  const licenseId = await field(page, '授权协议').getAttribute('id')
  const blankErrors = await errorsOf(page)
  record(
    'create-whitespace-blocked-and-focused',
    blankErrors.some((e) => e.includes('公开 BGM 必须填写授权协议')) && activeId !== '' && activeId === licenseId,
    `active=${activeId} / license=${licenseId}`,
  )

  await field(page, '授权协议').fill(' CC-BY-4.0 ')
  await field(page, '来源').fill(' https://example.test/src ')
  await field(page, '署名文案').fill(' 冒烟署名 ')
  await clickSave(page)
  await waitSaved(page)
  const afterCreate = await apiCall(page, 'list')
  const created = byName(afterCreate.data, '冒烟公开 BGM')
  record(
    'create-public-bgm-success-trimmed',
    created &&
      created.license === 'CC-BY-4.0' &&
      created.source === 'https://example.test/src' &&
      created.attribution === '冒烟署名' &&
      created.is_public === true &&
      created.owner === 1,
    JSON.stringify(created),
  )
  const createdCard = page.locator('.sp-lib-card').filter({ hasText: '冒烟公开 BGM' }).first()
  record('created-card-visible-with-license', (await createdCard.innerText()).includes('CC-BY-4.0'))

  // 编辑回填 + 更新
  await page.getByRole('button', { name: '冒烟公开 BGM', exact: true }).click()
  await drawer(page).waitFor({ timeout: 5000 })
  await drawer(page).getByRole('button', { name: /编\s*辑/ }).click()
  await modal(page).waitFor({ timeout: 5000 })
  const backfill = {
    license: await field(page, '授权协议').inputValue(),
    source: await field(page, '来源').inputValue(),
    attribution: await field(page, '署名文案').inputValue(),
  }
  record(
    'edit-backfill-license-fields',
    backfill.license === 'CC-BY-4.0' && backfill.source === 'https://example.test/src' && backfill.attribution === '冒烟署名',
    JSON.stringify(backfill),
  )
  await field(page, '署名文案').fill('更新后的署名')
  await clickSave(page)
  await waitSaved(page)
  const afterEdit = byName((await apiCall(page, 'list')).data, '冒烟公开 BGM')
  record('edit-updates-attribution', afterEdit?.attribution === '更新后的署名', afterEdit?.attribution)

  // 清空必填字段被拦截
  await page.getByRole('button', { name: '冒烟公开 BGM', exact: true }).click()
  await drawer(page).waitFor({ timeout: 5000 })
  await drawer(page).getByRole('button', { name: /编\s*辑/ }).click()
  await modal(page).waitFor({ timeout: 5000 })
  await field(page, '授权协议').fill('')
  await clickSave(page)
  await modal(page).locator('.ant-form-item-explain-error').first().waitFor({ timeout: 5000 })
  const clearErrors = await errorsOf(page)
  record('edit-clear-license-blocked', clearErrors.some((e) => e.includes('公开 BGM 必须填写授权协议')), clearErrors.join(' | '))
  await closeModal(page)

  // 私有 BGM 无授权可保存
  await openCreate(page)
  await modal(page).getByRole('switch').click()
  await field(page, '名称').fill('冒烟私有 BGM')
  await field(page, '文件地址').fill('https://example.test/smoke-private.mp3')
  await clickSave(page)
  await waitSaved(page)
  const privateBgm = byName((await apiCall(page, 'list')).data, '冒烟私有 BGM')
  record(
    'create-private-bgm-without-license',
    privateBgm && privateBgm.is_public === false && privateBgm.license === '' && privateBgm.source === '' && privateBgm.attribution === '',
    JSON.stringify(privateBgm),
  )

  // 非 BGM 公开无授权可保存
  await openCreate(page)
  await modal(page).getByLabel('类型', { exact: true }).click()
  await page.locator('.ant-select-dropdown:visible').getByText('转场', { exact: true }).click()
  await field(page, '名称').fill('冒烟公开转场')
  await field(page, '文件地址').fill('https://example.test/smoke-transition.mp3')
  await clickSave(page)
  await waitSaved(page)
  const publicTrans = byName((await apiCall(page, 'list')).data, '冒烟公开转场')
  record(
    'create-public-non-bgm-without-license',
    publicTrans && publicTrans.asset_type === 'TRANSITION' && publicTrans.is_public === true && publicTrans.license === '',
    JSON.stringify(publicTrans),
  )

  // 私有 BGM 补全授权后改公开（先触发缺字段校验）
  await openEdit(page, '冒烟私有 BGM')
  await modal(page).getByRole('switch').click()
  await clickSave(page)
  await modal(page).locator('.ant-form-item-explain-error').first().waitFor({ timeout: 5000 })
  const privateToPublicErrors = await errorsOf(page)
  record('private-to-public-requires-license', privateToPublicErrors.length === 3, privateToPublicErrors.join(' | '))
  await field(page, '授权协议').fill('CC0-1.0')
  await field(page, '来源').fill('https://example.test/private-src')
  await field(page, '署名文案').fill('私有转公开署名')
  await clickSave(page)
  await waitSaved(page)
  const promoted = byName((await apiCall(page, 'list')).data, '冒烟私有 BGM')
  record(
    'private-to-public-with-license-succeeds',
    promoted?.is_public === true && promoted.license === 'CC0-1.0' && promoted.attribution === '私有转公开署名',
    JSON.stringify(promoted),
  )

  // ---------- 3. mock API 校验形状 ----------
  const apiMissing = await apiCall(page, 'create', {
    name: 'API缺授权公开BGM', asset_type: 'BGM', file_url: 'https://e.test/x.mp3', metadata: {}, thumbnail_url: '',
  })
  const apiMissingKeys = Object.keys(apiMissing.data?.errors ?? {}).sort()
  record(
    'api-public-bgm-missing-400-default-public',
    !apiMissing.ok &&
      apiMissing.status === 400 &&
      apiMissingKeys.join(',') === 'attribution,license,source' &&
      String(apiMissing.data?.errors?.license?.[0] ?? '').includes('公开 BGM 素材必须填写授权信息'),
    `${apiMissing.status} ${JSON.stringify(apiMissing.data)}`,
  )
  const fieldErrMap = await page.evaluate(async () => {
    const { assetLibraryApi } = await import('/src/api/resources.ts')
    const { getFieldErrors } = await import('/src/api/client.ts')
    try {
      await assetLibraryApi.create({ name: '字段映射探测', asset_type: 'BGM', file_url: 'https://e.test/f.mp3', metadata: {}, thumbnail_url: '' })
      return {}
    } catch (e) {
      return getFieldErrors(e)
    }
  })
  record(
    'getFieldErrors-maps-backend-errors',
    Object.keys(fieldErrMap).sort().join(',') === 'attribution,license,source' &&
      fieldErrMap.license?.[0] === '公开 BGM 素材必须填写授权信息。',
    JSON.stringify(fieldErrMap),
  )
  const apiPrivate = await apiCall(page, 'create', {
    name: 'API私有BGM', asset_type: 'BGM', file_url: 'https://e.test/p.mp3', is_public: false, metadata: {}, thumbnail_url: '',
  })
  const apiTrans = await apiCall(page, 'create', {
    name: 'API公开转场', asset_type: 'TRANSITION', file_url: 'https://e.test/t.mp3', metadata: {}, thumbnail_url: '',
  })
  record('api-private-and-non-bgm-allowed', apiPrivate.ok && apiPrivate.data?.license === '' && apiTrans.ok, `private=${apiPrivate.ok} trans=${apiTrans.ok}`)

  const targetPublic = byName((await apiCall(page, 'list')).data, '冒烟公开 BGM')
  const apiClear = await apiCall(page, 'patch', { id: targetPublic.id, data: { license: '   ' } })
  record(
    'api-patch-clear-license-400',
    !apiClear.ok && apiClear.status === 400 && Object.keys(apiClear.data?.errors ?? {}).join(',') === 'license',
    `${apiClear.status} ${JSON.stringify(apiClear.data)}`,
  )
  const apiPromoteFail = await apiCall(page, 'patch', { id: apiPrivate.data.id, data: { is_public: true } })
  const apiPromoteOk = await apiCall(page, 'patch', {
    id: apiPrivate.data.id,
    data: { is_public: true, license: 'CC-BY-4.0', source: 'https://e.test/s', attribution: 'API 署名' },
  })
  record(
    'api-private-to-public-400-then-200',
    !apiPromoteFail.ok &&
      apiPromoteFail.status === 400 &&
      Object.keys(apiPromoteFail.data?.errors ?? {}).sort().join(',') === 'attribution,license,source' &&
      apiPromoteOk.ok &&
      apiPromoteOk.data?.is_public === true,
    `${apiPromoteFail.status} -> ${apiPromoteOk.ok}`,
  )

  const apiBlankName = await apiCall(page, 'create', {
    name: '   ', asset_type: 'BGM', file_url: 'https://e.test/n.mp3', license: 'CC-BY-4.0', source: 's', attribution: 'a', metadata: {}, thumbnail_url: '',
  })
  const apiBadType = await apiCall(page, 'create', {
    name: '坏类型', asset_type: 'NOPE', file_url: 'https://e.test/t.mp3', metadata: {}, thumbnail_url: '',
  })
  const apiBadUrl = await apiCall(page, 'create', {
    name: '坏地址', asset_type: 'TRANSITION', file_url: 'not-a-url', metadata: {}, thumbnail_url: '',
  })
  const apiPatchBlankName = await apiCall(page, 'patch', { id: targetPublic.id, data: { name: '   ' } })
  const apiPatchBadUrl = await apiCall(page, 'patch', { id: targetPublic.id, data: { file_url: 'not-a-url' } })
  record(
    'api-field-format-validation',
    !apiBlankName.ok && apiBlankName.status === 400 && Object.keys(apiBlankName.data?.errors ?? {}).join(',') === 'name' &&
      !apiBadType.ok && apiBadType.status === 400 && Object.keys(apiBadType.data?.errors ?? {}).join(',') === 'asset_type' &&
      !apiBadUrl.ok && apiBadUrl.status === 400 && Object.keys(apiBadUrl.data?.errors ?? {}).join(',') === 'file_url' &&
      !apiPatchBlankName.ok && apiPatchBlankName.status === 400 && Object.keys(apiPatchBlankName.data?.errors ?? {}).join(',') === 'name' &&
      !apiPatchBadUrl.ok && apiPatchBadUrl.status === 400 && Object.keys(apiPatchBadUrl.data?.errors ?? {}).join(',') === 'file_url',
    `${apiBlankName.status}/${apiBadType.status}/${apiBadUrl.status}/${apiPatchBlankName.status}/${apiPatchBadUrl.status}`,
  )

  // 后端合法枚举 SFX 可创建；license≤100 / source≤500 / null 拒绝与 DRF allow_null=False 同构
  const apiSfx = await apiCall(page, 'create', {
    name: 'API 音效 SFX', asset_type: 'SFX', file_url: 'https://e.test/sfx.mp3', metadata: {}, thumbnail_url: '',
  })
  const apiLongLicense = await apiCall(page, 'create', {
    name: '超长协议 BGM', asset_type: 'BGM', file_url: 'https://e.test/long-lic.mp3', is_public: true,
    license: 'x'.repeat(101), source: 'https://e.test/s', attribution: '署名', metadata: {}, thumbnail_url: '',
  })
  const apiLongSource = await apiCall(page, 'create', {
    name: '超长来源 BGM', asset_type: 'BGM', file_url: 'https://e.test/long-src.mp3', is_public: true,
    license: 'CC-BY-4.0', source: 'x'.repeat(501), attribution: '署名', metadata: {}, thumbnail_url: '',
  })
  const apiNullFields = await apiCall(page, 'create', {
    name: 'null 字段转场', asset_type: 'TRANSITION', file_url: 'https://e.test/null.mp3', metadata: {},
    thumbnail_url: null, license: null, source: null, attribution: null,
  })
  const apiPatchLongLicense = await apiCall(page, 'patch', { id: targetPublic.id, data: { license: 'x'.repeat(101) } })
  record(
    'api-sfx-length-null-validation',
    apiSfx.ok && apiSfx.data?.asset_type === 'SFX' &&
      !apiLongLicense.ok && apiLongLicense.status === 400 && Object.keys(apiLongLicense.data?.errors ?? {}).join(',') === 'license' &&
      !apiLongSource.ok && apiLongSource.status === 400 && Object.keys(apiLongSource.data?.errors ?? {}).join(',') === 'source' &&
      !apiNullFields.ok && apiNullFields.status === 400 &&
      Object.keys(apiNullFields.data?.errors ?? {}).sort().join(',') === 'attribution,license,source,thumbnail_url' &&
      !apiPatchLongLicense.ok && apiPatchLongLicense.status === 400 && Object.keys(apiPatchLongLicense.data?.errors ?? {}).join(',') === 'license',
    `sfx=${apiSfx.ok} len=${apiLongLicense.status}/${apiLongSource.status}/${apiPatchLongLicense.status} null=${apiNullFields.status}`,
  )

  await page.evaluate(() => window.__spAssetLibraryMock?.setAnonymous(true))
  const anonList = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    try {
      await http.get('/asset-library/', { optionalEndpoint: true })
      return { ok: true, status: 200 }
    } catch (e) {
      return { ok: false, status: e?.response?.status }
    }
  })
  await page.evaluate(() => window.__spAssetLibraryMock?.setAnonymous(false))
  record('api-anonymous-401', !anonList.ok && anonList.status === 401, `${anonList.status}`)

  // ---------- 4. 可见性与只读 ----------
  const injected = await page.evaluate(() => {
    const mock = window.__spAssetLibraryMock
    return {
      unauthorized: mock.inject({ name: '他人未授权公开 BGM', asset_type: 'BGM', file_url: 'https://e.test/u.mp3', is_public: true, owner: 9, license: '', source: '', attribution: '' }),
      privateOther: mock.inject({ name: '他人私有 BGM', asset_type: 'BGM', file_url: 'https://e.test/p9.mp3', is_public: false, owner: 9, license: '', source: '', attribution: '' }),
      authorized: mock.inject({ name: '他人已授权公开 BGM', asset_type: 'BGM', file_url: 'https://e.test/a9.mp3', is_public: true, owner: 9, license: 'CC-BY-4.0', source: 'https://e.test/s', attribution: '他人署名' }),
    }
  })

  // 平台管理员（id=1）无豁免：看不到他人私有 / 未授权公开
  const adminList = await apiCall(page, 'list')
  const adminNames = adminList.data.map((a) => a.name)
  record(
    'admin-list-excludes-other-private-and-unauthorized',
    !adminNames.includes('他人未授权公开 BGM') && !adminNames.includes('他人私有 BGM') && adminNames.includes('他人已授权公开 BGM'),
    `count=${adminNames.length}`,
  )
  const adminGetUnauthorized = await apiCall(page, 'get', { id: injected.unauthorized.id })
  const adminGetPrivate = await apiCall(page, 'get', { id: injected.privateOther.id })
  const adminPatchAuthorized = await apiCall(page, 'patch', { id: injected.authorized.id, data: { name: '管理员改名' } })
  const adminDeleteAuthorized = await apiCall(page, 'delete', { id: injected.authorized.id })
  const adminPatchUnauthorized = await apiCall(page, 'patch', { id: injected.unauthorized.id, data: { name: '管理员改名' } })
  record(
    'admin-non-owner-404-and-403',
    !adminGetUnauthorized.ok && adminGetUnauthorized.status === 404 &&
      !adminGetPrivate.ok && adminGetPrivate.status === 404 &&
      !adminPatchAuthorized.ok && adminPatchAuthorized.status === 403 &&
      !adminDeleteAuthorized.ok && adminDeleteAuthorized.status === 403 &&
      !adminPatchUnauthorized.ok && adminPatchUnauthorized.status === 404,
    `get=${adminGetUnauthorized.status}/${adminGetPrivate.status} patch=${adminPatchAuthorized.status}/${adminPatchUnauthorized.status} del=${adminDeleteAuthorized.status}`,
  )

  await refreshLibrary(page)
  const adminCardNames = await page.locator('.sp-lib-card .sp-lib-card__name').allInnerTexts()
  record(
    'admin-ui-hides-unauthorized-and-private',
    !adminCardNames.includes('他人未授权公开 BGM') && !adminCardNames.includes('他人私有 BGM') && adminCardNames.includes('他人已授权公开 BGM'),
    `cards=${adminCardNames.length}`,
  )
  const adminOtherCardText = await page.locator('.sp-lib-card').filter({ hasText: '他人已授权公开 BGM' }).first().innerText()
  const adminOwnCardText = await page.locator('.sp-lib-card').filter({ hasText: '冒烟公开 BGM' }).first().innerText()
  record(
    'grid-card-readonly-hint',
    adminOtherCardText.includes('只读') && !adminOwnCardText.includes('只读'),
    `other=${adminOtherCardText.includes('只读')} own=${adminOwnCardText.includes('只读')}`,
  )
  await page.getByRole('button', { name: '他人已授权公开 BGM', exact: true }).click()
  await drawer(page).waitFor({ timeout: 5000 })
  const adminDrawerText = await drawer(page).innerText()
  const adminEditCount = await drawer(page).getByRole('button', { name: /编\s*辑/ }).count()
  const adminDeleteCount = await drawer(page).getByRole('button', { name: '删除素材' }).count()
  record(
    'admin-ui-non-owner-readonly',
    adminDrawerText.includes('只读（仅属主可编辑）') && adminEditCount === 0 && adminDeleteCount === 0,
    `edit=${adminEditCount} delete=${adminDeleteCount}`,
  )
  await closeDrawer(page)

  // 属主 other（id=9）：可见自己的私有/未授权公开，可编辑；种子（owner=1）对 other 只读
  await switchUser(page, OTHER)
  await refreshLibrary(page)
  const otherList = await apiCall(page, 'list')
  const otherNames = otherList.data.map((a) => a.name)
  record(
    'owner-list-includes-own-private-and-unauthorized',
    otherNames.includes('他人未授权公开 BGM') && otherNames.includes('他人私有 BGM') && otherNames.includes('他人已授权公开 BGM'),
    `count=${otherNames.length}`,
  )
  const otherCardNames = await page.locator('.sp-lib-card .sp-lib-card__name').allInnerTexts()
  record('owner-ui-shows-own-private-and-unauthorized', otherCardNames.includes('他人未授权公开 BGM') && otherCardNames.includes('他人私有 BGM'))

  await page.getByRole('button', { name: '他人私有 BGM', exact: true }).click()
  await drawer(page).waitFor({ timeout: 5000 })
  const otherPrivateDrawer = await drawer(page).innerText()
  const ownerEditVisible = (await drawer(page).getByRole('button', { name: /编\s*辑/ }).count()) === 1
  record(
    'owner-drawer-private-placeholders-and-editable',
    otherPrivateDrawer.includes('未填写') && otherPrivateDrawer.includes('私有（不要求授权）') && ownerEditVisible,
    otherPrivateDrawer.replace(/\n/g, ' ').slice(0, 120),
  )
  await closeDrawer(page)

  // owner 把自己未授权公开 BGM 改私有：公开缺授权拦截 → 关公开后保存成功
  await openEdit(page, '他人未授权公开 BGM')
  await clickSave(page)
  await modal(page).locator('.ant-form-item-explain-error').first().waitFor({ timeout: 5000 })
  const ownerMissing = await errorsOf(page)
  await modal(page).getByRole('switch').click()
  await clickSave(page)
  await waitSaved(page)
  const demoted = (await apiCall(page, 'get', { id: injected.unauthorized.id })).data
  record(
    'owner-unauthorized-public-blocked-then-demoted',
    ownerMissing.length === 3 && demoted?.is_public === false,
    `errors=${ownerMissing.length} is_public=${demoted?.is_public}`,
  )

  // owner 对他人（owner=1）公开条目只读（列表已超过一页，先搜索定位）
  await page.getByLabel('搜索素材').fill('紧张悬疑 BGM')
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: '紧张悬疑 BGM', exact: true }).click()
  await drawer(page).waitFor({ timeout: 5000 })
  const otherReadonly = await drawer(page).innerText()
  record(
    'owner-ui-readonly-on-others-item',
    otherReadonly.includes('只读（仅属主可编辑）') && (await drawer(page).getByRole('button', { name: /编\s*辑/ }).count()) === 0,
  )
  await closeDrawer(page)

  // owner PATCH 自己已授权公开条目成功；管理员对已授权公开条目 403
  const ownerPatchOwn = await apiCall(page, 'patch', { id: injected.authorized.id, data: { attribution: 'owner 更新署名' } })
  record('owner-patch-own-authorized-public', ownerPatchOwn.ok && ownerPatchOwn.data?.attribution === 'owner 更新署名', JSON.stringify(ownerPatchOwn.data?.attribution))

  // 抽屉预览类型分派：SFX/AUDIO 走试听（非 <video>），IMAGE 走图片预览（非 <video>）
  await switchUser(page, ADMIN)
  await refreshLibrary(page)
  await page.evaluate(() => {
    const mock = window.__spAssetLibraryMock
    mock.inject({ name: '抽屉试听音效', asset_type: 'SFX', file_url: 'https://e.test/sfx.mp3', is_public: true, owner: 1 })
    mock.inject({ name: '抽屉试听音频', asset_type: 'AUDIO', file_url: 'https://e.test/audio.mp3', is_public: true, owner: 1 })
    mock.inject({ name: '抽屉预览图片', asset_type: 'IMAGE', file_url: 'https://e.test/image.png', is_public: true, owner: 1 })
    mock.inject({ name: '抽屉背景图', asset_type: 'BG_IMAGE', file_url: 'https://e.test/bg.png', is_public: true, owner: 1 })
    mock.inject({ name: '抽屉转场视频', asset_type: 'TRANSITION', file_url: 'https://e.test/transition.mp4', is_public: true, owner: 1 })
  })
  await refreshLibrary(page)
  const imageCardCover = await page
    .locator('.sp-lib-card')
    .filter({ hasText: '抽屉预览图片' })
    .first()
    .locator('.sp-lib-cover img')
    .getAttribute('src')
  record(
    'grid-cover-image-type-uses-file-url',
    imageCardCover === 'https://e.test/image.png',
    String(imageCardCover),
  )
  await page.getByRole('button', { name: '抽屉试听音效', exact: true }).click()
  await drawer(page).waitFor({ timeout: 5000 })
  const sfxPreview = {
    audioBlock: (await drawer(page).locator('.sp-lib-drawer__audio').count()) === 1,
    audio: (await drawer(page).locator('audio').count()) === 1,
    video: (await drawer(page).locator('video').count()) === 0,
  }
  await closeDrawer(page)
  await page.getByRole('button', { name: '抽屉试听音频', exact: true }).click()
  await drawer(page).waitFor({ timeout: 5000 })
  const audioPreview = {
    audioBlock: (await drawer(page).locator('.sp-lib-drawer__audio').count()) === 1,
    video: (await drawer(page).locator('video').count()) === 0,
  }
  await closeDrawer(page)
  await page.getByRole('button', { name: '抽屉预览图片', exact: true }).click()
  await drawer(page).waitFor({ timeout: 5000 })
  const imagePreview = {
    img: (await drawer(page).locator('img[alt="抽屉预览图片"]').count()) === 1,
    video: (await drawer(page).locator('video').count()) === 0,
  }
  await closeDrawer(page)
  await page.getByRole('button', { name: '抽屉背景图', exact: true }).click()
  await drawer(page).waitFor({ timeout: 5000 })
  const bgImagePreview = {
    img: (await drawer(page).locator('img[alt="抽屉背景图"]').count()) === 1,
    video: (await drawer(page).locator('video').count()) === 0,
  }
  await closeDrawer(page)
  await page.getByRole('button', { name: '抽屉转场视频', exact: true }).click()
  await drawer(page).waitFor({ timeout: 5000 })
  const videoPreview = {
    video: (await drawer(page).locator('video').count()) === 1,
    audioBlock: (await drawer(page).locator('.sp-lib-drawer__audio').count()) === 0,
  }
  await closeDrawer(page)
  record(
    'drawer-preview-sfx-audio-image',
    sfxPreview.audioBlock && sfxPreview.audio && sfxPreview.video &&
      audioPreview.audioBlock && audioPreview.video &&
      imagePreview.img && imagePreview.video &&
      bgImagePreview.img && bgImagePreview.video &&
      videoPreview.video && videoPreview.audioBlock,
    JSON.stringify({ sfxPreview, audioPreview, imagePreview, bgImagePreview, videoPreview }),
  )
  await refreshLibrary(page)
  const adminAfter = await apiCall(page, 'list')
  const adminAfterNames = adminAfter.data.map((a) => a.name)
  record(
    'demoted-item-hidden-from-admin',
    !adminAfterNames.includes('他人未授权公开 BGM') && !adminAfterNames.includes('他人私有 BGM') && adminAfterNames.includes('他人已授权公开 BGM'),
    `count=${adminAfterNames.length}`,
  )

  record('no-page-errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300))
  await ctx.close()
} catch (err) {
  record('fatal', false, err?.stack?.slice(0, 800) ?? String(err))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
