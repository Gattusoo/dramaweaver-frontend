/**
 * 助手 Harness 能力浏览器冒烟（mock 模式）：
 * - span 归并 / 成功重试 / 参数修复 / 降级 / 终止、重复 span 幂等
 * - 轮次 trace：运行中 pending、完成后加载、失败重试、历史轮次按 task_record 查询
 * - 会话树：只读浏览、键盘浏览、导航失败不改分支、导航成功刷新、fork 仅预览
 * - 手动压缩与摘要、活跃计划恢复与取消
 * - 跨会话隔离
 *
 * 用法：node tests/harness_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行。
 */
import { chromium } from 'playwright-core'

const base = process.argv[2] ?? 'http://localhost:5188'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const PLAY_ID = 6
const ADMIN = { id: 1, username: 'admin', email: 'a@b.c', is_platform_admin: true }

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const composer = (page) => page.locator('#sp-composer-input')
const modal = (page) => page.locator('.ant-modal:visible')
const drawer = (page) => page.locator('.ant-drawer:visible')

async function send(page, text) {
  await composer(page).fill(text)
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor()
  await composer(page).press('Enter')
  // 输入框里的文本也会被 getByText 命中，不能据此判断消息已发出：
  // 等轮次真正启动（停止按钮出现）且输入区清空，避免后续 waitDone 在启动前就通过。
  await page.getByRole('button', { name: '停止' }).waitFor({ timeout: 10_000 })
  await page.waitForFunction(() => document.querySelector('#sp-composer-input')?.value === '')
}

async function waitDone(page) {
  await page.getByRole('button', { name: '停止' }).waitFor({ state: 'hidden', timeout: 25_000 })
}

async function openTrace(page, index = -1) {
  await page.getByRole('button', { name: '查看本轮执行轨迹' }).nth(index).click()
}

