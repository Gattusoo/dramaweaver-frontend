import { chromium } from 'playwright-core'

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 500 } })
page.on('pageerror', (e) => console.log('ERROR', e.message))
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.evaluate(() => localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 })))
await page.goto('http://localhost:5173/plays/1/episodes/104', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)

const meta = await page.evaluate(() => {
  const nav = document.querySelector('.ee-scenes')
  const topbar = document.querySelector('.sp-topbar')
  return {
    docH: document.documentElement.scrollHeight,
    viewport: window.innerHeight,
    navTop: nav?.getBoundingClientRect().top,
    navZ: getComputedStyle(nav).zIndex,
    navSticky: getComputedStyle(nav).top,
    topbarH: topbar?.getBoundingClientRect().height,
    topbarZ: getComputedStyle(topbar).zIndex,
    chipsVisible: [...document.querySelectorAll('.ee-scenes__chip')].map((c) => c.textContent?.trim()),
  }
})
console.log('initial:', JSON.stringify(meta))

await page.locator('.ee-scenes__chip').nth(1).click()
await page.waitForTimeout(1200)
console.log('after click SC2:', JSON.stringify(await page.evaluate(() => {
  const nav = document.querySelector('.ee-scenes')
  const sc2 = document.getElementById('ee-scene-' + document.querySelectorAll('.ee-scene')[1]?.dataset.sceneId)
  const topbar = document.querySelector('.sp-topbar')
  return {
    scrollY: Math.round(window.scrollY),
    active: document.querySelector('.ee-scenes__chip.is-active')?.textContent?.trim(),
    navTop: Math.round(nav?.getBoundingClientRect().top ?? -1),
    navBottom: Math.round(nav?.getBoundingClientRect().bottom ?? -1),
    topbarBottom: Math.round(topbar?.getBoundingClientRect().bottom ?? -1),
    sc2Top: Math.round(sc2?.getBoundingClientRect().top ?? -1),
    sc2HeadTop: Math.round(sc2?.querySelector('.ee-scene__head')?.getBoundingClientRect().top ?? -1),
    navOverlapsScene: nav && sc2 ? nav.getBoundingClientRect().bottom > sc2.querySelector('.ee-scene__head').getBoundingClientRect().top : null,
  }
})))
await page.screenshot({ path: 'test-results/episode-editor/chip-jump-sc2.png' })

// 手动滚到最底，看 sticky nav 和 topbar 的关系
await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
await page.waitForTimeout(500)
console.log('bottom:', JSON.stringify(await page.evaluate(() => {
  const nav = document.querySelector('.ee-scenes')
  const topbar = document.querySelector('.sp-topbar')
  return {
    scrollY: Math.round(window.scrollY),
    active: document.querySelector('.ee-scenes__chip.is-active')?.textContent?.trim(),
    navTop: Math.round(nav?.getBoundingClientRect().top ?? -1),
    navBottom: Math.round(nav?.getBoundingClientRect().bottom ?? -1),
    topbarBottom: Math.round(topbar?.getBoundingClientRect().bottom ?? -1),
    navBehindTopbar: nav && topbar ? nav.getBoundingClientRect().top < topbar.getBoundingClientRect().bottom : null,
  }
})))
await page.screenshot({ path: 'test-results/episode-editor/chip-bottom.png' })
await browser.close()
