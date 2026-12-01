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
import { chromium } from 'playwright-core'

const base = process.argv[2] ?? 'http://localhost:5189'
const api = process.argv[3] ?? 'http://127.0.0.1:8014'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const PASSWORD = 'Local-Assistant-2026!'
const PROMPT = '把第 3 集结尾改得更狠一点，让女主当众反击'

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

  const proposal = page.locator('article.sp-proposal').filter({ hasText: '第 3 集剧本' }).first()
  await proposal.waitFor({ timeout: 30_000 })
  await page.getByText('待应用', { exact: true }).first().waitFor({ timeout: 10_000 })
  const proposalText = await proposal.innerText()
  record('assistant-proposal', proposalText.includes('当众') || proposalText.includes('录音'),
    proposalText.split('\n').slice(0, 3).join(' / '))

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

  record('no-page-errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '))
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
