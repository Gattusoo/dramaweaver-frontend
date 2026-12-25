/**
 * Phase 1 IA 壳层冒烟（mock 模式）：一级导航、设置/管理/素材 hub、作品队列与旧路由重定向。
 *
 * 覆盖 change frontend-ia-project-shell-phase1 任务 2.1–2.5、2.6 route/nav smoke 与 3.1 重定向表：
 * 1. 角色分层导航（管理员 / 普通创作者 / 移动端管理员 / 访客）
 * 2. P1-D6 旧路由逐条重定向（最终 path/query + 目标页面可渲染，无 404）
 * 3. 设置 hub / 管理 hub / 素材 hub 的 URL 驱动与未知参数保留
 * 4. 作品页 view=all|queue、队列卡片目标、待审核快捷操作与非法 view 回退
 * 5. 声线对普通创作者只读（真实后端 403/404 由 ia_shell_backend_smoke 验证）
 *
 * 用法：node tests/ia_shell_smoke.mjs <frontend-url>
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

async function waitForLocation(page, path, search) {
  await page.waitForFunction(
    ({ expectedPath, expectedSearch }) =>
      window.location.pathname === expectedPath && window.location.search === expectedSearch,
    { expectedPath: path, expectedSearch: search },
    { timeout: 10_000 },
  )
}

async function expectRedirect(page, oldRoute, expectedPath, expectedSearch, marker, name) {
  await page.goto(`${base}${oldRoute}`, { waitUntil: 'domcontentloaded' })
  let ok = true
  let detail = ''
  try {
    await waitForLocation(page, expectedPath, expectedSearch)
    if (marker) await page.getByText(marker, { exact: false }).first().waitFor({ timeout: 15_000 })
  } catch (error) {
    ok = false
    detail = `url=${page.url()} err=${String(error?.message ?? error).split('\n')[0].slice(0, 120)}`
  }
  record(name, ok, detail)
}

async function menuItems(page) {
  await page.locator('button[aria-label^="用户菜单"]').click()
  const dropdown = page.locator('.ant-dropdown:visible')
  await dropdown.waitFor({ timeout: 4000 })
  const text = await dropdown.innerText()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
  return text
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  // ================= 1. 导航分层 =================
  const admin = await newPage(browser, ADMIN)
  await admin.page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await admin.page.locator('nav.sp-rail').waitFor({ timeout: 15_000 })
  const adminRailLabels = await admin.page.locator('nav.sp-rail ul.sp-rail__list button.sp-rail__item').evaluateAll((els) =>
    els.map((el) => el.getAttribute('aria-label')),
  )
  record('nav-admin-rail', JSON.stringify(adminRailLabels) === JSON.stringify(['创作', '作品', '素材']), JSON.stringify(adminRailLabels))
  record('nav-admin-entry', (await admin.page.locator('nav.sp-rail button[aria-label="管理"]').count()) === 1)
  record('nav-admin-bell', (await admin.page.locator('button[aria-label^="待办"]').count()) >= 1)
  const adminMenuText = await menuItems(admin.page)
  record('nav-admin-account-menu',
    adminMenuText.includes('钱包') && adminMenuText.includes('设置') && adminMenuText.includes('退出登录') &&
      !adminMenuText.includes('钱包管理'),
    adminMenuText.replace(/\n/g, ' | '))

  const ordinary = await newPage(browser, USER)
  await ordinary.page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await ordinary.page.locator('nav.sp-rail').waitFor({ timeout: 15_000 })
  const userRailLabels = await ordinary.page.locator('nav.sp-rail ul.sp-rail__list button.sp-rail__item').evaluateAll((els) =>
    els.map((el) => el.getAttribute('aria-label')),
  )
  record('nav-user-rail', JSON.stringify(userRailLabels) === JSON.stringify(['创作', '作品', '素材']), JSON.stringify(userRailLabels))
  record('nav-user-no-admin-entry', (await ordinary.page.locator('nav.sp-rail button[aria-label="管理"]').count()) === 0)
  record('nav-user-bell', (await ordinary.page.locator('button[aria-label^="待办"]').count()) >= 1)
  const userMenuText = await menuItems(ordinary.page)
  record('nav-user-account-menu',
    userMenuText.includes('钱包') && userMenuText.includes('设置') && userMenuText.includes('退出登录') && !userMenuText.includes('管理'),
    userMenuText.replace(/\n/g, ' | '))

  // 移动端管理员：管理入口进用户菜单
  const mobileAdmin = await newPage(browser, ADMIN, { width: 390, height: 844 })
  await mobileAdmin.page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await mobileAdmin.page.locator('nav.sp-rail').waitFor({ timeout: 15_000 })
  record('nav-mobile-admin-rail-hidden', (await mobileAdmin.page.locator('nav.sp-rail button[aria-label="管理"]').count()) === 0)
  const mobileMenu = await menuItems(mobileAdmin.page)
  record('nav-mobile-admin-menu-entry', mobileMenu.includes('管理') && mobileMenu.includes('钱包') && mobileMenu.includes('设置'),
    mobileMenu.replace(/\n/g, ' | '))
  await mobileAdmin.page.locator('button[aria-label^="用户菜单"]').click()
  await mobileAdmin.page.locator('.ant-dropdown:visible').getByText('管理', { exact: true }).click()
  await mobileAdmin.page.waitForURL(/\/admin(\?|$)/, { timeout: 5000 })
  record('nav-mobile-admin-navigates', true, mobileAdmin.page.url())

  // 访客：hub 只给登录提示，不渲染子页
  const guest = await newPage(browser, null)
  await guest.page.goto(`${base}/settings?tab=wallet`, { waitUntil: 'domcontentloaded' })
  await guest.page.getByText('请先登录', { exact: false }).first().waitFor({ timeout: 15_000 })
  record('guest-settings-login-prompt',
    (await guest.page.getByRole('heading', { name: '钱包' }).count()) === 0 &&
      (await guest.page.getByText('可用余额', { exact: true }).count()) === 0)
  await guest.page.goto(`${base}/admin?tab=review`, { waitUntil: 'domcontentloaded' })
  await guest.page.getByText('请先登录', { exact: false }).first().waitFor({ timeout: 15_000 })
  record('guest-admin-login-prompt', (await guest.page.getByRole('heading', { name: '管理员审核' }).count()) === 0)
  await guest.page.goto(`${base}/assets?tab=voices`, { waitUntil: 'domcontentloaded' })
  await guest.page.getByText('请先登录', { exact: false }).first().waitFor({ timeout: 15_000 })
  record('guest-assets-login-prompt', (await guest.page.getByRole('heading', { name: '声线管理' }).count()) === 0)

  // ================= 2. P1-D6 旧路由重定向 =================
  const adminPage = admin.page
  await expectRedirect(adminPage, '/console', '/plays', '?view=queue', '按状态分组跟踪进度', 'redirect-console-queue')
  await expectRedirect(adminPage, '/asset-library', '/assets', '?tab=public', '公共素材库', 'redirect-asset-library')
  await expectRedirect(adminPage, '/voice-profiles', '/assets', '?tab=voices', '声线管理', 'redirect-voice-profiles')
  await expectRedirect(adminPage, '/wallet', '/settings', '?tab=wallet', '可用余额', 'redirect-wallet')
  await expectRedirect(adminPage, '/settings/credentials', '/settings', '?tab=providers&sub=credentials', '我的凭证', 'redirect-settings-credentials')
  await expectRedirect(adminPage, '/agent-configs', '/settings', '?tab=assistant&sub=agent-configs', '智能体配置', 'redirect-agent-configs')
  await expectRedirect(adminPage, '/assistant/skills', '/settings', '?tab=assistant&sub=skills', '技能库', 'redirect-assistant-skills')
  await expectRedirect(adminPage, '/assistant/experiments', '/settings', '?tab=assistant&sub=experiments', '策略实验', 'redirect-assistant-experiments')
  await expectRedirect(adminPage, '/assistant/evaluation', '/settings', '?tab=assistant&sub=evaluation', '评估指标', 'redirect-assistant-evaluation')
  await expectRedirect(adminPage, '/assistant/tools', '/settings', '?tab=tools&sub=mine', '我的工具', 'redirect-assistant-tools')
  await expectRedirect(adminPage, '/assistant/tools/marketplace', '/settings', '?tab=tools&sub=marketplace', '工具市场', 'redirect-assistant-tools-marketplace')
  await expectRedirect(adminPage, '/assistant/tools/reviews', '/admin', '?tab=tool-reviews', '工具审核', 'redirect-assistant-tools-reviews')
  await expectRedirect(adminPage, '/ai-providers', '/admin', '?tab=ai-providers', '平台供应商', 'redirect-ai-providers-admin')
  await expectRedirect(adminPage, '/distribution-channels', '/admin', '?tab=channels', '发布渠道', 'redirect-distribution-channels')
  await expectRedirect(adminPage, '/admin/review', '/admin', '?tab=review', '管理员审核', 'redirect-admin-review')
  await expectRedirect(adminPage, '/admin/wallets', '/admin', '?tab=wallets', '钱包管理', 'redirect-admin-wallets')
  await expectRedirect(adminPage, '/dashboard', '/admin', '?tab=dashboard&view=provider', '供应商矩阵', 'redirect-dashboard-root')
  await expectRedirect(adminPage, '/dashboard/provider', '/admin', '?tab=dashboard&view=provider', '供应商矩阵', 'redirect-dashboard-provider')
  await expectRedirect(adminPage, '/dashboard/cost', '/admin', '?tab=dashboard&view=cost', '费用总览', 'redirect-dashboard-cost')
  await expectRedirect(adminPage, '/dashboard/production', '/admin', '?tab=dashboard&view=production', '流水线分布', 'redirect-dashboard-production')
  await expectRedirect(adminPage, '/dashboard/publication', '/admin', '?tab=dashboard&view=publication', '发布流转', 'redirect-dashboard-publication')

  // 普通用户 / 访客访问 /ai-providers
  await expectRedirect(ordinary.page, '/ai-providers', '/settings', '?tab=providers', '自定义供应商', 'redirect-ai-providers-user')
  await expectRedirect(guest.page, '/ai-providers', '/settings', '?tab=providers', '请先登录', 'redirect-ai-providers-guest')
  record('redirect-ai-providers-guest-no-child',
    (await guest.page.getByRole('heading', { name: '自定义供应商' }).count()) === 0 &&
      (await guest.page.getByText('接入自定义供应商', { exact: false }).count()) === 0)

  // 配方编辑路由保留
  await adminPage.goto(`${base}/agent-configs/new`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByRole('heading', { name: '新建配方' }).waitFor({ timeout: 15_000 })
  record('agent-config-new-kept', new URL(adminPage.url()).pathname === '/agent-configs/new')
  await adminPage.goto(`${base}/agent-configs/1`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByRole('heading', { name: /编辑配方/ }).waitFor({ timeout: 15_000 })
  record('agent-config-edit-kept', new URL(adminPage.url()).pathname === '/agent-configs/1')

  // 嵌入看板不渲染自己的 PageHeader
  await adminPage.goto(`${base}/admin?tab=dashboard&view=cost`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByRole('tab', { name: '费用总览' }).waitFor({ timeout: 15_000 })
  record('embedded-dashboard-no-pageheader',
    (await adminPage.getByRole('heading', { name: '费用分析' }).count()) === 0 &&
      (await adminPage.getByRole('heading', { name: 'AI 供应商健康状态' }).count()) === 0)

  // ================= 3. hub URL 驱动与未知参数保留 =================
  await adminPage.goto(`${base}/settings?tab=wallet&keep=1`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByRole('heading', { name: '钱包' }).waitFor({ timeout: 15_000 })
  await adminPage.getByRole('tab', { name: '供应商与凭证' }).click()
  await adminPage.waitForFunction(() => {
    const p = new URLSearchParams(window.location.search)
    return p.get('tab') === 'providers' && p.get('sub') === 'custom' && p.get('keep') === '1'
  }, undefined, { timeout: 5000 })
  record('settings-hub-preserves-unknown-param', true, adminPage.url())
  await adminPage.getByRole('tab', { name: '我的凭证' }).click()
  await adminPage.getByRole('heading', { name: '我的凭证' }).waitFor({ timeout: 15_000 })
  record('settings-hub-subtab-renders-one-child',
    (await adminPage.getByRole('heading', { name: '自定义供应商' }).count()) === 0 &&
      (await adminPage.locator('.sp-hub-tabs').count()) === 2)

  await adminPage.goto(`${base}/admin?tab=dashboard&view=provider&keep=1`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByRole('navigation', { name: '看板切换' }).waitFor({ timeout: 15_000 })
  await adminPage.getByRole('navigation', { name: '看板切换' }).getByRole('link', { name: '费用分析' }).click()
  await adminPage.waitForFunction(() => {
    const p = new URLSearchParams(window.location.search)
    return p.get('tab') === 'dashboard' && p.get('view') === 'cost' && p.get('keep') === '1'
  }, undefined, { timeout: 5000 })
  record('admin-dashboard-tabs-preserve-unknown-param', true, adminPage.url())

  await adminPage.goto(`${base}/assets?tab=public`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByRole('heading', { name: '公共素材库' }).waitFor({ timeout: 15_000 })
  await adminPage.getByRole('tab', { name: '声线' }).click()
  await adminPage.getByRole('heading', { name: '声线管理' }).waitFor({ timeout: 15_000 })
  record('assets-hub-tab-switch', new URL(adminPage.url()).search === '?tab=voices')

  // 管理 hub 不含策略实验/评估指标
  await adminPage.goto(`${base}/admin`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByRole('tab', { name: '管理员审核' }).waitFor({ timeout: 15_000 })
  const adminHubText = await adminPage.locator('.sp-hub-tabs').first().innerText()
  record('admin-hub-no-learning-tabs', !adminHubText.includes('策略实验') && !adminHubText.includes('评估指标'), adminHubText.replace(/\n/g, ' | '))

  // ================= 4. 作品页队列 =================
  await adminPage.goto(`${base}/plays?view=queue`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByRole('heading', { name: '我的作品' }).waitFor({ timeout: 15_000 })
  await adminPage.locator('.sp-queue-group__title').first().waitFor({ timeout: 15_000 })
  const groupTitles = await adminPage.locator('.sp-queue-group__title').allInnerTexts()
  record('queue-groups-order', groupTitles[0]?.includes('待我审核') && groupTitles.some((t) => t.includes('生成中')) && groupTitles.some((t) => t.includes('已完成')),
    groupTitles.join(' | '))
  const reviewSection = adminPage.locator('section[aria-labelledby="sp-queue-review"]')
  const reviewOpenHref = await reviewSection.locator('a[aria-label="打开详情"]').first().getAttribute('href')
  const reviewActionHref = await reviewSection.locator('a[aria-label="去审核"]').first().getAttribute('href')
  record('queue-card-targets-runs', /^\/plays\/\d+\?stage=runs$/.test(reviewOpenHref ?? ''), reviewOpenHref ?? '')
  record('queue-review-card-action', /^\/plays\/\d+\?stage=runs&action=review$/.test(reviewActionHref ?? ''), reviewActionHref ?? '')

  // 实际点击：Phase 1 的 ?stage=runs 桥接到旧控制台；去审核直达审核弹窗，不能只验 href
  const reviewCard = reviewSection.locator('.sp-work').first()
  await reviewCard.hover()
  await reviewCard.locator('a[aria-label="打开详情"]').click()
  await adminPage.waitForURL((url) => /^\/console\/\d+$/.test(url.pathname), { timeout: 15_000 })
  await adminPage.getByRole('heading', { name: /生成控制台/ }).waitFor({ timeout: 15_000 })
  record('queue-open-bridges-to-console', true, adminPage.url())

  await adminPage.goto(`${base}/plays?view=queue`, { waitUntil: 'domcontentloaded' })
  const reviewCardAgain = adminPage.locator('section[aria-labelledby="sp-queue-review"] .sp-work').first()
  await reviewCardAgain.waitFor({ timeout: 15_000 })
  // 独立验证桥接保留 action=review：暂停态会自动弹审核弹窗，仅靠弹窗断言无法发现 query 丢失
  await adminPage.evaluate(() => {
    window.__spNavUrls = []
    const orig = history.replaceState.bind(history)
    history.replaceState = (...args) => {
      const target = args[2]
      const url = typeof target === 'string'
        ? target
        : target && typeof target === 'object'
          ? `${target.pathname ?? ''}${target.search ?? ''}`
          : ''
      window.__spNavUrls.push(url)
      return orig(...args)
    }
  })
  await reviewCardAgain.hover()
  await reviewCardAgain.locator('a[aria-label="去审核"]').click()
  await adminPage.waitForURL((url) => /^\/console\/\d+$/.test(url.pathname), { timeout: 15_000 })
  await adminPage.locator('.ant-modal-title').filter({ hasText: '审核检查点' }).first().waitFor({ timeout: 15_000 })
  const navUrls = await adminPage.evaluate(() => window.__spNavUrls ?? [])
  record('queue-bridge-preserves-review-action', navUrls.some((u) => /^\/console\/\d+\?action=review$/.test(u)), navUrls.join(' | '))
  record('queue-review-bridges-to-review-modal', true, adminPage.url())
  await adminPage.keyboard.press('Escape')

  await adminPage.goto(`${base}/plays?view=all`, { waitUntil: 'domcontentloaded' })
  await adminPage.locator('.sp-work-grid a[aria-label="打开详情"]').first().waitFor({ timeout: 15_000 })
  const allOpenHref = await adminPage.locator('.sp-work-grid a[aria-label="打开详情"]').first().getAttribute('href')
  record('all-view-opens-overview', /^\/plays\/\d+$/.test(allOpenHref ?? ''), allOpenHref ?? '')
  record('plays-publications-entry', (await adminPage.getByRole('button', { name: /发布记录/ }).count()) === 1)

  await adminPage.goto(`${base}/plays?view=bogus`, { waitUntil: 'domcontentloaded' })
  await adminPage.locator('.sp-work-grid a[aria-label="打开详情"]').first().waitFor({ timeout: 15_000 })
  const fallbackHref = await adminPage.locator('.sp-work-grid a[aria-label="打开详情"]').first().getAttribute('href')
  record('invalid-view-falls-back-all', /^\/plays\/\d+$/.test(fallbackHref ?? ''), fallbackHref ?? '')

  // ================= 5. 声线只读 / 公共素材 owner 权限 =================
  await ordinary.page.goto(`${base}/assets?tab=voices`, { waitUntil: 'domcontentloaded' })
  await ordinary.page.getByRole('heading', { name: '声线管理' }).waitFor({ timeout: 15_000 })
  await ordinary.page.getByText('只读', { exact: true }).first().waitFor({ timeout: 10_000 })
  await ordinary.page.locator('.sp-voice').first().waitFor({ timeout: 15_000 })
  const voiceCount = await ordinary.page.locator('.sp-voice').count()
  record('voice-user-readonly',
    (await ordinary.page.getByRole('button', { name: /新增声线/ }).count()) === 0 && voiceCount > 0,
    `voices=${voiceCount}`)
  if (voiceCount > 0) {
    await ordinary.page.locator('.sp-voice button[aria-label$="的更多操作"]').first().click()
    const voiceMenu = ordinary.page.locator('.ant-dropdown:visible')
    await voiceMenu.waitFor({ timeout: 4000 })
    const voiceMenuText = await voiceMenu.innerText()
    record('voice-user-menu-no-write',
      voiceMenuText.includes('复制 voice_id') && !voiceMenuText.includes('编辑') && !voiceMenuText.includes('删除'),
      voiceMenuText.replace(/\n/g, ' | '))
    await ordinary.page.keyboard.press('Escape')
  } else {
    record('voice-user-menu-no-write', false, '无声线卡片')
  }

  await adminPage.goto(`${base}/assets?tab=voices`, { waitUntil: 'domcontentloaded' })
  await adminPage.getByRole('heading', { name: '声线管理' }).waitFor({ timeout: 15_000 })
  record('voice-admin-can-manage', (await adminPage.getByRole('button', { name: /新增声线/ }).count()) === 1)

  await ordinary.page.goto(`${base}/assets?tab=public`, { waitUntil: 'domcontentloaded' })
  await ordinary.page.getByRole('heading', { name: '公共素材库' }).waitFor({ timeout: 15_000 })
  await ordinary.page.locator('.sp-lib-card').first().waitFor({ timeout: 15_000 })
  await ordinary.page.locator('.sp-lib-card__hit').first().click()
  const assetDrawer = ordinary.page.locator('.ant-drawer:visible').last()
  await assetDrawer.waitFor({ timeout: 10_000 })
  record('public-asset-non-owner-readonly',
    (await assetDrawer.getByRole('button', { name: /编\s*辑/ }).count()) === 0 &&
      (await assetDrawer.getByRole('button', { name: /删\s*除/ }).count()) === 0)
  await ordinary.page.keyboard.press('Escape')

  // ================= 汇总 =================
  const allErrors = [...admin.errors, ...ordinary.errors, ...mobileAdmin.errors, ...guest.errors]
  record('no-page-errors', allErrors.length === 0, allErrors.slice(0, 2).join(' | '))
  await Promise.all([admin.context.close(), ordinary.context.close(), mobileAdmin.context.close(), guest.context.close()])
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
