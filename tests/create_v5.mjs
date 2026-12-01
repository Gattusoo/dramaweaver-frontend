import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
const dir = resolve('test-results/create-v5')
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
page.on('pageerror', e => console.log('ERROR', e.message))
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.evaluate(() => localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 })))
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1600)

// 模型浮层：打开 → 点 Flux.1-dev → 应关闭、chip 更新
await page.locator('.cr-seg--pop').first().click()
await page.waitForTimeout(400)
await page.locator('.cr-param-opt', { hasText: 'Flux.1-dev' }).click()
await page.waitForTimeout(400)
console.log('model popover visible after pick:', await page.locator('.cr-param-pop:visible').count())
console.log('model chip now:', (await page.locator('.cr-seg--pop').first().innerText()).replace(/\n/g, ' '))

// 时长浮层（含 FieldTimeOutlined 的那个 chip）：打开 → 点第二个选项 → 应关闭
const durationChip = page.locator('.cr-seg--pop').nth(1)
await durationChip.click()
await page.waitForTimeout(400)
const opts = page.locator('.cr-param-pop:visible .cr-param-opt')
console.log('duration options:', await opts.count())
await opts.nth(1).click()
await page.waitForTimeout(400)
console.log('duration popover visible after pick:', await page.locator('.cr-param-pop:visible').count())
console.log('duration chip now:', (await durationChip.innerText()).replace(/\n/g, ' '))
await browser.close()
