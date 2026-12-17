/**
 * 创作助手真实后端验收（任务 6.2）：VITE_USE_MOCK=false + 隔离 Django。
 *
 * 链路：PAUSED_AT_SCRIPT 短剧 → 对话（真实 /assistant/ 会话与脚本化模型响应）
 * → 助手生成第 3 集剧本提案 → 工作区应用 → 审核控制台显示「分集剧本 v2」
 * → 点击通过 → 后端真实 generate_storyboard 启动并落镜头 → EpisodeEditor
 * 显示新场景描述与新分镜。
 *
 * 前置：
 *   1) D:/pythonproject/ShortPlayGenerating/.venv/Scripts/python.exe -I tests/smoke_assistant.py D:/pythonproject/ShortPlayGenerating 8014
 *   2) VITE_USE_MOCK=false VITE_PROXY_TARGET=http://127.0.0.1:8014 npx vite --port 5189 --strictPort
 *
 * 用法：node tests/assistant_backend_smoke.mjs [frontend-url] [backend-url]
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5189'
const api = process.argv[3] ?? 'http://127.0.0.1:8014'
const EDGE = EDGE_PATH
const PASSWORD = 'Local-Assistant-2026!'
const PROMPT = '请重写第 3 集结尾结构，同时调整第 1 集场景 1 节奏并优化反转设计，全部重写并修改人物弧光，先读取剧本后给出修改提案'

// 会话态截图（计划进度条/高成本卡只在真实对话后出现，标准 visual_audit 的固定路由到不了）；
// 标准路由级视觉回归仍由 npm run visual / visual:diff 负责（本 change 无路由布局改动）。
const VISUAL_DIR = 'test-results/visual-assistant-p0-consumption'
const shots = []
mkdirSync(VISUAL_DIR, { recursive: true })

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

async function db() {
  const res = await fetch(`${api}/__smoke__/db`)
  if (!res.ok) throw new Error(`smoke db ${res.status}`)
  return res.json()
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.stack || e.message}`))
  const shot = async (name, fullPage = false) => {
    await page.screenshot({ path: `${VISUAL_DIR}/${name}.png`, fullPage })
    shots.push(name)
  }

  let state = await db()
  const playId = state.play.id
  const episodeId = state.episode.id

  // 真实登录（和 browser_smoke 相同：页面内 fetch 走 Vite 代理）
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
  const login = await page.evaluate(async ({ username, password }) => {
    const res = await fetch('/api/auth/login/', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
    return res.json()
  }, { username: state.user?.username ?? 'smoke_assistant', password: PASSWORD })
  const token = login?.data?.access ?? login?.access ?? null
  if (!token) throw new Error(`登录失败：${JSON.stringify(login)}`)
  const user = login?.data?.user ?? { id: state.user?.id ?? 1, username: 'smoke_assistant' }
  await page.evaluate(({ t, u }) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: t, user: u }, version: 0 }))
  }, { t: token, u: user })
  record('login', true, `play=${playId} episode=${episodeId}`)

  // ---------------- 对话 → 提案 → 应用 ----------------
  await page.goto(`${base}/studio/${playId}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '真假千金：豪门风云', exact: true }).waitFor({ timeout: 20_000 })
  const composer = page.locator('#sp-composer-input')
  await composer.waitFor({ timeout: 15_000 })
  await composer.fill(PROMPT)
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor()
  await composer.press('Enter')

  // 规划进度与 ToT 徽标（ENABLE_PLANNING + ENABLE_PLANNING_TOT 真实事件）
  const planStrip = page.locator('.sp-plan[data-plan-status="active"]')
  await planStrip.waitFor({ timeout: 30_000 })
  // 后端 plan_progress 为 0–1；两个写工具完成后应为 50%（不是 0%/1%）
  await planStrip.locator('[aria-label="计划总进度 50%"]').waitFor({ timeout: 30_000 })
  record('plan-progress-percent', true, '两个写工具后进度 50%')
  const planText = await planStrip.innerText()
  record('plan-progress-visible', planText.includes('执行计划') && planText.includes('读取第 3 集剧本与场景'),
    planText.replace(/\s+/g, ' ').slice(0, 90))
  const planGoal = await planStrip.locator('.sp-plan__goal').innerText()
  record('plan-goal-visible', planGoal.trim().length > 0, planGoal.slice(0, 60))
  // 会话态视觉证据：桌面 + 移动（窄屏默认「对话」单栏，计划条可见）
  await page.waitForTimeout(600)
  await shot('desktop__studio-plan')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(800)
  await shot('mobile__studio-plan')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(800)
  const totBadge = page.locator('.sp-tot-badge')
  await totBadge.waitFor({ timeout: 10_000 })
  const totText = await totBadge.innerText()
  record('tot-badge-visible', totText.includes('探索了 2 个方案') && totText.includes('当众播放录音反击'), totText)

  const proposal = page.locator('article.sp-proposal').filter({ hasText: '第 3 集剧本' }).first()
  await proposal.waitFor({ timeout: 30_000 })
  await page.getByText('待应用', { exact: true }).first().waitFor({ timeout: 10_000 })
  const proposalText = await proposal.innerText()
  record('assistant-proposal', proposalText.includes('当众') || proposalText.includes('录音'),
    proposalText.split('\n').slice(0, 3).join(' / '))

  // 提案预览（脚本提案）：真实 GET /proposals/{id}/preview/ 的字段 diff；纯文本修改无生成费用
  await proposal.getByRole('button', { name: '预览' }).click()
  const previewModal = page.locator('.ant-modal:visible')
  await previewModal.getByText('修改对比（', { exact: false }).waitFor({ timeout: 10_000 })
  const scriptPreviewText = await previewModal.innerText()
  record('script-preview-diff',
    scriptPreviewText.includes('解约书') && scriptPreviewText.includes('录音笔') && scriptPreviewText.includes('修改对比'),
    scriptPreviewText.replace(/\s+/g, ' ').slice(0, 120))
  record('script-preview-no-generation-cost', !scriptPreviewText.includes('重生成成本估算'),
    '纯文本修改 estimated_cost=0，不渲染成本表')
  await previewModal.locator('.ant-modal-close').click()
  await previewModal.waitFor({ state: 'hidden' })

  // 提案预览（生成请求）：成本 breakdown（图片 + 配音）与 diff
  const genCard = page.locator('article.sp-proposal').filter({ hasText: '生成请求' }).first()
  await genCard.waitFor({ timeout: 10_000 })
  await genCard.getByRole('button', { name: '预览' }).click()
  await previewModal.getByText('重生成成本估算').waitFor({ timeout: 10_000 })
  const genPreviewText = await previewModal.innerText()
  record('generation-preview-cost',
    genPreviewText.includes('图片') && genPreviewText.includes('配音') &&
      genPreviewText.includes('合计') && genPreviewText.includes('¥0.0950') &&
      genPreviewText.includes('¥0.02 / 秒') && genPreviewText.includes('2.25s') && genPreviewText.includes('¥0.045'),
    genPreviewText.replace(/\s+/g, ' ').slice(0, 200))
  record('generation-preview-diff', genPreviewText.includes('将派发重新生成任务'),
    'GENERATION 提案 diff 展示 note 新增')
  await previewModal.locator('.ant-modal-close').click()
  await previewModal.waitFor({ state: 'hidden' })

  // 对话里的 compact 提案卡无「应用」按钮；工作区完整卡片才有（生成请求卡片是「派发生成」）
  const applyBtn = page.getByRole('button', { name: /^应\s*用$/ })
  await applyBtn.click()
  await page.getByText('修改已应用').waitFor({ timeout: 15_000 })
  await page.locator('article.sp-proposal[aria-label*="已应用"]').first().waitFor({ timeout: 10_000 })
  await page.getByText(/仍需在生成控制台点击/).waitFor({ timeout: 5_000 })

  state = await db()
  const scriptAssets = state.assets
    .filter((a) => a.asset_type === 'EPISODE_SCRIPT' && a.episode_id === episodeId)
    .sort((a, b) => a.id - b.id)
  const latest = scriptAssets.at(-1)
  record('backend-asset-v2', latest?.version === 2 && String(latest.metadata?.text ?? '').includes('录音笔'),
    `versions=${scriptAssets.map((a) => a.version).join(',')}`)
  record('scene-updated', state.scene.description.includes('当众亮出录音'), state.scene.description)

  // 工作区内容页签显示 v2
  await page.getByRole('tab', { name: '内容' }).click()
  await page.locator('.sp-canvas__head', { hasText: '第 3 集剧本' }).getByText('v2', { exact: true }).waitFor({ timeout: 10_000 })

  // EpisodeEditor：应用后先看到提案写入的新场景描述，镜头仍是审核前的旧镜头
  await page.goto(`${base}/plays/${playId}/episodes/${episodeId}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: /EP3/ }).waitFor({ timeout: 20_000 })
  await page.getByText('办公室，林晚当众亮出录音').waitFor({ timeout: 10_000 })
  state = await db()
  record('episode-editor-applied-scene',
    state.shots.length === 1 && (state.shots[0].dialogue ?? '').includes('你签还是不签'),
    '应用后场景描述已更新，分镜等待审核通过后再生成')

  // ---------------- 审核控制台：v2 + 通过 ----------------
  await page.goto(`${base}/console/${playId}?action=review`, { waitUntil: 'domcontentloaded' })
  const modal = page.locator('.ant-modal:visible')
  await modal.waitFor({ timeout: 20_000 })
  await modal.getByText('审核检查点：分集剧本').waitFor({ timeout: 10_000 })
  await modal.getByText('分集剧本 v2').waitFor({ timeout: 10_000 })
  const modalText = await modal.innerText()
  record('review-console-v2', modalText.includes('录音笔') && modalText.includes('当众播放'), '审核面板显示提案后的 v2 文本')

  await modal.locator('.ant-modal-footer button.ant-btn-primary').click()
  await page.getByText('审核通过，流水线恢复').waitFor({ timeout: 20_000 })
  record('approve-ok', true, '审核通过接口成功')

  // ---------------- 分镜任务真实启动并落镜头 ----------------
  let storyboard = null
  for (let i = 0; i < 40; i++) {
    state = await db()
    storyboard = state.tasks.find((t) => t.task_type === 'STORYBOARD' && t.scene_id === state.scene.id)
    if (storyboard && ['SUCCESS', 'FAILED'].includes(storyboard.status)) break
    await page.waitForTimeout(250)
  }
  record('storyboard-task-success', storyboard?.status === 'SUCCESS', JSON.stringify({
    id: storyboard?.id, status: storyboard?.status, error: storyboard?.error_message,
  }))
  const shotIds = (storyboard?.output_summary ?? {}).shot_ids ?? []
  record('storyboard-produced-shots', shotIds.length === 2, `shot_ids=${JSON.stringify(shotIds)}`)

  state = await db()
  record('episode-shots-updated', state.shots.length === 2 &&
    state.shots.some((s) => (s.dialogue ?? '').includes('换我说不')), JSON.stringify(state.shots.map((s) => s.dialogue)))

  // ---------------- EpisodeEditor 显示新场景与新分镜 ----------------
  await page.goto(`${base}/plays/${playId}/episodes/${episodeId}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: /EP3/ }).waitFor({ timeout: 20_000 })
  await page.getByText('办公室，林晚当众亮出录音').waitFor({ timeout: 10_000 })
  await page.getByText('林晚：这一次，换我说不。').first().waitFor({ timeout: 10_000 })
  await page.getByText('顾承泽：你从哪里拿到的？').first().waitFor({ timeout: 10_000 })
  record('episode-editor-new-content', true, '场景描述与新分镜对白均显示')

  // ---------------- 高成本 preview_episode：requires_confirm 提示与成本表归一化 ----------------
  // 隔离环境跳过 IMAGE/TTS，素材检查点不会自然到达；把剧放到素材审核暂停态，
  // 让提案应用门禁（gateReason）放行，只验证确认弹窗，不真正派发。
  await fetch(`${api}/__smoke__/play-status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'PAUSED_AT_ASSETS' }),
  })
  await page.goto(`${base}/studio/${playId}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '真假千金：豪门风云', exact: true }).waitFor({ timeout: 20_000 })
  await page.getByRole('button', { name: '新会话' }).click()
  await page.getByText('想怎么改「真假千金：豪门风云」？').waitFor({ timeout: 10_000 })
  const composer2 = page.locator('#sp-composer-input')
  await composer2.waitFor({ timeout: 10_000 })
  await composer2.fill('为第 3 集生成整集低分辨率预览，先看费用')
  await page.locator('button[aria-label="发送"]:not([disabled])').waitFor()
  await composer2.press('Enter')
  const previewCard = page
    .locator('article.sp-proposal:not(.sp-proposal--compact)')
    .filter({ hasText: '生成预览' })
    .first()
  await previewCard.waitFor({ timeout: 30_000 })
  // 卡片自动拉取预览：¥30 ≥ 阈值 → 应用按钮旁出现确认提示
  await previewCard.getByText(/预计费用 ¥30\.0000/).waitFor({ timeout: 15_000 })
  record('high-cost-card-hint', (await previewCard.innerText()).includes('超过单次确认阈值'))
  // 会话态视觉证据：桌面 + 移动（窄屏切到「工作区」才显示完整提案卡）
  await page.waitForTimeout(600)
  await shot('desktop__studio-high-cost')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(800)
  await page.locator('.sp-studio__switch').getByText(/工作区/).click()
  await page.waitForTimeout(800)
  await shot('mobile__studio-high-cost')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(800)
  await previewCard.getByRole('button', { name: '预览' }).click()
  await previewModal.getByText('重生成成本估算').waitFor({ timeout: 10_000 })
  const costText = await previewModal.innerText()
  record(
    'preview-episode-breakdown-normalized',
    costText.includes('整集预览') && costText.includes('¥0.50 / 秒') && costText.includes('60s') &&
      costText.includes('¥30.0000') && !costText.includes('undefined'),
    costText.replace(/\s+/g, ' ').slice(0, 200),
  )
  record('preview-episode-requires-confirm-notice', costText.includes('费用较高'))
  // 预览 Modal（含成本表「时长」列）的会话态视觉证据：桌面 + 移动。
  // 窄屏会切换单栏并重挂载卡片/弹窗，所以移动端要先切栏、再重新打开预览。
  await page.waitForTimeout(600)
  await shot('desktop__studio-cost-modal')
  await previewModal.locator('.ant-modal-close').click()
  await previewModal.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(800)
  await page.locator('.sp-studio__switch').getByText(/工作区/).click()
  await page.waitForTimeout(800)
  await previewCard.getByRole('button', { name: '预览' }).click()
  await previewModal.getByText('重生成成本估算').waitFor({ timeout: 10_000 })
  await page.waitForTimeout(600)
  await shot('mobile__studio-cost-modal')
  await previewModal.locator('.ant-modal-close').click()
  await previewModal.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(800)
  await previewModal.waitFor({ state: 'hidden' })
  // 派发前确认弹窗带金额；取消，不产生付费任务
  await previewCard.getByRole('button', { name: '派发生成' }).click()
  const confirmModal = page.locator('.ant-modal-confirm:visible')
  await confirmModal.waitFor({ timeout: 10_000 })
  record('high-cost-confirm-shows-cost', (await confirmModal.innerText()).includes('预计费用 ¥30.0000'))
  await confirmModal.getByRole('button', { name: /取\s*消/ }).click()

  record('no-page-errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '))
  writeFileSync(
    `${VISUAL_DIR}/manifest.json`,
    JSON.stringify({
      change: 'frontend-assistant-p0-consumption',
      viewports: { desktop: '1440x900', mobile: '390x844' },
      route: `/studio/${playId}`,
      note: '真实后端会话态截图（执行计划条 / 高成本提案卡）；路由级视觉基线由 npm run visual 与 visual:diff 负责',
      shots,
    }, null, 2),
  )
  await context.close()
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
