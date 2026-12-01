import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
const dir = resolve('test-results/ref-sites')
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

const sites = [
  { name: 'midjourney2', url: 'https://www.midjourney.com/create', wait: 6000 },
  { name: 'kling-create', url: 'https://klingai.com/create', wait: 5000 },
  { name: 'jimeng', url: 'https://jimeng.jianying.com/', wait: 6000 },
  { name: 'hailuo', url: 'https://hailuoai.video/', wait: 6000 },
]
for (const s of sites) {
  try {
    await page.goto(s.url, { waitUntil: 'domcontentloaded', timeout: 20000 })
    await page.waitForTimeout(s.wait)
    await page.screenshot({ path: resolve(dir, `${s.name}.png`), fullPage: false })
    console.log('OK', s.name)
  } catch (e) {
    console.log('FAIL', s.name, e.message?.slice(0, 60))
  }
}
await browser.close()
