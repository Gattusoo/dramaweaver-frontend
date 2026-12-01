import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
const dir = resolve('test-results/audit')
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
page.on('pageerror', e => console.log('ERROR', e.message))
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.evaluate(() => localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 })))
const routes = ['/create', '/plays', '/studio', '/console', '/asset-library', '/voice-profiles', '/wallet', '/settings', '/ai-providers', '/dashboard/cost', '/dashboard/production', '/publications']
for (const r of routes) {
  await page.goto(`http://localhost:5173${r}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1400)
  await page.screenshot({ path: resolve(dir, `p${r.replace(/\//g, '_')}.png`) })
  const info = await page.evaluate(() => ({
    cards: document.querySelectorAll('.ant-card').length,
    statCards: document.querySelectorAll('.sp-stat').length,
    empty: document.querySelectorAll('.sp-empty').length,
    h1: document.querySelector('h1')?.innerText,
    bodyH: document.body.scrollHeight,
  }))
  console.log(r, JSON.stringify(info))
}
await browser.close()
