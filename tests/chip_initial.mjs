import { chromium } from 'playwright-core'
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
await page.goto('http://localhost:5173/create', { waitUntil: 'domcontentloaded' })
await page.evaluate(() => localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: 'mock-token', user: { id: 1, username: 'demo', is_platform_admin: true } }, version: 0 })))
await page.goto('http://localhost:5173/plays/1/episodes/104', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1800)
console.log(JSON.stringify(await page.evaluate(() => ({
  scrollY: window.scrollY,
  docH: document.documentElement.scrollHeight,
  innerH: window.innerHeight,
  active: document.querySelector('.ee-scenes__chip.is-active')?.textContent?.trim(),
  activeIndex: [...document.querySelectorAll('.ee-scenes__chip')].findIndex((c) => c.classList.contains('is-active')),
  sections: [...document.querySelectorAll('.ee-scene')].map((s) => ({
    id: s.dataset.sceneId,
    top: Math.round(s.getBoundingClientRect().top),
    bottom: Math.round(s.getBoundingClientRect().bottom),
  })),
})), null, 2))
await browser.close()
