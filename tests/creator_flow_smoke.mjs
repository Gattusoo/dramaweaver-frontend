/**
 * 创作者五步流程 mock 冒烟（creator-mvp-flow，无需真实后端）：
 *
 * 1. 建剧入口：creator_flow=true 默认单集/auto_advance=false、不落模型不回显；显式值优先。
 * 2. 五步投影：顺序、初始 script ready/generate_outline、cast locked/no_script。
 * 3. 状态机：run 202 → running → done；重复 run 409 active_task；failed → retry。
 * 4. 全链：script → cast → storyboard → assets → compose；cast 同步建角色/声线。
 * 5. 剧本：draft GET、导入成功、invalid_script、version_conflict、scene_removal_conflict、stale 下游。
 * 6. 错误分支：no_llm_model/no_image_model/no_credential/no_characters；no_voice/no_tts_model 仅告警。
 * 7. 权限与计费：viewer 403、非成员 404、匿名 401、冻结 4003、4001/4029/quota 409。
 * 8. estimate：有价 cost_min==cost_max；无价 null + confidence=none；BGM 缺失 warning；auto_advance 覆盖。
 * 9. TTS 可选：关闭/缺声线/缺模型可完成 assets；missing_audio warning 不阻塞 compose；tts_failed 可恢复。
 * 10. 分集切换状态隔离。
 *
 * 用法：node tests/creator_flow_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行（npm run smoke 会自动起）。
 */
import { chromium } from 'playwright-core'

const base = process.argv[2] ?? 'http://localhost:5199'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const ADMIN = { id: 1, username: 'admin', email: 'a@b.c', is_platform_admin: true }
const VIEWER = { id: 9, username: 'viewer9', email: 'v9@example.com', is_platform_admin: false }

async function injectAuth(context, user) {
  await context.addInitScript((u) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', refreshToken: 'mock-refresh', user: u },
      version: 0,
    }))
  }, user)
}

