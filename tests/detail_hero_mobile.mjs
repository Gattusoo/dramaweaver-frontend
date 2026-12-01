import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'

const dir = resolve('test-results/detail-hero')
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
page.on('pageerror', (e) => console.log('ERROR', e.message))
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.evaluate(() =>
  localStorage.setItem(
    'shortplay-auth',
    JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 }),
  ),
)
await page.goto('http://localhost:5173/plays/1', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)
console.log(
  JSON.stringify(
    await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      heroW: Math.round(document.querySelector('.pd-hero')?.getBoundingClientRect().width ?? 0),
      actionsH: Math.round(document.querySelector('.pd-hero__actions')?.getBoundingClientRect().height ?? 0),
    })),
  ),
)
await page.screenshot({ path: resolve(dir, 'play-1-mobile.png'), fullPage: true })
await browser.close()
