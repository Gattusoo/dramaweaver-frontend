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

for (const id of [1, 2, 3]) {
  await page.goto(`http://localhost:5173/plays/${id}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1200)
  const primary = await page.locator('.pd-hero__actions .ant-btn-primary').innerText()
  await page.getByRole('button', { name: '更多' }).click()
  await page.waitForTimeout(300)
  const items = await page.locator('.ant-dropdown:visible .ant-dropdown-menu-item').allInnerTexts()
  console.log(`play ${id} primary=${primary} menu=${JSON.stringify(items)}`)
  await page.keyboard.press('Escape')

  if (id === 3) {
    // 编辑作品信息应打开设置抽屉
    await page.getByRole('button', { name: '更多' }).click()
    await page.locator('.ant-dropdown:visible .ant-dropdown-menu-item', { hasText: '编辑作品信息' }).click()
    await page.waitForTimeout(500)
    console.log('drawer open:', await page.locator('.ant-drawer-open').count(), 'title:', await page.locator('.ant-drawer-open .ant-drawer-title').innerText().catch(() => ''))
  }
}
await browser.close()
