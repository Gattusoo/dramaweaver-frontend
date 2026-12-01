import { chromium } from 'playwright-core'

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('pageerror', (e) => console.log('ERROR', e.message))
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.evaluate(() => localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 })))
await page.goto('http://localhost:5173/studio/1', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1800)

// 发一条消息，看 mock 下助手回应与提案流转
const ta = page.locator('.sp-composer textarea, .sp-composer .ant-input').first()
await ta.fill('把第 1 集结尾的反转改得更狠一点')
await page.keyboard.press('Enter')
await page.waitForTimeout(4000)

console.log('after send:', JSON.stringify(await page.evaluate(() => ({
  running: !!document.querySelector('.sp-assistant__running, [aria-label*="停止"]'),
  messages: document.querySelectorAll('.sp-chat, .sp-message, [class*="message"]').length,
  proposalCards: document.querySelectorAll('.sp-proposal').length,
  tabs: [...document.querySelectorAll('.sp-canvas .ant-tabs-tab')].map((t) => t.textContent?.trim()),
  activeTab: document.querySelector('.sp-canvas .ant-tabs-tab-active')?.textContent?.trim(),
  canvasTitle: document.querySelector('.sp-canvas__title')?.textContent,
  diffVisible: !!document.querySelector('.sp-diff'),
  planVisible: !!document.querySelector('.sp-plan'),
  welcome: !!document.querySelector('.sp-studio__welcome'),
}))))
await page.screenshot({ path: 'test-results/studio/after-send.png' })
await browser.close()
