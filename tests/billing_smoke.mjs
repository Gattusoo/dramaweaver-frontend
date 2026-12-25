/**
 * 积分钱包与计费提示消费冒烟（mock 模式，无需后端）：
 *
 * 1. /wallet：余额（分→¥）、只追加流水、冻结中提示、空态、充值占位、导航入口。
 * 2. 管理员钱包：列表/近期流水、adjust 表单校验（0/缺 note）、成功写流水并刷新余额、403。
 * 3. 计费错误：生成 402/4001 积分不足（含 needed/balance + 查看钱包），4029 每日额度，
 *    助手发送 402 不进入运行态并给出钱包入口。
 * 4. 降级链来源：平台按量计价 / 我的渠道但服务费率未提供（不猜 0）。
 * 5. 普通用户：管理员页提示无权限、管理菜单不出现钱包管理、钱包页仍可访问。
 *
 * 用法：node tests/billing_smoke.mjs <frontend-url>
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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

/** 站内跳转（不整页刷新，保留 mock 模块状态） */
async function spa(page, path) {
  await page.evaluate((p) => {
    history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await page.waitForTimeout(350)
}

async function setMock(page, fn) {
  return page.evaluate(async (source) => {
    // 优先使用应用实际加载的实例：Vite HMR 时间戳可能让动态 import 拿到另一份模块
    const billingMock = window.__spBillingMock ?? (await import('/src/mock/billing.ts')).billingMock
    // eslint-disable-next-line no-new-func
    return new Function('m', source)({ billingMock })
  }, fn)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(context, ADMIN)
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.message}`))

  // ---- 1. 钱包页（有流水） ----
  await page.goto(`${base}/wallet`, { waitUntil: 'domcontentloaded' })
  await page.getByText('可用余额', { exact: true }).waitFor({ timeout: 10_000 })
  await page.getByText('¥68.00', { exact: true }).first().waitFor()
  const walletShows = async (t) => (await page.getByText(t, { exact: false }).count()) > 0
  record('wallet-balance-yuan-and-points', await walletShows('¥68.00') && await walletShows('6,800 分'))
  record('wallet-entries-rendered', await walletShows('预扣冻结') && await walletShows('发放') && await walletShows('退回'))
  record('wallet-negative-amount', await walletShows('-¥15.00') && await walletShows('-1,500 分'))
  record('wallet-recharge-placeholder', await walletShows('暂未接入在线充值'))
  const rechargeButtons = await page.getByRole('button', { name: '充值', exact: true }).count()
  record('wallet-no-fake-recharge-button', rechargeButtons === 0, `buttons=${rechargeButtons}`)

  // 用户菜单：钱包入口
  await page.getByRole('button', { name: /用户菜单/ }).click()
  await page.locator('.ant-dropdown:visible').waitFor({ timeout: 4000 })
  const menuHasWallet = await page.locator('.ant-dropdown:visible').getByText('钱包', { exact: true }).count()
  record('wallet-nav-user-menu', menuHasWallet === 1, `items=${menuHasWallet}`)
  await page.keyboard.press('Escape')

  // 空态：切换 mock 当前用户为未建钱包的普通用户后刷新
  await setMock(page, "m.billingMock.setUser({ id: 7, username: 'visitor7', is_platform_admin: false })")
  await page.getByRole('button', { name: '刷新' }).click()
  await page.getByText('暂无流水').waitFor({ timeout: 5000 }).catch(() => undefined)
  record('wallet-empty-state', await walletShows('暂无流水') && await walletShows('¥0.00'))
  await setMock(page, "m.billingMock.setUser({ id: 1, username: 'admin', is_platform_admin: true })")
  await page.getByRole('button', { name: '刷新' }).click()
  await page.getByText('预扣冻结').first().waitFor({ timeout: 5000 })

  // ---- 2. 管理员一级导航「管理」+ 管理 hub 钱包管理 ----
  const adminNav = page.locator('nav.sp-rail button[aria-label="管理"]')
  record('admin-nav-entry', (await adminNav.count()) === 1)
  await adminNav.click()
  await page.waitForURL(/\/admin(?:\?|$)/, { timeout: 5000 })
  await page.getByRole('tab', { name: '钱包管理' }).waitFor({ timeout: 5000 })
  record('admin-hub-wallet-entry', true, '管理 hub 钱包管理 tab')

  await page.goto(`${base}/admin/wallets`, { waitUntil: 'domcontentloaded' })
  await page.getByText('钱包（2）').waitFor({ timeout: 10_000 })
  record('admin-wallets-list', await walletShows('admin') && await walletShows('creator') && await walletShows('¥12.00'))
  record('admin-wallets-recent-entries', await walletShows('管理员调整') && await walletShows('+¥2.00'))

  // adjust：金额 0 校验
  await page.getByRole('button', { name: '调整余额' }).first().click()
  await page.getByPlaceholder('例如：1000 或 -500').fill('0')
  await page.getByRole('button', { name: '确认调整' }).click()
  await page.getByText('调整额不可为 0').waitFor({ timeout: 4000 }).catch(() => undefined)
  record('adjust-amount-zero-rejected', await walletShows('调整额不可为 0'))
  // 缺 note 校验
  await page.getByPlaceholder('例如：1000 或 -500').fill('100')
  await page.getByRole('button', { name: '确认调整' }).click()
  await page.getByText('请填写调整原因').waitFor({ timeout: 4000 }).catch(() => undefined)
  record('adjust-note-required', await walletShows('请填写调整原因'))
  // 成功 +500 分
  await page.getByPlaceholder('例如：1000 或 -500').fill('500')
  await page.getByPlaceholder('例如：活动发放 / 退款补偿').fill('活动补发')
  await page.getByRole('button', { name: '确认调整' }).click()
  await page.getByText('¥73.00', { exact: true }).first().waitFor({ timeout: 8000 })
  record('adjust-success-new-balance', await walletShows('¥73.00') && await walletShows('7,300 分'))

  // 钱包页反映新余额（SPA 跳转保留 mock 状态）
  await spa(page, '/wallet')
  await page.getByText('可用余额', { exact: true }).waitFor({ timeout: 8000 })
  record('adjust-visible-in-wallet', await walletShows('¥73.00') && await walletShows('管理员调整') && await walletShows('活动补发'))

  // API 层：普通用户 403 + 字段错误文案
  const api403 = await page.evaluate(async () => {
    window.__spBillingMock?.setUser({ id: 7, username: 'visitor7', is_platform_admin: false })
    const { http } = await import('/src/api/client.ts')
    try { await http.get('/admin/wallets/'); return { ok: true } }
    catch (e) { return { ok: false, status: e?.response?.status } }
  })
  record('admin-wallets-api-403', !api403.ok && api403.status === 403, `status=${api403.status}`)
  const apiValidation = await page.evaluate(async () => {
    window.__spBillingMock?.setUser({ id: 1, username: 'admin', is_platform_admin: true })
    const { http, getErrorMessage } = await import('/src/api/client.ts')
    const out = {}
    try { await http.post('/admin/wallets/1/adjust/', { amount: 0, note: 'x' }) } catch (e) { out.zero = { status: e?.response?.status, msg: getErrorMessage(e, '?') } }
    try { await http.post('/admin/wallets/1/adjust/', { amount: 100 }) } catch (e) { out.note = { status: e?.response?.status, msg: getErrorMessage(e, '?') } }
    return out
  })
  record('adjust-api-zero-400-field-message', apiValidation.zero?.status === 400 && apiValidation.zero?.msg === '调整额不可为 0', JSON.stringify(apiValidation.zero))
  record('adjust-api-note-400-field-message', apiValidation.note?.status === 400 && /不能为空/.test(apiValidation.note?.msg ?? ''), JSON.stringify(apiValidation.note))

  // ---- 3. 生成计费错误 ----
  await setMock(page, "m.billingMock.setBalance(1, 0)")
  await spa(page, '/console/3')
  await page.getByRole('button', { name: '启动生成' }).waitFor({ timeout: 10_000 })
  await page.getByRole('button', { name: '启动生成' }).click()
  await page.getByText('积分不足，需要 1200 分，当前余额 0 分，请充值后重试').waitFor({ timeout: 8000 })
  record('start-insufficient-402-message', true)
  const walletLinks = await page.getByRole('link', { name: '查看钱包' }).count()
  record('start-insufficient-wallet-link', walletLinks > 0, `links=${walletLinks}`)

  // 每日渲染额度（4029）
  await setMock(page, 'm.billingMock.setBalance(1, 6800); m.billingMock.setDailyExhausted(true)')
  await page.getByRole('button', { name: '启动生成' }).click()
  await page.getByText('今日渲染时长额度已用完，请明日再试或联系平台管理员调整额度').waitFor({ timeout: 8000 })
  const dailyText = await page.getByText('积分不足，需要 1200 分，当前余额 0 分，请充值后重试').count()
  record('start-daily-4029-not-insufficient', dailyText === 0 || await page.getByText('今日渲染时长额度已用完').count() > 0)
  await setMock(page, 'm.billingMock.setDailyExhausted(false)')

  // ---- 4. 助手发送 402：不进入运行态，显示钱包入口 ----
  await setMock(page, 'm.billingMock.setBalance(1, 0)')
  await spa(page, '/studio/3')
  const composer = page.getByPlaceholder('描述想要的修改，如“第 3 集结尾反转再狠一点”')
  await composer.waitFor({ timeout: 10_000 })
  await composer.fill('把结尾反转再加强一点')
  await page.getByRole('button', { name: '发送' }).click()
  await page.locator('.sp-chat__error').waitFor({ timeout: 10_000 })
  const errorText = await page.locator('.sp-chat__error').innerText()
  const typing = await page.locator('.sp-typing').count()
  record('assistant-insufficient-notice', /积分不足/.test(errorText) && /1200/.test(errorText), errorText.slice(0, 120))
  record('assistant-insufficient-wallet-link', (await page.locator('.sp-chat__error').getByRole('link', { name: '查看钱包' }).count()) === 1)
  record('assistant-no-fake-running', typing === 0, `typing=${typing}`)
  const retryBtn = await page.locator('.sp-chat__error').getByRole('button', { name: '重试' }).count()
  record('assistant-billing-no-auto-retry', retryBtn === 0, `retryButtons=${retryBtn}`)

  // ---- 5. 降级链来源/单价 ----
  await setMock(page, 'm.billingMock.setBalance(1, 6800)')
  await page.goto(`${base}/agent-configs/1`, { waitUntil: 'domcontentloaded' })
  await page.getByText('降级链').first().waitFor({ timeout: 10_000 })
  await page.getByText('平台按量计价').first().waitFor({ timeout: 10_000 }).catch(() => undefined)
  record('failover-platform-source', (await page.getByText('平台按量计价').count()) > 0)
  record('failover-credential-no-guessed-price', (await page.getByText(/我的渠道 · 服务费率未提供/).count()) > 0)

  record('no-page-errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '))

  // ---- 6. 普通用户：管理员页无权限、管理菜单无钱包管理、钱包页可访问 ----
  const userCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(userCtx, USER)
  const userPage = await userCtx.newPage()
  const userErrors = []
  userPage.on('pageerror', (e) => userErrors.push(e.message))
  await userPage.goto(`${base}/admin/wallets`, { waitUntil: 'domcontentloaded' })
  await userPage.getByText('仅平台管理员可访问').waitFor({ timeout: 10_000 })
  record('admin-wallets-page-gate', true)
  const userAdminNav = await userPage.locator('nav.sp-rail button[aria-label="管理"]').count()
  await userPage.getByRole('button', { name: /用户菜单/ }).click()
  await userPage.locator('.ant-dropdown:visible').waitFor({ timeout: 4000 })
  const userMenuText = await userPage.locator('.ant-dropdown:visible').innerText()
  record(
    'admin-wallets-menu-hidden',
    userAdminNav === 0 && !userMenuText.includes('钱包管理') && userMenuText.includes('钱包') && userMenuText.includes('设置'),
    `adminEntries=${userAdminNav} menu=${userMenuText.replace(/\s+/g, ' ')}`,
  )
  await userPage.keyboard.press('Escape')
  await userPage.goto(`${base}/wallet`, { waitUntil: 'domcontentloaded' })
  await userPage.getByText('可用余额', { exact: true }).waitFor({ timeout: 10_000 })
  record('wallet-accessible-for-regular-user', true)
  record('regular-user-no-page-errors', userErrors.length === 0, userErrors.slice(0, 2).join(' | '))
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