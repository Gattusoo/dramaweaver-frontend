/**
 * 实时通道与信任分级冒烟（mock 模式，无需后端）。
 *
 * 覆盖：
 * 1. GET /assistant/realtime/config/ 与 /assistant/trust/ 默认值与分档。
 * 2. 信任分级侧栏：52% 标准 / 20% 谨慎 / 90% 可信（sp-mock-trust）。
 * 3. 实时通道开启（sp-mock-realtime=on）：运行中可排队发送，queued 事件/气泡、队列满 409、
 *    中断取消后排队指令清空且不进入历史。
 * 4. auto_applied 角标：手动应用显示「已应用」，渐进自主自动应用显示「已自动应用」。
 *
 * 用法：node tests/realtime_trust_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行（默认 http://localhost:5198）。
 */
import { chromium } from 'playwright-core'

const base = process.argv[2] ?? 'http://localhost:5198'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addInitScript(() => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', refreshToken: 'mock-refresh', user: { id: 1, username: 'admin', email: 'a@b.c', is_platform_admin: true } },
      version: 0,
    }))
  })
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.message}`))

  const gotoS = async (path) => {
    await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('#sp-composer-input', { timeout: 15_000 })
  }
  const apiCall = (fn) => page.evaluate(fn)
  const trustText = () => page.locator('.sp-nav__trust').innerText()

  // ---- 1. 降级判据与信任分 API ----
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  const cfg = await apiCall(async () => {
    const { assistantApi } = await import('/src/api/assistant.ts')
    return assistantApi.getRealtimeConfig()
  })
  record('config-default-polling', cfg.enabled === false && cfg.mode === 'polling', JSON.stringify(cfg))

  const trust = await apiCall(async () => {
    const { assistantApi } = await import('/src/api/assistant.ts')
    return assistantApi.getTrustLevel()
  })
  record('trust-default-standard', trust.level === 'standard' && trust.trust_score === 0.52, JSON.stringify(trust))

  // ---- 2. 信任分级侧栏三档 ----
  await gotoS('/studio/4')
  await page.locator('.sp-nav__trust').waitFor({ timeout: 10_000 })
  const t52 = await trustText()
  record('trust-badge-standard', t52.includes('标准') && t52.includes('52%'), t52.replace(/\n/g, ' '))

  await page.evaluate(() => localStorage.setItem('sp-mock-trust', '0.2'))
  await gotoS('/studio/4')
  await page.locator('.sp-nav__trust').waitFor({ timeout: 10_000 })
  const t20 = await trustText()
  record('trust-badge-cautious', t20.includes('谨慎') && t20.includes('20%'), t20.replace(/\n/g, ' '))

  await page.evaluate(() => localStorage.setItem('sp-mock-trust', '0.9'))
  await gotoS('/studio/4')
  await page.locator('.sp-nav__trust').waitFor({ timeout: 10_000 })
  const t90 = await trustText()
  record('trust-badge-trusted', t90.includes('可信') && t90.includes('90%'), t90.replace(/\n/g, ' '))

  // ---- 3. 实时通道：启动探测、排队、队列满、中断 ----
  await page.evaluate(() => {
    localStorage.setItem('sp-mock-realtime', 'on')
    localStorage.setItem('sp-mock-turn-step-ms', '5000')
    localStorage.removeItem('sp-mock-autonomy')
  })
  await gotoS('/studio/4')
  const cfgOn = await apiCall(async () => {
    const { assistantApi } = await import('/src/api/assistant.ts')
    return assistantApi.getRealtimeConfig()
  })
  record('config-enabled-ws', cfgOn.enabled === true && cfgOn.mode === 'ws', JSON.stringify(cfgOn))

  await page.fill('#sp-composer-input', '帮我把大纲结尾改得更有反转')
  await page.keyboard.press('Enter')
  await page.waitForSelector('button[aria-label="停止"]', { timeout: 8000 })
  const queueBtn = page.locator('button[aria-label="排队发送"]')
  await queueBtn.waitFor({ timeout: 8000 })
  record('queue-send-available-while-running', true)

  const queuedTexts = ['补充一：结尾再快一点', '补充二：增加一个反转', '补充三：台词更短']
  for (const text of queuedTexts) {
    await page.fill('#sp-composer-input', text)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(650)
  }
  const chips = page.locator('.sp-studio__queued .ant-tag')
  await page.waitForFunction(() => document.querySelectorAll('.sp-studio__queued .ant-tag').length === 3, { timeout: 8000 })
  const chipText = await page.locator('.sp-studio__queued').innerText()
  record('queued-chips-dedup', chipText.includes('补充一') && chipText.includes('补充二') && chipText.includes('补充三'), chipText.replace(/\n/g, ' '))

  await page.fill('#sp-composer-input', '补充四：超出队列上限')
  await page.keyboard.press('Enter')
  await page.getByText(/运行中指令队列已满/).first().waitFor({ timeout: 8000 })
  record('queue-full-409', (await chips.count()) === 3, `队列仍为 ${await chips.count()} 条`)

  await page.locator('button[aria-label="停止"]').click()
  await page.getByText('已停止本轮').first().waitFor({ timeout: 10_000 })
  await page.waitForFunction(
    () => document.querySelectorAll('.sp-studio__queued .ant-tag').length === 0
      && !document.querySelector('button[aria-label="停止"], button[aria-label="停止中"]'),
    { timeout: 10_000 },
  )
  record('interrupt-clears-queue', true)

  const history = await apiCall(async () => {
    const { http } = await import('/src/api/client.ts')
    const list = await http.get('/assistant/sessions/', { params: { play: 4 } })
    const detail = await http.get(`/assistant/sessions/${list.results[0].id}/`)
    return detail.messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)))
  })
  const joined = history.join('\n')
  record(
    'cancelled-queued-not-in-history',
    history.length > 0 && !queuedTexts.some((t) => joined.includes(t)) && !joined.includes('补充四'),
    `${history.length} 条历史消息`,
  )

  // ---- 4. 手动应用 vs 自动应用角标 ----
  await page.evaluate(() => {
    localStorage.setItem('sp-mock-turn-step-ms', '900')
    localStorage.removeItem('sp-mock-autonomy')
  })
  await page.fill('#sp-composer-input', '帮我把大纲结尾改得更有反转')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: /在工作区审阅/ }).first().waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: /在工作区审阅/ }).first().click()
  const pendingCard = page.locator('.sp-studio__canvas .sp-proposal--pending:visible').first()
  await pendingCard.waitFor({ timeout: 8000 })
  await pendingCard.getByRole('button', { name: /^应\s*用$/ }).click()
  await page.getByText('修改已应用').first().waitFor({ timeout: 10_000 })
  const appliedCard = page.locator('.sp-studio__canvas .sp-proposal--applied:visible').first()
  await appliedCard.waitFor({ timeout: 8000 })
  const manualText = await appliedCard.innerText()
  record('manual-applied-no-auto-badge', manualText.includes('已应用') && !manualText.includes('已自动应用'), manualText.split('\n')[0])

  await page.evaluate(() => localStorage.setItem('sp-mock-autonomy', 'on'))
  await page.fill('#sp-composer-input', '再帮我把大纲结尾改得更反转一些')
  await page.keyboard.press('Enter')
  const autoTag = page.locator('.sp-proposal .ant-tag', { hasText: '已自动应用' }).first()
  await autoTag.waitFor({ timeout: 20_000 })
  record('auto-applied-badge', true)
  const rawField = await page.getByText('auto_applied', { exact: false }).count()
  record('auto-applied-field-hidden', rawField === 0, `auto_applied 文本出现 ${rawField} 次`)

  // ---- 5. 收尾 ----
  record('no-page-errors', pageErrors.length === 0, pageErrors.join(' | '))
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exitCode = failed.length ? 1 : 0
} finally {
  await browser.close()
}
