/**
 * 本地工作台前端消费冒烟（mock 模式，无需后端）。
 *
 * 覆盖：
 * 1. 健康卡（60s 轮询 + 手动刷新）/ worker 停机时 PENDING 显示「排队中」。
 * 2. 任务取消（RUNNING 提示费用不退；AsyncPopconfirm 延迟确认期间 loading/保持打开/防重复，resolve 后关闭；PENDING/RETRYING 可取消；终态无入口）/ FAILED 重试（retry_of + 新任务高亮）/ 崩溃恢复令牌。
 * 3. 手动保存（版本摘要 + 连续保存判重）/ 项目 ZIP 导出（排除项与响应头摘要）。
 * 4. 导入预检（坏包/路径穿越/缺清单/版本不支持 400）→ 确认创建 DRAFT → 同 UUID 409。
 * 5. VIDEO/PREVIEW 鉴权下载；VIDEO 历史版本；410 明确不可下载。
 *
 * 用法：node tests/local_workbench_smoke.mjs <frontend-url>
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
  await page.waitForTimeout(400)
}

/** 低频操作已收进作品详情的「更多操作」菜单 */
async function moreAction(page, name) {
  await page.getByRole('button', { name: '更多操作' }).click()
  await page.getByRole('menuitem', { name }).click()
}

