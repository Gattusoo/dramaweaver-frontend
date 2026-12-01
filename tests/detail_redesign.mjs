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

const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
page.on('pageerror', (e) => console.log('ERROR', e.message))
await login(page)

for (const id of [1, 2, 3, 4, 6, 5]) {
  const res = await page.goto(`http://localhost:5173/plays/${id}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1400)
  const info = await page.evaluate(() => {
    const head = document.querySelector('.pd-head')
    const cards = [...document.querySelectorAll('.pd-ep__card:not(.pd-ep__card--add)')]
    return {
      status: document.querySelector('.pd-head__title-row .ant-tag')?.textContent?.trim(),
      h1: document.querySelector('h1')?.textContent?.trim(),
      headH: Math.round(head?.getBoundingClientRect().height ?? 0),
      headW: Math.round(head?.getBoundingClientRect().width ?? 0),
      tabs: [...document.querySelectorAll('.ant-tabs-tab')].map((t) => t.textContent?.trim()),
      cards: cards.length,
      firstCard: cards[0]?.textContent?.trim().slice(0, 90),
      addCard: !!document.querySelector('.pd-ep__card--add'),
      primary: document.querySelector('.pd-head__actions .ant-btn-primary')?.textContent?.trim(),
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    }
  })
  console.log(id, res?.status(), JSON.stringify(info))
  await page.screenshot({ path: resolve(dir, `play-${id}-episodes.png`) })
  if (id === 1) {
    const assetsTab = page.getByRole('tab', { name: /素材库/ })
    await assetsTab.click()
    await page.waitForTimeout(900)
    console.log('assets', JSON.stringify(await page.evaluate(() => ({
      charCards: document.querySelectorAll('.sp-char').length,
      charToolbar: document.querySelector('.sp-char__toolbar')?.textContent?.trim(),
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    }))))
    await page.screenshot({ path: resolve(dir, 'play-1-assets.png') })
  }
}

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
mobile.on('pageerror', (e) => console.log('MOBILE ERROR', e.message))
await login(mobile)
await mobile.goto('http://localhost:5173/plays/1', { waitUntil: 'domcontentloaded' })
await mobile.waitForTimeout(1500)
console.log('mobile', JSON.stringify(await mobile.evaluate(() => ({
  overflow: document.documentElement.scrollWidth > window.innerWidth,
  scrollWidth: document.documentElement.scrollWidth,
  innerWidth: window.innerWidth,
  headH: Math.round(document.querySelector('.pd-head')?.getBoundingClientRect().height ?? 0),
  actionsW: Math.round(document.querySelector('.pd-head__actions')?.getBoundingClientRect().width ?? 0),
  actionsH: Math.round(document.querySelector('.pd-head__actions')?.getBoundingClientRect().height ?? 0),
  cardCols: getComputedStyle(document.querySelector('.pd-ep-grid')).gridTemplateColumns,
}))))
await mobile.screenshot({ path: resolve(dir, 'play-1-mobile-episodes.png'), fullPage: true })
await browser.close()
