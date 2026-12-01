/**
 * 创作助手浏览器冒烟（mock 模式，无需后端）：
 *
 * 1. 任务 1.3：在 PAUSED_AT_SCRIPT 短剧的创作工作台完整走一遍
 *    对话 → 脚本化事件 → 修改提案 → 在工作区审阅 → 应用；断言应用后
 *    资产版本从 v1 变为 v2、原文更新为提案内容。
 * 2. 任务 2.2：对话进行中离开工作台再返回（SPA 导航，不销毁 JS 运行时），
 *    断言 hook 依据 session.running_task_id + last_cursor 续接事件流，
 *    收到剩余消息、提案与 done（停止按钮消失）。
 *    mock 的会话/事件保存在模块内存里，硬刷新会重置——这是 mock 的限制，
 *    真实后端由服务端持久化支撑同样的续接逻辑。
 * 3. 任务 6.3：全键盘操作（打开创作助手、输入、Enter 发送、Tab 到应用、
 *    Enter 应用、返回短剧详情），不发鼠标点击。
 *
 * 用法：node tests/assistant_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行。
 */
import { chromium } from 'playwright-core'

const base = process.argv[2] ?? 'http://localhost:5199'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const PLAY_ID = 6 // 真假千金：豪门风云，PAUSED_AT_SCRIPT
const PROMPT = '把第 3 集结尾改得更狠一点'
const PROMPT_RESUME = '把第 2 集结尾的对白压缩一下'

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const ADMIN = { id: 1, username: 'admin', email: 'a@b.c', is_platform_admin: true }

/** SPA 内跳转：不重新加载页面，mock 模块状态与脚本定时器保留 */
async function spa(page, path) {
  await page.evaluate((p) => {
    history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
}

/** 键盘 Tab（或 Shift+Tab）直到焦点落在目标上；返回 Tab 次数 */
async function tabTo(page, { text, aria, backwards = false, max = 200 }) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(backwards ? 'Shift+Tab' : 'Tab')
    const found = await page.evaluate(({ text, aria }) => {
      const el = document.activeElement
      if (!el || el === document.body) return false
      if (aria) return el.getAttribute('aria-label') === aria
      // antd 会给两个汉字的按钮自动插入空格（「应 用」），比较时去掉空白；
      // 用全等避免停在同样包含这些字的 Tab 面板容器上（其 innerText 是整张卡）
      return ((el.innerText ?? el.textContent) || '').replace(/\s+/g, '') === text
    }, { text, aria })
    if (found) return i + 1
  }
  throw new Error(`Tab 未能聚焦「${aria ?? text}」`)
}

