import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'

const dir = resolve('test-results/detail-hero')
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
page.on('pageerror', (e) => console.log('ERROR', e.message))

await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.evaluate(() =>
  localStorage.setItem(
    'shortplay-auth',
    JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 }),
  ),
)

for (const id of [1, 2, 3]) {
  await page.goto(`http://localhost:5173/plays/${id}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  const info = await page.evaluate(() => ({
    h1: document.querySelector('h1')?.innerText,
    hero: Boolean(document.querySelector('.pd-hero')),
    primary: document.querySelector('.pd-hero__actions .ant-btn-primary')?.innerText,
    more: document.querySelector('.pd-hero__actions .ant-btn:not(.ant-btn-primary)')?.innerText,
    cards: document.querySelectorAll('.ant-card').length,
    hasOldConfig: document.body.innerText.includes('重做粒度'),
    bodyH: document.body.scrollHeight,
  }))
  console.log(id, JSON.stringify(info))
  await page.screenshot({ path: resolve(dir, `play-${id}.png`), fullPage: true })
}

await browser.close()
