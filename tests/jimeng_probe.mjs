import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
const dir = resolve('test-results/jimeng-probe')
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, locale: 'zh-CN' })
const page = await ctx.newPage()
const urls = [
  'https://jimeng.jianying.com/ai-tool/generate?type=video',
  'https://jimeng.jianying.com/ai-tool/generate',
  'https://jimeng.jianying.com/ai-tool/home',
  'https://jimeng.jianying.com/',
]
for (const u of urls) {
  try {
    await page.goto(u, { waitUntil: 'domcontentloaded', timeout: 25000 })
    await page.waitForTimeout(5000)
    const name = u.replace(/[^a-z]+/gi, '_').slice(-40)
    await page.screenshot({ path: resolve(dir, `jm${name}.png`) })
    console.log('URL', u)
    console.log('  final:', page.url())
    console.log('  title:', await page.title())
    // dump visible control text near any input
    const info = await page.evaluate(() => {
      const t = (sel) => Array.from(document.querySelectorAll(sel)).map(e => e.innerText?.trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, 25)
      return {
        buttons: t('button'),
        radios: [...t('[role="radio"]'), ...t('.semi-radio'), ...t('[class*="radio"]')].slice(0, 30),
        tabs: t('[role="tab"]'),
        labels: t('label'),
        textareaPlaceholder: Array.from(document.querySelectorAll('textarea,[contenteditable="true"]')).map(e => e.placeholder || e.getAttribute('data-placeholder')).filter(Boolean),
      }
    })
    console.log('  ' + JSON.stringify(info, null, 1).replace(/\n/g, '\n  '))
  } catch (e) {
    console.log('FAIL', u, e.message?.slice(0, 70))
  }
}
await browser.close()
