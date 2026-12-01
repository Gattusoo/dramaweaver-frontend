import { chromium } from 'playwright-core'
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)
await page.locator('.cr-reference').first().click()
await page.waitForTimeout(500)
console.log(await page.locator('#cr-idea').evaluate(el => ({
  valueLength: el.value.length,
  selectionStart: el.selectionStart,
  selectionEnd: el.selectionEnd,
  focused: document.activeElement === el,
})))
await browser.close()
