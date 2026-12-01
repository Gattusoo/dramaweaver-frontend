import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
const dir = resolve('test-results/create-v2')
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
page.on('pageerror', e => console.log('ERROR', e.message))
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.evaluate(() => localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 })))
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1600)
await page.screenshot({ path: resolve(dir, 'hero.png') })
// 点击快捷灵感标签
await page.locator('.cr-hero__chip').first().click()
await page.waitForTimeout(400)
await page.screenshot({ path: resolve(dir, 'filled.png') })
console.log('done')
await browser.close()
