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
await page.goto('http://localhost:5173/plays/1', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1200)

await page.getByRole('button', { name: '编辑作品信息' }).click()
await page.waitForTimeout(500)
console.log('gear drawer:', await page.locator('.ant-drawer-title').innerText())
await page.keyboard.press('Escape')
await page.waitForTimeout(400)

await page.getByRole('button', { name: '更多操作' }).click()
await page.waitForTimeout(300)
console.log('more items:', await page.locator('.ant-dropdown-menu-item').allInnerTexts())
await page.getByText('编辑制作规则', { exact: true }).click()
await page.waitForTimeout(500)
console.log('more drawer:', await page.locator('.ant-drawer-title').innerText())
await page.keyboard.press('Escape')
await browser.close()
