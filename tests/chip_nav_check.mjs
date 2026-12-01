import { chromium } from 'playwright-core'

const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
page.on('pageerror', (e) => console.log('ERROR', e.message))
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.evaluate(() =>
  localStorage.setItem(
    'shortplay-auth',
    JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 }),
  ),
)
await page.goto('http://localhost:5173/plays/1/episodes/104', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)

const before = await page.evaluate(() => ({
  scrollY: window.scrollY,
  docH: document.documentElement.scrollHeight,
  active: document.querySelector('.ee-scenes__chip.is-active')?.textContent?.trim(),
  stickyTop: getComputedStyle(document.querySelector('.ee-scenes')).top,
  scenesRect: document.querySelector('.ee-scenes')?.getBoundingClientRect().top,
  sc2Top: document.getElementById('ee-scene-' + document.querySelectorAll('.ee-scene')[1]?.dataset.sceneId)?.getBoundingClientRect().top,
}))
console.log('before jump:', JSON.stringify(before))

await page.locator('.ee-scenes__chip').nth(1).click()
await page.waitForTimeout(300)
const mid = await page.evaluate(() => ({
  scrollY: window.scrollY,
  active: document.querySelector('.ee-scenes__chip.is-active')?.textContent?.trim(),
  sc2Top: document.getElementById('ee-scene-' + document.querySelectorAll('.ee-scene')[1]?.dataset.sceneId)?.getBoundingClientRect().top,
}))
console.log('mid jump (300ms):', JSON.stringify(mid))

await page.waitForTimeout(900)
const after = await page.evaluate(() => ({
  scrollY: window.scrollY,
  active: document.querySelector('.ee-scenes__chip.is-active')?.textContent?.trim(),
  sc2Top: document.getElementById('ee-scene-' + document.querySelectorAll('.ee-scene')[1]?.dataset.sceneId)?.getBoundingClientRect().top,
  stickyVisible: (document.querySelector('.ee-scenes')?.getBoundingClientRect().top ?? 99) <= 8,
}))
console.log('after jump:', JSON.stringify(after))

// 手动滚到底部，看高亮是否跟随到 SC2
await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
await page.waitForTimeout(400)
console.log('scrolled to bottom:', await page.evaluate(() => ({
  scrollY: window.scrollY,
  active: document.querySelector('.ee-scenes__chip.is-active')?.textContent?.trim(),
})))
await page.screenshot({ path: 'test-results/episode-editor/chip-debug.png' })
await browser.close()
