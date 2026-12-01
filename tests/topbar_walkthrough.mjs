/** 视觉走查：mock 模式下截各页顶栏面包屑 + 新 logo。一次性脚本，不入测试集。 */
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'

const base = process.argv[2] ?? 'http://127.0.0.1:5199'
const shotDir = resolve(process.argv[3] ?? 'test-results')
mkdirSync(shotDir, { recursive: true })

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
const page = await context.newPage()
page.on('pageerror', (err) => console.log('pageerror:', err.message))

await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
await page.evaluate(() => {
  localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 }))
})

const routes = ['/create', '/plays', '/studio', '/console', '/asset-library', '/wallet', '/settings', '/ai-providers', '/dashboard/cost']
for (const route of routes) {
  await page.goto(`${base}${route}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.sp-rail__brand-name', { timeout: 15000 })
  await page.waitForTimeout(900)
  const crumb = await page.locator('.sp-rail__brand-name').innerText()
  console.log(`${route} → ${crumb.replace(/\n/g, ' / ')}`)
  await page.screenshot({ path: resolve(shotDir, `topbar${route.replace(/\//g, '_')}.png`) })
}
const mobile = await mobileContext.newPage()
await mobile.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
await mobile.waitForSelector('.sp-topbar__brand', { timeout: 15000 })
await mobile.waitForTimeout(900)
await mobile.screenshot({ path: resolve(shotDir, 'topbar_mobile_create.png') })
console.log('mobile ok')
await browser.close()
console.log('done')
