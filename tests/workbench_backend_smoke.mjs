/**
 * 本地工作台真实后端验收（tasks 6.3）：VITE_USE_MOCK=false + 隔离 Django local 模式
 * （tests/smoke_workbench.py，Daphne 不需要；独立 run_local_worker 子进程）。
 *
 * 覆盖：
 *   健康：GET /health/ local 模式读数（数据库/媒体/ffmpeg/queue/worker 租约）；
 *     死租约（worker 未运行）在 UI 显示「未运行 / 过期 N」。
 *   跨进程恢复：控制端点起独立 run_local_worker 子进程回收死租约 → TaskRecord
 *     RECOVERY_REQUIRED；health/UI 读到待恢复计数；UI 签发一次性令牌 → 确认创建
 *     关联新执行；API 覆盖重复签发/错误令牌 400、owner 签发/editor 确认。
 *   已知后端缺口（known-gap 断言钉住）：确认恢复后执行级 recovery_required 不归零；
 *     已恢复原任务仍可 POST retry-failed/（200）。
 *   导出/导入往返：export ZIP → 删除 play → import-precheck → import-confirm
 *     恢复同 UUID 新项目 → 同包重复导入 409。
 *   shared 模式回归由 workbench_shared_backend_smoke 覆盖。
 *
 * 用法：node tests/workbench_backend_smoke.mjs <frontend-url> <backend-url>
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const FRONTEND = process.argv[2] ?? 'http://localhost:5198'
const BACKEND = process.argv[3] ?? 'http://127.0.0.1:8025'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

async function login(username, password) {
  const res = await fetch(`${BACKEND}/api/auth/login/`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  const body = await res.json()
  const data = body?.data
  if (!data?.access) throw new Error(`登录失败 ${username}: ${JSON.stringify(body)}`)
  return { token: data.access, refreshToken: data.refresh, user: data.user }
}

async function api(token, method, path, payload) {
  const res = await fetch(`${BACKEND}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  })
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  return { status: res.status, body, headers: res.headers }
}

const dataOf = (body) => body?.data ?? body
/** dvadmin 错误信封 {code,msg,data:null} 与裸 {detail} 都要可读 */
const errorText = (body) => [
  body?.detail, body?.msg, body?.data?.detail, body?.data?.msg,
].filter((v) => typeof v === 'string').join(' ')
const state = async () => (await (await fetch(`${BACKEND}/__smoke__/db`)).json())
const control = async (payload) => {
  const res = await fetch(`${BACKEND}/__smoke__/db`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return res.json()
}

async function waitFor(fn, { timeout = 30_000, interval = 250, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = await fn()
    if (value) return value
    await new Promise((resolve) => setTimeout(resolve, interval))
  }
  throw new Error(`等待超时：${label}`)
}

async function injectAuth(context, auth) {
  await context.addInitScript(({ token, refreshToken, user }) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token, refreshToken, user },
      version: 0,
    }))
  }, auth)
}

/** 最小 stored（无压缩）ZIP 构造：给真实后端 import-precheck 内容校验用，避免依赖外部打包工具 */
function crc32(buf) {
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i]
    for (let k = 0; k < 8; k += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
  }
  return (crc ^ 0xffffffff) >>> 0
}
function makeZip(files) {
  const chunks = []
  const central = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8')
    const data = Buffer.from(content, 'utf8')
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(0x21, 12) // DOS date 1980-01-01
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)
    chunks.push(local, nameBuf, data)
    const cd = Buffer.alloc(46)
    cd.writeUInt32LE(0x02014b50, 0)
    cd.writeUInt16LE(20, 4)
    cd.writeUInt16LE(20, 6)
    cd.writeUInt16LE(0, 8)
    cd.writeUInt16LE(0, 10)
    cd.writeUInt16LE(0, 12)
    cd.writeUInt16LE(0x21, 14)
    cd.writeUInt32LE(crc, 16)
    cd.writeUInt32LE(data.length, 20)
    cd.writeUInt32LE(data.length, 24)
    cd.writeUInt16LE(nameBuf.length, 28)
    cd.writeUInt16LE(0, 30)
    cd.writeUInt16LE(0, 32)
    cd.writeUInt16LE(0, 34)
    cd.writeUInt16LE(0, 36)
    cd.writeUInt32LE(0, 38)
    cd.writeUInt32LE(offset, 42)
    central.push(cd, nameBuf)
    offset += local.length + nameBuf.length + data.length
  }
  const centralBuf = Buffer.concat(central)
  const count = Object.keys(files).length
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(count, 8)
  eocd.writeUInt16LE(count, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)
  return Buffer.concat([...chunks, centralBuf, eocd])
}
async function importPrecheckZip(token, buffer) {
  const form = new FormData()
  form.append('file', new Blob([buffer], { type: 'application/zip' }), 'precheck-probe.zip')
  const res = await fetch(`${BACKEND}/api/plays/import-precheck/`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form,
  })
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  return { status: res.status, body }
}