async function saveVersion(page) {
  await moreAction(page, '保存版本')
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
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  await injectAuth(context, ADMIN)
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.message}`))

  await page.goto(base, { waitUntil: 'domcontentloaded' })
  const ids = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const { assetApi } = await import('/src/api/plays.ts')
    const p1 = await http.get('/plays/1/')
    const ep1 = p1.episodes[0]
    const assets = await assetApi.listForPlay(1)
    const video = assets.find((a) => a.episode === ep1.id && a.asset_type === 'VIDEO' && a.status === 'READY')
    const preview = assets.find((a) => a.episode === ep1.id && a.asset_type === 'PREVIEW' && a.status === 'READY')
    return { ep1: ep1.id, videoId: video?.id, previewId: preview?.id }
  })

  // ---- 1. 健康卡 ----
  await spa(page, '/console/1')
  await page.getByText('工作台健康', { exact: true }).waitFor({ timeout: 10_000 })
  await page.getByText('部署模式', { exact: true }).waitFor({ timeout: 8000 })
  record('health-card-fields', (await page.getByText('ffmpeg', { exact: true }).count()) >= 1 && (await page.getByText('队列', { exact: true }).count()) >= 1)

  // shared 部署模式展示（本地/共享双模式同一套健康卡）
  await page.evaluate(() => localStorage.setItem('sp-mock-deployment-mode', 'shared'))
  await page.getByRole('button', { name: '重新检查工作台健康' }).click()
  await page.getByText('shared', { exact: true }).waitFor({ timeout: 8000 })
  record('health-deployment-mode-shared', (await page.getByText('celery', { exact: true }).count()) >= 1)
  await page.evaluate(() => localStorage.removeItem('sp-mock-deployment-mode'))
  await page.getByRole('button', { name: '重新检查工作台健康' }).click()
  await page.getByText('shared', { exact: true }).waitFor({ state: 'hidden', timeout: 8000 })

  // worker 停机：健康卡告警 + PENDING 显示「排队中」而非生成中
  await page.evaluate(() => localStorage.setItem('sp-mock-worker-down', '1'))
  await page.getByRole('button', { name: '重新检查工作台健康' }).click()
  await page.getByText('后台工作进程未运行', { exact: true }).waitFor({ timeout: 8000 })
  await page.getByText('排队中', { exact: true }).first().waitFor({ timeout: 8000 })
  record('health-worker-down-queued', true)
  await page.evaluate(() => localStorage.removeItem('sp-mock-worker-down'))
  await page.getByRole('button', { name: '重新检查工作台健康' }).click()
  await page.getByText('后台工作进程未运行', { exact: true }).waitFor({ state: 'hidden', timeout: 8000 })

  // ---- 2. 取消 RUNNING 任务（提示费用不退）----
  const runningRow = page.locator('.ant-table-tbody tr').filter({ hasText: 'IMAGE_GEN' }).filter({ hasText: '运行中' }).first()
  await runningRow.waitFor({ timeout: 8000 })
  // mock 模式下请求不走网络（page.route 拦不到），替换模块单例方法以延迟响应并计数
  await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/api/workbench.ts'))
    const mod = await import(url ?? '/src/api/workbench.ts')
    const orig = mod.taskActionApi.cancel.bind(mod.taskActionApi)
    window.__cancelCalls = 0
    window.__restoreCancel = () => { mod.taskActionApi.cancel = orig }
    mod.taskActionApi.cancel = async (id) => {
      window.__cancelCalls += 1
      await new Promise((r) => setTimeout(r, 1500))
      return orig(id)
    }
  })
  await runningRow.getByRole('button', { name: '取消' }).click()
  const pop = page.locator('.ant-popconfirm:visible')
  await pop.getByText('已产生的费用不退', { exact: false }).waitFor({ timeout: 8000 })
  record('cancel-running-warns-cost', true)
  // 同一 tick 连点两次确认：AsyncPopconfirm 的 runningRef 应只放行一次请求
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.ant-popconfirm button')]
      .find((b) => (b.textContent ?? '').includes('取消任务'))
    btn?.click()
    btn?.click()
  })
  await pop.locator('button.ant-btn-loading').waitFor({ timeout: 2000 })
  const duringPending = {
    calls: await page.evaluate(() => window.__cancelCalls),
    visible: await pop.isVisible(),
  }
  record('async-popconfirm-loading-stays-open', duringPending.visible && duringPending.calls === 1, `calls=${duringPending.calls}`)
  await page.getByText('已标记取消，渲染进程将在检查点退出', { exact: true }).waitFor({ timeout: 8000 })
  await page.getByText('已取消', { exact: true }).first().waitFor({ timeout: 8000 })
  record('cancel-running-applied', true)
  await pop.waitFor({ state: 'hidden', timeout: 8000 })
  record('async-popconfirm-closes-after-resolve', (await page.locator('.ant-popconfirm:visible').count()) === 0)
  await page.evaluate(() => {
    window.__restoreCancel?.()
    delete window.__restoreCancel
    delete window.__cancelCalls
  })

  // PENDING / RETRYING 可取消（后端从队列移除）；SUCCESS 等终态无取消入口
  const pendingRow = page.locator('.ant-table-tbody tr').filter({ hasText: 'VIDEO_COMPOSE' }).filter({ hasText: '等待中' }).first()
  await pendingRow.waitFor({ timeout: 8000 })
  await pendingRow.getByRole('button', { name: '取消' }).click()
  await page.locator('.ant-popconfirm:visible').getByRole('button', { name: '取消任务' }).click()
  await page.getByText('任务已取消', { exact: true }).first().waitFor({ timeout: 8000 })
  record('cancel-pending-applied', true)

  const retryingRow = page.locator('.ant-table-tbody tr').filter({ hasText: '重试中' }).first()
  await retryingRow.waitFor({ timeout: 8000 })
  await retryingRow.getByRole('button', { name: '取消' }).click()
  await page.locator('.ant-popconfirm:visible').getByRole('button', { name: '取消任务' }).click()
  await page.getByText('任务已取消', { exact: true }).last().waitFor({ timeout: 8000 })
  record('cancel-retrying-applied', true)

  const successRow = page.locator('.ant-table-tbody tr').filter({ hasText: 'TTS_GEN' }).first()
  await successRow.waitFor({ timeout: 8000 })
  record('success-no-cancel-entry',
    (await successRow.getByRole('button', { name: '取消' }).count()) === 0)

  // ---- 3. FAILED 重试：retry_of 标记 + 新任务高亮 ----
  const failedRow = page.locator('.ant-table-tbody tr').filter({ hasText: 'VIDEO_COMPOSE' }).filter({ hasText: '失败' }).first()
  await failedRow.waitFor({ timeout: 8000 })
  await failedRow.getByRole('button', { name: '重试' }).click()
  await page.getByText(/已创建重试任务 #\d+/).waitFor({ timeout: 8000 })
  await page.getByText(/重试 #\d+/).first().waitFor({ timeout: 8000 })
  await page.locator('tr.sp-row-highlight').first().waitFor({ timeout: 8000 })
  record('retry-failed-marked-highlighted', true)

  // ---- 4. 恢复：签发一次性令牌 → 勾选知情 → 确认新执行 ----
  const initialRecoveryId = await page.evaluate(async () => {
    const { taskRecordApi } = await import('/src/api/plays.ts')
    return (await taskRecordApi.recoveryForPlay(1))[0]?.id
  })
  // 首次健康检查失败时按 local 保留恢复入口（避免一次失败锁死恢复）
  await page.evaluate(() => localStorage.setItem('sp-mock-health-down', '1'))
  await spa(page, '/plays?view=queue')
  await spa(page, '/console/1')
  await page.getByText('健康检查不可用', { exact: true }).waitFor({ timeout: 8000 })
  await page.getByRole('button', { name: '仅看待恢复' }).click()
  await page.getByText(/待恢复任务（\d+）/).waitFor({ timeout: 8000 })
  // 用 .ant-table-row 排除空态占位行（空态文案「暂无待恢复任务」也含「待恢复」）
  const healthDownRecoveryRow = page.locator('.ant-table-row').filter({ hasText: '待恢复' }).first()
  await healthDownRecoveryRow.waitFor({ timeout: 8000 })
  record('recovery-entry-kept-on-health-failure',
    (await healthDownRecoveryRow.getByRole('button', { name: '恢复' }).count()) === 1,
    (await healthDownRecoveryRow.innerText()).replace(/\n/g, ' '))
  await page.evaluate(() => localStorage.removeItem('sp-mock-health-down'))
  await page.getByRole('button', { name: '重新检查工作台健康' }).click()
  await page.getByText(/全站有 \d+ 个任务等待恢复确认/).waitFor({ timeout: 8000 })
  await page.getByRole('button', { name: '查看本剧待恢复任务' }).click()
  await page.getByText(/待恢复任务（\d+）/).waitFor({ timeout: 8000 })
  const recoveryRow = page.locator('.ant-table-tbody tr').filter({ hasText: '待恢复' }).first()
  await recoveryRow.getByRole('button', { name: '恢复' }).click()
  record('recovery-row-has-cancel',
    (await recoveryRow.getByRole('button', { name: '取消' }).count()) === 1)
  const recoveryModal = page.locator('.ant-modal:visible')
  await recoveryModal.getByText('后台执行中崩溃，原任务的付费请求可能已被受理').waitFor({ timeout: 8000 })
  await recoveryModal.getByRole('button', { name: '签发一次性恢复令牌' }).click()
  const tokenInput = recoveryModal.locator('input[aria-label="一次性恢复令牌"]')
  await tokenInput.waitFor({ timeout: 8000 })
  const tokenValue = await tokenInput.inputValue()
  record('recovery-token-issued', tokenValue.startsWith('mock-recovery-'), tokenValue.slice(0, 28))
  await recoveryModal.getByRole('checkbox').check()
  await recoveryModal.getByRole('button', { name: '确认恢复并创建新执行' }).click()
  await page.getByText(/已确认恢复，新任务 #\d+ 已进入队列/).waitFor({ timeout: 8000 })
  // 高亮行必须是本次确认产生的新任务，且 Tag 指向原任务 id（不能用 /恢复 #\d+/ 泛匹配「已恢复 #N」）
  const recoveryHighlight = page.locator('tr.sp-row-highlight').filter({ hasText: `恢复 #${initialRecoveryId}` })
  await recoveryHighlight.waitFor({ timeout: 8000 })
  record('recovery-confirm-new-execution', (await recoveryHighlight.count()) === 1,
    `highlight 行含「恢复 #${initialRecoveryId}」`)

  // 令牌 400：非待恢复任务不可签发；缺失/重复令牌不可确认（后端文案原样展示）
  const recoveryErrors = await page.evaluate(async (taskId) => {
    const { taskActionApi } = await import('/src/api/workbench.ts')
    const out = {}
    try {
      await taskActionApi.issueRecoveryToken(taskId)
    } catch (e) {
      out.issue = { status: e.response?.status, detail: e.response?.data?.detail }
    }
    try {
      await taskActionApi.confirmRecovery(taskId, 'bogus-token')
    } catch (e) {
      out.confirm = { status: e.response?.status, detail: e.response?.data?.detail }
    }
    return out
  }, initialRecoveryId)
  record(
    'recovery-400-branches',
    recoveryErrors.issue?.status === 400 && recoveryErrors.confirm?.status === 400,
    JSON.stringify(recoveryErrors),
  )

  // 令牌重复签发 / 错误令牌：后端 400 文案透传；正确令牌可确认（mock 合成一条待恢复任务）
  const tokenEdges = await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/mock/adapter.ts'))
    const mod = await import(url ?? '/src/mock/adapter.ts')
    const play = mod.state.db.plays.find((p) => p.id === 1)
    const task = {
      id: mod.state.nextId(), play: 1, episode: null, scene: null, shot: null, asset: null,
      task_type: 'IMAGE_GEN', status: 'RECOVERY_REQUIRED', celery_task_id: '', ai_provider: null,
      ai_model: '', input_summary: {}, output_summary: {}, error_message: 'mock 中断', retry_count: 0,
      cost: '0', started_at: null, completed_at: null, created_at: mod.state.nowIso(), updated_at: mod.state.nowIso(),
    }
    mod.state.tasksOf(play).unshift(task)
    const { taskActionApi } = await import('/src/api/workbench.ts')
    const out = {}
    try {
      out.issued = await taskActionApi.issueRecoveryToken(task.id)
    } catch (e) {
      out.issueError = e.response?.data?.detail
    }
    try {
      await taskActionApi.issueRecoveryToken(task.id)
    } catch (e) {
      out.repeat = { status: e.response?.status, detail: e.response?.data?.detail }
    }
    try {
      await taskActionApi.confirmRecovery(task.id, 'wrong-token')
    } catch (e) {
      out.wrong = { status: e.response?.status, detail: e.response?.data?.detail }
    }
    try {
      out.confirmed = await taskActionApi.confirmRecovery(task.id, out.issued.recovery_token)
    } catch (e) {
      out.confirmError = e.response?.data?.detail
    }
    return out
  })
  record(
    'recovery-token-repeat-wrong-400',
    tokenEdges.repeat?.status === 400 && tokenEdges.wrong?.status === 400,
    JSON.stringify({ repeat: tokenEdges.repeat, wrong: tokenEdges.wrong }),
  )
  record('recovery-token-correct-confirm', tokenEdges.confirmed?.recovered === true)

  // ---- 5. 保存版本 + 判重 ----
  await spa(page, '/plays/1')
  await page.getByRole('button', { name: '更多操作' }).waitFor({ timeout: 10_000 })
  await saveVersion(page)
  const saveModal = page.locator('.ant-modal:visible')
  await page.getByText('版本与清单已保存', { exact: true }).waitFor({ timeout: 8000 })
  record('save-shows-digest', (await saveModal.getByText(/sha256:/).count()) >= 1)
  record('save-version-tags', (await saveModal.getByText(/EP1 v1 · 新/).count()) >= 1)
  await saveModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()
  await saveModal.waitFor({ state: 'hidden' })

  await saveVersion(page)
  await page.getByText('版本与清单已保存', { exact: true }).waitFor({ timeout: 8000 })
  const saveModal2 = page.locator('.ant-modal:visible')
  record('save-dedupe-no-new-version', (await saveModal2.getByText(/未变化/).count()) >= 1)
  await saveModal2.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()
  await saveModal2.waitFor({ state: 'hidden' })

  // ---- 6. 导出 ZIP + 响应头摘要 ----
  const exportDownload = page.waitForEvent('download', { timeout: 15_000 })
  await moreAction(page, '导出项目')
  const exported = await exportDownload
  record('export-download-filename', /^project-\d+\.zip$/.test(exported.suggestedFilename()), exported.suggestedFilename())
  await page.getByText('项目导出摘要', { exact: true }).waitFor({ timeout: 8000 })
  const exportModal = page.locator('.ant-modal:visible').filter({ hasText: '项目导出摘要' })
  record('export-excluded-disclosed', (await exportModal.getByText('助手会话', { exact: true }).count()) >= 1)
  record('export-packed-assets', (await exportModal.getByText('打包资产', { exact: true }).count()) >= 1)
  await exportModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()
  await exportModal.waitFor({ state: 'hidden' })

  // ---- 7. 清理缓存（owner；展示释放空间）----
  await moreAction(page, '清理缓存')
  const cacheConfirm = page.locator('.ant-modal:visible').filter({ hasText: '仅删除本项目' })
  await cacheConfirm.waitFor({ timeout: 8000 })
  await cacheConfirm.getByRole('button', { name: '清理缓存' }).click()
  await page.getByText('缓存已清理', { exact: true }).waitFor({ timeout: 8000 })
  const cacheModal = page.locator('.ant-modal:visible').filter({ hasText: '缓存已清理' })
  record('cache-clear-freed-space', (await cacheModal.getByText('8.0 MB', { exact: true }).count()) >= 1)
  await cacheModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()
  await cacheModal.waitFor({ state: 'hidden' })

  // ---- 8. VIDEO 当前版本 / 历史版本下载，PREVIEW 下载 ----
  await spa(page, `/plays/1/episodes/${ids.ep1}/outputs`)
  const videoCard = page.locator('.ant-card').filter({ has: page.getByText('当前成片', { exact: true }) }).first()
  await videoCard.waitFor({ timeout: 10_000 })
  const videoDownload = page.waitForEvent('download', { timeout: 15_000 })
  await videoCard.getByRole('button', { name: '下载' }).first().click()
  const vd = await videoDownload
  record('video-current-download', vd.suggestedFilename().startsWith('video-'), vd.suggestedFilename())

  await videoCard.getByRole('button', { name: '选择历史版本下载' }).click()
  const historyDownload = page.waitForEvent('download', { timeout: 15_000 })
  await page.getByText('v1 · 历史版本', { exact: true }).click()
  const hd = await historyDownload
  record('video-history-download', /-v1\.mp4$/.test(hd.suggestedFilename()), hd.suggestedFilename())

  const previewCard = page.locator('.ant-card').filter({ has: page.getByText('最近预览', { exact: true }) }).first()
  const previewDownload = page.waitForEvent('download', { timeout: 15_000 })
  await previewCard.getByRole('button', { name: '下载' }).click()
  const pd = await previewDownload
  record('preview-download', pd.suggestedFilename().startsWith('preview-'), pd.suggestedFilename())

  // 410：REMOTE 无受控副本（显式失败，不静默替换）
  const remote = await page.evaluate(async ({ previewId }) => {
    const { http } = await import('/src/api/client.ts')
    const { assetApi } = await import('/src/api/plays.ts')
    const { assetDownloadApi } = await import('/src/api/workbench.ts')
    const preview = await assetApi.get(previewId)
    await http.patch(`/assets/${previewId}/`, { metadata: { ...preview.metadata, remote_no_object: true } })
    try {
      await assetDownloadApi.download(previewId)
      return null
    } catch (e) {
      return { status: e.response?.status, detail: e.response?.data?.detail }
    }
  }, { previewId: ids.previewId })
  record('download-remote-410', remote?.status === 410, JSON.stringify(remote))

  // ---- 9. 导入：坏包 400 → 预检 → 确认 DRAFT → 同 UUID 409 ----
  const zip = Buffer.from('PK\u0003\u0004mock project zip payload')
  await spa(page, '/plays?view=queue')
  await page.getByRole('button', { name: /导入$/ }).waitFor({ timeout: 10_000 })
  record('import-entry-queue', true)
  await spa(page, '/plays')
  await page.getByRole('button', { name: /导入$/ }).click()
  const importModal = page.locator('.ant-modal:visible')
  const importFooter = importModal.locator('.ant-modal-footer')
  const fileInput = importModal.locator('input[type="file"]')
  await fileInput.setInputFiles({ name: 'bad.zip', mimeType: 'application/zip', buffer: zip })
  await importFooter.getByRole('button', { name: /预\s*检/ }).click()
  await importModal.getByText('不是合法的项目 ZIP 归档', { exact: true }).waitFor({ timeout: 8000 })
  record('import-bad-zip-400', true)

  await fileInput.setInputFiles({ name: 'path-traversal.zip', mimeType: 'application/zip', buffer: zip })
  await importFooter.getByRole('button', { name: /预\s*检/ }).click()
  await importModal.getByText('包内路径包含非法字符（绝对路径/穿越）', { exact: true }).waitFor({ timeout: 8000 })
  record('import-path-traversal-400', true)

  await fileInput.setInputFiles({ name: 'missing-manifest.zip', mimeType: 'application/zip', buffer: zip })
  await importFooter.getByRole('button', { name: /预\s*检/ }).click()
  await importModal.getByText('缺少 MANIFEST.sha256 校验清单', { exact: true }).waitFor({ timeout: 8000 })
  record('import-missing-manifest-400', true)

  await fileInput.setInputFiles({ name: 'schema-v2.zip', mimeType: 'application/zip', buffer: zip })
  await importFooter.getByRole('button', { name: /预\s*检/ }).click()
  await importModal.getByText(/不支持的清单版本 schema_version=2/).waitFor({ timeout: 8000 })
  record('import-schema-version-400', true)

  await fileInput.setInputFiles({ name: 'demo-project.zip', mimeType: 'application/zip', buffer: zip })
  await importFooter.getByRole('button', { name: /预\s*检/ }).click()
  await importFooter.getByRole('button', { name: '确认导入为新项目' }).waitFor({ timeout: 10_000 })
  record('import-precheck-report', (await importModal.getByText('demo-project', { exact: true }).count()) >= 1)
  await importFooter.getByRole('button', { name: '确认导入为新项目' }).click()
  await page.waitForURL(/\/plays\/\d+$/, { timeout: 10_000 })
  await page.locator('#pd-head-title').filter({ hasText: 'demo-project' }).waitFor({ timeout: 8000 })
  const importedBadge = page.locator('.pd-head .sp-badge').first()
  await importedBadge.waitFor({ timeout: 8000 })
  const importedBadgeText = await importedBadge.innerText()
  record('import-confirm-creates-draft', importedBadgeText.includes('草稿'), importedBadgeText)
  await page.getByText(/远程资产仅恢复为 PENDING 占位/).waitFor({ timeout: 8000 })
  record('import-remote-assets-annotated', true)

  await spa(page, '/plays')
  await page.getByRole('button', { name: /导入$/ }).click()
  const importModal2 = page.locator('.ant-modal:visible')
  const importFooter2 = importModal2.locator('.ant-modal-footer')
  const fileInput2 = importModal2.locator('input[type="file"]')
  await fileInput2.setInputFiles({ name: 'demo-project.zip', mimeType: 'application/zip', buffer: zip })
  await importFooter2.getByRole('button', { name: /预\s*检/ }).click()
  await importFooter2.getByRole('button', { name: '确认导入为新项目' }).waitFor({ timeout: 10_000 })
  await importFooter2.getByRole('button', { name: '确认导入为新项目' }).click()
  await importModal2.getByText('该项目已存在，不会覆盖既有项目', { exact: true }).waitFor({ timeout: 8000 })
  record('import-same-uuid-409', true)
  await importFooter2.getByRole('button', { name: /取\s*消/ }).click()

  // ---- 10. 权限：清理缓存仅 owner；viewer 的保存/导出入口禁用 ----
  await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/mock/adapter.ts'))
    const mod = await import(url ?? '/src/mock/adapter.ts')
    const play = mod.state.db.plays.find((p) => p.id === 1)
    play.members = [{ user: 1, username: 'admin', role: 'viewer', accepted_at: new Date().toISOString() }]
  })
  await spa(page, '/plays/1')
  await page.getByRole('button', { name: '更多操作' }).click()
  const saveItem = page.getByRole('menuitem', { name: '保存版本' })
  const exportItem = page.getByRole('menuitem', { name: '导出项目' })
  await saveItem.waitFor({ timeout: 10_000 })
  record(
    'cache-owner-only',
    (await page.getByRole('menuitem', { name: '清理缓存' }).count()) === 0 &&
      (await saveItem.isDisabled()) &&
      (await exportItem.isDisabled()),
  )

  record('no-page-errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300))
} catch (e) {
  record('unexpected-exception', false, e?.stack ?? String(e))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
