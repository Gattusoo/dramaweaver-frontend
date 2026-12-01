import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'

const dir = resolve('test-results/detail-redesign')
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })

async function login(page) {
  await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
  await page.evaluate(() =>
    localStorage.setItem(
      'shortplay-auth',
      JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 }),
    ),
  )
}

for (const [w, h] of [[1024, 900], [820, 900]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  await login(page)
  await page.goto('http://localhost:5173/plays/1', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1200)
  console.log(w, JSON.stringify(await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > window.innerWidth,
    headH: Math.round(document.querySelector('.pd-head')?.getBoundingClientRect().height ?? 0),
    actionsH: Math.round(document.querySelector('.pd-head__actions')?.getBoundingClientRect().height ?? 0),
    cols: getComputedStyle(document.querySelector('.pd-ep-grid')).gridTemplateColumns,
    titleW: Math.round(document.querySelector('.pd-head__title')?.getBoundingClientRect().width ?? 0),
  }))))
  await page.screenshot({ path: resolve(dir, `play-1-${w}.png`) })
  await page.close()
}

const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
await login(page)
await page.goto('http://localhost:5173/plays/3', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1200)
await page.getByRole('tab', { name: /素材库/ }).click()
await page.waitForTimeout(600)
await page.screenshot({ path: resolve(dir, 'play-3-assets-empty.png') })
console.log('empty assets', JSON.stringify(await page.evaluate(() => ({
  addOnly: document.querySelectorAll('.sp-char--add').length,
  addW: Math.round(document.querySelector('.sp-char--add')?.getBoundingClientRect().width ?? 0),
  addH: Math.round(document.querySelector('.sp-char--add')?.getBoundingClientRect().height ?? 0),
  note: document.querySelector('.sp-char__empty-note')?.textContent?.trim(),
}))))

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
await login(mobile)
await mobile.goto('http://localhost:5173/plays/1', { waitUntil: 'domcontentloaded' })
await mobile.waitForTimeout(1200)
await mobile.getByRole('tab', { name: /素材库/ }).click()
await mobile.waitForTimeout(800)
console.log('mobile assets', JSON.stringify(await mobile.evaluate(() => ({
  overflow: document.documentElement.scrollWidth > window.innerWidth,
  cols: getComputedStyle(document.querySelector('.sp-char-grid')).gridTemplateColumns,
  addH: Math.round(document.querySelector('.sp-char--add')?.getBoundingClientRect().height ?? 0),
}))))
await mobile.screenshot({ path: resolve(dir, 'play-1-mobile-assets.png'), fullPage: true })
await browser.close()
