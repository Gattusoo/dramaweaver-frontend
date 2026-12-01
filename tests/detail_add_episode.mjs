import { chromium } from 'playwright-core'

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
page.on('pageerror', (e) => console.log('ERROR', e.message))
page.on('console', (msg) => {
  if (msg.type() === 'error') console.log('CONSOLE', msg.text())
})
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.evaluate(() =>
  localStorage.setItem(
    'shortplay-auth',
    JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 }),
  ),
)
await page.goto('http://localhost:5173/plays/3', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1200)
const before = await page.evaluate(() => ({
  tab: document.querySelector('.pd-tab-count')?.textContent,
  cards: document.querySelectorAll('.pd-ep__card:not(.pd-ep__card--add)').length,
  chip: document.querySelectorAll('.pd-head__chip')[1]?.textContent?.trim(),
}))
await page.locator('.pd-ep__card--add').click()
await page.waitForTimeout(1800)
const after = await page.evaluate(() => ({
  tab: document.querySelector('.pd-tab-count')?.textContent,
  cards: document.querySelectorAll('.pd-ep__card:not(.pd-ep__card--add)').length,
  chip: document.querySelectorAll('.pd-head__chip')[1]?.textContent?.trim(),
  last: [...document.querySelectorAll('.pd-ep__card:not(.pd-ep__card--add)')].at(-1)?.textContent?.trim().slice(0, 60),
  message: document.querySelector('.ant-message')?.textContent?.trim(),
  addDisabled: document.querySelector('.pd-ep__card--add')?.disabled,
}))
console.log(JSON.stringify({ before, after }, null, 2))
await page.screenshot({ path: 'test-results/detail-redesign/add-episode.png' })
await browser.close()