const composer = (page) => page.locator('#sp-composer-input')
const proposalArticles = (page) => page.locator('article.sp-proposal')
const stopButton = (page) => page.getByRole('button', { name: '停止' })

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript((u) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', refreshToken: 'mock-refresh', user: u },
      version: 0,
    }))
  }, ADMIN)

  // ---------------- 1.3 对话 → 提案 → 应用 ----------------
  const page = await ctx.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.stack || e.message}`))

  await page.goto(`${base}/studio/${PLAY_ID}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '真假千金：豪门风云', exact: true }).waitFor({ timeout: 15_000 })
  await composer(page).waitFor({ timeout: 10_000 })
  await page.getByText('想怎么改「真假千金：豪门风云」？').waitFor()
  record('studio-mock-loaded', true, 'PAUSED_AT_SCRIPT 工作台与空会话欢迎页')

  await composer(page).fill(PROMPT)
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor()
  await composer(page).press('Enter')
  await page.getByText(PROMPT, { exact: true }).waitFor({ timeout: 10_000 })
  await stopButton(page).waitFor({ timeout: 5_000 })
  record('send-enters-running', true, '用户消息入列且输入区切换为停止')

  await page.getByText(/已生成修改提案「第 1 集剧本」/).waitFor({ timeout: 20_000 })
  await proposalArticles(page).first().waitFor({ timeout: 5_000 })
  const pendingCount = await page.getByText('待应用', { exact: true }).count()
  record('scripted-proposal-arrives', pendingCount > 0, `待应用标签 ${pendingCount} 处`)

  // 工作区审阅：提案卡展示逐行 diff 与应用按钮
  const applyBtn = page.getByRole('button', { name: /^应\s*用$/ })
  await applyBtn.waitFor({ timeout: 5_000 })
  const diffText = (await proposalArticles(page).last().innerText()).includes('转身将请柬当众撕碎')
  record('proposal-diff-preview', diffText, '应用前 diff 展示新结尾')

  await applyBtn.click()
  await page.getByText('修改已应用').waitFor({ timeout: 10_000 })
  // mock/后端在 PAUSED_AT_* 下还会提示去控制台点「通过」
  await page.getByText(/仍需在生成控制台点击/).waitFor({ timeout: 5_000 })
  record('paused-apply-hint', true, '暂停态应用后提示需人工通过')
  await page.locator('article.sp-proposal[aria-label*="已应用"]').first().waitFor({ timeout: 10_000 })
  record('proposal-applied', true, '状态标签变为已应用')

  // 切到内容页签：资产版本 +1，正文替换为提案内容
  await page.getByRole('tab', { name: '内容' }).click()
  await page.locator('.sp-canvas__head', { hasText: '第 1 集剧本' }).getByText('v2', { exact: true }).waitFor({ timeout: 10_000 })
  const canvasText = await page.locator('.sp-canvas__doc').innerText()
  record('applied-asset-v2', canvasText.includes('转身将请柬当众撕碎'), 'v1 → v2，正文已更新')

  // ---------------- 2.2 运行中离开再返回，续接 last_cursor ----------------
  await page.getByRole('button', { name: '新会话' }).click()
  await page.getByText('想怎么改「真假千金：豪门风云」？').waitFor({ timeout: 5_000 })
  await composer(page).fill(PROMPT_RESUME)
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor()
  await composer(page).press('Enter')
  await page.waitForURL(/session=\d+/, { timeout: 10_000 })
  const sid = new URL(page.url()).searchParams.get('session')
  await stopButton(page).waitFor({ timeout: 5_000 })
  record('resume-session-url', !!sid, `?session=${sid}`)

  // 在脚本事件跑完之前离开工作台（mock 定时器继续在 JS 运行时里推进）
  await spa(page, `/plays/${PLAY_ID}`)
  await page.getByRole('button', { name: '创作助手' }).waitFor({ timeout: 10_000 })
  await spa(page, `/studio/${PLAY_ID}?session=${sid}`)
  await composer(page).waitFor({ timeout: 10_000 })
  // 返回后必须重新从 last_cursor 接上并最终收到 done：末条助手消息出现、停止按钮消失
  await page.getByText(/已生成修改提案「第 1 集剧本」/).waitFor({ timeout: 20_000 })
  await stopButton(page).waitFor({ state: 'hidden', timeout: 20_000 })
  const resumedProposal = await page.locator('article.sp-proposal').count()
  record('resume-receives-done', resumedProposal > 0, '离开期间的事件补收，提案出现且 running 结束')

  // ---------------- 6.3 全键盘操作 ----------------
  const kb = await ctx.newPage()
  const kbErrors = []
  kb.on('pageerror', (e) => kbErrors.push(`pageerror: ${e.stack || e.message}`))
  await kb.goto(`${base}/plays/${PLAY_ID}`, { waitUntil: 'domcontentloaded' })
  await kb.getByRole('button', { name: '创作助手' }).waitFor({ timeout: 15_000 })

  const entryTabs = await tabTo(kb, { text: '创作助手' })
  await kb.keyboard.press('Enter')
  await kb.waitForURL(new RegExp(`/studio/${PLAY_ID}`), { timeout: 10_000 })
  await kb.waitForFunction(() => document.activeElement?.id === 'sp-composer-input', null, { timeout: 10_000 })
  record('keyboard-open-studio', true, `Tab ${entryTabs} 次聚焦入口，Enter 进入工作台`)

  await kb.keyboard.type(PROMPT)
  await kb.locator('button[aria-label="发送"]:not([disabled])').waitFor()
  await kb.keyboard.press('Enter')
  await kb.getByText(/已生成修改提案「第 1 集剧本」/).waitFor({ timeout: 20_000 })
  const applyTabs = await tabTo(kb, { text: '应用' })
  await kb.keyboard.press('Enter')
  await kb.getByText('修改已应用').waitFor({ timeout: 10_000 })
  record('keyboard-send-and-apply', true, `Enter 发送；Tab ${applyTabs} 次聚焦应用`)

  // 应用后按钮卸载，焦点回到 body；从文档开头 Tab 到页头返回按钮
  await kb.evaluate(() => document.activeElement?.blur())
  const backTabs = await tabTo(kb, { aria: '返回短剧详情', max: 240 })
  await kb.keyboard.press('Enter')
  await kb.waitForURL(new RegExp(`/plays/${PLAY_ID}$`), { timeout: 10_000 })
  record('keyboard-close-studio', true, `Tab ${backTabs} 次聚焦返回，Enter 关闭工作台`)

  record('no-page-errors', pageErrors.length === 0 && kbErrors.length === 0, [...pageErrors, ...kbErrors].slice(0, 2).join(' | '))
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