const st = await state()
const owner = await login(st.users.owner.username, st.password)
const playId = st.play.id
const playUuid = st.play.uuid
const recoveryTaskIds = st.recovery_tasks
const seedAsset = st.all_plays?.find((p) => p.id === playId)?.assets?.[0]

record('seed',
  Boolean(playId && playUuid && recoveryTaskIds?.length === 2) &&
    st.tasks.every((t) => t.status === 'RUNNING') &&
    st.executions.every((e) => e.claim_status === 'RUNNING' && e.last_checkpoint === 'paid_request_started') &&
    seedAsset?.asset_type === 'IMAGE' && seedAsset?.status === 'READY' && Boolean(seedAsset?.content_sha256),
  `play=${playId} tasks=${JSON.stringify(st.tasks.map((t) => [t.id, t.status]))} asset=${seedAsset?.id}`)

// ================= 1. 健康读数（worker 未运行 / 死租约） =================
const health0 = await api(owner.token, 'GET', '/health/')
const h0 = dataOf(health0.body)
record('health-local',
  health0.status === 200 && h0?.deployment_mode === 'local' && h0?.task_backend === 'local' &&
    h0?.database?.ok === true && h0?.media?.available === true && h0?.media?.writable === true &&
    typeof h0?.checked_at === 'string',
  JSON.stringify({ mode: h0?.deployment_mode, backend: h0?.task_backend, db: h0?.database, media: h0?.media }))
