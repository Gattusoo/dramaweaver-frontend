import { chromium } from 'playwright-core'
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('pageerror', (e) => console.log('ERROR', e.message))
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.evaluate(() => localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 })))
await page.goto('http://localhost:5173/studio/1', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1800)
console.log(JSON.stringify(await page.evaluate(() => ({
  layout: document.querySelector('.sp-studio__grid') ? '3col' : 'unknown',
  nav: document.querySelector('.sp-studio__nav')?.getBoundingClientRect().width,
  chat: document.querySelector('.sp-studio__chat')?.getBoundingClientRect().width,
  canvas: document.querySelector('.sp-studio__canvas')?.getBoundingClientRect().width,
  tabs: [...document.querySelectorAll('.sp-canvas .ant-tabs-tab')].map((t) => t.textContent?.trim()),
  welcome: document.querySelector('.sp-studio__welcome h2')?.textContent,
  composer: !!document.querySelector('.sp-studio__composer textarea, .sp-studio__composer .ant-input'),
}))))
await page.screenshot({ path: 'test-results/studio/current-desktop.png' })
await browser.close()
