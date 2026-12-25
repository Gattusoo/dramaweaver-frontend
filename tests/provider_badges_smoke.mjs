/**
 * AI 供应商模型标签页面冒烟（mock 模式，无需后端）：
 * - LLM 卡片显示多模态 / 上下文标签；
 * - IMAGE 卡片显示显式免费标签；
 * - 模型工作台（Drawer）的可添加行显示多模态 / 上下文，且不重复类型列。
 *
 * 用法：node tests/provider_badges_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行。
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5199'
const EDGE = EDGE_PATH
const ADMIN = { id: 1, username: 'admin', email: 'a@b.c', is_platform_admin: true }

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addInitScript((u) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', refreshToken: 'mock-refresh', user: u },
      version: 0,
    }))
  }, ADMIN)
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)))

  await page.goto(`${base}/settings?tab=providers`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '自定义供应商' }).waitFor({ timeout: 10_000 })
  await page.waitForTimeout(800)

  // LLM 标签页：GPT-4o 多模态 + 128K；DeepSeek-V3 128K
  record('card-multimodal', (await page.getByText('多模态', { exact: true }).count()) > 0)
  record('card-context-128k', (await page.getByText('128K 上下文', { exact: true }).count()) > 0)

  // IMAGE 标签页：SD-XL 显式免费
  await page.getByRole('button', { name: /IMAGE/ }).first().click()
  await page.waitForTimeout(800)
  record('card-free-explicit', (await page.getByText('免费', { exact: true }).count()) > 0)

  // 模型工作台：SiliconFlow 无已导入模型，可添加行能列出 GPT-4o 及其标签
  await page.getByRole('button', { name: /LLM/ }).first().click()
  await page.waitForTimeout(800)
  const card = page.locator('article').filter({ hasText: 'SiliconFlow' }).first()
  await card.getByRole('button', { name: '模型管理' }).click()
  const drawer = page.locator('.ant-drawer-section.sp-prov-models:visible')
  await drawer.waitFor({ timeout: 10_000 })
  await page.waitForTimeout(800)
  const modalText = await drawer.innerText()
  record('drawer-multimodal', modalText.includes('多模态'), modalText.replace(/\n/g, ' ').slice(0, 160))
  record('drawer-context', modalText.includes('128K 上下文'))
  record('drawer-type-label-zh', modalText.includes('文本') && !modalText.includes('LLM'))
  record('drawer-has-add-sections', modalText.includes('可添加') && modalText.includes('全部添加'))
} finally {
  await browser.close()
}

const failed = results.filter((item) => !item.ok)
console.log(`PASS ${results.length - failed.length}/${results.length}`)
if (failed.length) process.exit(1)
