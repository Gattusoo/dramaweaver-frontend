import { chromium } from 'playwright-core'

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('pageerror', (e) => console.log('ERROR', e.message))
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.evaluate(() => localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 })))
await page.goto('http://localhost:5173/studio/1', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1800)

const ta = page.locator('.sp-composer textarea, .sp-composer .ant-input').first()
await ta.fill('把第 1 集结尾的反转改得更狠一点')
await page.keyboard.press('Enter')
// 等 mock 一轮跑完（读剧本 → 出提案）
await page.waitForTimeout(9000)

console.log('after turn:', JSON.stringify(await page.evaluate(() => ({
  running: !!document.querySelector('[aria-label="停止"]'),
  proposalCompact: document.querySelectorAll('.sp-proposal--compact').length,
  proposalFull: document.querySelectorAll('.sp-proposal--full').length,
  activeTab: document.querySelector('.sp-canvas .ant-tabs-tab-active')?.textContent?.trim(),
  canvasTitle: document.querySelector('.sp-canvas__title')?.textContent,
  diffRows: document.querySelectorAll('.sp-diff__row').length,
  applyBtn: [...document.querySelectorAll('button')].some((b) => b.textContent?.includes('应用')),
  chatWidth: Math.round(document.querySelector('.sp-studio__chat')?.getBoundingClientRect().width ?? 0),
  canvasWidth: Math.round(document.querySelector('.sp-studio__canvas')?.getBoundingClientRect().width ?? 0),
}))))
await page.screenshot({ path: 'test-results/studio/after-turn.png' })

// 桌面窄屏（笔记本 1280）
await page.setViewportSize({ width: 1280, height: 800 })
await page.waitForTimeout(400)
console.log('1280:', JSON.stringify(await page.evaluate(() => ({
  chatW: Math.round(document.querySelector('.sp-studio__chat')?.getBoundingClientRect().width ?? 0),
  canvasW: Math.round(document.querySelector('.sp-studio__canvas')?.getBoundingClientRect().width ?? 0),
  overflow: document.documentElement.scrollWidth > window.innerWidth,
}))))
await page.screenshot({ path: 'test-results/studio/after-turn-1280.png' })

// 移动端
const m = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
await m.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await m.evaluate(() => localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 })))
await m.goto('http://localhost:5173/studio/1', { waitUntil: 'domcontentloaded' })
await m.waitForTimeout(1500)
console.log('mobile:', JSON.stringify(await m.evaluate(() => ({
  segTabs: [...document.querySelectorAll('.sp-studio__switch .ant-segmented-item')].map((t) => t.textContent?.trim()),
  overflow: document.documentElement.scrollWidth > window.innerWidth,
}))))
await m.screenshot({ path: 'test-results/studio/mobile.png' })
await browser.close()