async function closeModal(page) {
  await modal(page).getByRole('button', { name: '关闭' }).click()
  await modal(page).waitFor({ state: 'hidden' })
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript((u) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', refreshToken: 'mock-refresh', user: u },
      version: 0,
    }))
  }, ADMIN)
  const page = await ctx.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.stack || e.message}`))

  await page.goto(`${base}/studio/${PLAY_ID}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '真假千金：豪门风云', exact: true }).waitFor({ timeout: 15_000 })
  await composer(page).waitFor({ timeout: 10_000 })

  // ---------------- 1. 运行中空 trace → 完成后的重试/评估摘要 ----------------
  const RETRY_PROMPT = '请读取第 1 集剧本并重试，评估一下结尾'
  await send(page, RETRY_PROMPT)
  await page.getByRole('button', { name: '停止' }).waitFor({ timeout: 5_000 })
  await openTrace(page)
  await modal(page).getByText(/尚未产出执行轨迹/).waitFor({ timeout: 10_000 })
  record('trace-pending-while-running', true, '运行中显示轮次状态而不是错误')
  await closeModal(page)

  await waitDone(page)
  await page.getByText('重试 2 次', { exact: true }).waitFor({ timeout: 10_000 })
  record('retry-summary', true, '最终 span 到达后显示 2 次重试')
  await page.getByText('评估诊断 1', { exact: true }).waitFor()
  record('eval-summary', true, 'eval 仅作为诊断摘要展示')

  await openTrace(page)
  await modal(page).getByText('调用时序').waitFor({ timeout: 10_000 })
  const spanCount = await modal(page).locator('.sp-trace__spans > li').count()
  const totalsText = await modal(page).locator('.sp-trace__totals').innerText()
  record('trace-loaded', spanCount >= 4 && totalsText.includes('模型调用') && totalsText.includes('费用'),
    `${spanCount} 个 span；${totalsText.replace(/\s+/g, ' ').slice(0, 100)}`)
  record('trace-eval-diagnostic', (await modal(page).innerText()).includes('不作为作品质量评分'))
  await closeModal(page)

  // trace 加载失败可重试（持续注入，避免 StrictMode 双请求把一次性故障吃掉）
  await page.evaluate(() => { window.__spHarnessMock.failTrace = true })
  await openTrace(page)
  await modal(page).getByText('执行轨迹加载失败').waitFor({ timeout: 10_000 })
  await page.evaluate(() => { window.__spHarnessMock.failTrace = false })
  await modal(page).getByRole('button', { name: /^重\s*试$/ }).click()
  await modal(page).getByText('调用时序').waitFor({ timeout: 10_000 })
  record('trace-retry', true, '失败提示可重试，重试后加载成功')
  await closeModal(page)

  // ---------------- 2. 工具终止 / 重复 span / 计划完成 ----------------
  const TERM_PROMPT = '工具终止，同时检查结构节奏并重试，重复事件'
  await send(page, TERM_PROMPT)
  await waitDone(page)
  await page.getByText('工具终止 1', { exact: true }).waitFor({ timeout: 10_000 })
  await page.getByText('重试 2 次', { exact: true }).waitFor()
  await page.locator('.sp-harness__summary').click()
  const summaryInner = await page.locator('.sp-harness').innerText()
  record('tool-termination-degraded', summaryInner.includes('整轮仍可能按降级结果完成'), '单工具终止，整轮仍按 done 完成')
  const retryChips = await page.getByText('重试 2 次', { exact: true }).count()
  record('span-idempotent', retryChips === 1, '重复 span_id 未把重试次数翻倍')
  const planStrip = page.locator('.sp-plan[data-plan-status]')
  record('plan-finished', (await planStrip.first().innerText()).includes('已完成'), '计划完成后不再显示执行中')

  // ---------------- 3. 跨会话隔离 ----------------
  await page.getByRole('button', { name: '新会话' }).click()
  await page.getByText('想怎么改「真假千金：豪门风云」？').waitFor({ timeout: 5_000 })
  await send(page, '你好')
  await waitDone(page)
  const isolated = await page.locator('.sp-harness').count()
  record('session-isolation', isolated === 0, '新会话不显示上一会话的 harness 诊断')

  // ---------------- 4. 活跃计划恢复与取消 ----------------
  await page.getByRole('button', { name: '新会话' }).click()
  await page.getByText('想怎么改「真假千金：豪门风云」？').waitFor({ timeout: 5_000 })
  const PLAN_PROMPT = '同时制定一个持续计划，重写结尾结构'
  await send(page, PLAN_PROMPT)
  await waitDone(page)
  await page.getByText('执行中', { exact: true }).waitFor({ timeout: 10_000 })
  record('plan-active-after-turn', true, '持续计划在本轮结束后保持执行中')

  // 切换到别的会话再切回：进入会话时 GET /plan/ 恢复
  await page.locator('.sp-nav__label').filter({ hasText: '你好' }).click()
  await page.locator('.sp-nav__label').filter({ hasText: '同时制定' }).click()
  await page.getByText('执行中', { exact: true }).waitFor({ timeout: 10_000 })
  record('plan-restored-on-enter', true, '切换会话后从服务端恢复活跃计划')

  await page.getByRole('button', { name: '放弃计划' }).click()
  await modal(page).getByRole('button', { name: '放弃计划' }).click()
  await page.getByText('已放弃', { exact: true }).waitFor({ timeout: 10_000 })
  record('plan-cancel', true, '取消成功后显示已放弃，保留步骤摘要')

  // ---------------- 5. 会话树 / fork / 导航 ----------------
  await page.getByRole('button', { name: '运行诊断' }).click()
  await drawer(page).waitFor({ timeout: 10_000 })
  // 取消后的本地已放弃态在抽屉里可见（之后导航/压缩的 refreshSession 只恢复服务端活跃计划）
  await drawer(page).getByRole('tab', { name: '计划' }).click()
  await drawer(page).getByText('已放弃', { exact: true }).waitFor({ timeout: 10_000 })
  record('plan-tab-abandoned', true, '计划页签保留已放弃态摘要')
  await drawer(page).getByRole('tab', { name: '历史树' }).click()
  await drawer(page).locator('.sp-tree__node').first().waitFor({ timeout: 10_000 })
  record('tree-loaded', true, `${await drawer(page).locator('.sp-tree__node').count()} 个条目`)

  // 键盘浏览树
  const tree = drawer(page).locator('[role="tree"]')
  await tree.focus()
  await page.keyboard.press('ArrowDown')
  const treeFocused = await page.evaluate(() => Boolean(document.activeElement?.closest('[role="tree"]')))
  record('tree-keyboard', treeFocused, 'antd Tree 获得焦点后可用方向键浏览')

  // 选中第一条（用户消息），fork 仅预览
  await drawer(page).locator('.sp-tree__node').filter({ hasText: '用户消息' }).first().click()
  await drawer(page).getByRole('button', { name: '预览分支' }).click()
  await modal(page).getByText('仅预览，不会创建新会话').waitFor({ timeout: 10_000 })
  record('fork-preview', true, 'fork 返回路径预览且声明不会创建新会话')
  await closeModal(page)

  // 导航失败：服务端 409，卡片不本地切换
  await page.evaluate(() => { window.__spHarnessMock.failNavigateOnce = true })
  await drawer(page).getByRole('button', { name: '从此处继续' }).click()
  await modal(page).getByRole('button', { name: '切换分支' }).click()
  await page.getByText(/分支切换失败/).waitFor({ timeout: 10_000 })
  record('navigate-failure-keeps-branch', true, '失败 toast 出现，未预先改本地分支')
  await modal(page).getByRole('button', { name: /^取\s*消$/ }).click()
  await modal(page).waitFor({ state: 'hidden' })

  // 导航成功：分支摘要出现，视图重新加载
  await drawer(page).getByRole('button', { name: '从此处继续' }).click()
  await modal(page).getByRole('button', { name: '切换分支' }).click()
  await page.getByText('已切换分支，后续消息将从这里继续').waitFor({ timeout: 10_000 })
  await drawer(page).locator('.ant-alert-description').filter({ hasText: /已切换到条目/ }).first().waitFor({ timeout: 10_000 })
  record('navigate-success', true, '成功后显示分支摘要并刷新')

  // ---------------- 6. 手动压缩与摘要 ----------------
  await drawer(page).getByRole('tab', { name: '压缩与摘要' }).click()
  await drawer(page).locator('textarea').fill('保留角色设定相关决策')
  await drawer(page).getByRole('button', { name: '压缩上下文' }).click()
  await modal(page).getByRole('button', { name: /^压\s*缩$/ }).click()
  await page.getByText('上下文已压缩，原始条目仍保留在会话树中').waitFor({ timeout: 15_000 })
  await drawer(page).locator('.sp-harness-card').filter({ hasText: '保留角色设定相关决策' }).waitFor({ timeout: 10_000 })
  record('manual-compact', true, '压缩成功并显示聚焦说明摘要')

  await drawer(page).getByRole('tab', { name: '历史树' }).click()
  await drawer(page).locator('.sp-tree__node').filter({ hasText: '压缩摘要' }).first().waitFor({ timeout: 10_000 })
  record('tree-refreshed-after-compact', true, '树中出现压缩摘要条目')

  // 压缩后树刷新已在上一步验证；关闭抽屉
  await page.keyboard.press('Escape')
  await drawer(page).waitFor({ state: 'hidden' })

  // ---------------- 7. 历史轮次 trace 在切换会话后仍可查询 ----------------
  await page.locator('.sp-nav__label').filter({ hasText: '请读取第 1 集' }).click()
  await page.getByRole('button', { name: '查看本轮执行轨迹' }).first().waitFor({ timeout: 15_000 })
  await openTrace(page, 0)
  await modal(page).getByText('调用时序').waitFor({ timeout: 10_000 })
  record('historical-trace-after-switch', true, '历史消息按 task_record 查询 trace，不依赖事件流')
  await closeModal(page)

  record('no-page-errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '))
  await ctx.close()
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
if (failed.length) {
  console.log('FAILED:')
  for (const f of failed) console.log(`- ${f.name}${f.detail ? `: ${f.detail}` : ''}`)
  process.exit(1)
}
