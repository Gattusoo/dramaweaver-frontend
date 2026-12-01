import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
const shotDir = resolve('test-results/reference')
mkdirSync(shotDir, { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
for (const [name, url] of [['jimeng', 'https://jimeng.jianying.com/ai-tool/home'], ['hailuo', 'https://hailuoai.video/']]) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'zh-CN' })
  const page = await context.newPage()
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForTimeout(12000)
    await page.screenshot({ path: resolve(shotDir, `${name}.png`), fullPage: false })
    const layout = await page.evaluate(() => [...document.querySelectorAll('nav,aside,header,[class*="sidebar" i],[class*="side-bar" i],[class*="topbar" i],[class*="header" i]')].slice(0, 30).map(el => {
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return { tag: el.tagName, cls: String(el.className).slice(0, 180), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), text: el.innerText?.slice(0, 300), display: s.display, bg: s.backgroundColor }
    }))
    console.log(name, JSON.stringify(layout, null, 2))
  } catch (e) { console.log(name, 'ERROR', e.message) }
  await context.close()
}
await browser.close()