record('health-worker-stale',
  h0?.worker?.alive === false && h0?.worker?.stale_leases >= 2 &&
    h0?.queue?.queued === 0 && h0?.queue?.recovery_required === 0 && h0?.queue?.recovery_records === 0,
  JSON.stringify({ worker: h0?.worker, queue: h0?.queue }))

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(context, owner)
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.stack || e.message || String(e)))
  const apiFailures = []
  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 400) apiFailures.push(`${res.status()} ${res.url()}`)
  })

  await page.goto(`${FRONTEND}/console/${playId}`, { waitUntil: 'domcontentloaded' })
  try {
    await page.getByText('工作台健康').waitFor({ timeout: 20_000 })
    // 标题在 skeleton 阶段就会出现；等 health 数据字段再读文本，避免慢机器读到空表
    await page.locator('.ant-card', { hasText: '工作台健康' }).first().getByText('部署模式').waitFor({ timeout: 15_000 })
  } catch (e) {
    console.log('BODY:', (await page.locator('body').innerText()).slice(0, 2000))
    console.log('API_FAILURES:', apiFailures.join(' | '))
    console.log('PAGE_ERRORS:', pageErrors.join(' | '))
    throw e
  }
  const healthCardText = (await page.locator('.ant-card', { hasText: '工作台健康' }).first().innerText())
    .replace(/\n/g, ' ')
  record('ui-health-local',
    healthCardText.includes('local') && healthCardText.includes('未运行') &&
      healthCardText.includes('过期 2') && healthCardText.includes('可用'),
    healthCardText)
  record('ui-health-no-recovery-alert',
    (await page.getByText(/个任务等待恢复确认/).count()) === 0)

  // ================= 2. 独立 worker 进程回收死租约 =================
  const worker = await control({ action: 'run_worker_once' })
  record('worker-reclaims-dead-lease',
    worker.ok === true && worker.returncode === 0 && worker.media_root_ok === true &&
      worker.stdout.includes('死租约回收') && worker.stdout.includes('待恢复 2'),
    JSON.stringify({ returncode: worker.returncode, media_root_ok: worker.media_root_ok, stdout: worker.stdout }))
  const stAfterWorker = await state()
  record('recovery-required-db',
    stAfterWorker.tasks.every((t) => t.status === 'RECOVERY_REQUIRED') &&
      stAfterWorker.executions.every((e) => e.claim_status === 'RECOVERY_REQUIRED'),
    JSON.stringify({ tasks: stAfterWorker.tasks.map((t) => [t.id, t.status]), exec: stAfterWorker.executions.map((e) => e.claim_status) }))

  // 权限真实分支：只读成员可访问剧但不可签发（403）；非成员被归属过滤成 404
  const viewer = await login(st.users.viewer.username, st.password)
  const viewerIssue = await api(viewer.token, 'POST', `/task-records/${recoveryTaskIds[0]}/issue-recovery-token/`)
  record('perm-viewer-issue-403',
    viewerIssue.status === 403,
    `status=${viewerIssue.status} ${JSON.stringify(viewerIssue.body)}`)
  const editor = await login(st.users.editor.username, st.password)
  const stranger = await login(st.users.other.username, st.password)
  const strangerIssue = await api(stranger.token, 'POST', `/task-records/${recoveryTaskIds[0]}/issue-recovery-token/`)
  record('perm-nonmember-issue-404',
    strangerIssue.status === 404,
    `status=${strangerIssue.status} ${JSON.stringify(strangerIssue.body)}`)

  const health1 = await api(owner.token, 'GET', '/health/')
  const h1 = dataOf(health1.body)
  record('health-recovery-cross-process',
    health1.status === 200 && h1?.worker?.alive === false && h1?.worker?.stale_leases === 0 &&
      h1?.queue?.recovery_required === 2 && h1?.queue?.recovery_records === 2,
    JSON.stringify({ worker: h1?.worker, queue: h1?.queue }))

  // UI 手动刷新健康卡 → 待恢复提示与筛选
  await page.getByRole('button', { name: '重新检查工作台健康' }).click()
  await page.getByText('全站有 2 个任务等待恢复确认').waitFor({ timeout: 15_000 })
  const refreshedHealthText = (await page.locator('.ant-card', { hasText: '工作台健康' }).first().innerText())
    .replace(/\n/g, ' ')
  record('ui-health-recovery-alert',
    refreshedHealthText.includes('待恢复任务 2'), refreshedHealthText)

  // ================= 3. UI 恢复向导（令牌 → 关联新执行） =================
  await page.getByRole('button', { name: '查看本剧待恢复任务' }).click()
  await page.getByText(/待恢复任务（2）/).waitFor({ timeout: 15_000 })
  try {
    const row = page.locator('.ant-table-row').first()
    await row.waitFor({ timeout: 15_000 })
    await row.getByRole('button').first().click()
  } catch (e) {
    console.log('ROWS:', await page.locator('.ant-table-row').count())
    console.log('RECOVERY_BODY:', (await page.locator('body').innerText()).slice(0, 3000))
    console.log('API_FAILURES:', apiFailures.join(' | '))
    throw e
  }
  const modalTitle = await page.locator('.ant-modal-title').innerText()
  const modalText = (await page.locator('.ant-modal').innerText()).replace(/\n/g, ' ')
  const recoveredTaskId = Number((modalTitle.match(/#(\d+)/) ?? [])[1])
  record('ui-recovery-modal', recoveryTaskIds.includes(recoveredTaskId) &&
    modalTitle.includes('创作助手对话'),
    modalTitle)
  record('ui-recovery-disclosure-default',
    modalText.includes('付费请求') && modalText.includes('可能重复产生供应商费用'),
    modalText.slice(0, 400))

  await page.getByRole('button', { name: '签发一次性恢复令牌' }).click()
  const tokenInput = page.getByLabel('一次性恢复令牌')
  await tokenInput.waitFor({ timeout: 15_000 })
  const recoveryToken = await tokenInput.inputValue()
  record('ui-recovery-token-issued', recoveryToken.length >= 20, `len=${recoveryToken.length}`)
  const issuedModalText = (await page.locator('.ant-modal').innerText()).replace(/\n/g, ' ')
  record('ui-recovery-disclosure',
    issuedModalText.includes('会话消息') && issuedModalText.includes('部分会话消息'),
    issuedModalText.slice(0, 400))

  await page.getByText(/我已知晓可能重复产生费用/).click()
  await page.getByRole('button', { name: '确认恢复并创建新执行' }).click()
  await page.getByText(/已确认恢复，新任务 #\d+ 已进入队列/).waitFor({ timeout: 15_000 })
  const stAfterRecovery = await state()
  const original = stAfterRecovery.tasks.find((t) => t.id === recoveredTaskId)
  const created = stAfterRecovery.tasks.find((t) => t.input_summary?.recovery_of === recoveredTaskId)
  record('ui-recovery-creates-linked-task',
    original?.status === 'FAILED' && created?.status === 'PENDING' &&
      stAfterRecovery.executions.some((e) => e.record_id === created?.id && e.claim_status === 'PENDING'),
    JSON.stringify({ original: original?.status, created: created?.id, newStatus: created?.status }))
  const highlightRow = page.locator('tr.sp-row-highlight').filter({ hasText: `恢复 #${recoveredTaskId}` })
  await highlightRow.waitFor({ timeout: 15_000 })
  record('ui-recovery-highlights-new-task',
    (await highlightRow.count()) === 1, `新任务 #${created?.id}`)
  // 原记录回 FAILED，但已有 recovery_of 指向它的新任务：不得再显示「重试」
  const originalRow = page.locator('.ant-table-row').filter({ hasText: `已恢复 #${created?.id}` }).first()
  await originalRow.waitFor({ timeout: 15_000 })
  const originalRowText = (await originalRow.innerText()).replace(/\n/g, ' ')
  record('ui-recovered-original-no-retry',
    (await originalRow.getByRole('button', { name: '重试' }).count()) === 0,
    originalRowText)

  const health2 = dataOf((await api(owner.token, 'GET', '/health/')).body)
  record('health-after-ui-recovery',
    health2?.queue?.queued === 1 && health2?.queue?.recovery_records === 1,
    JSON.stringify(health2?.queue))

  // ================= 4. API 令牌语义（第二条待恢复任务） =================
  const secondTask = recoveryTaskIds.find((id) => id !== recoveredTaskId)
  const issue1 = await api(owner.token, 'POST', `/task-records/${secondTask}/issue-recovery-token/`)
  const issued = dataOf(issue1.body)
  record('api-issue-token',
    issue1.status === 200 && typeof issued?.recovery_token === 'string' &&
      issued?.task_record_id === secondTask && Array.isArray(issued?.disclosure),
    JSON.stringify({ status: issue1.status, task: issued?.task_record_id }))
  const issue2 = await api(owner.token, 'POST', `/task-records/${secondTask}/issue-recovery-token/`)
  record('api-issue-token-reuse-400',
    issue2.status === 400 && errorText(issue2.body).includes('未过期'),
    `status=${issue2.status} ${JSON.stringify(issue2.body)}`)
  // 令牌不绑定签发者：owner 签发，editor（剧内写成员）可确认
  const wrong = await api(editor.token, 'POST', `/task-records/${secondTask}/confirm-recovery/`, {
    recovery_token: 'wrong-token',
  })
  record('api-confirm-wrong-token-400',
    wrong.status === 400 && errorText(wrong.body).includes('不匹配'),
    `status=${wrong.status} ${JSON.stringify(wrong.body)}`)
  const confirm2 = await api(editor.token, 'POST', `/task-records/${secondTask}/confirm-recovery/`, {
    recovery_token: issued.recovery_token,
  })
  const confirmed = dataOf(confirm2.body)
  record('api-confirm-recovery',
    confirm2.status === 200 && confirmed?.recovered === true &&
      confirmed?.original_record_id === secondTask &&
      typeof confirmed?.new_record_id === 'number' && confirmed?.new_record_id !== secondTask,
    `editor 确认 owner 签发的令牌：${JSON.stringify(confirmed)}`)
  const health3 = dataOf((await api(owner.token, 'GET', '/health/')).body)
  record('health-after-api-recovery',
    health3?.queue?.queued === 2 && health3?.queue?.recovery_records === 0,
    JSON.stringify(health3?.queue))
  // 后端现状：confirm 只把 TaskRecord 置 FAILED 并新建执行，旧执行 claim 仍是
  // RECOVERY_REQUIRED，所以 recovery_required（执行级）不归零；前端用户口径已改用
  // recovery_records。后端修正执行终态后本断言应改为 0。
  record('known-gap-recovery-required-executions',
    health3?.queue?.recovery_required === 2,
    `确认恢复后 execution 级 recovery_required=${health3?.queue?.recovery_required}（TaskRecord 级 recovery_records=${health3?.queue?.recovery_records}）`)
  // 后端缺口：retry-failed 只校验 status=FAILED，不检查该记录是否已被恢复确认
  // （input_summary.recovery_of 指向它的新任务存在）→ 前端隐藏的「重试」仍可经 API
  // 绕过，再建一条付费执行。后端补守卫后本断言应改为 400。
  const retryRecovered = await api(owner.token, 'POST', `/task-records/${recoveredTaskId}/retry-failed/`)
  const retriedBody = dataOf(retryRecovered.body)
  record('known-gap-recovered-original-retry-api',
    retryRecovered.status === 200 && retriedBody?.retried === true &&
      typeof retriedBody?.new_task_id === 'number' && retriedBody.new_task_id !== recoveredTaskId,
    `已恢复原任务 #${recoveredTaskId} 仍可 retry-failed → status=${retryRecovered.status} ${JSON.stringify(retriedBody)}`)

  // ================= 5. 导出 → 删除 → 导入往返 =================
  const exportRes = await fetch(`${BACKEND}/api/plays/${playId}/export/`, {
    method: 'POST', headers: { Authorization: `Bearer ${owner.token}` },
  })
  const zipBytes = Buffer.from(await exportRes.arrayBuffer())
  const disposed = exportRes.headers.get('content-disposition') ?? ''
  const excluded = exportRes.headers.get('x-export-excluded') ?? ''
  const packed = exportRes.headers.get('x-export-packed-assets') ?? ''
  record('export-zip',
    exportRes.status === 200 && disposed.includes(`project-${playUuid}.zip`) &&
      zipBytes.length > 100 && zipBytes.subarray(0, 2).toString() === 'PK' &&
      excluded.includes('credentials') && excluded.includes('cache') && packed === '1',
    JSON.stringify({ status: exportRes.status, size: zipBytes.length, disposition: disposed, excluded, packed }))

  const del = await api(owner.token, 'DELETE', `/plays/${playId}/`)
  const gone = await api(owner.token, 'GET', `/plays/${playId}/`)
  record('delete-play', (del.status === 204 || del.status === 200) && gone.status === 404,
    `delete=${del.status} get=${gone.status}`)

  const form = new FormData()
  form.append('file', new Blob([zipBytes], { type: 'application/zip' }), `project-${playUuid}.zip`)
  const precheck = await fetch(`${BACKEND}/api/plays/import-precheck/`, {
    method: 'POST', headers: { Authorization: `Bearer ${owner.token}` }, body: form,
  })
  const preBody = (await precheck.json())?.data
  record('import-precheck',
    precheck.status === 200 && preBody?.project_uuid === playUuid && preBody?.title === st.play.title &&
      preBody?.episodes === 1 && preBody?.assets === 1 && preBody?.files_verified >= 2,
    JSON.stringify(preBody))

  const form2 = new FormData()
  form2.append('file', new Blob([zipBytes], { type: 'application/zip' }), `project-${playUuid}.zip`)
  const confirmImport = await fetch(`${BACKEND}/api/plays/import-confirm/`, {
    method: 'POST', headers: { Authorization: `Bearer ${owner.token}` }, body: form2,
  })
  const imported = (await confirmImport.json())?.data
  record('import-confirm',
    confirmImport.status === 200 && imported?.project_uuid === playUuid &&
      imported?.title === st.play.title && imported?.episodes === 1 &&
      imported?.assets_local === 1 && imported?.assets_remote === 0 &&
      typeof imported?.play_id === 'number',
    JSON.stringify(imported))
  const restoredRes = await api(owner.token, 'GET', `/plays/${imported?.play_id}/`)
  const restoredData = dataOf(restoredRes.body)
  const restoredStranger = await api(stranger.token, 'GET', `/plays/${imported?.play_id}/`)
  const stAfterImport = await state()
  const restoredDb = stAfterImport.all_plays?.find((p) => p.id === imported?.play_id)
  const ownerId = st.users.owner.id
  const restoredOwnerMember = restoredDb?.members?.find((m) => m[0] === ownerId)
  // 后端 2026-12-18：_restore_play 建 active owner PlayMember → 导入者 GET 200、无成员关系者 404。
  record('import-owner-member-access',
    restoredRes.status === 200 && restoredData?.id === imported?.play_id &&
      restoredData?.title === st.play.title && restoredData?.status === 'DRAFT' &&
      restoredData?.episodes?.length === 1 &&
      restoredData?.members?.some((m) => m.user === ownerId && m.role === 'owner' && m.accepted_at != null) &&
      restoredStranger.status === 404 &&
      restoredDb?.title === st.play.title &&
      restoredDb?.status === 'DRAFT' && restoredDb?.created_by === ownerId &&
      restoredDb?.episodes?.length === 1 && restoredDb?.episodes?.[0]?.title === '第一集' &&
      restoredDb?.assets?.length === 1 &&
      restoredDb?.assets?.[0]?.asset_type === 'IMAGE' && restoredDb?.assets?.[0]?.status === 'READY' &&
      restoredDb?.assets?.[0]?.content_sha256 === seedAsset?.content_sha256 &&
      restoredDb?.members?.length === 1 && Array.isArray(restoredOwnerMember) &&
      restoredOwnerMember[1] === 'owner' && restoredOwnerMember[2] === 'active',
    `GET /plays/${imported?.play_id}/=${restoredRes.status} stranger=${restoredStranger.status} member=${JSON.stringify(restoredDb?.members)} DB=${JSON.stringify(restoredDb)}`)

  const form3 = new FormData()
  form3.append('file', new Blob([zipBytes], { type: 'application/zip' }), `project-${playUuid}.zip`)
  const conflict = await fetch(`${BACKEND}/api/plays/import-confirm/`, {
    method: 'POST', headers: { Authorization: `Bearer ${owner.token}` }, body: form3,
  })
  const conflictBody = await conflict.json()
  record('import-duplicate-409',
    conflict.status === 409 && errorText(conflictBody).includes('已存在'),
    `status=${conflict.status} ${JSON.stringify(conflictBody)}`)

  // 真实后端 import-precheck 内容校验（不是文件名触发）：缺 MANIFEST / schema_version 不支持
  const probeUuid = 'aaaaaaaa-0000-4000-8000-000000000000'
  const missingManifest = await importPrecheckZip(owner.token, makeZip({
    'project.json': JSON.stringify({
      schema_version: 1, project: { uuid: probeUuid, title: '缺清单包' },
      episodes: [], characters: [], assets: [], dependencies: [],
    }),
  }))
  record('import-precheck-missing-manifest-400',
    missingManifest.status === 400 && missingManifest.body?.code === 4000 &&
      missingManifest.body?.data === null && typeof missingManifest.body?.msg === 'string' &&
      missingManifest.body.msg.includes('缺少 MANIFEST.sha256 校验清单'),
    `status=${missingManifest.status} ${JSON.stringify(missingManifest.body)}`)
  const badSchema = await importPrecheckZip(owner.token, makeZip({
    'project.json': JSON.stringify({ schema_version: 2, project: { uuid: probeUuid, title: '版本不支持包' } }),
  }))
  record('import-precheck-schema-version-400',
    badSchema.status === 400 && badSchema.body?.code === 4000 &&
      badSchema.body?.data === null && typeof badSchema.body?.msg === 'string' &&
      badSchema.body.msg.includes('不支持的清单版本'),
    `status=${badSchema.status} ${JSON.stringify(badSchema.body)}`)

  // 4.3b 真实后端：导入者打开新剧详情页不 404（路由 GET /plays/{id}/ 200，草稿态）
  await page.goto(`${FRONTEND}/plays/${imported?.play_id}`, { waitUntil: 'domcontentloaded' })
  let detailRendered = true
  try {
    await page.getByText(st.play.title).first().waitFor({ timeout: 15_000 })
  } catch {
    detailRendered = false
  }
  const importedDetailText = await page.locator('body').innerText()
  record('import-detail-ui-no-404',
    detailRendered && importedDetailText.includes(st.play.title) &&
      importedDetailText.includes('草稿') &&
      !importedDetailText.includes('短剧不存在或已删除'),
    importedDetailText.slice(0, 200).replace(/\n/g, ' '))

  record('no-page-errors', pageErrors.length === 0, pageErrors.join(' | '))
  record('no-api-failures', apiFailures.length === 0, apiFailures.join(' | '))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exitCode = failed.length ? 1 : 0
