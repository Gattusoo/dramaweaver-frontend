/**
 * 灵感库前端消费冒烟（mock 模式，无需后端）。
 *
 * 覆盖 change frontend-inspiration-library-consumption 任务 2.1–2.6 / 3.1：
 * 1. 入口：/create 灵感区入口、/studio/:id 左栏入口、/inspirations 直达与深链、未登录登录提示
 * 2. 列表字段（内容/分类中文标签/来源/评分/使用次数只读/所属/时间）与 -rating,-created_at 排序
 * 3. 筛选：范围全部/本剧/全局、play 选择器、分类、关键词（q 匹配 content/category 原始值）、
 *    空态区分无数据 / 筛选无结果 / 未选短剧 / 非成员
 * 4. 管理员 CRUD：新建全局/短剧灵感（URL play 默认值）、编辑只 PATCH content/category/rating、
 *    删除确认（AsyncPopconfirm）与刷新、表单校验（空/超长/评分越界）、服务端错误提示
 * 5. 普通用户：无写权限时新建按钮禁用并说明原因、非成员空态、非管理员新建表单无「全局灵感」选项、
 *    创建者本人 / 本剧 editor / 只读成员 / 管理员的维护按钮启用态
 * 6. API 级权限矩阵与校验：owner/editor/viewer/非成员/管理员 + GLOBAL 读/写 + 400/403/404 文案
 *
 * 用法：node tests/inspiration_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行（smoke_mock runner 自动起）。
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5199'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const ADMIN = { id: 1, username: 'admin', email: 'a@b.c', is_platform_admin: true }
const CREATOR2 = { id: 2, username: 'creator', email: 'c2@example.com', is_platform_admin: false }
const OUTSIDER7 = { id: 7, username: 'visitor7', email: 'v7@example.com', is_platform_admin: false }

async function newPage(browser, user, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport })
  await context.addInitScript((auth) => {
    if (auth) {
      localStorage.setItem('shortplay-auth', JSON.stringify({
        state: { token: 'mock-access', refreshToken: 'mock-refresh', user: auth },
        version: 0,
      }))
    } else {
      localStorage.removeItem('shortplay-auth')
    }
  }, user)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.stack || e.message || String(e)))
  return { context, page, errors }
}

const waitRowCount = (page, n, timeout = 10000) =>
  page.waitForFunction((count) => document.body.innerText.includes(`共 ${count} 条`), n, { timeout })
const waitBodyText = (page, text, timeout = 10000) =>
  page.waitForFunction((t) => document.body.innerText.includes(t), text, { timeout })
const waitNoBodyText = (page, text, timeout = 10000) =>
  page.waitForFunction((t) => !document.body.innerText.includes(t), text, { timeout })
const waitQuery = (page, key, value, timeout = 8000) =>
  page.waitForFunction(([k, v]) => new URL(location.href).searchParams.get(k) === v, [key, value], { timeout })
const visibleModal = (page) => page.locator('.ant-modal:visible')

async function pickSegment(page, label) {
  await page.locator('.sp-toolbar .ant-segmented-item-label').filter({ hasText: new RegExp(`^${label}$`) }).click()
}
async function pickOption(page, comboboxName, optionText) {
  await page.getByRole('combobox', { name: comboboxName }).click()
  await page.locator('.ant-select-dropdown:visible').getByText(optionText, { exact: true }).click()
}
async function rowsText(page) {
  return page.locator('.ant-table-tbody tr.ant-table-row').evaluateAll((els) => els.map((el) => el.innerText))
}
async function waitToast(page, text) {
  await page.getByText(text, { exact: true }).first().waitFor({ timeout: 8000 })
}
// 站内 SPA 跳转（保留 mock 模块级状态，避免整页 reload 重置种子/成员改动）
async function spaGo(page, path) {
  await page.evaluate((p) => {
    window.history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
}

const GLOBAL_CONTENT = '冒烟全局灵感：首集钩子必须在前十秒出现，结尾留悬念'
const GLOBAL_EDITED = '冒烟全局灵感（已编辑）：首集钩子必须在前十秒出现，结尾留悬念'
const PLAY_CONTENT = '冒烟短剧灵感：弃妃身份信物提前到第二集揭晓'
const SERVER_ERR_CONTENT = '冒烟服务端错误：非成员提交应被拒绝'
const GLOBAL_VIA_PLAY_CONTENT = '冒烟回归：URL 带 play 时全局视图新建默认全局灵感'

for (let i = 0; i < 50; i++) {
  try {
    const res = await fetch(base)
    if (res.ok) break
  } catch {
    /* dev server not ready */
  }
  await sleep(200)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  // ================= A. 未登录提示 + 入口 =================
  const guest = await newPage(browser, null)
  await guest.page.goto(`${base}/inspirations`, { waitUntil: 'domcontentloaded' })
  await guest.page.getByText('请先登录', { exact: false }).first().waitFor({ timeout: 15000 })
  record(
    'guest-login-prompt',
    (await guest.page.getByRole('heading', { name: '灵感库', level: 1 }).count()) === 1 &&
      (await guest.page.locator('.ant-table').count()) === 0 &&
      (await guest.page.getByRole('button', { name: /新建灵感/ }).count()) === 0,
    guest.page.url(),
  )
  await guest.context.close()

  const admin = await newPage(browser, ADMIN)
  const page = admin.page
  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  const entryLink = page.locator('a.cr-insp-link')
  await entryLink.waitFor({ timeout: 15000 })
  record('create-entry-href', (await entryLink.getAttribute('href')) === '/inspirations?scope=all', await entryLink.getAttribute('href'))
  await entryLink.click()
  await page.getByRole('heading', { name: '灵感库', level: 1 }).waitFor({ timeout: 15000 })
  await waitRowCount(page, 8)
  await waitQuery(page, 'scope', 'all')
  record('create-entry-navigates', true, page.url())

  // 取种子短剧标题用于断言（不硬编码文案）
  const titles = await page.evaluate(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const list = await playsApi.list()
    return Object.fromEntries(list.map((p) => [p.id, p.title]))
  })
  const hasTitles = typeof titles[1] === 'string' && typeof titles[2] === 'string'

  // StudioNavigator 左栏入口：带 play 深链，落在「全部」范围（本剧 + 全局）
  await page.goto(`${base}/studio/1`, { waitUntil: 'domcontentloaded' })
  await page.locator('.sp-nav').waitFor({ timeout: 15000 })
  const studioLink = page.locator('.sp-nav a[aria-label="灵感库"]')
  await studioLink.waitFor({ timeout: 8000 })
  const studioHref = await studioLink.getAttribute('href')
  await studioLink.click()
  await page.getByRole('heading', { name: '灵感库', level: 1 }).waitFor({ timeout: 15000 })
  await waitQuery(page, 'play', '1')
  await waitRowCount(page, 6)
  const segSelected = await page.locator('.sp-toolbar .ant-segmented-item-selected').innerText()
  const playSelected = await page.locator('.sp-toolbar .ant-select').first().locator('.ant-select-content').innerText()
  record(
    'studio-entry-deeplink',
    studioHref === '/inspirations?play=1&scope=all' && segSelected === '全部' && hasTitles && playSelected === titles[1],
    `href=${studioHref} seg=${segSelected} play=${playSelected} title=${titles[1]}`,
  )

  // ================= B. 列表字段 / 排序 / 筛选 / 空态 =================
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitRowCount(page, 6)
  const rows = await rowsText(page)
  const firstRow = page.locator('.ant-table-tbody tr.ant-table-row').first()
  const firstRating = await firstRow.locator('td').nth(3).locator('.sp-insp-rating').getAttribute('aria-label')
  const firstUsed = (await firstRow.locator('td').nth(4).innerText()).trim()
  const firstTime = (await firstRow.locator('td').nth(6).innerText()).replace(/\s+/g, ' ').trim()
  const rowGlobal = await page.locator('tr.ant-table-row', { hasText: '每集结尾先抛出' }).innerText()
  const rowAgent = await page.locator('tr.ant-table-row', { hasText: '对白去书面化' }).innerText()
  record(
    'list-order-and-fields',
    rows[0]?.includes('雨夜天台对峙') &&
      rows[1]?.includes('每集结尾先抛出') &&
      firstRating === '评分 5' &&
      firstUsed === '3' &&
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(firstTime) &&
      rowGlobal.includes('剧情反转') &&
      rowGlobal.includes('全局') &&
      rowGlobal.includes('手动') &&
      rowAgent.includes('助手沉淀') &&
      rowAgent.includes('对白'),
    `order=${rows[0]?.slice(0, 10)}|${rows[1]?.slice(0, 10)} rating=${firstRating} used=${firstUsed} time=${firstTime}`,
  )

  // scope=global：仅全局；play 选择器禁用
  await pickSegment(page, '全局')
  await waitQuery(page, 'scope', 'global')
  await waitRowCount(page, 3)
  await waitBodyText(page, '全局场景模板')
  await waitNoBodyText(page, '雨夜天台对峙')
  const playDisabled = await page.locator('.sp-toolbar .ant-select').first().evaluate((el) => el.classList.contains('ant-select-disabled'))
  record('scope-global', playDisabled, `url=${page.url()}`)

  // scope=play：仅本剧
  await pickSegment(page, '本剧')
  await waitQuery(page, 'scope', 'play')
  await waitRowCount(page, 3)
  await waitBodyText(page, '共创对白')
  await waitNoBodyText(page, '全局场景模板')
  record('scope-play', true, page.url())

  // 清空 play：本剧视图回退到全部（scope 重置 all），避免无效组合
  await pickOption(page, '选择短剧', '全部短剧')
  await waitQuery(page, 'play', null)
  await waitQuery(page, 'scope', 'all')
  await waitRowCount(page, 8)
  record('clear-play-resets-scope', true, page.url())

  // play=1 + all：公开合并 本剧 + 全局
  await pickOption(page, '选择短剧', titles[1])
  await waitQuery(page, 'play', '1')
  await waitRowCount(page, 6)
  const merged = await rowsText(page)
  record(
    'scope-all-merged-order',
    merged.length === 6 && merged[0]?.includes('雨夜天台对峙') && merged[1]?.includes('每集结尾先抛出'),
    `n=${merged.length}`,
  )

  // 本剧模式但未选短剧 → 空态提示选择短剧
  await page.goto(`${base}/inspirations?scope=play`, { waitUntil: 'domcontentloaded' })
  await waitBodyText(page, '请选择短剧')
  record('empty-select-play', (await page.locator('.ant-table').count()) === 0)

  // 分类筛选
  await page.goto(`${base}/inspirations`, { waitUntil: 'domcontentloaded' })
  await waitRowCount(page, 8)
  await pickOption(page, '按分类筛选', '对白')
  await waitRowCount(page, 2)
  await waitBodyText(page, '对白去书面化')
  await waitBodyText(page, '共创对白')
  await waitNoBodyText(page, '雨夜天台对峙')
  record('filter-category', true)

  // 关键词 q 匹配 content / category 原始值
  await pickOption(page, '按分类筛选', '全部分类')
  await page.getByLabel('搜索灵感').fill('plot_twist')
  await waitRowCount(page, 2)
  await waitBodyText(page, '弃妃翻盘钩子')
  await page.getByLabel('搜索灵感').fill('雨夜')
  await waitRowCount(page, 1)
  await waitBodyText(page, '雨夜天台对峙')
  record('search-content-and-raw-category', true)

  // 筛选无结果空态 + 清除筛选
  await page.getByLabel('搜索灵感').fill('不存在的关键词xyz')
  await waitRowCount(page, 0)
  await waitBodyText(page, '没有符合筛选条件的灵感')
  await page.getByRole('button', { name: '清除筛选' }).click()
  await waitRowCount(page, 8)
  const cleared = await page.getByLabel('搜索灵感').inputValue()
  record('empty-filter-and-clear', cleared === '', `input="${cleared}"`)

  // ================= C. 管理员 CRUD / 校验 / 服务端错误 =================
  await page.goto(`${base}/inspirations?scope=global`, { waitUntil: 'domcontentloaded' })
  await waitRowCount(page, 3)
  await page.getByRole('button', { name: /新建灵感/ }).click()
  let modal = visibleModal(page)
  await modal.getByText('新建灵感', { exact: true }).waitFor({ timeout: 8000 })
  const defaultPlay = await modal.locator('.ant-select').first().locator('.ant-select-content').innerText()
  await modal.getByLabel('灵感内容').fill(GLOBAL_CONTENT)
  await modal.getByRole('combobox', { name: '灵感分类' }).click()
  await page.locator('.ant-select-dropdown:visible').getByText('场景', { exact: true }).click()
  await modal.getByLabel('评分').fill('5')
  await modal.getByRole('button', { name: /保\s*存/ }).click()
  await waitToast(page, '灵感已创建')
  await waitRowCount(page, 4)
  await waitBodyText(page, GLOBAL_CONTENT)
  const createdRow = await page.locator('tr.ant-table-row', { hasText: GLOBAL_CONTENT }).innerText()
  record('create-global', defaultPlay === '全局灵感（全员可读）' && createdRow.includes('场景') && createdRow.includes('全局'), `default=${defaultPlay}`)

  // 编辑：所属只读；只 PATCH content/category/rating
  const editRow = page.locator('tr.ant-table-row', { hasText: GLOBAL_CONTENT })
  await editRow.getByRole('button', { name: /编\s*辑/ }).click()
  modal = visibleModal(page)
  await modal.getByText('编辑灵感', { exact: true }).waitFor({ timeout: 8000 })
  const editPlayValue = await modal.locator('input[disabled]').first().inputValue()
  const editModalText = await modal.innerText()
  await modal.getByLabel('灵感内容').fill(GLOBAL_EDITED)
  await modal.getByLabel('评分').fill('4')
  await modal.getByRole('button', { name: /保\s*存/ }).click()
  await waitToast(page, '灵感已保存')
  await waitBodyText(page, GLOBAL_EDITED)
  await waitNoBodyText(page, GLOBAL_CONTENT)
  const editedRating = await page.locator('tr.ant-table-row', { hasText: GLOBAL_EDITED }).locator('.sp-insp-rating').getAttribute('aria-label')
  const saved = await page.evaluate(async (content) => {
    const { inspirationApi } = await import('/src/api/inspiration.ts')
    const list = await inspirationApi.list()
    return list.find((r) => r.content === content) ?? null
  }, GLOBAL_EDITED)
  record(
    'edit-global-readonly-fields',
    editPlayValue === '全局灵感（全员可读）' &&
      editModalText.includes('来源：手动') &&
      editModalText.includes('使用次数：0') &&
      editedRating === '评分 4' &&
      saved?.play === null && saved?.source === 'manual' && saved?.used_count === 0 && saved?.rating === 4 && saved?.category === 'scene',
    `play=${editPlayValue} rating=${editedRating} saved=${JSON.stringify(saved ? { play: saved.play, source: saved.source, used: saved.used_count, rating: saved.rating, category: saved.category } : null)}`,
  )

  // 新建短剧灵感：URL play=2 默认选中该剧；列表出现所属标签
  await page.goto(`${base}/inspirations?play=2&scope=all`, { waitUntil: 'domcontentloaded' })
  await waitRowCount(page, 5)
  await page.getByRole('button', { name: /新建灵感/ }).click()
  modal = visibleModal(page)
  await modal.getByText('新建灵感', { exact: true }).waitFor({ timeout: 8000 })
  const playDefault = await modal.locator('.ant-select').first().locator('.ant-select-content').innerText()
  await modal.getByLabel('灵感内容').fill(PLAY_CONTENT)
  await modal.getByRole('button', { name: /保\s*存/ }).click()
  await waitToast(page, '灵感已创建')
  await waitRowCount(page, 6)
  const playRow = await page.locator('tr.ant-table-row', { hasText: PLAY_CONTENT }).innerText()
  record('create-play-default-from-url', hasTitles && playDefault === titles[2] && playRow.includes(titles[2]) && playRow.includes('其他'), `default=${playDefault} expect=${titles[2]}`)

  // 删除确认（AsyncPopconfirm）：成功后条目消失、总数减一
  const playRowLoc = page.locator('tr.ant-table-row', { hasText: PLAY_CONTENT })
  await playRowLoc.getByRole('button', { name: /删\s*除/ }).click()
  const pop = page.locator('.ant-popover:visible')
  await pop.getByText('删除后不可恢复，确定删除这条灵感吗？').waitFor({ timeout: 5000 })
  await pop.getByRole('button', { name: /删\s*除/ }).click()
  await waitToast(page, '灵感已删除')
  await waitNoBodyText(page, PLAY_CONTENT)
  await waitRowCount(page, 5)
  record('delete-confirm-and-refresh', true)

  // 表单校验：空内容 / 超长 / 评分越界
  await page.getByRole('button', { name: /新建灵感/ }).click()
  modal = visibleModal(page)
  await modal.getByText('新建灵感', { exact: true }).waitFor({ timeout: 8000 })
  await modal.getByRole('button', { name: /保\s*存/ }).click()
  await modal.getByText('灵感内容不能为空', { exact: true }).waitFor({ timeout: 5000 })
  await modal.getByLabel('灵感内容').fill('a'.repeat(2001))
  await modal.getByRole('button', { name: /保\s*存/ }).click()
  await modal.getByText('灵感内容不能超过 2000 字', { exact: true }).waitFor({ timeout: 5000 })
  await modal.getByLabel('灵感内容').fill('校验测试内容：合法长度')
  await modal.getByLabel('评分').fill('9')
  await modal.getByRole('button', { name: /保\s*存/ }).click()
  await modal.getByText('评分须为 1-5 的整数', { exact: true }).waitFor({ timeout: 5000 })
  await modal.getByRole('button', { name: /取\s*消/ }).click()
  await visibleModal(page).waitFor({ state: 'hidden', timeout: 5000 })
  await waitRowCount(page, 5)
  record('form-validation', true)

  // 服务端错误：模态内切换身份为非成员后提交，展示后端 detail 且模态保持打开
  await page.getByRole('button', { name: /新建灵感/ }).click()
  modal = visibleModal(page)
  await modal.getByText('新建灵感', { exact: true }).waitFor({ timeout: 8000 })
  await modal.getByLabel('灵感内容').fill(SERVER_ERR_CONTENT)
  await page.evaluate(() => {
    window.__spBillingMock?.setUser({ id: 7, username: 'visitor7', is_platform_admin: false })
  })
  await modal.getByRole('button', { name: /保\s*存/ }).click()
  const serverErrShown = await page
    .getByText('对该短剧只有只读权限，不能创建灵感', { exact: true })
    .first()
    .waitFor({ timeout: 8000 })
    .then(() => true)
    .catch(() => false)
  const modalStillOpen = (await visibleModal(page).count()) === 1
  record('server-error-detail-in-modal', serverErrShown && modalStillOpen, `shown=${serverErrShown} open=${modalStillOpen}`)
  await page.evaluate(() => {
    window.__spBillingMock?.reset()
  })
  await modal.getByRole('button', { name: /取\s*消/ }).click()
  await visibleModal(page).waitFor({ state: 'hidden', timeout: 5000 })

  // 回归（review blocker）：URL 仍带 play 时切到全局视图，新建默认必须是「全局灵感（全员可读）」并 POST play=null
  // （整页 goto 重置 mock 模块状态，全局种子 3 条 → 新建后 4 条）
  await page.goto(`${base}/inspirations?play=1&scope=global`, { waitUntil: 'domcontentloaded' })
  await waitRowCount(page, 3)
  await page.getByRole('button', { name: /新建灵感/ }).click()
  modal = visibleModal(page)
  await modal.getByText('新建灵感', { exact: true }).waitFor({ timeout: 8000 })
  const globalWithPlayDefault = await modal.locator('.ant-select').first().locator('.ant-select-content').innerText()
  await modal.getByLabel('灵感内容').fill(GLOBAL_VIA_PLAY_CONTENT)
  await modal.getByRole('button', { name: /保\s*存/ }).click()
  await waitToast(page, '灵感已创建')
  await waitRowCount(page, 4)
  await waitBodyText(page, GLOBAL_VIA_PLAY_CONTENT)
  const globalViaPlayRow = await page.locator('tr.ant-table-row', { hasText: GLOBAL_VIA_PLAY_CONTENT }).innerText()
  const savedGlobal = await page.evaluate(async (content) => {
    const { inspirationApi } = await import('/src/api/inspiration.ts')
    const list = await inspirationApi.list()
    return list.find((r) => r.content === content) ?? null
  }, GLOBAL_VIA_PLAY_CONTENT)
  record(
    'global-scope-with-play-defaults-global',
    globalWithPlayDefault === '全局灵感（全员可读）' && globalViaPlayRow.includes('全局') && savedGlobal?.play === null && savedGlobal?.user === 1,
    `default=${globalWithPlayDefault} play=${savedGlobal?.play}`,
  )

  // 管理员在指定短剧视图（scope=play）新建：默认仍为当前短剧（新条目落在当前视图可见范围）
  await page.goto(`${base}/inspirations?play=1&scope=play`, { waitUntil: 'domcontentloaded' })
  await waitRowCount(page, 3)
  await page.getByRole('button', { name: /新建灵感/ }).click()
  modal = visibleModal(page)
  await modal.getByText('新建灵感', { exact: true }).waitFor({ timeout: 8000 })
  const playScopedDefault = await modal.locator('.ant-select').first().locator('.ant-select-content').innerText()
  await modal.getByRole('button', { name: /取\s*消/ }).click()
  await visibleModal(page).waitFor({ state: 'hidden', timeout: 5000 })
  record('play-scope-create-defaults-current-play', hasTitles && playScopedDefault === titles[1], `default=${playScopedDefault} expect=${titles[1]}`)

  record('no-page-errors-admin', admin.errors.length === 0, admin.errors.join(' | ').slice(0, 300))
  await admin.context.close()

  // ================= D. 普通用户 UI 权限 =================
  // D1 无任何可写短剧（非成员）：仅全局可见、新建按钮禁用 + 原因 tooltip、非成员空态
  const outsider = await newPage(browser, OUTSIDER7)
  await outsider.page.goto(`${base}/inspirations`, { waitUntil: 'domcontentloaded' })
  await waitRowCount(outsider.page, 3)
  const outsiderBody = await outsider.page.locator('body').innerText()
  const newBtn = outsider.page.getByRole('button', { name: /新建灵感/ })
  const newDisabled = await newBtn.isDisabled()
  await outsider.page.locator('.sp-page-header__extra .ant-space-item span').last().hover()
  const tipShown = await outsider.page
    .locator('.ant-tooltip:visible')
    .getByText('你还没有可写的短剧（需为 owner 或 editor）')
    .waitFor({ timeout: 5000 })
    .then(() => true)
    .catch(() => false)
  const firstRowOut = outsider.page.locator('tr.ant-table-row').first()
  const editDisabled = await firstRowOut.getByRole('button', { name: /编\s*辑/ }).isDisabled()
  await firstRowOut.locator('td').last().locator('.ant-space-item span').first().hover()
  const rowTipShown = await outsider.page
    .locator('.ant-tooltip:visible')
    .getByText('仅创建者本人或平台管理员可维护全局灵感')
    .waitFor({ timeout: 5000 })
    .then(() => true)
    .catch(() => false)
  record(
    'outsider-global-only-and-disabled-create',
    outsiderBody.includes('每集结尾先抛出') && outsiderBody.includes('全局场景模板') && !outsiderBody.includes('雨夜天台对峙') &&
      newDisabled && tipShown && editDisabled && rowTipShown,
    `newDisabled=${newDisabled} tip=${tipShown} editDisabled=${editDisabled} rowTip=${rowTipShown}`,
  )

  await outsider.page.goto(`${base}/inspirations?play=1&scope=play`, { waitUntil: 'domcontentloaded' })
  await waitBodyText(outsider.page, '暂无可查看的灵感')
  record('outsider-play-empty-state', (await outsider.page.locator('.ant-table').count()) === 0 && outsider.errors.length === 0, outsider.errors.join(' | ').slice(0, 200))
  await outsider.context.close()

  // D2 普通用户是某剧 editor：新建表单不含「全局灵感」选项；创建者本人 / 可写成员 / 全局他人条目的按钮启用态
  const creator = await newPage(browser, CREATOR2)
  await creator.page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await creator.page.locator('a.cr-insp-link').waitFor({ timeout: 15000 })
  await creator.page.evaluate(async () => {
    const { state } = await import('/src/mock/adapter.ts')
    const play = state.db.plays.find((p) => p.id === 1)
    play.members.push({ user: 2, username: 'creator', role: 'editor', accepted_at: new Date().toISOString() })
  })
  await creator.page.locator('a.cr-insp-link').click()
  await creator.page.getByRole('heading', { name: '灵感库', level: 1 }).waitFor({ timeout: 15000 })
  await waitRowCount(creator.page, 6)
  // plays 请求与 inspirations 并行，等可写短剧加载后按钮才启用
  await creator.page.waitForFunction(() => {
    const btn = Array.from(document.querySelectorAll('.sp-page-header__extra button')).find((b) => (b.textContent ?? '').includes('新建灵感'))
    return Boolean(btn) && !btn.disabled
  }, null, { timeout: 8000 })
  const cNewBtn = creator.page.getByRole('button', { name: /新建灵感/ })
  const cNewEnabled = !(await cNewBtn.isDisabled())
  await cNewBtn.click()
  const cModal = visibleModal(creator.page)
  await cModal.getByText('新建灵感', { exact: true }).waitFor({ timeout: 8000 })
  const cPlayDefault = await cModal.locator('.ant-select').first().locator('.ant-select-content').innerText()
  await cModal.getByRole('combobox', { name: '所属短剧或全局' }).click()
  const cDropdown = creator.page.locator('.ant-select-dropdown:visible')
  await cDropdown.getByText(titles[1], { exact: true }).waitFor({ timeout: 5000 })
  const cOptionsText = await cDropdown.innerText()
  await creator.page.keyboard.press('Escape')
  await creator.page.waitForTimeout(200)
  await cModal.getByRole('button', { name: /取\s*消/ }).click()
  await visibleModal(creator.page).waitFor({ state: 'hidden', timeout: 5000 })
  record(
    'nonadmin-form-hides-global',
    cNewEnabled && hasTitles && cPlayDefault === titles[1] && cOptionsText.includes(titles[1]) && !cOptionsText.includes('全局'),
    `enabled=${cNewEnabled} default=${cPlayDefault} options=${cOptionsText.replace(/\n/g, ' | ')}`,
  )

  const maintainRow = async (text) => {
    const row = creator.page.locator('tr.ant-table-row', { hasText: text })
    return !(await row.getByRole('button', { name: /编\s*辑/ }).isDisabled())
  }
  const creatorOwnGlobal = await maintainRow('全局场景模板') // id8: user2 创建（非管理员），本人可维护
  const otherGlobal = await maintainRow('每集结尾先抛出') // id1: admin 创建，user2 非管理员 → 禁用
  const memberPlayItem = await maintainRow('雨夜天台对峙') // id3: admin 创建，user2 为 play1 editor → 可维护
  record(
    'nonadmin-maintain-matrix',
    creatorOwnGlobal && !otherGlobal && memberPlayItem,
    `ownGlobal=${creatorOwnGlobal} otherGlobal=${otherGlobal} memberPlay=${memberPlayItem}`,
  )

  // 回归（review blocker）：非管理员在全局视图新建入口禁用并说明原因；对不可写短剧的本剧视图同样禁建且空态无新建 CTA
  await spaGo(creator.page, '/inspirations?scope=global')
  await waitRowCount(creator.page, 3)
  const cGlobalNewDisabled = await creator.page.getByRole('button', { name: /新建灵感/ }).isDisabled()
  await creator.page.locator('.sp-page-header__extra .ant-space-item span').last().hover()
  const cGlobalTip = await creator.page
    .locator('.ant-tooltip:visible')
    .getByText('仅平台管理员可创建全局灵感；请切换到全部或本剧视图新建短剧灵感')
    .waitFor({ timeout: 5000 })
    .then(() => true)
    .catch(() => false)
  record('nonadmin-global-scope-create-disabled', cGlobalNewDisabled && cGlobalTip, `disabled=${cGlobalNewDisabled} tip=${cGlobalTip}`)

  await spaGo(creator.page, '/inspirations?play=2&scope=play')
  await waitBodyText(creator.page, '暂无可查看的灵感')
  const cPlayNewDisabled = await creator.page.getByRole('button', { name: /新建灵感/ }).isDisabled()
  const cPlayNewCount = await creator.page.getByRole('button', { name: /新建灵感/ }).count()
  await creator.page.getByRole('button', { name: /新建灵感/ }).locator('xpath=..').hover()
  const cPlayTip = await creator.page
    .locator('.ant-tooltip:visible')
    .getByText('你对当前短剧没有写权限；请切换到可写的短剧或全部视图')
    .waitFor({ timeout: 5000 })
    .then(() => true)
    .catch(() => false)
  record(
    'nonadmin-unwritable-play-create-disabled',
    cPlayNewDisabled && cPlayNewCount === 1 && cPlayTip && (await creator.page.locator('.ant-table').count()) === 0,
    `disabled=${cPlayNewDisabled} count=${cPlayNewCount} tip=${cPlayTip}`,
  )

  record('no-page-errors-creators', creator.errors.length === 0, creator.errors.join(' | ').slice(0, 300))
  await creator.context.close()

  // ================= E. API 级权限矩阵 / 校验 / 信封文案 =================
  const api = await newPage(browser, ADMIN)
  await api.page.goto(`${base}/inspirations`, { waitUntil: 'domcontentloaded' })
  await api.page.getByRole('heading', { name: '灵感库', level: 1 }).waitFor({ timeout: 15000 })
  const matrix = await api.page.evaluate(async () => {
    const out = []
    const check = (name, ok, detail = '') => out.push({ name, ok: Boolean(ok), detail: String(detail).slice(0, 240) })
    const { http, getErrorMessage } = await import('/src/api/client.ts')
    const { inspirationApi } = await import('/src/api/inspiration.ts')
    const mock = window.__spBillingMock
    if (!mock) return [{ name: 'billing-mock-ready', ok: false, detail: 'window.__spBillingMock missing' }]
    const as = (id, isAdmin = false) => mock.setUser({ id, username: `u${id}`, is_platform_admin: isAdmin })
    const errOf = async (p) => {
      try {
        const data = await p()
        return { status: 0, data, msg: '' }
      } catch (e) {
        return { status: e?.response?.status ?? -1, data: e?.response?.data ?? null, msg: getErrorMessage(e, 'fallback') }
      }
    }

    // 1) user2 建自己的短剧（仅 user2 owner），邀请 user3 editor / user4 viewer
    as(2)
    const playR = await errOf(() => http.post('/plays/', { title: '灵感矩阵他人剧', synopsis: 'x', creator_flow: true }))
    const playId = playR.data?.id
    check('user2-create-play', playR.status === 0 && typeof playId === 'number', `status=${playR.status} play=${playId}`)
    if (typeof playId !== 'number') return out
    for (const [role, uid] of [['editor', 3], ['viewer', 4]]) {
      const inv = await errOf(() => http.post(`/plays/${playId}/invite/`, { role, user_ids: [uid] }))
      const invitation = inv.data?.invitations?.[0]
      if (invitation) await errOf(() => http.post('/plays/invitations/accept/', { invitation_id: invitation.id }))
    }
    const membersR = await errOf(() => http.get(`/plays/${playId}/members/`))
    const roles = (membersR.data?.data ?? []).map((m) => `${m.user}:${m.role}`).sort().join(',')
    check('members-seeded', roles === '2:owner,3:editor,4:viewer', roles)

    // user2（owner）在该剧建 PLAY 级灵感：source 强制 manual、used_count=0
    const created = await errOf(() => inspirationApi.create({ play: playId, category: 'scene', content: '矩阵测试：他人短剧的场景灵感', rating: 4 }))
    const inspId = created.data?.id
    check(
      'owner-create-play-insp',
      created.status === 0 && typeof inspId === 'number' && created.data?.source === 'manual' && created.data?.used_count === 0 && created.data?.user === 2,
      `status=${created.status} insp=${inspId}`,
    )
    if (typeof inspId !== 'number') return out

    // 2) 平台管理员对他人 PLAY 级：可读、不可改/删（后端 _check_write 无管理员绕过；非本剧成员）
    as(1, true)
    const adminRead = await errOf(() => inspirationApi.list({ play: playId }))
    check('admin-read-other-play-insp', adminRead.status === 0 && Array.isArray(adminRead.data) && adminRead.data.some((r) => r.id === inspId), `status=${adminRead.status} n=${adminRead.data?.length}`)
    const adminPatch = await errOf(() => inspirationApi.update(inspId, { content: '管理员越权修改', category: 'scene', rating: 5 }))
    check('admin-no-bypass-patch-play-insp', adminPatch.status === 403 && adminPatch.msg.includes('只读权限'), `status=${adminPatch.status} msg=${adminPatch.msg}`)
    const adminDel = await errOf(() => inspirationApi.remove(inspId))
    check('admin-no-bypass-delete-play-insp', adminDel.status === 403 && adminDel.msg.includes('只读权限'), `status=${adminDel.status} msg=${adminDel.msg}`)

    // 3) editor 可维护他人 PLAY 级并可新建；viewer 只读 403；非成员空集/404
    as(3)
    const editorPatch = await errOf(() => inspirationApi.update(inspId, { content: '编辑者修改的场景灵感', category: 'scene', rating: 5 }))
    check('editor-patch-play-insp', editorPatch.status === 0 && editorPatch.data?.content === '编辑者修改的场景灵感' && editorPatch.data?.rating === 5, `status=${editorPatch.status}`)
    const editorCreate = await errOf(() => inspirationApi.create({ play: playId, category: 'dialogue', content: '编辑者新建的对白灵感', rating: 3 }))
    check('editor-create-play-insp', editorCreate.status === 0 && editorCreate.data?.play === playId && editorCreate.data?.user === 3, `status=${editorCreate.status}`)

    as(4)
    const viewerRead = await errOf(() => inspirationApi.list({ play: playId }))
    check('viewer-read-play-insp', viewerRead.status === 0 && Array.isArray(viewerRead.data) && viewerRead.data.length >= 2, `n=${viewerRead.data?.length}`)
    const viewerPatch = await errOf(() => inspirationApi.update(inspId, { content: '只读成员越权', category: 'scene', rating: 5 }))
    check('viewer-patch-403', viewerPatch.status === 403 && viewerPatch.msg.includes('只读权限'), `status=${viewerPatch.status} msg=${viewerPatch.msg}`)
    const viewerDel = await errOf(() => inspirationApi.remove(inspId))
    check('viewer-delete-403', viewerDel.status === 403 && viewerDel.msg.includes('只读权限'), `status=${viewerDel.status} msg=${viewerDel.msg}`)
    const viewerCreate = await errOf(() => inspirationApi.create({ play: playId, category: 'other', content: '只读成员新建', rating: 3 }))
    check('viewer-create-play-403', viewerCreate.status === 403 && viewerCreate.msg.includes('不能创建灵感'), `status=${viewerCreate.status} msg=${viewerCreate.msg}`)
    const viewerGlobalCreate = await errOf(() => inspirationApi.create({ play: null, category: 'other', content: '普通用户全局', rating: 3 }))
    check('viewer-create-global-403', viewerGlobalCreate.status === 403 && viewerGlobalCreate.msg.includes('仅平台管理员可创建全局灵感'), `status=${viewerGlobalCreate.status} msg=${viewerGlobalCreate.msg}`)

    as(5)
    const outsiderPlay = await errOf(() => inspirationApi.list({ play: playId }))
    check('outsider-play-list-empty', outsiderPlay.status === 0 && outsiderPlay.data.length === 0, `n=${outsiderPlay.data?.length}`)
    const outsiderAll = await errOf(() => inspirationApi.list())
    check('outsider-list-global-only', outsiderAll.status === 0 && outsiderAll.data.length === 3 && outsiderAll.data.every((r) => r.play === null), `n=${outsiderAll.data?.length}`)
    const outsiderDetail = await errOf(() => http.get(`/inspirations/${inspId}/`))
    check('outsider-detail-404', outsiderDetail.status === 404, `status=${outsiderDetail.status} msg=${outsiderDetail.msg}`)
    const outsiderPatch = await errOf(() => inspirationApi.update(inspId, { content: '非成员越权', category: 'scene', rating: 5 }))
    check('outsider-patch-404', outsiderPatch.status === 404, `status=${outsiderPatch.status}`)
    const badPlayQuery = await errOf(() => inspirationApi.list({ play: 'abc' }))
    check('non-digit-play-query-empty', badPlayQuery.status === 0 && badPlayQuery.data.length === 0, `n=${badPlayQuery.data?.length}`)

    // 4) GLOBAL：创建者本人可维护、其他普通用户 403、管理员可维护可新建；管理员可代建 PLAY 级
    as(2)
    const ownGlobalPatch = await errOf(() => inspirationApi.update(8, { content: '全局场景模板（创建者修改）', category: 'scene', rating: 4 }))
    check('creator-patch-own-global', ownGlobalPatch.status === 0 && ownGlobalPatch.data?.rating === 4, `status=${ownGlobalPatch.status}`)
    const otherGlobalPatch = await errOf(() => inspirationApi.update(1, { content: '其他用户越权全局', category: 'plot_twist', rating: 5 }))
    check('nonadmin-patch-other-global-403', otherGlobalPatch.status === 403 && otherGlobalPatch.msg.includes('仅平台管理员可维护全局灵感'), `status=${otherGlobalPatch.status} msg=${otherGlobalPatch.msg}`)
    const nonadminGlobalCreate = await errOf(() => inspirationApi.create({ play: null, category: 'other', content: '普通用户全局创建', rating: 3 }))
    check('nonadmin-create-global-403', nonadminGlobalCreate.status === 403, `status=${nonadminGlobalCreate.status} msg=${nonadminGlobalCreate.msg}`)
    as(1, true)
    const adminOtherGlobalPatch = await errOf(() => inspirationApi.update(8, { content: '全局场景模板（管理员修改）', category: 'scene', rating: 3 }))
    check('admin-patch-other-global', adminOtherGlobalPatch.status === 0 && adminOtherGlobalPatch.data?.content.includes('管理员修改'), `status=${adminOtherGlobalPatch.status}`)
    const adminGlobalCreate = await errOf(() => inspirationApi.create({ play: null, category: 'other', content: '管理员新建全局', rating: 2 }))
    check('admin-create-global', adminGlobalCreate.status === 0 && adminGlobalCreate.data?.play === null && adminGlobalCreate.data?.user === 1, `status=${adminGlobalCreate.status}`)
    const adminPlayCreate = await errOf(() => inspirationApi.create({ play: playId, category: 'other', content: '管理员为他人短剧代建', rating: 2 }))
    check('admin-create-play-insp', adminPlayCreate.status === 0 && adminPlayCreate.data?.play === playId, `status=${adminPlayCreate.status}`)

    // 5) 校验 400（字段错误文案同 DRF；经 getErrorMessage 本地化）
    const blank = await errOf(() => inspirationApi.create({ play: null, category: 'other', content: '   ', rating: 3 }))
    check('validate-blank-content', blank.status === 400 && blank.data?.errors?.content?.[0] === 'This field may not be blank.' && blank.msg === '此项不能为空', `status=${blank.status} msg=${blank.msg}`)
    const missing = await errOf(() => http.post('/inspirations/', { play: null, category: 'other', rating: 3 }))
    check('validate-missing-content', missing.status === 400 && missing.data?.errors?.content?.[0] === 'This field is required.' && missing.msg === '此项必填', `status=${missing.status} msg=${missing.msg}`)
    const tooLong = await errOf(() => inspirationApi.create({ play: null, category: 'other', content: 'a'.repeat(2001), rating: 3 }))
    check('validate-long-content', tooLong.status === 400 && tooLong.data?.errors?.content?.[0] === 'Ensure this field has no more than 2000 characters.' && tooLong.msg === '长度不能超过 2000 个字符', `status=${tooLong.status} msg=${tooLong.msg}`)
    const ratingZero = await errOf(() => inspirationApi.create({ play: null, category: 'other', content: '评分 0', rating: 0 }))
    check('validate-rating-zero', ratingZero.status === 400 && ratingZero.data?.errors?.rating?.[0] === '评分须为 1-5 的整数' && ratingZero.msg === '评分须为 1-5 的整数', `status=${ratingZero.status} msg=${ratingZero.msg}`)
    const ratingSix = await errOf(() => inspirationApi.create({ play: null, category: 'other', content: '评分 6', rating: 6 }))
    check('validate-rating-six', ratingSix.status === 400 && ratingSix.data?.errors?.rating?.[0] === '评分须为 1-5 的整数', `status=${ratingSix.status}`)
    const ratingFloat = await errOf(() => inspirationApi.create({ play: null, category: 'other', content: '评分 3.5', rating: 3.5 }))
    check('validate-rating-float', ratingFloat.status === 400 && ratingFloat.data?.errors?.rating?.[0] === 'A valid integer is required.' && ratingFloat.msg === '请输入数字', `status=${ratingFloat.status} msg=${ratingFloat.msg}`)
    const badCategory = await errOf(() => inspirationApi.create({ play: null, category: 'nope', content: '非法分类', rating: 3 }))
    check('validate-category-choice', badCategory.status === 400 && badCategory.data?.errors?.category?.[0] === '"nope" is not a valid choice.', `status=${badCategory.status} raw=${JSON.stringify(badCategory.data?.errors?.category)}`)
    const badPlay = await errOf(() => inspirationApi.create({ play: 99999, category: 'other', content: '非法短剧', rating: 3 }))
    check('validate-play-pk', badPlay.status === 400 && badPlay.data?.errors?.play?.[0] === 'Invalid pk "99999" - object does not exist.', `status=${badPlay.status} raw=${JSON.stringify(badPlay.data?.errors?.play)}`)
    const patchBlank = await errOf(() => inspirationApi.update(1, { content: '', category: 'plot_twist', rating: 5 }))
    check('validate-patch-blank', patchBlank.status === 400 && patchBlank.data?.errors?.content?.[0] === 'This field may not be blank.', `status=${patchBlank.status}`)
    const patchRating = await errOf(() => inspirationApi.update(1, { content: '合法内容', category: 'plot_twist', rating: 0 }))
    check('validate-patch-rating', patchRating.status === 400 && patchRating.data?.errors?.rating?.[0] === '评分须为 1-5 的整数', `status=${patchRating.status}`)
    // DRF 字段级 min(0)/max(32767) 先于 validate_rating；内容长度按 code point 计数（与后端 Python len 一致）
    const ratingNeg = await errOf(() => inspirationApi.create({ play: null, category: 'other', content: '评分 -1', rating: -1 }))
    check('validate-rating-min-bound', ratingNeg.status === 400 && ratingNeg.data?.errors?.rating?.[0] === 'Ensure this value is greater than or equal to 0.' && ratingNeg.msg === '不能小于 0', `status=${ratingNeg.status} msg=${ratingNeg.msg}`)
    const ratingHuge = await errOf(() => inspirationApi.create({ play: null, category: 'other', content: '评分 32768', rating: 32768 }))
    check('validate-rating-huge-falls-to-range-msg', ratingHuge.status === 400 && ratingHuge.data?.errors?.rating?.[0] === '评分须为 1-5 的整数' && ratingHuge.msg === '评分须为 1-5 的整数', `status=${ratingHuge.status} msg=${ratingHuge.msg}`)
    const emojiContent = '😀'.repeat(1001)
    const emojiCreate = await errOf(() => inspirationApi.create({ play: null, category: 'other', content: emojiContent, rating: 3 }))
    check('validate-emoji-code-point-length', emojiCreate.status === 0 && emojiCreate.data?.id !== undefined && emojiCreate.data?.content === emojiContent, `status=${emojiCreate.status} jsLen=${emojiContent.length}`)
    if (emojiCreate.status === 0 && emojiCreate.data?.id !== undefined) await errOf(() => inspirationApi.remove(emojiCreate.data.id))
    const emojiTooLong = await errOf(() => inspirationApi.create({ play: null, category: 'other', content: '😀'.repeat(2001), rating: 3 }))
    check('validate-emoji-over-2000-code-points', emojiTooLong.status === 400 && emojiTooLong.data?.errors?.content?.[0] === 'Ensure this field has no more than 2000 characters.', `status=${emojiTooLong.status}`)
    return out
  })
  for (const r of matrix) record(`api-${r.name}`, r.ok, r.detail)
  record('no-page-errors-api', api.errors.length === 0, api.errors.join(' | ').slice(0, 300))
  await api.context.close()
} catch (e) {
  record('unexpected-exception', false, (e?.stack ?? String(e)).slice(0, 500))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)