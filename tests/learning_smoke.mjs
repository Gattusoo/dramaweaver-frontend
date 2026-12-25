/**
 * 学习 / 评估 / 剧本版本前端消费冒烟（mock 模式，无需后端）。
 *
 * 覆盖：
 * 1. /settings?tab=assistant&sub=skills：全局 + 短剧技能、按作用域过滤、新建、归档与含归档视图。
 * 2. /settings?tab=assistant&sub=experiments：普通成功率报告、cost_comparison 费用报告、记录结果。
 * 3. /settings?tab=assistant&sub=evaluation：指标均值、按日趋势 SVG、周期切换。
 * 4. 分集编辑器「版本」抽屉：列表分组、新建快照、版本对比、建分支、三方合并。
 *
 * 用法：node tests/learning_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行。
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5198'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const ADMIN = { id: 1, username: 'admin', email: 'a@b.c', is_platform_admin: true }

async function injectAuth(context, user) {
  await context.addInitScript((u) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', refreshToken: 'mock-refresh', user: u },
      version: 0,
    }))
  }, user)
}

async function spa(page, path) {
  await page.evaluate((p) => {
    history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await page.waitForTimeout(350)
}

for (let i = 0; i < 50; i++) {
  try {
    const res = await fetch(base)
    if (res.ok) break
  } catch {
    /* dev server not ready */
  }
  await sleep(200)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(context, ADMIN)
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.message}`))

  // ---- 1. 技能库 ----
  await page.goto(`${base}/settings?tab=assistant&sub=skills`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '技能库' }).waitFor({ timeout: 15_000 })
  await page.getByText('先立反转再补情绪', { exact: true }).waitFor({ timeout: 8000 })
  record('skills-global-list', true)
  record('skills-play-scope-visible', (await page.getByText('霸总开场三秒抓人', { exact: true }).count()) === 1)
  record('skills-confidence-column', (await page.getByText('83.3%', { exact: true }).count()) > 0)

  // 过滤「仅全局技能」：短剧级技能应消失
  const filter = page.getByRole('combobox', { name: '按短剧过滤' })
  await filter.click()
  await page.locator('.ant-select-dropdown:visible').getByText('仅全局技能', { exact: true }).click()
  await sleep(250)
  record('skills-filter-global', (await page.getByText('霸总开场三秒抓人', { exact: true }).count()) === 0)
  await filter.click()
  await page.locator('.ant-select-dropdown:visible').getByText('全部作用域', { exact: true }).click()
  await sleep(250)

  // 新建全局技能
  await page.getByRole('button', { name: '新建技能' }).click()
  const createModal = page.locator('.ant-modal:visible')
  await createModal.getByText('新建技能', { exact: true }).waitFor()
  await createModal.getByLabel('技能名').fill('E2E 冒烟技能')
  await createModal.getByLabel('描述').fill('由学习页冒烟创建')
  await createModal.getByRole('button', { name: /保\s*存/ }).click()
  await page.getByText('技能已创建', { exact: true }).waitFor({ timeout: 8000 })
  await page.getByText('E2E 冒烟技能', { exact: true }).waitFor({ timeout: 8000 })
  record('skills-create', true)

  // 归档 + 含归档视图
  const row = page.locator('tr', { hasText: 'E2E 冒烟技能' })
  await row.getByRole('button', { name: /归\s*档/ }).click()
  const confirm = page.locator('.ant-modal:visible')
  await confirm.getByRole('button', { name: /归\s*档/ }).click()
  await page.getByText('已归档，不再参与检索注入', { exact: true }).waitFor({ timeout: 8000 })
  await page.getByText('含已归档', { exact: true }).click()
  await page.getByText('已归档', { exact: true }).first().waitFor({ timeout: 4000 })
  record('skills-archive-and-view', (await page.getByRole('button', { name: /启\s*用/ }).count()) > 0)

  // ---- 2. 策略实验 ----
  await spa(page, '/settings?tab=assistant&sub=experiments')
  await page.getByRole('heading', { name: '策略实验' }).waitFor({ timeout: 10_000 })
  await page.getByText('提案生成策略 A/B', { exact: true }).waitFor({ timeout: 8000 })
  await page.locator('tr', { hasText: '提案生成策略 A/B' }).getByRole('button', { name: /报\s*告/ }).click()
  const reportModal = page.locator('.ant-modal:visible')
  await reportModal.getByText('推荐变体 A', { exact: false }).waitFor({ timeout: 8000 })
  record('experiment-normal-report', (await reportModal.getByText('成功率', { exact: true }).count()) > 0)
  await reportModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()

  await page.locator('tr', { hasText: '大小模型费用对比' }).getByRole('button', { name: /报\s*告/ }).click()
  const costModal = page.locator('.ant-modal:visible')
  await costModal.getByText('成本对比：', { exact: false }).waitFor({ timeout: 8000 })
  record('experiment-cost-report', (await costModal.getByText('平均费用 / 次', { exact: true }).count()) >= 1)
  await costModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()

  // 记录结果（默认变体 A + 成功）
  await page.locator('tr', { hasText: '提案生成策略 A/B' }).getByRole('button', { name: '记录结果' }).click()
  const outcomeModal = page.locator('.ant-modal:visible')
  await outcomeModal.getByRole('button', { name: /记\s*录/ }).click()
  await page.getByText('结果已记录', { exact: true }).waitFor({ timeout: 8000 })
  record('experiment-outcome', true)

  // ---- 3. 评估指标 ----
  await spa(page, '/settings?tab=assistant&sub=evaluation')
  await page.getByRole('heading', { name: '评估指标' }).waitFor({ timeout: 10_000 })
  await page.getByText('任务完成率', { exact: true }).first().waitFor({ timeout: 8000 })
  const svgCount = await page.locator('svg[role="img"]').count()
  record('evaluation-metrics-and-trend', svgCount >= 3, `svg=${svgCount}`)
  await page.getByText('近 30 天', { exact: true }).click()
  await page.getByText('指标均值（30 天）', { exact: true }).waitFor({ timeout: 8000 })
  record('evaluation-period-switch', true)

  // ---- 4. 剧本版本 ----
  const episodeId = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const play = await http.get('/plays/1/')
    return play.episodes[0].id
  })
  await spa(page, `/plays/1/episodes/${episodeId}`)
  await page.getByRole('button', { name: /版\s*本/ }).waitFor({ timeout: 10_000 })
  await page.getByRole('button', { name: /版\s*本/ }).click()
  const drawer = page.locator('.ant-drawer:visible')
  await drawer.getByText('main（', { exact: false }).waitFor({ timeout: 8000 })
  await drawer.getByText('alt（', { exact: false }).waitFor({ timeout: 4000 })
  record('versions-grouped-branches', true)

  // 新建快照
  await drawer.getByRole('button', { name: '新建快照' }).click()
  const snapshotModal = page.locator('.ant-modal:visible')
  await snapshotModal.getByLabel('说明').fill('冒烟快照')
  await snapshotModal.getByRole('button', { name: /创\s*建/ }).click()
  await page.getByText('版本快照已创建', { exact: true }).waitFor({ timeout: 8000 })
  await drawer.getByText('冒烟快照', { exact: true }).waitFor({ timeout: 8000 })
  record('versions-create-snapshot', true)

  // 对比
  await drawer.getByRole('button', { name: /对\s*比/ }).first().click()
  const compareModal = page.locator('.ant-modal:visible')
  await compareModal.getByText('正文', { exact: true }).waitFor({ timeout: 8000 })
  record('versions-compare', (await compareModal.getByText('场景字段', { exact: true }).count()) === 1)
  await compareModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()

  // 建分支
  await drawer.getByRole('button', { name: '建分支' }).first().click()
  const branchModal = page.locator('.ant-modal:visible')
  await branchModal.getByLabel('新分支名').fill('smoke-branch')
  await branchModal.getByRole('button', { name: '创建分支' }).click()
  await page.getByText('分支已创建', { exact: true }).waitFor({ timeout: 8000 })
  await drawer.getByText('smoke-branch（', { exact: false }).waitFor({ timeout: 8000 })
  record('versions-create-branch', true)

  // 三方合并（默认分支内容一致，应干净合并）
  await drawer.getByRole('button', { name: '三方合并' }).click()
  const mergeModal = page.locator('.ant-modal:visible')
  await mergeModal.getByRole('button', { name: /合\s*并/ }).click()
  await page.getByText('已合并为', { exact: false }).waitFor({ timeout: 8000 })
  record('versions-merge-clean', true)

  record('no-page-errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300))
} catch (e) {
  record('unexpected-exception', false, e?.stack ?? String(e))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
