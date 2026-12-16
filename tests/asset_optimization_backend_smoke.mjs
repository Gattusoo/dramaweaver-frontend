/**
 * 资产生成优化真实后端验收（任务 6.3）：VITE_USE_MOCK=false + 隔离 Django。
 *
 * 覆盖：
 *   预览：ENABLE_ASSET_PREVIEW 开启 201 → 同镜头进行中 409；预览草稿行按
 *         metadata.preview_of_shot 关联（shot=null）；开关关闭 404（API + 前端收起）；
 *         冻结 4003；计费闸 201 + FAILED TaskRecord 时前端按失败提示（不假成功）。
 *   对比：版本清单（含 SUPERSEDED）→ 字段级 diff + 费用差额；跨位置 400；
 *         viewer/editor 可读、非成员/平台管理员非成员 404。
 *   批量：三桶逐条 reason 与 summary 计数（reused already_ready / skipped
 *         no_dialogue、in_progress、tts_disabled）；钱包 0 → 4 条 skipped(billing_gate)
 *         + FAILED TaskRecord（异步契约，非 HTTP 402）；冻结剧 4003；viewer 403；
 *         editor 可派发（含 asset_types 子集 + episode scope）。
 *   钱包：hold 精确扣减 = 派发任务 billing_hold 之和；hold 流水 ACTIVE 且引用
 *         task_record；只追加流水链 balance_after 逐条可重放。
 *   质检：真实 metadata.quality（needs_regeneration 形态：analysis/comparison/suggestions）。
 *   权限 UI：viewer 隐藏批量/预览/保存/去重做且表单只读。
 *
 * 用法：node tests/asset_optimization_backend_smoke.mjs <frontend-url> <backend-url>
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5191'
const api = process.argv[3] ?? 'http://127.0.0.1:8016'
const EDGE = EDGE_PATH
const PASSWORD = 'Local-Asset-2026!'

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

async function smokePost(path, body) {
  const res = await fetch(`${api}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  return res.json()
}

async function login(username) {
  const res = await fetch(`${api}/api/auth/login/`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }),
  })
  const body = await res.json()
  const data = body?.data
  if (!data?.access) throw new Error(`登录失败 ${username}: ${JSON.stringify(body)}`)
  return { token: data.access, user: data.user }
}

async function apiCall(token, method, path, payload) {
  const res = await fetch(`${api}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  })
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  return { status: res.status, body }
}

const dataOf = (body) => body?.data ?? body
const envelopeCode = (body) => body?.code ?? body?.data?.code
const reasonOf = (body) => body?.reason ?? body?.data?.reason ?? body?.data?.detail?.reason
const comboKey = (e) => `${e.shot_id}:${e.asset_type}`
const combos = (entries) => (entries ?? []).map(comboKey).sort().join(',')
const sameSet = (entries, expected) => combos(entries) === expected.slice().sort().join(',')

async function statText(scope, title) {
  const raw = await scope.locator('.ant-statistic').filter({ hasText: title }).first().innerText()
  return raw.replace(/\s+/g, ' ').trim()
}
const statIs = (text, title, value) => new RegExp(`^${title}\\s*${value}$`).test(text)

function ledgerChainOk(state) {
  let running = 0
  for (const entry of state.wallet_entries ?? []) {
    running += entry.amount
    if (running !== entry.balance_after) return false
  }
  return running === state.wallet
}

async function submitBatch(page, modal, playId) {
  const respPromise = page.waitForResponse(
    (r) => r.url().includes(`/plays/${playId}/batch-generate/`) && r.request().method() === 'POST',
  )
  await modal.getByRole('button', { name: '开始批量生成' }).click()
  const resp = await respPromise
  return { status: resp.status(), data: dataOf(await resp.json()) }
}

async function injectAuth(context, auth) {
  await context.addInitScript(({ token, user }) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token, refreshToken: '', user },
      version: 0,
    }))
  }, auth)
}

const state0 = await db()
const ids = state0.ids
const walletDefault = state0.wallet
const owner = await login('smoke_asset_owner')
const editor = await login('smoke_asset_editor')
const viewer = await login('smoke_asset_viewer')
const stranger = await login('smoke_asset_stranger')
const admin = await login('smoke_asset_admin')

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  // ============ 1. 属主 UI：质检 / 预览草稿 / 版本对比 / 预览按钮 ============
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(ctx, owner)
  const page = await ctx.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.stack || e.message}`))

  await page.goto(`${base}/plays/${ids.play1}/episodes/${ids.episode1}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: /EP1/ }).waitFor({ timeout: 20_000 })

  const scene1 = page.locator(`[data-scene-id="${ids.scene1}"]`)
  await scene1.getByRole('button', { name: /编辑镜头 1/ }).click()
  const drawer = page.locator('.ant-drawer:visible')
  await drawer.getByText('镜头素材', { exact: true }).waitFor({ timeout: 10_000 })
  await drawer.getByText('视觉质检', { exact: true }).waitFor({ timeout: 10_000 })
  record('quality-needs-regeneration', (await drawer.getByText('建议重做', { exact: true }).count()) === 1)
  record('quality-analysis-issues', (await drawer.getByText('人物站位偏离画面中心', { exact: true }).count()) === 1)
  record('quality-comparison', (await drawer.getByText(/与剧本要求的一致性/).count()) === 1 &&
    (await drawer.getByText('女主站位与剧本要求不符', { exact: true }).count()) === 1)
  record('quality-suggestions', (await drawer.getByText('调整人物站位', { exact: true }).count()) === 1 &&
    (await drawer.getByText(/建议 prompt：人物居中构图/).count()) === 1)

  // 预览草稿行：真实后端 shot=null，按 metadata.preview_of_shot 关联
  await drawer.getByText('预览草稿', { exact: true }).waitFor({ timeout: 10_000 })
  record('preview-draft-association',
    (await drawer.getByText('不替换正式画面', { exact: true }).count()) === 1 &&
      (await drawer.getByText(/v1 · 512x512/).count()) >= 1)
  const previewRow = (await db()).assets.find((a) => a.id === ids.preview_asset)
  record('preview-row-isolated-in-backend',
    previewRow?.shot_id == null && previewRow?.metadata?.preview_of_shot === ids.shot1 && previewRow?.status === 'READY',
    JSON.stringify({ shot: previewRow?.shot_id, preview_of_shot: previewRow?.metadata?.preview_of_shot }))

  // 版本对比：清单（含 SUPERSEDED）+ 字段 diff + 费用差额
  await drawer.getByRole('button', { name: '版本对比' }).click()
  const compareModal = page.locator('.ant-modal:visible')
  await compareModal.getByText('已失效', { exact: true }).waitFor({ timeout: 10_000 })
  const modalText = await compareModal.innerText()
  record('compare-version-list', modalText.includes('v1') && modalText.includes('v2') && modalText.includes('当前'))
  await compareModal.getByRole('button', { name: '对比此版本' }).click()
  await compareModal.getByText('v1 → v2', { exact: true }).waitFor({ timeout: 10_000 })
  const diffText = await compareModal.innerText()
  record('compare-field-diff', diffText.includes('生成 Prompt') && diffText.includes('总裁办公室，远景构图') && diffText.includes('总裁办公室，近景构图'))
  record('compare-cost-delta', /费用差额/.test(diffText) && diffText.includes('¥0.150000'))
  await compareModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()
  await compareModal.waitFor({ state: 'hidden' })

  // 预览按钮：真实 201 → 409 进行中
  await drawer.getByRole('button', { name: '预览画面' }).click()
  await page.getByText(/预览任务 #\d+ 已提交/).waitFor({ timeout: 10_000 })
  const afterPreview = await db()
  const previewTask = afterPreview.tasks.find((t) => t.task_type === 'IMAGE_GEN' && t.input_summary?.preview && t.shot_id === ids.shot1)
  record('preview-generate-201', Boolean(previewTask) && previewTask.status === 'PENDING',
    JSON.stringify({ task: previewTask?.id, status: previewTask?.status }))
  await drawer.getByRole('button', { name: '预览画面' }).click()
  await page.getByText('该镜头已有进行中的预览任务，请等它完成', { exact: true }).waitFor({ timeout: 10_000 })
  record('preview-generate-409', true)
  await drawer.getByRole('button', { name: /取\s*消/ }).click()
  await drawer.waitFor({ state: 'hidden' })

  // ============ 2. 批量生成三桶（真实后端，逐条 reason + summary + 钱包 hold） ============
  const walletBeforeBatch = afterPreview.wallet
  await scene1.getByRole('button', { name: '批量生成素材' }).click()
  const batchModal = page.locator('.ant-modal:visible')
  const batch = await submitBatch(page, batchModal, ids.play1)
  await batchModal.getByText('已派发', { exact: true }).first().waitFor({ timeout: 10_000 })
  const batchData = batch.data
  record('batch-response-summary',
    batch.status === 200 && batchData?.summary?.shot_count === 3 &&
      batchData.summary.dispatched === 2 && batchData.summary.reused === 1 && batchData.summary.skipped === 3,
    JSON.stringify({ status: batch.status, summary: batchData?.summary }))
  const skippedByKey = Object.fromEntries((batchData?.skipped ?? []).map((e) => [comboKey(e), e]))
  record('batch-response-entries',
    sameSet(batchData?.dispatched, [`${ids.shot1}:AUDIO`, `${ids.shot2}:IMAGE`]) &&
      (batchData?.dispatched ?? []).every((e) => typeof e.task_record_id === 'number') &&
      batchData?.reused?.length === 1 && batchData.reused[0].shot_id === ids.shot1 &&
      batchData.reused[0].asset_type === 'IMAGE' && batchData.reused[0].reason === 'already_ready' &&
      batchData?.skipped?.length === 3 &&
      skippedByKey[`${ids.shot2}:AUDIO`]?.reason === 'no_dialogue' &&
      skippedByKey[`${ids.shot3}:IMAGE`]?.reason === 'in_progress' &&
      skippedByKey[`${ids.shot3}:AUDIO`]?.reason === 'no_dialogue',
    JSON.stringify({ dispatched: batchData?.dispatched, reused: batchData?.reused, skipped: batchData?.skipped }))

  const batchText = await batchModal.innerText()
  record('batch-ui-buckets',
    batchText.includes('已复用') && batchText.includes('已跳过') &&
      batchText.includes('已就绪，无需重复生成') && batchText.includes('镜头无对白，无需配音') &&
      batchText.includes('同类任务进行中，本次跳过') &&
      batchText.includes(`镜头 #${ids.shot1} · 画面`) && batchText.includes(`镜头 #${ids.shot2} · 配音`))
  const batchStats = [
    await statText(batchModal, '镜头数'),
    await statText(batchModal, '已派发'),
    await statText(batchModal, '复用'),
    await statText(batchModal, '跳过'),
  ]
  record('batch-ui-summary-counts',
    statIs(batchStats[0], '镜头数', 3) && statIs(batchStats[1], '已派发', 2) &&
      statIs(batchStats[2], '复用', 1) && statIs(batchStats[3], '跳过', 3),
    batchStats.join(' | '))

  const afterBatch = await db()
  const newTasks = afterBatch.tasks.filter((t) => t.id > previewTask.id)
  const dispatchedAudio = newTasks.find((t) => t.task_type === 'TTS_GEN' && t.shot_id === ids.shot1)
  const dispatchedImage = newTasks.find((t) => t.task_type === 'IMAGE_GEN' && t.shot_id === ids.shot2)
  record('batch-dispatched-persisted',
    newTasks.length === 2 && dispatchedAudio?.status === 'PENDING' && dispatchedImage?.status === 'PENDING',
    JSON.stringify({ newTasks: newTasks.length, audio: dispatchedAudio?.id, image: dispatchedImage?.id }))

  const holds = [dispatchedAudio, dispatchedImage].map((t) => t?.input_summary?.billing_hold)
  const holdSum = holds.reduce((sum, h) => sum + (h?.amount ?? 0), 0)
  record('batch-wallet-hold-deducted',
    holds.every((h) => h && typeof h.entry_id === 'number' && h.amount < 0) && holdSum < 0 &&
      afterBatch.wallet === walletBeforeBatch + holdSum,
    `before=${walletBeforeBatch} after=${afterBatch.wallet} holds=${holds.map((h) => h?.amount).join('+')}`)
  const entriesById = new Map((afterBatch.wallet_entries ?? []).map((e) => [e.id, e]))
  const tasksForHolds = [dispatchedAudio, dispatchedImage]
  record('batch-hold-ledger-active',
    holds.every((h, i) => {
      const entry = entriesById.get(h?.entry_id)
      const task = tasksForHolds[i]
      return Boolean(entry && task) && entry.type === 'hold' && entry.status === 'ACTIVE' &&
        entry.amount === h.amount && entry.ref_kind === 'task_record' && entry.ref_id === String(task.id)
    }),
    holds.map((h) => `entry=${h?.entry_id}:${entriesById.get(h?.entry_id)?.status}`).join(' | '))
  record('wallet-ledger-chain-consistent', ledgerChainOk(afterBatch),
    `entries=${afterBatch.wallet_entries?.length} wallet=${afterBatch.wallet}`)
  await batchModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()
  await batchModal.waitFor({ state: 'hidden' })

  // ============ 3. 计费闸（钱包余额 0）与冻结 4003 ============
  await smokePost('/__smoke__/wallet', { balance: 0 })
  await page.goto(`${base}/plays/${ids.play2}/episodes/${ids.episode2}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: /EP1/ }).waitFor({ timeout: 20_000 })
  const scene2 = page.locator(`[data-scene-id="${ids.scene2}"]`)
  await scene2.getByRole('button', { name: '批量生成素材' }).click()
  const billingModal = page.locator('.ant-modal:visible')
  const billing = await submitBatch(page, billingModal, ids.play2)
  await billingModal.getByText('计费闸拒绝，未进入生成队列', { exact: true }).first().waitFor({ timeout: 10_000 })
  const billingData = billing.data
  record('billing-gate-response-summary',
    billing.status === 200 && billingData?.summary?.shot_count === 2 &&
      billingData.summary.dispatched === 0 && billingData.summary.reused === 0 && billingData.summary.skipped === 4,
    JSON.stringify({ status: billing.status, summary: billingData?.summary }))
  const afterBilling = await db()
  const failedBilling = afterBilling.tasks.filter((t) => t.play_id === ids.play2 && t.status === 'FAILED')
  const failedById = new Map(failedBilling.map((t) => [t.id, t]))
  const expectedBillingCombos = [`${ids.p2s1}:IMAGE`, `${ids.p2s1}:AUDIO`, `${ids.p2s2}:IMAGE`, `${ids.p2s2}:AUDIO`]
  const billingEntriesOk =
    sameSet(billingData?.skipped, expectedBillingCombos) && billingData?.skipped?.length === 4 &&
    billingData.skipped.every((e) => e.reason === 'billing_gate' &&
      typeof e.task_record_id === 'number' && String(e.error).includes('钱包余额不足'))
  const billingFailedMatch = billingData?.skipped?.every((e) => {
    const t = failedById.get(e.task_record_id)
    const wantType = e.asset_type === 'IMAGE' ? 'IMAGE_GEN' : 'TTS_GEN'
    return Boolean(t) && t.task_type === wantType && t.shot_id === e.shot_id &&
      String(t.error_message).includes('钱包余额不足')
  })
  record('billing-gate-skipped-entries',
    billingEntriesOk && failedBilling.length === 4 && Boolean(billingFailedMatch),
    JSON.stringify({ skipped: billingData?.skipped?.map((e) => `${comboKey(e)}:${e.reason}`), failed: failedBilling.length }))
  record('billing-gate-wallet-untouched', afterBilling.wallet === 0, `wallet=${afterBilling.wallet}`)
  const billingRejectCount = await billingModal.getByText('计费闸拒绝，未进入生成队列', { exact: true }).count()
  const billingText = await billingModal.innerText()
  const billingStats = [
    await statText(billingModal, '已派发'),
    await statText(billingModal, '跳过'),
  ]
  record('billing-gate-ui-buckets',
    billingRejectCount === 4 && statIs(billingStats[0], '已派发', 0) && statIs(billingStats[1], '跳过', 4) &&
      billingText.includes('钱包余额不足'),
    `rejectCount=${billingRejectCount} stats=${billingStats.join(' | ')}`)
  await billingModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()
  await billingModal.waitFor({ state: 'hidden' })

  // 预览计费闸：真实后端是异步 FAILED TaskRecord（201），不是同步 402 —— 记录契约差异
  const previewZero = await apiCall(owner.token, 'POST', '/assets/preview-generate/', { shot_id: ids.p2s1 })
  const previewZeroTaskId = dataOf(previewZero.body)?.task_record_id
  const zeroState = await db()
  const zeroTask = zeroState.tasks.find((t) => t.id === previewZeroTaskId)
  record('billing-gate-async-contract',
    previewZero.status === 201 && zeroTask?.status === 'FAILED' &&
      String(zeroTask?.error_message).includes('钱包余额不足') && zeroState.wallet === 0,
    `http=${previewZero.status} task=${previewZeroTaskId} status=${zeroTask?.status}（异步路径无同步 402）`)

  // 预览计费闸 UI：201 + FAILED 时前端按失败提示，不弹「已提交」假成功
  await scene2.getByRole('button', { name: /编辑镜头 1/ }).click()
  const billingDrawer = page.locator('.ant-drawer:visible')
  await billingDrawer.getByText('镜头素材', { exact: true }).waitFor({ timeout: 10_000 })
  const successBefore = await page.getByText(/预览任务 #\d+ 已提交/).count()
  await billingDrawer.getByRole('button', { name: '预览画面' }).click()
  await page.getByText(/积分不足：钱包余额不足/).waitFor({ timeout: 10_000 })
  const successAfter = await page.getByText(/预览任务 #\d+ 已提交/).count()
  const afterPreviewUi = await db()
  const failedPreviewUi = afterPreviewUi.tasks.find(
    (t) => t.play_id === ids.play2 && t.task_type === 'IMAGE_GEN' &&
      t.input_summary?.preview && t.status === 'FAILED' && t.id > previewZeroTaskId,
  )
  record('preview-billing-gate-ui-error',
    successAfter === successBefore && Boolean(failedPreviewUi) && afterPreviewUi.wallet === 0,
    `successBefore=${successBefore} successAfter=${successAfter} task=${failedPreviewUi?.id}`)
  await billingDrawer.getByRole('button', { name: /取\s*消/ }).click()
  await billingDrawer.waitFor({ state: 'hidden' })

  // 冻结剧：批量 4003 前端提示
  await smokePost('/__smoke__/freeze', { play_id: ids.play2, on: true, reason: '验收冻结' })
  await scene2.getByRole('button', { name: '批量生成素材' }).click()
  const frozenModal = page.locator('.ant-modal:visible')
  await frozenModal.getByRole('button', { name: '开始批量生成' }).click()
  await frozenModal.getByText(/该作品已被冻结，无法批量生成/).waitFor({ timeout: 10_000 })
  record('batch-frozen-4003-prompt', true)
  await frozenModal.getByRole('button', { name: /取\s*消/ }).click()
  await frozenModal.waitFor({ state: 'hidden' })

  // 冻结剧预览：真实 403 + 业务码 4003 + reason=play_frozen
  const previewFrozen = await apiCall(owner.token, 'POST', '/assets/preview-generate/', { shot_id: ids.p2s1 })
  record('preview-frozen-4003',
    previewFrozen.status === 403 &&
      (envelopeCode(previewFrozen.body) === 4003 || reasonOf(previewFrozen.body) === 'play_frozen'),
    `status=${previewFrozen.status} code=${envelopeCode(previewFrozen.body)} reason=${reasonOf(previewFrozen.body)}`)
  await smokePost('/__smoke__/freeze', { play_id: ids.play2, on: false })
  await smokePost('/__smoke__/wallet', { balance: walletDefault })
  const restored = await db()
  record('wallet-restore-ledger-consistent',
    restored.wallet === walletDefault && ledgerChainOk(restored),
    `wallet=${restored.wallet} default=${walletDefault}`)

  // ============ 4. 权限矩阵与开关（API） ============
  const viewerCompare = await apiCall(viewer.token, 'GET', `/assets/${ids.image_v2}/compare/?against=${ids.image_v1}`)
  record('compare-viewer-200', viewerCompare.status === 200 && dataOf(viewerCompare.body)?.version_a === 1 &&
    dataOf(viewerCompare.body)?.version_b === 2, `status=${viewerCompare.status}`)
  const viewerPreview = await apiCall(viewer.token, 'POST', '/assets/preview-generate/', { shot_id: ids.shot1 })
  record('preview-viewer-403', viewerPreview.status === 403, `status=${viewerPreview.status}`)
  const viewerBatch = await apiCall(viewer.token, 'POST', `/plays/${ids.play1}/batch-generate/`,
    { scope: 'scene', target_id: ids.scene1 })
  record('batch-viewer-403', viewerBatch.status === 403, `status=${viewerBatch.status}`)

  const strangerCompare = await apiCall(stranger.token, 'GET', `/assets/${ids.image_v2}/compare/`)
  record('compare-non-member-404', strangerCompare.status === 404, `status=${strangerCompare.status}`)
  const strangerPreview = await apiCall(stranger.token, 'POST', '/assets/preview-generate/', { shot_id: ids.shot1 })
  record('preview-non-member-404', strangerPreview.status === 404, `status=${strangerPreview.status}`)
  const strangerBatch = await apiCall(stranger.token, 'POST', `/plays/${ids.play1}/batch-generate/`,
    { scope: 'scene', target_id: ids.scene1 })
  record('batch-non-member-404', strangerBatch.status === 404, `status=${strangerBatch.status}`)

  // editor：可读可写；asset_types 子集只返回所选类型；episode scope 覆盖分集全部镜头
  const editorCompare = await apiCall(editor.token, 'GET', `/assets/${ids.image_v2}/compare/?against=${ids.image_v1}`)
  record('compare-editor-200', editorCompare.status === 200 && dataOf(editorCompare.body)?.version_a === 1 &&
    dataOf(editorCompare.body)?.version_b === 2, `status=${editorCompare.status}`)
  const walletBeforeEditor = (await db()).wallet
  const editorPreview = await apiCall(editor.token, 'POST', '/assets/preview-generate/', { shot_id: ids.p2s1 })
  const editorPreviewId = dataOf(editorPreview.body)?.task_record_id
  const editorPreviewState = await db()
  const editorPreviewTask = editorPreviewState.tasks.find((t) => t.id === editorPreviewId)
  record('preview-editor-201',
    editorPreview.status === 201 && editorPreviewTask?.status === 'PENDING' && editorPreviewTask?.play_id === ids.play2,
    `status=${editorPreview.status} task=${editorPreviewId} taskStatus=${editorPreviewTask?.status}`)
  const editorImageBatch = await apiCall(editor.token, 'POST', `/plays/${ids.play1}/batch-generate/`,
    { scope: 'scene', target_id: ids.scene1, asset_types: ['IMAGE'] })
  const eib = dataOf(editorImageBatch.body)
  const eibEntries = [...(eib?.dispatched ?? []), ...(eib?.reused ?? []), ...(eib?.skipped ?? [])]
  record('batch-editor-asset-types-subset',
    editorImageBatch.status === 200 && eib?.summary?.shot_count === 3 &&
      eib.summary.dispatched === 0 && eib.summary.reused === 1 && eib.summary.skipped === 2 &&
      eibEntries.length === 3 && eibEntries.every((e) => e.asset_type === 'IMAGE') &&
      eib.reused?.[0]?.reason === 'already_ready' && (eib.skipped ?? []).every((e) => e.reason === 'in_progress'),
    JSON.stringify({ status: editorImageBatch.status, summary: eib?.summary, skipped: eib?.skipped }))
  const editorAudioBatch = await apiCall(editor.token, 'POST', `/plays/${ids.play2}/batch-generate/`,
    { scope: 'episode', target_id: ids.episode2, asset_types: ['AUDIO'] })
  const eab = dataOf(editorAudioBatch.body)
  const afterEditorBatch = await db()
  const newAudioTasks = afterEditorBatch.tasks.filter(
    (t) => t.play_id === ids.play2 && t.task_type === 'TTS_GEN' && t.status === 'PENDING',
  )
  const previewHold = editorPreviewTask?.input_summary?.billing_hold
  const audioHolds = newAudioTasks.map((t) => t.input_summary?.billing_hold)
  const expectedEditorWallet = walletBeforeEditor + (previewHold?.amount ?? 0) +
    audioHolds.reduce((sum, h) => sum + (h?.amount ?? 0), 0)
  record('batch-editor-episode-scope-audio',
    editorAudioBatch.status === 200 && eab?.summary?.shot_count === 2 &&
      eab.summary.dispatched === 2 && eab.summary.reused === 0 && eab.summary.skipped === 0 &&
      sameSet(eab.dispatched, [`${ids.p2s1}:AUDIO`, `${ids.p2s2}:AUDIO`]) &&
      eab.dispatched.every((e) => e.asset_type === 'AUDIO') &&
      newAudioTasks.length === 2 && audioHolds.every((h) => h && h.amount < 0) &&
      afterEditorBatch.wallet === expectedEditorWallet && ledgerChainOk(afterEditorBatch),
    JSON.stringify({ status: editorAudioBatch.status, summary: eab?.summary, wallet: afterEditorBatch.wallet, expected: expectedEditorWallet }))

  // 平台管理员非成员：不绕过成员表，三个端点均 404
  const adminCompare = await apiCall(admin.token, 'GET', `/assets/${ids.image_v2}/compare/`)
  const adminPreview = await apiCall(admin.token, 'POST', '/assets/preview-generate/', { shot_id: ids.shot1 })
  const adminBatch = await apiCall(admin.token, 'POST', `/plays/${ids.play1}/batch-generate/`,
    { scope: 'scene', target_id: ids.scene1 })
  record('admin-non-member-404',
    adminCompare.status === 404 && adminPreview.status === 404 && adminBatch.status === 404,
    `compare=${adminCompare.status} preview=${adminPreview.status} batch=${adminBatch.status}`)

  const crossPosition = await apiCall(owner.token, 'GET', `/assets/${ids.image_v2}/compare/?against=${ids.preview_asset}`)
  record('compare-cross-position-400', crossPosition.status === 400, `status=${crossPosition.status}`)

  await smokePost('/__smoke__/preview-flag', { on: false })
  const previewOff = await apiCall(owner.token, 'POST', '/assets/preview-generate/', { shot_id: ids.shot2 })
  record('preview-flag-off-404', previewOff.status === 404, `status=${previewOff.status}`)

  // 开关关闭时前端首次 404 → 本会话收起预览按钮并给出说明
  const offCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(offCtx, owner)
  const offPage = await offCtx.newPage()
  const offErrors = []
  offPage.on('pageerror', (e) => offErrors.push(`pageerror: ${e.stack || e.message}`))
  await offPage.goto(`${base}/plays/${ids.play1}/episodes/${ids.episode1}`, { waitUntil: 'domcontentloaded' })
  await offPage.getByRole('heading', { name: /EP1/ }).waitFor({ timeout: 20_000 })
  await offPage.locator(`[data-scene-id="${ids.scene1}"]`).getByRole('button', { name: /编辑镜头 1/ }).click()
  const offDrawer = offPage.locator('.ant-drawer:visible')
  await offDrawer.getByText('镜头素材', { exact: true }).waitFor({ timeout: 10_000 })
  await offDrawer.getByRole('button', { name: '预览画面' }).click()
  await offDrawer.getByText(/资产预览功能未启用/).waitFor({ timeout: 10_000 })
  record('preview-flag-off-ui-collapse',
    (await offDrawer.getByRole('button', { name: '预览画面' }).count()) === 0 && offErrors.length === 0,
    offErrors.slice(0, 2).join(' | '))
  await offCtx.close()
  await smokePost('/__smoke__/preview-flag', { on: true })

  // ============ 5. 剧级关闭配音：tts_disabled 中文文案（真实后端） ============
  await page.goto(`${base}/plays/${ids.play3}/episodes/${ids.episode3}`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: /EP1/ }).waitFor({ timeout: 20_000 })
  const scene3 = page.locator(`[data-scene-id="${ids.scene3}"]`)
  await scene3.getByRole('button', { name: '批量生成素材' }).click()
  const ttsModal = page.locator('.ant-modal:visible')
  await ttsModal.getByRole('checkbox', { name: '画面（IMAGE）' }).uncheck()
  const ttsRespPromise = page.waitForResponse(
    (r) => r.url().includes(`/plays/${ids.play3}/batch-generate/`) && r.request().method() === 'POST',
  )
  await ttsModal.getByRole('button', { name: '开始批量生成' }).click()
  const ttsResp = await ttsRespPromise
  const ttsData = dataOf(await ttsResp.json())
  await ttsModal.getByText('本剧已关闭配音，跳过配音', { exact: true }).waitFor({ timeout: 10_000 })
  const ttsText = await ttsModal.innerText()
  record('batch-tts-disabled-response',
    ttsResp.status() === 200 && ttsData?.summary?.shot_count === 1 &&
      ttsData.summary.dispatched === 0 && ttsData.summary.reused === 0 && ttsData.summary.skipped === 1 &&
      ttsData.skipped?.[0]?.reason === 'tts_disabled' && ttsData.skipped[0].asset_type === 'AUDIO' &&
      ttsData.skipped[0].shot_id === ids.p3s1,
    JSON.stringify({ status: ttsResp.status(), summary: ttsData?.summary, skipped: ttsData?.skipped }))
  const ttsStat = await statText(ttsModal, '跳过')
  record('batch-tts-disabled-ui',
    ttsText.includes('本剧已关闭配音，跳过配音') && ttsText.includes(`镜头 #${ids.p3s1} · 配音`) &&
      statIs(ttsStat, '跳过', 1),
    `${ttsStat} | ${ttsText.slice(0, 80)}`)
  await ttsModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()
  await ttsModal.waitFor({ state: 'hidden' })

  // ============ 6. viewer UI：写入口全部隐藏，表单只读 ============
  const viewerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(viewerCtx, viewer)
  const viewerPage = await viewerCtx.newPage()
  const viewerErrors = []
  viewerPage.on('pageerror', (e) => viewerErrors.push(`pageerror: ${e.stack || e.message}`))
  await viewerPage.goto(`${base}/plays/${ids.play1}/episodes/${ids.episode1}`, { waitUntil: 'domcontentloaded' })
  await viewerPage.getByRole('heading', { name: /EP1/ }).waitFor({ timeout: 20_000 })
  record('viewer-ui-batch-hidden', (await viewerPage.getByRole('button', { name: '批量生成素材' }).count()) === 0)
  record('viewer-ui-scene-edit-hidden', (await viewerPage.getByRole('button', { name: '编辑场景' }).count()) === 0)
  await viewerPage.locator(`[data-scene-id="${ids.scene1}"]`).getByRole('button', { name: /编辑镜头 1/ }).click()
  const viewerDrawer = viewerPage.locator('.ant-drawer:visible')
  await viewerDrawer.getByText('镜头素材', { exact: true }).waitFor({ timeout: 10_000 })
  record('viewer-ui-preview-hidden', (await viewerDrawer.getByRole('button', { name: '预览画面' }).count()) === 0)
  const viewerDialogue = await viewerDrawer.locator('textarea').nth(1).inputValue()
  record('viewer-ui-dialogue-precondition', viewerDialogue.trim().length > 0, viewerDialogue.slice(0, 20))
  record('viewer-ui-dialogue-select-disabled',
    (await viewerDrawer.locator('.ant-form-item').filter({ hasText: '对白角色' }).locator('.ant-select-disabled').count()) === 1)
  record('viewer-ui-write-actions-hidden',
    (await viewerDrawer.getByRole('button', { name: /保\s*存/ }).count()) === 0 &&
      (await viewerDrawer.getByRole('button', { name: '去重做' }).count()) === 0 &&
      (await viewerDrawer.getByRole('button', { name: '满意画面方向后去重做正式图' }).count()) === 0 &&
      (await viewerDrawer.locator('textarea').first().isDisabled()),
    `save=${await viewerDrawer.getByRole('button', { name: /保\s*存/ }).count()} redo=${await viewerDrawer.getByRole('button', { name: '去重做' }).count()}`)
  record('viewer-no-page-errors', viewerErrors.length === 0, viewerErrors.slice(0, 2).join(' | '))
  await viewerCtx.close()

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