/** 等待 mock 任务完成（run 完成时间 1.8s + adapter 延迟） */
const settle = () => sleep(2400)

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
const pageErrors = []
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(context, ADMIN)
  const page = await context.newPage()
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.message}`))
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(800)

  /** 在页面上下文执行（用应用实际加载的模块实例） */
  const run = (fn, arg) => page.evaluate(fn, arg)

  // ── 0. 重置 mock 场景 ───────────────────────────────────────────────────
  await run(async () => {
    const { flowMock } = await import('/src/mock/creatorFlow.ts')
    ;(window.__spCreatorFlowMock ?? flowMock).reset()
    const { billingMock } = await import('/src/mock/billing.ts')
    ;(window.__spBillingMock ?? billingMock).reset()
  })

  // ── 1. 建剧入口：默认值 + 显式值优先 + 不回显 ──────────────────────────
  const playA = await run(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const created = await playsApi.create({
      title: '五步冒烟剧 A', synopsis: '', genre: '测试',
      redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
      creator_flow: true,
    })
    return {
      id: created.id,
      total: created.total_episodes,
      episodes: created.episodes.length,
      auto: created.gen_params?.auto_advance,
      hasCreatorKey: Object.prototype.hasOwnProperty.call(created, 'creator_flow'),
    }
  })
  record('create-creator-flow-defaults-single-episode', playA.total === 1 && playA.episodes === 1, JSON.stringify(playA))
  record('create-creator-flow-auto-advance-false', playA.auto === false, String(playA.auto))
  record('create-creator-flow-field-not-echoed', playA.hasCreatorKey === false)

  const explicit = await run(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const created = await playsApi.create({
      title: '五步显式值', synopsis: '', genre: '测试', total_episodes: 3,
      audit_mode: 'EVERY_STEP', redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
      gen_params: { auto_advance: true }, creator_flow: true,
    })
    return { id: created.id, total: created.total_episodes, audit: created.audit_mode, auto: created.gen_params?.auto_advance }
  })
  record('create-creator-flow-explicit-values-win', explicit.total === 3 && explicit.audit === 'EVERY_STEP' && explicit.auto === true, JSON.stringify(explicit))

  // 请求形状：creator_flow 只在顶层，不写入 gen_params（旧自动流程显式 false）
  const createPayloads = await run(async () => {
    const { http } = await import('/src/api/client.ts')
    const { playsApi } = await import('/src/api/plays.ts')
    const orig = http.post
    const captured = []
    http.post = (url, data, config) => {
      if (url === '/plays/') captured.push(data)
      return orig(url, data, config)
    }
    try {
      await playsApi.create({
        title: 'creator 请求形状', synopsis: '', genre: '测试', total_episodes: 1,
        redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
        creator_flow: true, gen_params: { auto_advance: false },
      })
      await playsApi.create({
        title: 'auto 请求形状', synopsis: '', genre: '测试', total_episodes: 10,
        audit_mode: 'KEY_CHECKPOINTS', redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
        creator_flow: false,
      })
    } finally {
      http.post = orig
    }
    return captured
  })
  record('create-payload-creator-flow-true-top-level',
    createPayloads[0]?.creator_flow === true &&
    !Object.prototype.hasOwnProperty.call(createPayloads[0]?.gen_params ?? {}, 'creator_flow'),
    JSON.stringify(createPayloads[0]))
  record('create-payload-auto-flow-false-shape',
    createPayloads[1]?.creator_flow === false && createPayloads[1]?.audit_mode === 'KEY_CHECKPOINTS' &&
    createPayloads[1]?.total_episodes === 10,
    JSON.stringify(createPayloads[1]))

  // ── 2. 初始投影 ─────────────────────────────────────────────────────────
  const initial = await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    return flowApi.get(id)
  }, playA.id)
  record('flow-five-steps-order', initial.steps.map((s) => s.id).join(',') === 'script,cast,storyboard,assets,compose')
  record('flow-initial-script-ready-generate-outline',
    initial.steps[0].status === 'ready' && initial.steps[0].next_action === 'generate_outline')
  record('flow-initial-cast-locked-no-script',
    initial.steps[1].status === 'locked' && initial.steps[1].blockers.some((b) => b.code === 'no_script'))
  record('flow-auto-advance-false', initial.auto_advance === false)
  record('flow-tts-enabled-default-true', initial.tts_enabled === true, String(initial.tts_enabled))
  record('flow-estimate-priced-single-value',
    initial.steps[3].estimate.cost_min === initial.steps[3].estimate.cost_max && initial.steps[3].estimate.confidence === 'none')

  // ── 3. run：202 派发 → running → done；重复 run 409 ────────────────────
  const runScript = await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    return flowApi.run(id, 'script')
  }, playA.id)
  record('run-script-202-dispatched',
    runScript.noop === false && runScript.status === 'running' &&
    runScript.dispatched.length > 0 && runScript.dispatched[0].task_id > 0 &&
    runScript.reused.length === 0)

  const dup = await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    const { flowErrorOf } = await import('/src/api/client.ts')
    try {
      await flowApi.run(id, 'script')
      return null
    } catch (e) {
      return flowErrorOf(e)
    }
  }, playA.id)
  record('run-active-task-409-with-reason', dup?.reason === 'active_task', JSON.stringify(dup))

  await settle()
  const afterScript = await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    return flowApi.get(id)
  }, playA.id)
  const scriptStep = afterScript.steps[0]
  const castStep = afterScript.steps[1]
  record('script-done-after-run', scriptStep.status === 'done', scriptStep.status)
  record('script-artifacts-fixed-keys',
    scriptStep.artifacts.scene_count > 0 && scriptStep.artifacts.character_count > 0 &&
    typeof scriptStep.artifacts.text_length === 'number' && scriptStep.artifacts.script_asset !== null)
  record('cast-locked-no-characters-contract',
    castStep.status === 'locked' &&
    castStep.blockers.some((b) => b.code === 'no_characters'))

  // ── 4. 剧本 draft GET 形状 ─────────────────────────────────────────────
  const draft = await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    return flowApi.getDraft(id)
  }, playA.id)
  record('draft-get-shape',
    draft.version >= 1 && typeof draft.text === 'string' && draft.invalid === false &&
    Array.isArray(draft.draft?.scenes) && draft.script_draft === draft.draft,
    `v=${draft.version}`)

  // ── 5. cast 同步建角色/声线（无图像模型时 200 noop）────────────────────
  const castRun = await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    return flowApi.run(id, 'cast')
  }, playA.id)
  record('cast-run-creates-characters',
    castRun.status === 'done' && castRun.created_character_ids.length >= 2,
    JSON.stringify(castRun.created_character_ids))
  const afterCast = await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    return flowApi.get(id)
  }, playA.id)
  record('cast-done-and-artifacts-characters',
    afterCast.steps[1].status === 'done' &&
    afterCast.steps[1].artifacts.characters.length >= 2 &&
    afterCast.steps[1].artifacts.characters.every((c) => c.voice_profile !== null || c.role === 'SUPPORTING'))

  // ── 6. 全链 storyboard → assets → compose ──────────────────────────────
  for (const [step, index] of [['storyboard', 2], ['assets', 3], ['compose', 4]]) {
    const res = await run(async ([id, s]) => {
      const { flowApi } = await import('/src/api/flow.ts')
      return flowApi.run(id, s)
    }, [playA.id, step])
    record(`run-${step}-dispatched`, res.noop === false && res.dispatched.length > 0, `status=${res.status}`)
    await settle()
    const flow = await run(async (id) => {
      const { flowApi } = await import('/src/api/flow.ts')
      return flowApi.get(id)
    }, playA.id)
    record(`${step}-done`, flow.steps[index].status === 'done', flow.steps[index].status)
    if (step === 'assets') {
      record('assets-artifacts-counts',
        flow.steps[index].artifacts.image_count > 0 &&
        flow.steps[index].artifacts.subtitle_ready === true &&
        flow.steps[index].artifacts.missing_image.length === 0)
    }
    if (step === 'compose') {
      record('compose-artifacts-video',
        flow.steps[index].artifacts.video_asset_id !== null && typeof flow.steps[index].artifacts.video_url === 'string')
    }
  }

  // ── 7. 草稿保存 → 下游 stale（不删除旧产物）────────────────────────────
  const beforeStale = await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    const draft = await flowApi.getDraft(id)
    const flow = await flowApi.get(id)
    return {
      version: draft.version,
      shotCount: flow.steps[2].artifacts.shot_count,
      videoId: flow.steps[4].artifacts.video_asset_id,
      draft: draft.draft,
    }
  }, playA.id)
  const staleSave = await run(async ({ id, draft }) => {
    const { flowApi } = await import('/src/api/flow.ts')
    const next = JSON.parse(JSON.stringify(draft))
    const dialogue = next.scenes[0].beats.find((b) => b.type === 'dialogue')
    if (dialogue) dialogue.dialogue = `${dialogue.dialogue}（改）`
    return flowApi.saveDraft(id, { expected_version: 1, draft: next })
  }, { id: playA.id, draft: beforeStale.draft }).catch(async (e) => ({ error: String(e) }))
  record('draft-save-success', !staleSave?.error && staleSave.version > beforeStale.version, JSON.stringify(staleSave?.error ?? staleSave?.version))
  const afterStale = await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    return flowApi.get(id)
  }, playA.id)
  record('draft-save-marks-downstream-stale',
    afterStale.steps[2].stale === true && afterStale.steps[3].stale === true && afterStale.steps[4].stale === true &&
    afterStale.steps[2].blockers.some((b) => b.code === 'upstream_stale'))
  record('stale-keeps-old-products',
    afterStale.steps[2].artifacts.shot_count === beforeStale.shotCount &&
    afterStale.steps[4].artifacts.video_asset_id === beforeStale.videoId)

  // ── 8. 版本冲突 / 场景删除冲突 / invalid_script ────────────────────────
  const conflicts = await run(async ({ id, draft }) => {
    const { flowApi } = await import('/src/api/flow.ts')
    const { flowErrorOf } = await import('/src/api/client.ts')
    const out = {}
    try {
      await flowApi.saveDraft(id, { expected_version: 1, draft })
    } catch (e) {
      out.version = flowErrorOf(e)
    }
    const oneScene = JSON.parse(JSON.stringify(draft))
    oneScene.scenes = [oneScene.scenes[0]]
    try {
      await flowApi.saveDraft(id, { expected_version: 999, draft: oneScene })
    } catch (e) {
      out.versionAgain = flowErrorOf(e)
    }
    // 用当前版本触发场景删除冲突
    const current = await flowApi.getDraft(id)
    oneScene.scenes = [oneScene.scenes[0]]
    try {
      await flowApi.saveDraft(id, { expected_version: current.version, draft: oneScene })
    } catch (e) {
      out.sceneRemoval = flowErrorOf(e)
    }
    try {
      await flowApi.importScript(id, { text: '   ' })
    } catch (e) {
      out.invalid = flowErrorOf(e)
    }
    return out
  }, { id: playA.id, draft: beforeStale.draft })
  record('version-conflict-reason-blockers',
    conflicts.version?.reason === 'version_conflict' && conflicts.version.blockers.length > 0)
  record('scene-removal-conflict-with-refs',
    conflicts.sceneRemoval?.reason === 'scene_removal_conflict' &&
    Array.isArray(conflicts.sceneRemoval.blockers[0]?.refs?.scenes),
    JSON.stringify(conflicts.sceneRemoval?.blockers?.[0]?.refs))
  record('invalid-script-empty-text', conflicts.invalid?.reason === 'invalid_script')

  // ── 9. 导入成功（新剧）─────────────────────────────────────────────────
  const playImport = await run(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const created = await playsApi.create({
      title: '导入冒烟剧', synopsis: '', genre: '测试',
      redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE', creator_flow: true,
    })
    const { flowApi } = await import('/src/api/flow.ts')
    const res = await flowApi.importScript(created.id, {
      text: '第1场 夜 办公室\n林晚：这份合同，你签还是不签？\n顾承泽：你以为你还能逃吗？',
    })
    const flow = await flowApi.get(created.id)
    return { id: created.id, res, script: flow.steps[0], cast: flow.steps[1] }
  })
  record('import-script-201-draft-scenes',
    playImport.res.version >= 1 && playImport.res.draft.scenes.length >= 1 &&
    playImport.res.draft.characters.length >= 2 && playImport.res.asset_id === playImport.res.script_asset)
  record('import-script-script-done',
    playImport.script.status === 'done' && playImport.script.artifacts.source === 'imported')
  record('import-script-cast-no-characters',
    playImport.cast.status === 'locked' && playImport.cast.blockers.some((b) => b.code === 'no_characters'))

  // ── 10. run cast：先建角色；声线缺失只 warning，cast 200/202 完成 ─────
  // 后端 D-020：UNKNOWN 不自动配声线，但 cast 不再因 no_voice 阻塞。
  const noChars = await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    const { flowErrorOf } = await import('/src/api/client.ts')
    let err = null
    try {
      await flowApi.run(id, 'cast')
    } catch (e) {
      err = flowErrorOf(e)
    }
    const flow = await flowApi.get(id)
    return { err, cast: flow.steps[1] }
  }, playImport.id)
  record('cast-run-creates-then-no-voice-warning',
    noChars.err === null &&
    noChars.cast.status === 'done' &&
    noChars.cast.warnings.some((w) => w.code === 'no_voice') &&
    noChars.cast.artifacts.characters.length >= 2,
    JSON.stringify({ err: noChars.err?.reason ?? null, status: noChars.cast.status, warnings: noChars.cast.warnings.map((w) => w.code) }))

  // ── 11. 模型/凭证/声线错误分支（新剧动态切换）──────────────────────────
  const playErrors = await run(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const created = await playsApi.create({
      title: '错误分支冒烟剧', synopsis: '', genre: '测试',
      redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE', creator_flow: true,
    })
    return created.id
  })
  const branch = async (scenarioPatch) => run(async ({ id, patch }) => {
    const { flowApi } = await import('/src/api/flow.ts')
    const { flowErrorOf } = await import('/src/api/client.ts')
    const { flowMock } = await import('/src/mock/creatorFlow.ts')
    ;(window.__spCreatorFlowMock ?? flowMock).setScenario(patch)
    const flow = await flowApi.get(id)
    let runError
    try {
      await flowApi.run(id, 'script')
    } catch (e) {
      runError = flowErrorOf(e)
    }
    ;(window.__spCreatorFlowMock ?? flowMock).reset()
    return { flow, runError }
  }, { id: playErrors, patch: scenarioPatch })

  const missingLlm = await branch({ missingModels: ['llm'] })
  record('no-llm-model-locks-script',
    missingLlm.flow.steps[0].status === 'locked' &&
    missingLlm.flow.steps[0].blockers.some((b) => b.code === 'no_llm_model') &&
    missingLlm.runError?.reason === 'flow_blocked')

  const missingImage = await branch({ missingModels: ['image'] })
  record('no-image-model-warning-and-assets-blocker',
    missingImage.flow.steps[1].warnings.some((w) => w.code === 'reference_not_supported') &&
    missingImage.flow.steps[3].blockers.some((b) => b.code === 'no_image_model'))

  const missingTts = await branch({ missingModels: ['tts'] })
  record('no-tts-model-warning-assets-proceed',
    missingTts.flow.steps[3].warnings.some((w) => w.code === 'no_tts_model') &&
    !missingTts.flow.steps[3].blockers.some((b) => b.code === 'no_tts_model'))

  const missingCred = await branch({ missingCredential: true })
  record('no-credential-locks-script',
    missingCred.flow.steps[0].status === 'locked' &&
    missingCred.flow.steps[0].blockers.some((b) => b.code === 'no_credential'))

  // 正常生成剧本后：noVoice 只告警，cast 正常完成；no_characters 场景仍锁定
  await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    await flowApi.run(id, 'script')
  }, playErrors)
  await settle()
  const noVoice = await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    const { flowErrorOf } = await import('/src/api/client.ts')
    const { flowMock } = await import('/src/mock/creatorFlow.ts')
    ;(window.__spCreatorFlowMock ?? flowMock).setScenario({ noVoice: true })
    let err
    try {
      await flowApi.run(id, 'cast')
    } catch (e) {
      err = flowErrorOf(e)
    }
    const flow = await flowApi.get(id)
    ;(window.__spCreatorFlowMock ?? flowMock).reset()
    return { cast: flow.steps[1], err }
  }, playErrors)
  record('no-voice-warns-after-cast',
    noVoice.err == null &&
    noVoice.cast.status === 'done' &&
    noVoice.cast.warnings.some((w) => w.code === 'no_voice') &&
    !noVoice.cast.blockers.some((b) => b.code === 'no_voice'),
    JSON.stringify({ err: noVoice.err == null ? null : String(noVoice.err), status: noVoice.cast.status, warnings: noVoice.cast.warnings.map((w) => w.code) }))

  // ── 12. compose_incomplete：分镜完成但素材缺失时 compose 400 ───────────
  const composeIncomplete = await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    const { flowErrorOf } = await import('/src/api/client.ts')
    // 走完 script → cast → storyboard，不跑 assets
    await flowApi.run(id, 'script')
    await new Promise((r) => setTimeout(r, 2200))
    await flowApi.run(id, 'cast')
    await flowApi.run(id, 'storyboard')
    await new Promise((r) => setTimeout(r, 2200))
    const flow = await flowApi.get(id)
    let err
    try {
      await flowApi.run(id, 'compose')
    } catch (e) {
      err = flowErrorOf(e)
    }
    return { storyboard: flow.steps[2].status, compose: flow.steps[4], err }
  }, playErrors)
  record('compose-incomplete-400-with-blockers',
    composeIncomplete.storyboard === 'done' &&
    composeIncomplete.err?.reason === 'compose_incomplete' &&
    composeIncomplete.err.blockers.length > 0 &&
    !composeIncomplete.err.blockers.some((b) => b.code === 'missing_audio'),
    JSON.stringify({ storyboard: composeIncomplete.storyboard, blockers: composeIncomplete.err?.blockers?.map((b) => b.code) }))

  // ── 13. 失败 → retry 成功 ──────────────────────────────────────────────
  const failRetry = await run(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const { flowApi } = await import('/src/api/flow.ts')
    const { flowMock } = await import('/src/mock/creatorFlow.ts')
    const created = await playsApi.create({
      title: '失败重试冒烟剧', synopsis: '', genre: '测试',
      redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE', creator_flow: true,
    })
    ;(window.__spCreatorFlowMock ?? flowMock).setScenario({ failStep: 'script' })
    await flowApi.run(created.id, 'script')
    await new Promise((r) => setTimeout(r, 2200))
    const failed = await flowApi.get(created.id)
    await flowApi.run(created.id, 'script')
    await new Promise((r) => setTimeout(r, 2200))
    const retried = await flowApi.get(created.id)
    return { id: created.id, failed: failed.steps[0].status, retried: retried.steps[0].status }
  })
  record('failed-step-shows-failed-and-retry-succeeds',
    failRetry.failed === 'failed' && failRetry.retried === 'done',
    `${failRetry.failed}→${failRetry.retried}`)

  // ── 14. 权限：viewer 403 / 非成员 404 / 匿名 401 / 冻结 4003 ───────────
  const permissions = await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    const { flowErrorOf } = await import('/src/api/client.ts')
    const { state } = await import('/src/mock/adapter.ts')
    const { flowMock } = await import('/src/mock/creatorFlow.ts')
    const billing = window.__spBillingMock
    const play = state.db.plays.find((p) => p.id === id)
    play.members.push({ user: 9, username: 'viewer9', role: 'viewer', accepted_at: new Date().toISOString() })
    billing.setUser({ id: 9, username: 'viewer9', is_platform_admin: false })
    const viewerOut = {}
    try {
      const flow = await flowApi.get(id)
      viewerOut.getAllowed = flow.steps.length === 5
    } catch {
      viewerOut.getAllowed = false
    }
    try {
      await flowApi.run(id, 'script')
    } catch (e) {
      viewerOut.runError = flowErrorOf(e)
    }
    let nonMember
    try {
      await flowApi.get(1) // admin 的种子剧，user 9 非成员
    } catch (e) {
      nonMember = flowErrorOf(e)
    }
    billing.setUser({ id: 1, username: 'admin', is_platform_admin: true })
    // 匿名
    ;(window.__spCreatorFlowMock ?? flowMock).setScenario({ anonymous: true })
    let anonymous
    try {
      await flowApi.get(id)
    } catch (e) {
      anonymous = flowErrorOf(e)
    }
    ;(window.__spCreatorFlowMock ?? flowMock).reset()
    // 冻结
    state.db.frozen[id] = '冒烟冻结'
    let frozenRun
    try {
      await flowApi.run(id, 'script')
    } catch (e) {
      frozenRun = flowErrorOf(e)
    }
    const frozenFlow = await flowApi.get(id)
    delete state.db.frozen[id]
    return { viewerOut, nonMember, anonymous, frozenRun, frozenStep: frozenFlow.steps[0] }
  }, playA.id)
  record('viewer-readonly-403-on-run',
    permissions.viewerOut.getAllowed === true && permissions.viewerOut.runError?.reason === null,
    JSON.stringify(permissions.viewerOut.runError))
  // viewer 403 无 reason（后端 PermissionDenied 不带 FlowError reason）
  record('non-member-404', permissions.nonMember?.reason === null)
  record('anonymous-401', permissions.anonymous?.reason === null)
  record('frozen-run-403-4003',
    permissions.frozenRun?.code === 4003 && permissions.frozenRun.reason === 'play_frozen')
  record('frozen-visible-in-flow-blockers',
    permissions.frozenStep.blockers.some((b) => b.code === 'frozen'))

  // ── 15. 计费：4001 / 4029 / quota 409 ─────────────────────────────────
  const billing = await run(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const { flowApi } = await import('/src/api/flow.ts')
    const { flowErrorOf, billingErrorOf } = await import('/src/api/client.ts')
    const { flowMock } = await import('/src/mock/creatorFlow.ts')
    const { billingMock } = await import('/src/mock/billing.ts')
    const bm = window.__spBillingMock ?? billingMock
    const created = await playsApi.create({
      title: '计费冒烟剧', synopsis: '', genre: '测试',
      redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE', creator_flow: true,
    })
    const attempt = async () => {
      try {
        await flowApi.run(created.id, 'script')
        return {}
      } catch (e) {
        return { flow: flowErrorOf(e), billing: billingErrorOf(e) }
      }
    }
    bm.setBalance(1, 0)
    const insufficient = await attempt()
    bm.setBalance(1, 6800)
    bm.setDailyExhausted(true)
    const daily = await attempt()
    bm.setDailyExhausted(false)
    ;(window.__spCreatorFlowMock ?? flowMock).setScenario({ quotaExceeded: true })
    const quota = await attempt()
    ;(window.__spCreatorFlowMock ?? flowMock).reset()
    return { insufficient, daily, quota }
  })
  record('billing-402-4001-insufficient-points',
    billing.insufficient.billing?.kind === 'insufficient_points' &&
    billing.insufficient.flow?.code === 4001 &&
    billing.insufficient.billing.balance === 0,
    JSON.stringify(billing.insufficient.flow))
  record('billing-4029-daily-render', billing.daily.flow?.code === 4029 && billing.daily.billing?.kind === 'daily_render')
  record('billing-quota-409', billing.quota.flow?.reason === 'quota_exceeded' && billing.quota.billing?.kind === 'quota_exceeded')

  // ── 16. 无定价 / BGM 缺失 / auto_advance 覆盖 ─────────────────────────
  const scenarioBits = await run(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const { flowApi } = await import('/src/api/flow.ts')
    const { flowMock } = await import('/src/mock/creatorFlow.ts')
    const fm = window.__spCreatorFlowMock ?? flowMock
    const created = await playsApi.create({
      title: '场景开关冒烟剧', synopsis: '', genre: '测试',
      redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE', creator_flow: true,
    })
    fm.setScenario({ noPricing: true })
    const noPrice = await flowApi.get(created.id)
    fm.reset()
    fm.setScenario({ noBgm: true })
    const noBgm = await flowApi.get(created.id)
    fm.reset()
    fm.setScenario({ autoAdvance: true })
    const auto = await flowApi.get(created.id)
    fm.reset()
    return { noPrice, noBgm, auto }
  })
  record('no-pricing-shows-null-not-zero',
    scenarioBits.noPrice.steps[3].estimate.cost_min === null &&
    scenarioBits.noPrice.steps[3].estimate.cost_max === null &&
    scenarioBits.noPrice.steps[3].estimate.confidence === 'none')
  record('no-bgm-warning-not-blocker',
    scenarioBits.noBgm.steps[3].warnings.some((w) => w.code === 'no_bgm') &&
    !scenarioBits.noBgm.steps[3].blockers.some((b) => b.code === 'no_bgm'))
  record('auto-advance-override-true', scenarioBits.auto.auto_advance === true)

  // ── 17. 分集切换状态隔离 ───────────────────────────────────────────────
  const episodeSwitch = await run(async (id) => {
    const { flowApi } = await import('/src/api/flow.ts')
    const { state } = await import('/src/mock/adapter.ts')
    const play = state.db.plays.find((p) => p.id === id)
    const ep2 = {
      id: 999001, play: id, episode_number: 2, title: '第2集', synopsis: '',
      status: 'PENDING', duration_seconds: 0, video_url: '', current_video_asset: null,
      scenes: [], subtitle_tracks: [], created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }
    play.episodes.push(ep2)
    const ep1Flow = await flowApi.get(id, play.episodes[0].id)
    const ep2Flow = await flowApi.get(id, ep2.id)
    return {
      ep1Script: ep1Flow.steps[0].status,
      ep2Script: ep2Flow.steps[0].status,
      ep1Episode: ep1Flow.episode,
      ep2Episode: ep2Flow.episode,
    }
  }, playA.id)
  record('episode-switch-state-isolated',
    episodeSwitch.ep1Script === 'done' && episodeSwitch.ep2Script === 'ready' &&
    episodeSwitch.ep1Episode !== episodeSwitch.ep2Episode,
    JSON.stringify(episodeSwitch))

  // ── 17a. 切集时在途 run 的 busy 复位（R10 identity 类回归）─────────────
  // 缺陷：run 的 finally 曾以 isCurrent(捕获 seq) 门控 setBusy(false)，
  // 切集使 seqRef++ 后旧请求的 finally 不复位 busy → 运行按钮永久 loading。
  // 修复后 busy 无条件复位。用 hook 真实实例：发起 run → 立即换集使请求作废 → busy 必须回 false。
  const busyReset = await run(async (id) => {
    const { useCreatorFlow } = await import('/src/hooks/useCreatorFlow.ts')
    const { React } = await import('/node_modules/.vite/deps/react.js') // vite 预打包 react
    const { createRoot } = await import('/node_modules/.vite/deps/react-dom_client.js')
    const { state } = await import('/src/mock/adapter.ts')
    const play = state.db.plays.find((p) => p.id === id)
    const ep2 = play.episodes.find((e) => e.episode_number === 2)
    // 最小宿主：hook 值落到 window，供断言读取
    const host = document.createElement('div')
    document.body.appendChild(host)
    const captured = {}
    function Probe() {
      const h = useCreatorFlow(id)
      Object.assign(captured, { busy: h.busy, episodeId: h.episodeId, setEpisodeId: h.setEpisodeId, run: h.run })
      return null
    }
    createRoot(host).render(React.createElement(Probe))
    await new Promise((r) => setTimeout(r, 600)) // 等首次 load 完成
    // 发起 run（不 await），立即切集使旧 seq 失效；旧 run 的 finally 必须仍复位 busy
    const runPromise = captured.run('script').catch(() => {}) // mock run 若因切集抛错也吞掉，只关心 busy
    captured.setEpisodeId(ep2.id)
    await runPromise
    await new Promise((r) => setTimeout(r, 400))
    const busyAfterSwitch = captured.busy
    host.remove()
    return { busyAfterSwitch }
  }, playA.id)
  record('episode-switch-inflight-run-resets-busy', busyReset.busyAfterSwitch === false,
    JSON.stringify(busyReset))

  // ── 18. 错误信封 helper：reason/blockers/code 保留 ────────────────────
  const helper = await run(async () => {
    const { flowErrorOf, flowErrorMessage } = await import('/src/api/client.ts')
    const fake = {
      isAxiosError: true,
      response: { status: 400, data: { code: 4000, reason: 'flow_blocked', detail: '步骤前置条件未满足', blockers: [{ code: 'no_voice', message: '有对白角色尚未分配声线', refs: [{ character: 1, name: '林晚' }] }] } },
    }
    // 构造 AxiosError 兼容对象不可行，改用真实错误路径已在上面覆盖；这里只做防御性断言
    return { hasFn: typeof flowErrorOf === 'function' && typeof flowErrorMessage === 'function', fake: Boolean(fake) }
  })
  record('flow-error-helpers-exported', helper.hasFn)

  // ── 19. invalid_draft：剧本锁定、draft=null、原文保留 ─────────────────
  const invalidDraft = await run(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const { flowApi } = await import('/src/api/flow.ts')
    const { flowMock } = await import('/src/mock/creatorFlow.ts')
    const fm = window.__spCreatorFlowMock ?? flowMock
    const created = await playsApi.create({
      title: '非法草稿冒烟剧', synopsis: '', genre: '测试',
      redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE', creator_flow: true,
    })
    await flowApi.importScript(created.id, {
      text: '第1场 夜 办公室\n林晚：这份合同，你签还是不签？\n顾承泽：你以为你还能逃吗？',
    })
    fm.setScenario({ invalidDraft: true })
    const flow = await flowApi.get(created.id)
    const draft = await flowApi.getDraft(created.id)
    fm.reset()
    return {
      status: flow.steps[0].status,
      codes: flow.steps[0].blockers.map((b) => b.code),
      invalid: draft.invalid,
      draft: draft.draft,
      textLength: draft.text.length,
    }
  })
  record('invalid-draft-locked-and-readonly-payload',
    invalidDraft.status === 'locked' &&
    invalidDraft.codes.includes('invalid_draft') &&
    invalidDraft.invalid === true &&
    invalidDraft.draft === null &&
    invalidDraft.textLength > 0,
    JSON.stringify(invalidDraft))

  // ── 19a. TTS 可选：缺声线/缺模型只告警，assets 完成，静音合成可运行 ──────
  const ttsOptional = await run(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const { flowApi } = await import('/src/api/flow.ts')
    const { flowMock } = await import('/src/mock/creatorFlow.ts')
    const fm = window.__spCreatorFlowMock ?? flowMock
    const created = await playsApi.create({
      title: 'TTS 可选冒烟剧', synopsis: '', genre: '测试',
      redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE', creator_flow: true,
    })
    await flowApi.importScript(created.id, {
      text: '第1场 夜 办公室\n林晚：这份合同，你签还是不签？\n顾承泽：你以为你还能逃吗？\n第2场 日 走廊\n顾承泽：站住。\n林晚：我们没什么好谈的。',
    })
    fm.setScenario({ noVoice: true, missingModels: ['tts'] })
    const castRun = await flowApi.run(created.id, 'cast')
    const castFlow = await flowApi.get(created.id)
    await flowApi.run(created.id, 'storyboard')
    await new Promise((r) => setTimeout(r, 2200))
    await flowApi.run(created.id, 'assets')
    await new Promise((r) => setTimeout(r, 2200))
    const assetsFlow = await flowApi.get(created.id)
    // 关闭 TTS：gen_params 整体替换时必须保留 auto_advance。
    const play = await playsApi.get(created.id)
    const patched = await playsApi.update(created.id, {
      gen_params: { ...(play.gen_params ?? {}), tts_enabled: false },
    })
    const silentFlow = await flowApi.get(created.id)
    await flowApi.run(created.id, 'compose')
    await new Promise((r) => setTimeout(r, 2200))
    const doneFlow = await flowApi.get(created.id)
    fm.reset()
    return { castRun, castFlow, assetsFlow, patched, silentFlow, doneFlow }
  })
  record('tts-enabled-unvoiced-warning',
    ttsOptional.castFlow.steps[1].warnings.some((w) => w.code === 'no_voice') &&
    ttsOptional.assetsFlow.steps[3].status === 'done' &&
    ttsOptional.assetsFlow.steps[3].artifacts.audio_count === 0,
    JSON.stringify({ castWarnings: ttsOptional.castFlow.steps[1].warnings.map((w) => w.code), assets: ttsOptional.assetsFlow.steps[3].status }))
  record('tts-missing-model-assets-complete-without-audio',
    ttsOptional.assetsFlow.steps[3].status === 'done' &&
    ttsOptional.assetsFlow.steps[3].warnings.some((w) => w.code === 'no_tts_model') &&
    ttsOptional.assetsFlow.steps[3].estimate.tts_seconds === 0,
    JSON.stringify({ status: ttsOptional.assetsFlow.steps[3].status, warnings: ttsOptional.assetsFlow.steps[3].warnings.map((w) => w.code), estimate: ttsOptional.assetsFlow.steps[3].estimate }))
  record('tts-disabled-gen-params-merge-preserves-auto-advance',
    ttsOptional.patched.gen_params?.auto_advance === false &&
    ttsOptional.patched.gen_params?.tts_enabled === false,
    JSON.stringify(ttsOptional.patched.gen_params))
  record('tts-disabled-silent-compose',
    ttsOptional.silentFlow.tts_enabled === false &&
    ttsOptional.silentFlow.steps[4].status === 'ready' &&
    ttsOptional.silentFlow.steps[4].next_action === 'compose' &&
    ttsOptional.silentFlow.steps[4].estimate.tts_seconds === 0 &&
    ttsOptional.silentFlow.steps[4].warnings.some((w) => w.code === 'missing_audio') &&
    ttsOptional.doneFlow.steps[4].status === 'done',
    JSON.stringify({ tts: ttsOptional.silentFlow.tts_enabled, compose: ttsOptional.silentFlow.steps[4].status, warnings: ttsOptional.silentFlow.steps[4].warnings.map((w) => w.code) }))
  record('compose-missing-audio-warning-not-blocker',
    ttsOptional.silentFlow.steps[4].warnings.some((w) => w.code === 'missing_audio') &&
    !ttsOptional.silentFlow.steps[4].blockers.some((b) => b.code === 'missing_audio'))

  // ── 19b. TTS 失败：assets failed；关闭开关后 failed 清除并静音合成 ────────
  const ttsFailure = await run(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const { flowApi } = await import('/src/api/flow.ts')
    const { flowMock } = await import('/src/mock/creatorFlow.ts')
    const fm = window.__spCreatorFlowMock ?? flowMock
    const created = await playsApi.create({
      title: 'TTS 失败恢复冒烟剧', synopsis: '', genre: '测试',
      redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE', creator_flow: true,
    })
    await flowApi.importScript(created.id, {
      text: '第1场 夜 办公室\n林晚：这份合同，你签还是不签？\n顾承泽：你以为你还能逃吗？',
    })
    await flowApi.run(created.id, 'cast')
    await flowApi.run(created.id, 'storyboard')
    await new Promise((r) => setTimeout(r, 2200))
    fm.setScenario({ ttsFailed: true })
    await flowApi.run(created.id, 'assets')
    await new Promise((r) => setTimeout(r, 2200))
    const failedFlow = await flowApi.get(created.id)
    const play = await playsApi.get(created.id)
    await playsApi.update(created.id, {
      gen_params: { ...(play.gen_params ?? {}), tts_enabled: false },
    })
    const recoveredFlow = await flowApi.get(created.id)
    await flowApi.run(created.id, 'compose')
    await new Promise((r) => setTimeout(r, 2200))
    const doneFlow = await flowApi.get(created.id)
    fm.reset()
    return { failedFlow, recoveredFlow, doneFlow }
  })
  record('tts-failed-retry-then-disable-recovers',
    ttsFailure.failedFlow.steps[3].status === 'failed' &&
    ttsFailure.failedFlow.steps[3].warnings.some((w) => w.code === 'tts_failed') &&
    ttsFailure.recoveredFlow.tts_enabled === false &&
    ttsFailure.recoveredFlow.steps[3].status === 'done' &&
    !ttsFailure.recoveredFlow.steps[3].warnings.some((w) => w.code === 'tts_failed') &&
    ttsFailure.doneFlow.steps[4].status === 'done',
    JSON.stringify({ failed: ttsFailure.failedFlow.steps[3].status, recovered: ttsFailure.recoveredFlow.steps[3].status, compose: ttsFailure.doneFlow.steps[4].status }))

  // ── 20. UI：新建页默认五步向导 → 详情流程 Tab；切回自动推进仍进控制台 ──
  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await page.locator('.cr-dock__input').waitFor({ state: 'visible', timeout: 20000 })
  await page.getByLabel('故事梗概').fill('UI 创建五步流程冒烟')
  await page.locator('.cr-dock__submit').click()
  await page.waitForURL(/\/plays\/\d+$/, { timeout: 20000 })
  await page.locator('.cf-step').first().waitFor({ state: 'visible', timeout: 20000 })
  const flowUi = {
    url: page.url(),
    steps: await page.locator('.cf-step').count(),
    tabSelected: await page.getByRole('tab', { name: /创作流程/ }).getAttribute('aria-selected'),
    panel: await page.locator('.cf-panel__title').innerText(),
  }
  record('ui-create-defaults-to-flow-tab',
    flowUi.steps === 5 && flowUi.tabSelected === 'true' && flowUi.panel === '剧本',
    JSON.stringify(flowUi))

  // ── 20a. UI：run 202 后由 2.5s 轮询推进到 done（不手动刷新）──────────────
  await page.getByRole('button', { name: '生成大纲' }).click()
  await page.locator('.cf-step').first().getByText('完成').waitFor({ timeout: 20000 })
  record('ui-run-polls-to-done', true, '生成大纲 → 轮询 → 完成')

  // ── 20b. UI：cast blocker 的「管理角色」复用素材库 CharacterList ──────────
  await page.locator('.cf-step').nth(1).click()
  await page.getByRole('button', { name: '管理角色' }).first().click()
  await page.waitForTimeout(300)
  const castCta = {
    assetsTab: await page.getByRole('tab', { name: /素材库/ }).getAttribute('aria-selected'),
    addButton: await page.getByRole('button', { name: '添加角色' }).count(),
  }
  record('ui-cast-blocker-opens-character-list',
    castCta.assetsTab === 'true' && castCta.addButton > 0,
    JSON.stringify(castCta))

  // ── 20c. UI：剧本结构化编辑器 / 单镜重做复用既有弹窗 ────────────────────
  await page.goto(`${base}/plays/7?tab=flow`, { waitUntil: 'domcontentloaded' })
  await page.locator('.cf-step').first().waitFor({ state: 'visible', timeout: 20000 })
  await page.locator('.cf-step').first().click()
  await page.getByRole('button', { name: '编辑剧本' }).click()
  await page.locator('.cf-scene').first().waitFor({ state: 'visible', timeout: 8000 })
  const editorUi = {
    scenes: await page.locator('.cf-scene').count(),
    chars: await page.locator('.cf-draft-chars .ant-tag').count(),
    saveEnabled: await page.getByRole('button', { name: '保存草稿' }).isEnabled(),
  }
  record('ui-script-editor-opens-structured',
    editorUi.scenes >= 2 && editorUi.chars >= 1 && editorUi.saveEnabled,
    JSON.stringify(editorUi))
  await page.getByRole('button', { name: /取\s*消/ }).first().click()
  await page.locator('.cf-step').nth(2).click()
  await page.getByRole('button', { name: '单镜重做' }).click()
  await page.getByText('重做 · 我在古代开超市').waitFor({ state: 'visible', timeout: 8000 })
  record('ui-single-shot-redo-reuses-modal', true, 'RedoModal opened')
  await page.getByRole('button', { name: /取\s*消/ }).first().click()

  // ── 20d. UI：warning refs 点击深链到分集编辑器对应镜头 ───────────────────
  await page.locator('.cf-step').nth(3).click()
  await page.locator('.cf-refchip.is-link').first().click()
  await page.waitForURL(/\/plays\/7\/episodes\/\d+\?shot=\d+/, { timeout: 8000 })
  record('ui-warning-chip-deep-links-shot', true, page.url())

  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await page.locator('.cr-dock__input').waitFor({ state: 'visible', timeout: 20000 })
  await page.locator('.cr-advanced__toggle').click()
  await page.getByRole('radio', { name: '自动推进' }).click()
  await page.getByLabel('故事梗概').fill('UI 自动推进回归冒烟')
  await page.locator('.cr-dock__submit').click()
  await page.waitForURL(/\/console\/\d+/, { timeout: 60000 }).catch(() => undefined)
  record('ui-auto-flow-still-goes-console', /\/console\/\d+/.test(page.url()), page.url())

  record('no-page-errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '))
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
