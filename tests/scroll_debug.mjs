import { chromium } from 'playwright-core'
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.evaluate(() => localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 })))
await page.goto('http://localhost:5173/plays/1/episodes/104', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)
console.log(JSON.stringify(await page.evaluate(() => {
  const els = [document.documentElement, document.body, document.querySelector('.sp-shell'), document.querySelector('.sp-shell__main'), document.querySelector('.sp-content')]
  return els.map((el) => el && {
    tag: el.tagName + '.' + String(el.className).slice(0, 30),
    overflowY: getComputedStyle(el).overflowY,
    height: getComputedStyle(el).height,
    scrollH: el.scrollHeight,
    clientH: el.clientHeight,
  })
}), null, 1))
await browser.close()
