import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
const dir = resolve('test-results/ref-sites')
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

const sites = [
  { name: 'midjourney', url: 'https://www.midjourney.com/create' },
  { name: 'runway', url: 'https://runwayml.com/' },
  { name: 'pika', url: 'https://pika.art/' },
  { name: 'kling', url: 'https://klingai.com/' },
  { name: 'suno', url: 'https://suno.com/create' },
  { name: 'ideogram', url: 'https://ideogram.ai/' },
]
for (const s of sites) {
  try {
    await page.goto(s.url, { waitUntil: 'domcontentloaded', timeout: 15000 })
    await page.waitForTimeout(4000)
    await page.screenshot({ path: resolve(dir, `${s.name}.png`), fullPage: false })
    console.log('OK', s.name)
  } catch (e) {
    console.log('FAIL', s.name, e.message?.slice(0, 80))
  }
}
await browser.close()
