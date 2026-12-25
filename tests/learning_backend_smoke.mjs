/**
 * 学习 / 评估 / 剧本版本真实后端验收（tasks 6.3）：VITE_USE_MOCK=false + 隔离 Django（tests/smoke_learning.py）。
 *
 * 覆盖：
 *   技能库 REST：列表按可访问短剧收敛（含 GLOBAL）、owner/editor 可写、viewer 403、GLOBAL 仅管理员、
 *     重复名 400、archive/恢复、他人短剧技能 404。
 *   策略实验 REST：普通用户只见自己创建的、管理员全量；创建/报告/记录结果；成本对比报告结论；
 *     他人实验 404、单变体 400、未知变体 400。
 *   评估 REST：均值/样本数/趋势、周期切换；viewer/editor 可读；非成员与被过滤剧 404；管理员非成员不可绕过。
 *   剧本版本 REST：列表/快照/分支/diff/三方合并（冲突 409 → resolutions 201）；owner/editor 可写、
 *     viewer 只读 403、非成员 404。
 *   UI：技能库/策略实验/评估页与分集编辑器版本抽屉消费真实数据。
 *
 * 用法：node tests/learning_backend_smoke.mjs <frontend-url> <backend-url>
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const FRONTEND = process.argv[2] ?? 'http://localhost:5198'
const BACKEND = process.argv[3] ?? 'http://127.0.0.1:8017'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

async function login(username) {
  const res = await fetch(`${BACKEND}/api/auth/login/`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }),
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
  return { status: res.status, body }
}

const dataOf = (body) => body?.data ?? body
const rowsOf = (body) => {
  const d = body?.data
  if (Array.isArray(d)) return d
  if (Array.isArray(d?.results)) return d.results
  if (Array.isArray(d?.data)) return d.data
  return []
}
const state = async () => (await (await fetch(`${BACKEND}/__smoke__/db`)).json())

async function injectAuth(context, auth) {
  await context.addInitScript(({ token, refreshToken, user }) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token, refreshToken, user },
      version: 0,
    }))
  }, auth)
}

// 账号与口令以 seeder 状态端点为单一来源，避免与 smoke_learning.py 常量漂移
const st = await state()
const PASSWORD = st.password

const owner = await login(st.users.owner.username)
const editor = await login(st.users.editor.username)
const viewer = await login(st.users.viewer.username)
const stranger = await login(st.users.stranger.username)
const admin = await login(st.users.admin.username)
const OWNER = owner.user.id

const ids = st.ids
const skills = st.skills
const skillByName = (name) => skills.find((s) => s.name === name)
const skillGlobal = skillByName('先立反转再补情绪')
const skillPlay1 = skillByName('霸总开场三秒抓人')
const skillPlay2 = skillByName('隐藏短剧技能')

record('seed', Boolean(ids?.play1 && ids?.main_v1 && skillGlobal && skillPlay1 && skillPlay2),
  `play1=${ids?.play1} skills=${skills.length} versions=${st.versions.length}`)

// ================= 1. 技能库 =================
const skOwner = await api(owner.token, 'GET', '/assistant/skill-library/')
const skOwnerRows = rowsOf(skOwner.body)
record('skills-owner-list-visible-scope',
  skOwner.status === 200 && skOwnerRows.some((s) => s.id === skillGlobal.id) &&
    skOwnerRows.some((s) => s.id === skillPlay1.id) && !skOwnerRows.some((s) => s.id === skillPlay2.id),
  `ids=${skOwnerRows.map((s) => s.id).join(',')}`)

const skStranger = await api(stranger.token, 'GET', '/assistant/skill-library/')
const skStrangerRows = rowsOf(skStranger.body)
record('skills-stranger-list-visible-scope',
  skStranger.status === 200 && skStrangerRows.some((s) => s.id === skillGlobal.id) &&
    skStrangerRows.some((s) => s.id === skillPlay2.id) && !skStrangerRows.some((s) => s.id === skillPlay1.id),
  `ids=${skStrangerRows.map((s) => s.id).join(',')}`)

const skAdmin = await api(admin.token, 'GET', '/assistant/skill-library/')
const skAdminIds = rowsOf(skAdmin.body).map((s) => s.id).sort((a, b) => a - b)
const seededSkillIds = st.skills.map((s) => s.id).sort((a, b) => a - b)
record('skills-admin-list-all',
  skAdmin.status === 200 && JSON.stringify(skAdminIds) === JSON.stringify(seededSkillIds),
  `ids=${skAdminIds.join(',')}`)

const globalRow = skOwnerRows.find((s) => s.id === skillGlobal.id)
record('skills-fields',
  globalRow?.confidence === 0.8333 && globalRow?.samples === 10 &&
    globalRow?.scope === 'GLOBAL' && globalRow?.play == null &&
    Array.isArray(globalRow?.trigger_conditions) && Array.isArray(globalRow?.execution_steps),
  JSON.stringify({ confidence: globalRow?.confidence, samples: globalRow?.samples, scope: globalRow?.scope }))

const viewerCreate = await api(viewer.token, 'POST', '/assistant/skill-library/', {
  name: 'viewer 越权技能', scope: 'PLAY', play: ids.play1, skill_type: 'OTHER',
  trigger_conditions: [], execution_steps: [],
})
record('skills-viewer-create-403', viewerCreate.status === 403, `status=${viewerCreate.status}`)

const editorCreate = await api(editor.token, 'POST', '/assistant/skill-library/', {
  name: 'editor 冒烟技能', scope: 'PLAY', play: ids.play1, skill_type: 'STYLE',
  description: '真实后端联调创建', trigger_conditions: ['开场'], execution_steps: ['读开场'],
})
const editorSkill = dataOf(editorCreate.body)
record('skills-editor-create',
  editorCreate.status === 201 && editorSkill?.play === ids.play1 && editorSkill?.scope === 'PLAY' &&
    editorSkill?.is_active === true,
  `status=${editorCreate.status} id=${editorSkill?.id}`)

const duplicate = await api(editor.token, 'POST', '/assistant/skill-library/', {
  name: 'editor 冒烟技能', scope: 'PLAY', play: ids.play1, skill_type: 'STYLE',
  trigger_conditions: [], execution_steps: [],
})
record('skills-duplicate-name-400', duplicate.status === 400, `status=${duplicate.status}`)

const ownerGlobal = await api(owner.token, 'POST', '/assistant/skill-library/', {
  name: 'owner 全局越权', scope: 'GLOBAL', skill_type: 'OTHER', trigger_conditions: [], execution_steps: [],
})
record('skills-owner-global-403', ownerGlobal.status === 403, `status=${ownerGlobal.status}`)

const adminGlobal = await api(admin.token, 'POST', '/assistant/skill-library/', {
  name: 'admin 冒烟全局技能', scope: 'GLOBAL', skill_type: 'STRUCTURE',
  trigger_conditions: ['结构'], execution_steps: ['读结构'],
})
record('skills-admin-global-create',
  adminGlobal.status === 201 && dataOf(adminGlobal.body)?.play == null && dataOf(adminGlobal.body)?.scope === 'GLOBAL',
  `status=${adminGlobal.status}`)

const viewerArchive = await api(viewer.token, 'POST', `/assistant/skill-library/${skillPlay1.id}/archive/`)
record('skills-viewer-archive-403', viewerArchive.status === 403, `status=${viewerArchive.status}`)

const archive = await api(owner.token, 'POST', `/assistant/skill-library/${skillPlay1.id}/archive/`)
const activeAfterArchive = await api(owner.token, 'GET', '/assistant/skill-library/?active=1')
record('skills-archive-and-restore',
  archive.status === 200 && dataOf(archive.body)?.is_active === false &&
    !rowsOf(activeAfterArchive.body).some((s) => s.id === skillPlay1.id),
  `archive=${archive.status}`)
const restore = await api(owner.token, 'PATCH', `/assistant/skill-library/${skillPlay1.id}/`, { is_active: true })
record('skills-restore', restore.status === 200 && dataOf(restore.body)?.is_active === true, `status=${restore.status}`)

const strangerRetrieve = await api(stranger.token, 'GET', `/assistant/skill-library/${skillPlay1.id}/`)
record('skills-stranger-retrieve-404', strangerRetrieve.status === 404, `status=${strangerRetrieve.status}`)

// ================= 2. 策略实验 =================
const expOwner = await api(owner.token, 'GET', '/assistant/experiments/')
const expOwnerRows = rowsOf(expOwner.body)
record('experiments-owner-list-own-only',
  expOwner.status === 200 && expOwnerRows.length === 1 && expOwnerRows[0].id === ids.exp_owner,
  `ids=${expOwnerRows.map((e) => e.id).join(',')}`)

const expAdmin = await api(admin.token, 'GET', '/assistant/experiments/')
const expAdminIds = rowsOf(expAdmin.body).map((e) => e.id).sort((a, b) => a - b)
const seededExpIds = [ids.exp_normal, ids.exp_cost, ids.exp_owner].sort((a, b) => a - b)
record('experiments-admin-list-all',
  expAdmin.status === 200 && JSON.stringify(expAdminIds) === JSON.stringify(seededExpIds),
  `ids=${expAdminIds.join(',')}`)

const createExp = await api(owner.token, 'POST', '/assistant/experiments/', {
  name: 'API 冒烟实验',
  description: '真实后端创建',
  variants: [
    { key: 'A', name: '先读', weight: 1 },
    { key: 'B', name: '先写', weight: 1 },
  ],
})
const ownExp = dataOf(createExp.body)
record('experiments-create',
  createExp.status === 201 && ownExp?.created_by === OWNER && ownExp?.status === 'RUNNING' &&
    Array.isArray(ownExp?.variants) && ownExp.variants.length === 2,
  `status=${createExp.status} id=${ownExp?.id}`)

const createSingle = await api(owner.token, 'POST', '/assistant/experiments/', {
  name: '单变体实验', variants: [{ key: 'A', name: '唯一' }],
})
record('experiments-create-single-variant-400', createSingle.status === 400, `status=${createSingle.status}`)

const otherExp = await api(owner.token, 'GET', `/assistant/experiments/${ids.exp_normal}/`)
record('experiments-other-user-404', otherExp.status === 404, `status=${otherExp.status}`)

const ownReport = await api(owner.token, 'GET', `/assistant/experiments/${ownExp?.id}/report/`)
const ownReportData = dataOf(ownReport.body)
const ownVariants = ownReportData?.variants ?? []
record('experiments-report-own',
  ownReport.status === 200 && ownReportData?.best_variant == null &&
    ownVariants.length === 2 && ownVariants.map((v) => v.key).sort().join(',') === 'A,B' &&
    ownVariants.every((v) => v.samples === 0 && v.success_rate === null && v.confidence === 0.5),
  JSON.stringify({ best: ownReportData?.best_variant, variants: ownVariants.length }))

const outcome = await api(owner.token, 'POST', `/assistant/experiments/${ownExp?.id}/outcome/`, {
  variant_key: 'A', success: true,
})
const outcomeData = dataOf(outcome.body)
record('experiments-outcome',
  outcome.status === 200 && outcomeData?.variants?.find((v) => v.key === 'A')?.success === 1,
  JSON.stringify(outcomeData?.variants?.map((v) => `${v.key}:${v.success}/${v.failure}`)))

const badOutcome = await api(owner.token, 'POST', `/assistant/experiments/${ownExp?.id}/outcome/`, {
  variant_key: 'Z', success: true,
})
record('experiments-outcome-unknown-400', badOutcome.status === 400, `status=${badOutcome.status}`)

const costReport = await api(admin.token, 'GET', `/assistant/experiments/${ids.exp_cost}/report/`)
const costData = dataOf(costReport.body)
const costA = costData?.variants?.find((v) => v.key === 'A')
const costB = costData?.variants?.find((v) => v.key === 'B')
record('experiments-cost-report',
  costReport.status === 200 && costData?.cost_samples_sufficient === true &&
    costData?.cost_conclusion?.cheaper_variant === 'B' &&
    Math.abs((costData?.cost_conclusion?.avg_diff ?? 0) - 0.05) < 1e-6 &&
    costA?.cost_samples === 2 && Math.abs((costA?.cost_avg ?? 0) - 0.2) < 1e-6 &&
    costB?.cost_samples === 1 && Math.abs((costB?.cost_avg ?? 0) - 0.15) < 1e-6,
  JSON.stringify(costData?.cost_conclusion))

const normalReport = await api(admin.token, 'GET', `/assistant/experiments/${ids.exp_normal}/report/`)
record('experiments-normal-report-best',
  normalReport.status === 200 && dataOf(normalReport.body)?.best_variant === 'A',
  `best=${dataOf(normalReport.body)?.best_variant}`)

// ================= 3. 评估 =================
const evalOwner = await api(owner.token, 'GET', `/assistant/evaluation/?play=${ids.play1}&period=7d`)
const evalData = dataOf(evalOwner.body)
const m = evalData?.metrics ?? {}
record('evaluation-owner-play1',
  evalOwner.status === 200 && evalData?.period_days === 7 &&
    m.task_completion?.count === 3 && m.task_completion?.avg === 0.9 &&
    m.latency?.count === 2 && m.latency?.avg === 10 &&
    m.cost?.count === 2 && m.cost?.avg === 0.06 &&
    m.tool_success_rate?.count === 1 && m.tool_success_rate?.avg === 1,
  JSON.stringify(m))

const tcTrend = evalData?.trend?.task_completion ?? []
record('evaluation-trend',
  tcTrend.length === 3 &&
    tcTrend.every((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.day) && typeof p.avg === 'number' && p.n === 1) &&
    JSON.stringify(tcTrend.map((p) => p.avg)) === JSON.stringify([1, 0.8, 0.9]) &&
    tcTrend[0].day < tcTrend[1].day && tcTrend[1].day < tcTrend[2].day,
  `points=${tcTrend.map((p) => `${p.day}:${p.avg}`).join(' ')}`)

for (const [name, auth] of [['editor', editor], ['viewer', viewer]]) {
  const res = await api(auth.token, 'GET', `/assistant/evaluation/?play=${ids.play1}&period=7d`)
  record(`evaluation-${name}-read-200`, res.status === 200, `status=${res.status}`)
}

const evalStranger = await api(stranger.token, 'GET', `/assistant/evaluation/?play=${ids.play1}`)
record('evaluation-stranger-404', evalStranger.status === 404, `status=${evalStranger.status}`)

const evalAdmin = await api(admin.token, 'GET', `/assistant/evaluation/?play=${ids.play1}`)
record('evaluation-admin-non-member-404', evalAdmin.status === 404, `status=${evalAdmin.status}`)

const evalAdminAll = await api(admin.token, 'GET', '/assistant/evaluation/')
const evalAdminAllData = dataOf(evalAdminAll.body)
record('evaluation-admin-all-empty',
  evalAdminAll.status === 200 &&
    Object.prototype.hasOwnProperty.call(evalAdminAllData ?? {}, 'metrics') &&
    Object.keys(evalAdminAllData.metrics).length === 0 &&
    Object.prototype.hasOwnProperty.call(evalAdminAllData ?? {}, 'trend') &&
    Object.keys(evalAdminAllData.trend).length === 0,
  JSON.stringify({ metrics: evalAdminAllData?.metrics, trend: evalAdminAllData?.trend }))

const eval30 = await api(owner.token, 'GET', `/assistant/evaluation/?play=${ids.play1}&period=30d`)
record('evaluation-period-30d', eval30.status === 200 && dataOf(eval30.body)?.period_days === 30,
  `days=${dataOf(eval30.body)?.period_days}`)

// ================= 4. 剧本版本 =================
const verOwner = await api(owner.token, 'GET', `/scripts/${ids.play1}/versions/?episode=1`)
const verData = dataOf(verOwner.body)
const seededVersionIds = st.versions.map((v) => v.id).sort((a, b) => a - b)
const verOwnerIds = (verData?.versions ?? []).map((v) => v.id).sort((a, b) => a - b)
const verOwnerBranches = (verData?.branches ?? []).map((b) => b.branch_name).sort()
record('versions-list-owner',
  verOwner.status === 200 &&
    JSON.stringify(verOwnerIds) === JSON.stringify(seededVersionIds) &&
    verOwnerBranches.join(',') === 'alt,conflict-base,conflict-ours,conflict-theirs,main',
  `versions=${verOwnerIds.length} branches=${verOwnerBranches.join(',')}`)

const verViewer = await api(viewer.token, 'GET', `/scripts/${ids.play1}/versions/?episode=1`)
const verViewerData = dataOf(verViewer.body)
record('versions-list-viewer-200',
  verViewer.status === 200 &&
    JSON.stringify((verViewerData?.versions ?? []).map((v) => v.id).sort((a, b) => a - b)) ===
      JSON.stringify(seededVersionIds) &&
    (verViewerData?.branches ?? []).map((b) => b.branch_name).sort().join(',') ===
      'alt,conflict-base,conflict-ours,conflict-theirs,main',
  `versions=${verViewerData?.versions?.length}`)

const verStranger = await api(stranger.token, 'GET', `/scripts/${ids.play1}/versions/`)
record('versions-list-stranger-404', verStranger.status === 404, `status=${verStranger.status}`)

const snapshot = await api(owner.token, 'POST', `/scripts/${ids.play1}/versions/`, {
  episode: 1, branch_name: 'main', summary: 'API 冒烟快照',
})
const snapData = dataOf(snapshot.body)
record('versions-create-snapshot-owner',
  snapshot.status === 201 && snapData?.version === 2 && snapData?.branch_name === 'main' &&
    snapData?.content?.text?.includes('资产最新文本标记') &&
    snapData?.content?.scenes?.['1']?.description === '当前场景描述',
  `status=${snapshot.status} v=${snapData?.version}`)

const snapViewer = await api(viewer.token, 'POST', `/scripts/${ids.play1}/versions/`, {
  episode: 1, branch_name: 'main', summary: 'viewer 越权',
})
record('versions-create-viewer-403', snapViewer.status === 403, `status=${snapViewer.status}`)

const snapStranger = await api(stranger.token, 'POST', `/scripts/${ids.play1}/versions/`, {
  episode: 1, branch_name: 'main', summary: 'stranger 越权',
})
record('versions-create-stranger-404', snapStranger.status === 404, `status=${snapStranger.status}`)

const branch = await api(owner.token, 'POST', `/scripts/${ids.play1}/versions/${ids.main_v1}/branch/`, {
  branch_name: 'smoke-api-branch', summary: 'API 冒烟分支',
})
record('versions-branch-owner',
  branch.status === 201 && dataOf(branch.body)?.branch_name === 'smoke-api-branch' &&
    dataOf(branch.body)?.version === 1,
  `status=${branch.status}`)

const branchEditor = await api(editor.token, 'POST', `/scripts/${ids.play1}/versions/${ids.main_v1}/branch/`, {
  branch_name: 'smoke-editor-branch',
})
const branchEditorData = dataOf(branchEditor.body)
record('versions-branch-editor',
  branchEditor.status === 201 && branchEditorData?.branch_name === 'smoke-editor-branch' &&
    branchEditorData?.version === 1,
  `status=${branchEditor.status} branch=${branchEditorData?.branch_name}`)

const branchViewer = await api(viewer.token, 'POST', `/scripts/${ids.play1}/versions/${ids.main_v1}/branch/`, {
  branch_name: 'smoke-viewer-branch',
})
record('versions-branch-viewer-403', branchViewer.status === 403, `status=${branchViewer.status}`)

const diff = await api(owner.token, 'GET', `/scripts/${ids.play1}/versions/${ids.alt_v1}/diff/?against=${ids.main_v1}`)
const diffData = dataOf(diff.body)
record('versions-diff',
  diff.status === 200 && diffData?.from?.id === ids.main_v1 && diffData?.to?.id === ids.alt_v1 &&
    diffData?.text_changes?.some((c) => c.kind === 'add' && c.line.includes('顾承泽：我签。')) &&
    diffData?.scene_changes?.['1']?.description?.from === '旧场景描述' &&
    diffData?.scene_changes?.['1']?.description?.to === '新场景描述',
  `text=${diffData?.text_changes?.length} scenes=${Object.keys(diffData?.scene_changes ?? {}).join(',')}`)

const diffViewer = await api(viewer.token, 'GET', `/scripts/${ids.play1}/versions/${ids.alt_v1}/diff/?against=${ids.main_v1}`)
record('versions-diff-viewer-200', diffViewer.status === 200, `status=${diffViewer.status}`)

const diffStranger = await api(stranger.token, 'GET', `/scripts/${ids.play1}/versions/${ids.alt_v1}/diff/?against=${ids.main_v1}`)
record('versions-diff-stranger-404', diffStranger.status === 404, `status=${diffStranger.status}`)

const mergeConflict = await api(owner.token, 'POST', `/scripts/${ids.play1}/versions/merge/`, {
  base: ids.conflict_base, ours: ids.conflict_ours, theirs: ids.conflict_theirs,
  branch_name: 'merge-smoke',
})
record('versions-merge-conflict-409',
  mergeConflict.status === 409 && /冲突/.test(JSON.stringify(mergeConflict.body)),
  `status=${mergeConflict.status}`)

const merge = await api(owner.token, 'POST', `/scripts/${ids.play1}/versions/merge/`, {
  base: ids.conflict_base, ours: ids.conflict_ours, theirs: ids.conflict_theirs,
  branch_name: 'merge-smoke', resolutions: { text: '合并后的文本' },
})
record('versions-merge-resolved-201',
  merge.status === 201 && dataOf(merge.body)?.content?.text === '合并后的文本' &&
    dataOf(merge.body)?.parent === ids.conflict_ours && dataOf(merge.body)?.branch_name === 'merge-smoke',
  `status=${merge.status} text=${dataOf(merge.body)?.content?.text}`)

const mergeViewer = await api(viewer.token, 'POST', `/scripts/${ids.play1}/versions/merge/`, {
  base: ids.conflict_base, ours: ids.conflict_ours, theirs: ids.conflict_theirs,
  branch_name: 'merge-viewer', resolutions: { text: 'x' },
})
record('versions-merge-viewer-403', mergeViewer.status === 403, `status=${mergeViewer.status}`)

// ================= 5. UI 消费真实数据（owner） =================
const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(ctx, owner)
  const page = await ctx.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.stack || e.message || String(e)))

  await page.goto(`${FRONTEND}/settings?tab=assistant&sub=skills`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '技能库' }).waitFor({ timeout: 20_000 })
  await page.getByText('先立反转再补情绪', { exact: true }).waitFor({ timeout: 15_000 })
  const skillsText = await page.locator('body').innerText()
  record('ui-skills-real-backend',
    skillsText.includes('霸总开场三秒抓人') && skillsText.includes('83.3%') &&
      !skillsText.includes('隐藏短剧技能'),
    '全局 + 本剧技能可见，非成员剧技能不可见')

  await page.goto(`${FRONTEND}/settings?tab=assistant&sub=experiments`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '策略实验' }).waitFor({ timeout: 20_000 })
  await page.getByText('owner 私有实验', { exact: true }).waitFor({ timeout: 15_000 })
  const expText = await page.locator('body').innerText()
  record('ui-experiments-own-only', !expText.includes('提案生成策略 A/B'),
    '普通用户只看到自己创建的实验')

  await page.goto(`${FRONTEND}/settings?tab=assistant&sub=evaluation`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: '评估指标' }).waitFor({ timeout: 20_000 })
  await page.getByText('任务完成率', { exact: true }).first().waitFor({ timeout: 15_000 })
  await page.getByText('90.00%', { exact: true }).first().waitFor({ timeout: 10_000 })
  record('ui-evaluation-real-backend', true, '均值与趋势来自真实 EvaluationMetric')

  await page.goto(`${FRONTEND}/plays/${ids.play1}/episodes/${ids.episode1}`, { waitUntil: 'domcontentloaded' })
  const versionBtn = page.getByRole('button', { name: /版\s*本/ })
  await versionBtn.waitFor({ timeout: 20_000 })
  await versionBtn.click()
  const dr = page.locator('.ant-drawer:visible')
  await dr.getByText('main（', { exact: false }).waitFor({ timeout: 15_000 })
  const drawerText = await dr.innerText()
  record('ui-versions-real-backend',
    drawerText.includes('alt（') && drawerText.includes('smoke-api-branch'),
    '分支分组与 API 新建分支来自真实后端')

  record('no-page-errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
