import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'

const dir = resolve('test-results/episode-editor')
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

// play 1（已完成，10 集）→ 点第一个分集卡进入编辑页
await page.goto('http://localhost:5173/plays/1', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1200)
await page.locator('.pd-ep__card:not(.pd-ep__card--add)').first().click()
await page.waitForTimeout(1500)
console.log('url:', page.url())
const info = await page.evaluate(() => ({
  h1: document.querySelector('.ee-head__title')?.textContent?.trim(),
  crumb: document.querySelector('.ee-head__crumb')?.textContent?.trim(),
  actions: [...document.querySelectorAll('.ee-head__actions .ant-btn')].map((b) => b.textContent?.trim()),
  infoBar: document.querySelector('.ee-info__synopsis')?.textContent?.trim().slice(0, 50),
  chips: [...document.querySelectorAll('.ee-scenes__chip')].map((c) => c.textContent?.trim()),
  sections: document.querySelectorAll('.ee-scene').length,
  shotCards: document.querySelectorAll('.ee-shot').length,
  firstShot: document.querySelector('.ee-shot')?.textContent?.trim().slice(0, 100),
  rhythm: document.querySelector('.ee-rhythm__title')?.textContent?.trim(),
  timelineShots: document.querySelectorAll('.ee-rhythm .sp-timeline__shot').length,
  overflow: document.documentElement.scrollWidth > window.innerWidth,
}))
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: resolve(dir, 'ep1-desktop.png'), fullPage: true })

// 场景 chip 跳转
const chips = page.locator('.ee-scenes__chip')
const chipCount = await chips.count()
if (chipCount > 1) {
  await chips.nth(1).click()
  await page.waitForTimeout(800)
  console.log('after jump active chip:', await page.locator('.ee-scenes__chip.is-active').textContent())
}

// 分镜卡 → 编辑抽屉
await page.locator('.ee-shot').first().click()
await page.waitForTimeout(800)
console.log('drawer open:', await page.locator('.ant-drawer-title').first().textContent().catch(() => 'none'))
await page.screenshot({ path: resolve(dir, 'ep1-shot-drawer.png') })
await page.keyboard.press('Escape')
await page.waitForTimeout(400)

// 分集信息弹窗
await page.getByRole('button', { name: '编辑分集信息' }).click()
await page.waitForTimeout(500)
console.log('info modal:', await page.locator('.ant-modal-title').textContent())
await page.screenshot({ path: resolve(dir, 'ep1-info-modal.png') })
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// 平板 + 移动端
for (const [w, h, name] of [[820, 1000, 'tablet'], [390, 844, 'mobile']]) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: name === 'mobile' ? 2 : 1 })
  await login(p)
  await p.goto(page.url(), { waitUntil: 'domcontentloaded' })
  await p.waitForTimeout(1500)
  console.log(name, JSON.stringify(await p.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > window.innerWidth,
    headH: Math.round(document.querySelector('.ee-head')?.getBoundingClientRect().height ?? 0),
    actionsH: Math.round(document.querySelector('.ee-head__actions')?.getBoundingClientRect().height ?? 0),
    shotCols: getComputedStyle(document.querySelector('.ee-shots')).gridTemplateColumns,
    chipScrollable: document.querySelector('.ee-scenes')?.scrollWidth > document.querySelector('.ee-scenes')?.clientWidth,
  }))))
  await p.screenshot({ path: resolve(dir, `ep1-${name}.png`), fullPage: name === 'mobile' })
  await p.close()
}
await browser.close()
