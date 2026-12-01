import { chromium } from 'playwright-core'

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.evaluate(() => localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 })))
await page.goto('http://localhost:5173/plays/1/episodes/104', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)

const rects = await page.evaluate(() => {
  const chip = document.querySelector('.ee-scenes__chip')
  const cr = chip.getBoundingClientRect()
  const kids = [...chip.children].map((el) => {
    const r = el.getBoundingClientRect()
    return { cls: el.className, text: el.textContent, topGap: +(r.top - cr.top).toFixed(1), bottomGap: +(cr.bottom - r.bottom).toFixed(1), h: +r.height.toFixed(1) }
  })
  return { chipH: cr.height, chipTop: +cr.top.toFixed(1), chipBottom: +cr.bottom.toFixed(1), kids }
})
console.log(JSON.stringify(rects, null, 2))
await page.locator('.ee-scenes').screenshot({ path: 'test-results/episode-editor/chips-alignment.png' })
await browser.close()
