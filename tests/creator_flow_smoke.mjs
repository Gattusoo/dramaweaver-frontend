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
 * 11. 默认配方：建剧自动准备/复用、无模型边界、流程内一键配置绑定。
 *
 * 用法：node tests/creator_flow_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行（npm run smoke 会自动起）。
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5199'
const EDGE = EDGE_PATH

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

  // ── 1b. 默认配方：无模型边界 / 自动创建 / 复用（建剧与一键配置共用）────────
  const defaultRecipeBits = await run(async () => {
    const { DEFAULT_RECIPE_NAME, ensureDefaultRecipeForNewPlay, isDefaultRecipe, pickDefaultModelIds } =
      await import('/src/api/agentConfigDefaults.ts')
    const { agentConfigApi } = await import('/src/api/resources.ts')
    const empty = pickDefaultModelIds([], 1, new Set())
    const before = (await agentConfigApi.list()).filter((c) => c.name === DEFAULT_RECIPE_NAME)
    const first = await ensureDefaultRecipeForNewPlay(1)
    const second = await ensureDefaultRecipeForNewPlay(1)
    const created = {
      id: first?.id ?? null,
      llm: first?.llm_model?.id ?? null,
      image: first?.image_model?.id ?? null,
      tts: first?.tts_model?.id ?? null,
    }
    // 只补空缺：改选 LLM/IMAGE 并清空 TTS，再次准备时保留已选、只补 TTS
    if (first) await agentConfigApi.patch(first.id, { llm_model_id: 2, image_model_id: 6, tts_model_id: null })
    const filled = first ? await ensureDefaultRecipeForNewPlay(1) : null
    const after = (await agentConfigApi.list()).filter((c) => c.name === DEFAULT_RECIPE_NAME)
    return {
      empty,
      firstId: created.id,
      secondId: second?.id ?? null,
      llm: created.llm,
      image: created.image,
      tts: created.tts,
      owner: first?.created_by ?? null,
      isDefault: first ? isDefaultRecipe(first, 1) : false,
      filledId: filled?.id ?? null,
      filledLlm: filled?.llm_model?.id ?? null,
      filledImage: filled?.image_model?.id ?? null,
      filledTts: filled?.tts_model?.id ?? null,
      created: after.length - before.length,
    }
  })
  record('default-recipe-pick-empty-no-models',
    Object.values(defaultRecipeBits.empty).every((v) => v === null),
    JSON.stringify(defaultRecipeBits.empty))
  record('default-recipe-created-with-llm-image-tts',
    defaultRecipeBits.firstId != null && defaultRecipeBits.llm != null &&
    defaultRecipeBits.image != null && defaultRecipeBits.tts != null &&
    defaultRecipeBits.owner === 1 && defaultRecipeBits.isDefault,
    JSON.stringify(defaultRecipeBits))
  record('default-recipe-reused-not-duplicated',
    defaultRecipeBits.secondId === defaultRecipeBits.firstId && defaultRecipeBits.created <= 1,
    JSON.stringify({ first: defaultRecipeBits.firstId, second: defaultRecipeBits.secondId, created: defaultRecipeBits.created }))
  record('default-recipe-fills-only-missing',
    defaultRecipeBits.filledId === defaultRecipeBits.firstId &&
    defaultRecipeBits.filledLlm === 2 && defaultRecipeBits.filledImage === 6 &&
    defaultRecipeBits.filledTts != null,
    JSON.stringify({
      id: defaultRecipeBits.filledId, llm: defaultRecipeBits.filledLlm,
      image: defaultRecipeBits.filledImage, tts: defaultRecipeBits.filledTts,
    }))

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
    // Vite 8（rolldown）预打包的 CJS 互操作模块只有 default 导出，没有命名导出
    const React = (await import('/node_modules/.vite/deps/react.js')).default
    const { createRoot } = (await import('/node_modules/.vite/deps/react-dom_client.js')).default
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

  // ── 20d-2. UI：同一 :id 路由前进/后退切剧，旧重做弹窗不得自动带到新剧 ──
  await page.goto(`${base}/plays/7?tab=flow`, { waitUntil: 'domcontentloaded' })
  await page.locator('.cf-step').first().waitFor({ timeout: 20000 })
  await page.locator('.cf-step').nth(2).click()
  await page.getByRole('button', { name: '单镜重做' }).click()
  await page.getByText('重做 · 我在古代开超市').waitFor({ timeout: 8000 })
  await page.evaluate(() => {
    window.history.pushState({}, '', '/plays/3?tab=flow')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await page.locator('.cf-step').first().waitFor({ timeout: 10000 })
  await page.waitForTimeout(800)
  const staleRedoModal = await page.locator('.ant-modal-title').filter({ hasText: '重做 ·' }).count()
  record('ui-play-switch-closes-page-modals', staleRedoModal === 0, String(staleRedoModal))

  // ── 20d-3. UI：切剧前发起的保存，晚到结果不得在新剧上弹结果弹窗 ──────────
  await page.evaluate(async () => {
    const { workbenchApi } = await import('/src/api/workbench.ts')
    window.__spOrigSave = workbenchApi.save
    workbenchApi.save = async (id) => {
      await new Promise((r) => setTimeout(r, 1500))
      const res = await window.__spOrigSave(id)
      window.__spSaveDone = true
      return res
    }
  })
  await page.getByRole('button', { name: '更多操作' }).click()
  await page.locator('.ant-dropdown:visible .ant-dropdown-menu-item').filter({ hasText: '保存版本' }).click()
  await page.evaluate(() => {
    window.history.pushState({}, '', '/plays/7?tab=flow')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await page.locator('.cf-step').first().waitFor({ timeout: 10000 })
  // 先证明延迟的保存确实完成（防止断言恒真），再看旧结果是否被丢弃
  await page.waitForFunction(() => window.__spSaveDone === true, { timeout: 6000 })
  await page.waitForTimeout(500)
  const staleSaveModal = await page.locator('.ant-modal-title').filter({ hasText: '版本与清单已保存' }).count()
  await page.evaluate(async () => {
    const { workbenchApi } = await import('/src/api/workbench.ts')
    workbenchApi.save = window.__spOrigSave
    delete window.__spOrigSave
    delete window.__spSaveDone
  })
  record('ui-play-switch-drops-late-async-results', staleSaveModal === 0, String(staleSaveModal))

  // ── 20d-4. UI：切剧前发起的清缓存，晚到结果不得在新剧上弹结果弹窗 ──────────
  await page.evaluate(async () => {
    const { workbenchApi } = await import('/src/api/workbench.ts')
    window.__spOrigClearCache = workbenchApi.clearCache
    workbenchApi.clearCache = async (id) => {
      await new Promise((r) => setTimeout(r, 1500))
      const res = await window.__spOrigClearCache(id)
      window.__spClearCacheDone = true
      return res
    }
  })
  await page.getByRole('button', { name: '更多操作' }).click()
  await page.locator('.ant-dropdown:visible .ant-dropdown-menu-item').filter({ hasText: '清理缓存' }).click()
  await page.locator('.ant-modal:visible').getByRole('button', { name: '清理缓存' }).click()
  await page.evaluate(() => {
    window.history.pushState({}, '', '/plays/3?tab=flow')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await page.locator('.cf-step').first().waitFor({ timeout: 10000 })
  await page.waitForFunction(() => window.__spClearCacheDone === true, { timeout: 6000 })
  await page.waitForTimeout(500)
  const staleCacheModal = await page.locator('.ant-modal-title').filter({ hasText: '缓存已清理' }).count()
  await page.evaluate(async () => {
    const { workbenchApi } = await import('/src/api/workbench.ts')
    workbenchApi.clearCache = window.__spOrigClearCache
    delete window.__spOrigClearCache
    delete window.__spClearCacheDone
  })
  record('ui-play-switch-drops-late-clear-cache', staleCacheModal === 0, String(staleCacheModal))

  // ── 20d-5. UI：切剧前发起的启动，晚到完成不得把用户从新剧带回控制台 ──────────
  // 复用当前页的种子 DRAFT 剧（play 3）；不能用 page.goto 新建的剧——整页刷新会重置 mock 内存库
  await page.getByRole('button', { name: '启动生成' }).waitFor({ state: 'visible', timeout: 10000 })
  await page.evaluate(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    window.__spOrigStart = playsApi.start
    playsApi.start = async (id) => {
      await new Promise((r) => setTimeout(r, 1500))
      const res = await window.__spOrigStart(id)
      window.__spStartDone = true
      return res
    }
  })
  await page.getByRole('button', { name: '启动生成' }).click()
  await page.evaluate(() => {
    window.history.pushState({}, '', '/plays/7?tab=flow')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await page.locator('.cf-step').first().waitFor({ timeout: 10000 })
  await page.waitForFunction(() => window.__spStartDone === true, { timeout: 6000 })
  await page.waitForTimeout(500)
  const stayedOnTarget = new URL(page.url()).pathname === '/plays/7'
  await page.evaluate(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    playsApi.start = window.__spOrigStart
    delete window.__spOrigStart
    delete window.__spStartDone
  })
  record('ui-play-switch-drops-late-start-navigation', stayedOnTarget, page.url())

  // ── 20d-6. UI：切剧前发起的剧设置保存，晚到完成不得把用户导航回旧剧控制台 ──────
  await page.getByRole('button', { name: '编辑作品信息' }).click()
  await page.locator('.ps-drawer').waitFor({ state: 'visible', timeout: 8000 })
  await page.locator('.ps-drawer textarea').first().fill('切剧设置守卫冒烟简介')
  await page.locator('.ps-choice').getByText('保存并重新生成大纲').click()
  await page.evaluate(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    window.__spOrigUpdate = playsApi.update
    playsApi.update = async (id, payload) => {
      await new Promise((r) => setTimeout(r, 1500))
      const res = await window.__spOrigUpdate(id, payload)
      window.__spUpdateDone = true
      return res
    }
  })
  await page.locator('.ps-drawer').getByRole('button', { name: /保\s*存/ }).click()
  await page.evaluate(() => {
    window.history.pushState({}, '', '/plays/3?tab=flow')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await page.locator('.cf-step').first().waitFor({ timeout: 10000 })
  await page.waitForFunction(() => window.__spUpdateDone === true, { timeout: 6000 })
  await page.waitForTimeout(500)
  const stayedOnNewPlay = new URL(page.url()).pathname === '/plays/3'
  await page.evaluate(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    playsApi.update = window.__spOrigUpdate
    delete window.__spOrigUpdate
    delete window.__spUpdateDone
  })
  record('ui-play-switch-drops-late-settings-navigation', stayedOnNewPlay, page.url())

  // ── 20d-7. UI：离页（PlayDetailPage 卸载）后旧保存完成不得导航回旧剧 ──────────
  await page.getByRole('button', { name: '编辑作品信息' }).click()
  await page.locator('.ps-drawer').waitFor({ state: 'visible', timeout: 8000 })
  await page.locator('.ps-drawer textarea').first().fill('离页设置守卫冒烟简介')
  await page.locator('.ps-choice').getByText('保存并重新生成大纲').click()
  await page.evaluate(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    window.__spOrigUnmountUpdate = playsApi.update
    playsApi.update = async (id, payload) => {
      await new Promise((r) => setTimeout(r, 1500))
      const res = await window.__spOrigUnmountUpdate(id, payload)
      window.__spUnmountUpdateDone = true
      return res
    }
  })
  await page.locator('.ps-drawer').getByRole('button', { name: /保\s*存/ }).click()
  await page.evaluate(() => {
    window.history.pushState({}, '', '/plays')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await page.waitForFunction(() => window.__spUnmountUpdateDone === true, { timeout: 6000 })
  await page.waitForTimeout(500)
  const stayedOnList = new URL(page.url()).pathname === '/plays'
  await page.evaluate(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    playsApi.update = window.__spOrigUnmountUpdate
    delete window.__spOrigUnmountUpdate
    delete window.__spUnmountUpdateDone
  })
  record('ui-unmount-drops-late-settings-navigation', stayedOnList, page.url())

  // ── 20e. UI：模型/凭证阻塞项直达配置入口，不再指向控制台（任务页无模型配置）──
  const openFlowWithScenario = async (patch) => {
    await page.goto(`${base}/plays/3?tab=flow`, { waitUntil: 'domcontentloaded' })
    await page.locator('.cf-step').first().waitFor({ state: 'visible', timeout: 20000 })
    await page.evaluate(async (scenarioPatch) => {
      const { flowMock } = await import('/src/mock/creatorFlow.ts')
      ;(window.__spCreatorFlowMock ?? flowMock).setScenario(scenarioPatch)
    }, patch)
    await page.locator('.cf-step').first().click()
    await page.locator('.cf-head button[aria-label="刷新流程"]').click()
    await page.waitForTimeout(800)
  }
  await openFlowWithScenario({ missingModels: ['llm'] })
  const modelBlocker = page.locator('.cf-blocker').filter({ hasText: 'no_llm_model' }).first()
  const modelActions = {
    quick: await modelBlocker.getByRole('button', { name: '配置模型' }).count(),
    choose: await modelBlocker.getByRole('button', { name: '选择配方' }).count(),
    manage: await modelBlocker.getByRole('button', { name: '管理配方' }).count(),
    consoleCta: await modelBlocker.getByRole('button', { name: '去控制台配置' }).count(),
  }
  record('ui-no-llm-model-config-actions',
    modelActions.quick === 1 && modelActions.choose === 1 && modelActions.manage === 1 && modelActions.consoleCta === 0,
    JSON.stringify(modelActions))

  // 选择配方：抽屉打开后才请求配方列表（manual + deps），下拉不能是「暂无数据」
  await modelBlocker.getByRole('button', { name: '选择配方' }).click()
  await page.locator('.ps-drawer .ant-drawer-body').waitFor({ timeout: 8000 })
  await page.locator('.ps-drawer .ant-select').first().click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').first().waitFor({ timeout: 8000 }).catch(() => undefined)
  const settingsRecipeOptions = await page.locator('.ant-select-dropdown:visible .ant-select-item-option').count()
  record('ui-settings-recipe-options-loaded', settingsRecipeOptions >= 1, String(settingsRecipeOptions))
  await page.locator('.ps-drawer .ant-drawer-title').click()
  await page.locator('.ps-drawer').getByRole('button', { name: /取\s*消/ }).click()
  await page.locator('.ps-drawer .ant-drawer-body').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => undefined)

  await modelBlocker.getByRole('button', { name: '管理配方' }).click()
  await page.waitForURL((url) => url.pathname === '/settings' && url.searchParams.get('tab') === 'assistant' && url.searchParams.get('sub') === 'agent-configs', { timeout: 8000 })
  record('ui-model-blocker-manage-recipes-navigates', true, page.url())

  // TTS 仅 warning（后端 _LOCKING_CODES 之外）：assets 步骤同样给出一键配置入口（且真的能打开）
  await openFlowWithScenario({ missingModels: ['tts'] })
  await page.locator('.cf-step').nth(3).click()
  const ttsWarning = page.locator('.cf-warning').filter({ hasText: 'no_tts_model' }).first()
  await ttsWarning.waitFor({ timeout: 8000 })
  const ttsQuick = await ttsWarning.getByRole('button', { name: '配置模型' }).count()
  await ttsWarning.getByRole('button', { name: '配置模型' }).click()
  const ttsModalOpened = await page.locator('.ant-modal-title').filter({ hasText: '配置模型' })
    .waitFor({ timeout: 8000 }).then(() => true).catch(() => false)
  record('ui-tts-warning-has-quick-config', ttsQuick === 1 && ttsModalOpened,
    JSON.stringify({ ttsQuick, ttsModalOpened }))
  await page.getByRole('button', { name: /取\s*消/ }).last().click()
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ state: 'hidden', timeout: 8000 })

  // 图像模型不可用的 reference_not_supported（cast warning）也有入口
  await openFlowWithScenario({ missingModels: ['image'] })
  await page.locator('.cf-step').nth(1).click()
  const refWarning = page.locator('.cf-warning').filter({ hasText: 'reference_not_supported' }).first()
  await refWarning.waitFor({ timeout: 8000 })
  const refQuick = await refWarning.getByRole('button', { name: '配置模型' }).count()
  record('ui-reference-warning-has-quick-config', refQuick === 1, String(refQuick))

  // editor 的 warning 入口同样禁用并给出原因（blocker 分支已有提示；warning 分支不得静默禁用）。
  // 页面 gate 读 authStore、mock 权限读 sessionUser：两者都切到 editor9 才能复现真实 editor。
  await page.evaluate(async () => {
    const { state } = await import('/src/mock/adapter.ts')
    const play = state.db.plays.find((p) => p.id === 3)
    if (play && !play.members.some((m) => m.user === 9)) {
      play.members.push({ user: 9, username: 'editor9', role: 'editor', accepted_at: new Date().toISOString() })
    }
    const { useAuthStore } = await import('/src/stores/authStore.ts')
    useAuthStore.setState({ token: 'mock-access', user: { id: 9, username: 'editor9', is_platform_admin: false } })
    const { billingMock } = await import('/src/mock/billing.ts')
    ;(window.__spBillingMock ?? billingMock).setUser({ id: 9, username: 'editor9', is_platform_admin: false })
    const { flowMock } = await import('/src/mock/creatorFlow.ts')
    ;(window.__spCreatorFlowMock ?? flowMock).setScenario({ missingModels: ['tts'] })
    // manage 层回归：editor 调 start/publish 必须 403（真实后端 manage_actions 仅 owner）
    const { playsApi } = await import('/src/api/plays.ts')
    const manage = {}
    try { await playsApi.start(3); manage.start = 'ok' } catch (e) { manage.start = e?.response?.status }
    try { await playsApi.publish(3); manage.publish = 'ok' } catch (e) { manage.publish = e?.response?.status }
    window.__editorManageOut = manage
  })
  const editorManage = await page.evaluate(() => window.__editorManageOut)
  record('mock-editor-manage-actions-403', editorManage.start === 403 && editorManage.publish === 403, JSON.stringify(editorManage))
  await page.locator('.cf-head button[aria-label="刷新流程"]').click()
  await page.waitForTimeout(800)
  await page.locator('.cf-step').nth(3).click()
  const editorTtsWarning = page.locator('.cf-warning').filter({ hasText: 'no_tts_model' }).first()
  await editorTtsWarning.waitFor({ timeout: 8000 })
  const editorWarningUi = {
    quickDisabled: await editorTtsWarning.getByRole('button', { name: '配置模型' }).isDisabled(),
    note: await editorTtsWarning.getByText('仅短剧属主可绑定配方').count(),
  }
  record('ui-editor-warning-entry-disabled-with-note',
    editorWarningUi.quickDisabled && editorWarningUi.note >= 1, JSON.stringify(editorWarningUi))
  await page.evaluate(async () => {
    const { useAuthStore } = await import('/src/stores/authStore.ts')
    useAuthStore.setState({ token: 'mock-access', user: { id: 1, username: 'admin', is_platform_admin: true } })
    const { billingMock } = await import('/src/mock/billing.ts')
    ;(window.__spBillingMock ?? billingMock).setUser({ id: 1, username: 'admin', is_platform_admin: true })
  })

  // ── 20f. viewer UI：素材库无写操作；暂停剧控制台不自动弹审核、?action 直链也不弹 ──
  // 编辑/审核属 edit 层，viewer 入口必须禁用（否则点开提交必 403）。
  // 站内导航用 pushState + popstate（mock db 是内存态，整页刷新会重置）。
  const viewerUiSetup = await page.evaluate(async () => {
    const { state } = await import('/src/mock/adapter.ts')
    const play = state.db.plays.find((p) => p.id === 3)
    if (play) {
      window.__spPlay3Status = play.status
      // 上一段 editor 用例也用 id 9：必须显式改回 viewer，不能 only-if-missing
      const member = play.members.find((m) => m.user === 9)
      if (member) Object.assign(member, { username: 'viewer9', role: 'viewer' })
      else play.members.push({ user: 9, username: 'viewer9', role: 'viewer', accepted_at: new Date().toISOString() })
      // 种一个角色：否则空列表下「无编辑按钮」恒真，回归没有区分度
      play.characters = [{
        id: 900001, play: 3, name: '只读角色', role: 'SUPPORTING', description: '',
        appearance_prompt: '', reference_image: null, voice_profile: null,
        lora_model_id: '', created_at: '', updated_at: '',
      }]
      play.status = 'PAUSED_AT_OUTLINE'
    }
    const { useAuthStore } = await import('/src/stores/authStore.ts')
    useAuthStore.setState({ token: 'mock-access', user: { id: 9, username: 'viewer9', is_platform_admin: false } })
    const { billingMock } = await import('/src/mock/billing.ts')
    ;(window.__spBillingMock ?? billingMock).setUser({ id: 9, username: 'viewer9', is_platform_admin: false })
    return { member: play?.members.some((m) => m.user === 9) }
  })

  const goWithinApp = (path) => page.evaluate((p) => {
    window.history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)

  // 当前已在 /plays/3 详情页：直接切「素材库」标签（改 query 不会重置已挂载 Tabs 的 tab 状态）。
  // viewer 无角色时列表为空、ul 高度为 0，等工具栏可见而不是等 ul（空 ul 对 Playwright 不可见）
  await page.getByRole('tab', { name: /素材库/ }).click()
  await page.locator('.sp-char__toolbar').waitFor({ timeout: 10000 })
  const viewerAssets = {
    characters: await page.locator('.sp-char').count(),
    addTile: await page.getByRole('button', { name: '添加角色' }).count(),
    editActions: await page.locator('.sp-char__actions').count(),
    editButtons: await page.locator('.sp-char-grid button[aria-label^="编辑角色"]').count(),
    deleteButtons: await page.locator('.sp-char-grid button[aria-label^="删除角色"]').count(),
  }
  record('ui-viewer-character-list-readonly',
    viewerUiSetup.member === true && viewerAssets.characters === 1 && viewerAssets.addTile === 0 &&
    viewerAssets.editActions === 0 && viewerAssets.editButtons === 0 && viewerAssets.deleteButtons === 0,
    JSON.stringify(viewerAssets))

  // 暂停剧在 viewer 打开控制台：不能自动弹审核（弹窗提交必 403）
  await goWithinApp('/console/3')
  await page.locator('.sp-page-header').getByText('生成控制台').waitFor({ timeout: 10000 }).catch(() => undefined)
  await page.waitForTimeout(1200)
  const viewerConsole = {
    reviewModal: await page.locator('.ant-modal-title').filter({ hasText: '审核检查点' }).count(),
    reviewButtonDisabled: await page.locator('.sp-page-header').getByRole('button', { name: /审\s*核/ }).isDisabled(),
    goReviewDisabled: await page.getByRole('button', { name: '去审核' }).isDisabled(),
  }
  record('ui-viewer-console-no-auto-review',
    viewerConsole.reviewModal === 0 && viewerConsole.reviewButtonDisabled && viewerConsole.goReviewDisabled,
    JSON.stringify(viewerConsole))

  // 重做 wrapper 的权限分支：余额置 0 仍必须 403（permission 先于 billing）
  const viewerRedo = await page.evaluate(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const { billingMock } = await import('/src/mock/billing.ts')
    ;(window.__spBillingMock ?? billingMock).setBalance(9, 0)
    try {
      await playsApi.redo(3, { granularity: 'SHOT', target_id: 1 })
      return 'ok'
    } catch (e) {
      return e?.response?.status
    }
  })
  record('mock-viewer-redo-403-before-billing', viewerRedo === 403, String(viewerRedo))

  // ?action=review|redo 直链同样不弹（open={open && canWrite} 防御）。
  // 详情页与控制器是不同路由，pushState 会真正重挂载，组件内 useState 初始化器会读取 action。
  // 必须等控制台 header 出现再数弹窗，否则白屏/未渲染也会得到 0 的假通过。
  await goWithinApp('/plays/3')
  await page.locator('.pd-tabs').waitFor({ timeout: 10000 })
  await goWithinApp('/console/3?action=review')
  await page.locator('.sp-page-header').getByText('生成控制台').waitFor({ timeout: 10000 })
  await page.waitForTimeout(1200)
  const viewerDirectReview = await page.locator('.ant-modal-title').filter({ hasText: '审核检查点' }).count()
  await goWithinApp('/plays/3')
  await page.locator('.pd-tabs').waitFor({ timeout: 10000 })
  await goWithinApp('/console/3?action=redo')
  await page.locator('.sp-page-header').getByText('生成控制台').waitFor({ timeout: 10000 })
  await page.waitForTimeout(1200)
  const viewerDirectRedo = await page.locator('.ant-modal-title').filter({ hasText: '重做 ·' }).count()
  record('ui-viewer-action-links-no-modal',
    viewerDirectReview === 0 && viewerDirectRedo === 0,
    JSON.stringify({ viewerDirectReview, viewerDirectRedo }))

  // 恢复 admin 与短剧状态，后续用例继续以属主身份跑
  await page.evaluate(async () => {
    const { state } = await import('/src/mock/adapter.ts')
    const play = state.db.plays.find((p) => p.id === 3)
    if (play) play.status = window.__spPlay3Status ?? 'DRAFT'
    const { useAuthStore } = await import('/src/stores/authStore.ts')
    useAuthStore.setState({ token: 'mock-access', user: { id: 1, username: 'admin', is_platform_admin: true } })
    const { billingMock } = await import('/src/mock/billing.ts')
    ;(window.__spBillingMock ?? billingMock).setUser({ id: 1, username: 'admin', is_platform_admin: true })
  })

  // 一键配置边界：没有任何可用模型时给出提示并禁用保存（不静默保存空配方）
  await openFlowWithScenario({ missingModels: ['llm'] })
  // 在打开弹窗前屏蔽供应商列表（弹窗挂载时才拉取），模拟平台尚未启用任何模型
  await page.evaluate(async () => {
    const { aiProviderApi } = await import('/src/api/resources.ts')
    window.__spOrigProviderList = aiProviderApi.list
    aiProviderApi.list = async () => []
  })
  await page.locator('.cf-blocker').filter({ hasText: 'no_llm_model' }).first()
    .getByRole('button', { name: '配置模型' }).click()
  await page.getByText('没有可用模型').waitFor({ timeout: 8000 })
  const noModelUi = {
    guidance: await page.getByText('没有可用模型').count(),
    saveDisabled: await page.getByRole('button', { name: '保存并绑定' }).isDisabled(),
  }
  record('ui-quick-config-no-models-guidance', noModelUi.guidance >= 1 && noModelUi.saveDisabled, JSON.stringify(noModelUi))
  await page.getByRole('button', { name: /取\s*消/ }).last().click()
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ state: 'hidden', timeout: 8000 }).catch(() => undefined)

  // 配方列表失败：错误可见 + 禁用保存；重试成功后恢复（不得静默当「无默认配方」）
  await openFlowWithScenario({ missingModels: ['llm'] })
  await page.evaluate(async () => {
    const { agentConfigApi } = await import('/src/api/resources.ts')
    window.__spOrigConfigList = agentConfigApi.list
    agentConfigApi.list = async () => { throw new Error('list failed') }
  })
  await page.locator('.cf-blocker').filter({ hasText: 'no_llm_model' }).first()
    .getByRole('button', { name: '配置模型' }).click()
  await page.getByText('模型配置加载失败').waitFor({ timeout: 8000 })
  const failedLoad = {
    alert: await page.getByText('模型配置加载失败').count(),
    saveDisabled: await page.getByRole('button', { name: '保存并绑定' }).isDisabled(),
  }
  await page.evaluate(async () => {
    const { agentConfigApi } = await import('/src/api/resources.ts')
    agentConfigApi.list = window.__spOrigConfigList
  })
  await page.locator('.ant-modal').getByRole('button', { name: /重\s*试/ }).click()
  await page.waitForFunction(() => {
    const btn = Array.from(document.querySelectorAll('.ant-modal button'))
      .find((b) => b.textContent?.includes('保存并绑定'))
    return btn instanceof HTMLButtonElement && !btn.disabled
  }, { timeout: 10000 })
  const retriedLoad = {
    alertGone: await page.getByText('模型配置加载失败').count(),
    saveEnabled: !(await page.getByRole('button', { name: '保存并绑定' }).isDisabled()),
  }
  record('ui-quick-config-load-failure-retry',
    failedLoad.alert >= 1 && failedLoad.saveDisabled && retriedLoad.alertGone === 0 && retriedLoad.saveEnabled,
    JSON.stringify({ failedLoad, retriedLoad }))
  await page.getByRole('button', { name: /取\s*消/ }).last().click()
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ state: 'hidden', timeout: 8000 }).catch(() => undefined)

  // 凭证延迟 + 默认配方 custom LLM：预填必须等凭证就绪，不能被平台模型顶替（旧竞态：
  // 凭证 loading 时 strict 空集预填 + prefilledRef 只跑一次 → 平台模型顶替后不再纠正）
  await openFlowWithScenario({ missingModels: ['llm'] })
  await page.evaluate(async () => {
    const { aiProviderApi, agentConfigApi } = await import('/src/api/resources.ts')
    const { credentialApi } = await import('/src/api/credentials.ts')
    const provider = (id, name, visibility, createdBy, hasKey, priority, modelId, displayName) => ({
      id, name, provider_type: 'LLM', adapter_type: 'x', base_url: '',
      api_protocol: null, protocol_config: {}, api_key_encrypted: '', has_key: hasKey,
      visibility, created_by: createdBy, is_active: true, priority,
      rate_limit: {}, timeout_seconds: 60, retry_count: 3, service_fee_per_call: null,
      models: [{
        id: modelId, provider: id, model_name: displayName.toLowerCase(),
        display_name: displayName, model_type: 'LLM', api_protocol: null,
        capabilities: {}, cost_config: {}, is_active: true, created_at: '',
      }],
      created_at: '',
    })
    const platform = provider(90, 'P90', 'platform', null, true, 1, 900, 'PLATFORM-LLM')
    const custom = provider(91, 'P91', 'custom', 1, false, 9, 910, 'CUSTOM-ONLY-LLM')
    window.__qcOrigProviderList = aiProviderApi.list
    window.__qcOrigConfigList = agentConfigApi.list
    window.__qcOrigCredList = credentialApi.list
    // 先只有 custom：凭证未回时按严格口径没有任何可用 LLM
    window.__qcBothProviders = [platform, custom]
    aiProviderApi.list = async () => [custom]
    // 默认配方源模型是 custom：凭证未就绪时按严格口径会判不可用并回退平台 auto
    agentConfigApi.list = async () => [{
      id: 4242, name: '默认配方', is_template: false, created_by: 1,
      llm_model: custom.models[0], image_model: null, tts_model: null,
    }]
    credentialApi.list = async () => {
      await new Promise((r) => setTimeout(r, 900))
      return [{ id: 1, user: 1, provider: 91, label: 'k', is_active: true }]
    }
  })
  await page.locator('.cf-blocker').filter({ hasText: 'no_llm_model' }).first()
    .getByRole('button', { name: '配置模型' }).click()
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ timeout: 8000 })
  // 凭证 pending 时不得误报「没有可用模型」（custom-only 属主在凭证返回前候选为空）
  await page.waitForTimeout(200)
  const pendingNoModelWarning = await page.getByText('没有可用模型').count()
  await page.waitForFunction(() => {
    const btn = Array.from(document.querySelectorAll('.ant-modal button'))
      .find((b) => b.textContent?.includes('保存并绑定'))
    return btn instanceof HTMLButtonElement && !btn.disabled
  }, { timeout: 10000 })
  const delayedPrefill = await page.locator('.ant-modal .ant-form-item').first().textContent()
  record('ui-quick-config-prefill-waits-credentials',
    pendingNoModelWarning === 0 && (delayedPrefill ?? '').includes('CUSTOM-ONLY-LLM'),
    JSON.stringify({ pendingNoModelWarning, prefill: (delayedPrefill ?? '').slice(0, 120) }))
  await page.getByRole('button', { name: /取\s*消/ }).last().click()
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ state: 'hidden', timeout: 8000 })

  // 凭证 pending 期间用户手选：凭证返回后预填不得覆盖已选模型
  await page.evaluate(async () => {
    const { aiProviderApi } = await import('/src/api/resources.ts')
    const { credentialApi } = await import('/src/api/credentials.ts')
    aiProviderApi.list = async () => window.__qcBothProviders
    credentialApi.list = async () => {
      await new Promise((r) => setTimeout(r, 1500))
      return [{ id: 1, user: 1, provider: 91, label: 'k', is_active: true }]
    }
  })
  await page.locator('.cf-blocker').filter({ hasText: 'no_llm_model' }).first()
    .getByRole('button', { name: '配置模型' }).click()
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ timeout: 8000 })
  await page.locator('.ant-modal .ant-select').first().click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: 'PLATFORM-LLM' }).click()
  await page.waitForFunction(() => {
    const btn = Array.from(document.querySelectorAll('.ant-modal button'))
      .find((b) => b.textContent?.includes('保存并绑定'))
    return btn instanceof HTMLButtonElement && !btn.disabled
  }, { timeout: 10000 })
  const manualPick = await page.locator('.ant-modal .ant-form-item').first().textContent()
  record('ui-quick-config-manual-pick-not-overridden',
    (manualPick ?? '').includes('PLATFORM-LLM') && !(manualPick ?? '').includes('CUSTOM-ONLY-LLM'),
    JSON.stringify({ pick: (manualPick ?? '').slice(0, 120) }))
  await page.getByRole('button', { name: /取\s*消/ }).last().click()
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ state: 'hidden', timeout: 8000 })

  // 凭证失败与供应商/配方失败同口径：错误可见 + 保存禁用（不得静默预填/覆盖默认配方）
  await page.evaluate(async () => {
    const { credentialApi } = await import('/src/api/credentials.ts')
    credentialApi.list = async () => { throw new Error('credentials down') }
  })
  await page.locator('.cf-blocker').filter({ hasText: 'no_llm_model' }).first()
    .getByRole('button', { name: '配置模型' }).click()
  await page.getByText('模型配置加载失败').waitFor({ timeout: 8000 })
  const credFailUi = {
    alert: await page.getByText('模型配置加载失败').count(),
    saveDisabled: await page.getByRole('button', { name: '保存并绑定' }).isDisabled(),
  }
  // 重试必须刷新凭证并恢复预填（不是只重试供应商/配方）
  await page.evaluate(async () => {
    const { credentialApi } = await import('/src/api/credentials.ts')
    credentialApi.list = async () => [{ id: 1, user: 1, provider: 91, label: 'k', is_active: true }]
  })
  await page.locator('.ant-modal').getByRole('button', { name: /重\s*试/ }).click()
  await page.waitForFunction(() => {
    const btn = Array.from(document.querySelectorAll('.ant-modal button'))
      .find((b) => b.textContent?.includes('保存并绑定'))
    return btn instanceof HTMLButtonElement && !btn.disabled
  }, { timeout: 10000 })
  const credRetried = {
    alertGone: await page.getByText('模型配置加载失败').count() === 0,
    prefill: await page.locator('.ant-modal .ant-form-item').first().textContent(),
  }
  record('ui-quick-config-credentials-failure-blocks-save',
    credFailUi.alert >= 1 && credFailUi.saveDisabled && credRetried.alertGone &&
      (credRetried.prefill ?? '').includes('CUSTOM-ONLY-LLM'),
    JSON.stringify({ credFailUi, alertGone: credRetried.alertGone,
      prefill: (credRetried.prefill ?? '').slice(0, 120) }))
  await page.getByRole('button', { name: /取\s*消/ }).last().click()
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ state: 'hidden', timeout: 8000 })
  await page.evaluate(async () => {
    const { aiProviderApi, agentConfigApi } = await import('/src/api/resources.ts')
    const { credentialApi } = await import('/src/api/credentials.ts')
    aiProviderApi.list = window.__qcOrigProviderList
    agentConfigApi.list = window.__qcOrigConfigList
    credentialApi.list = window.__qcOrigCredList
    delete window.__qcBothProviders
  })

  // 一键配置：弹窗预填默认配方 → 保存 → 本剧绑定默认配方（页头 chip + API 读回）
  await openFlowWithScenario({ missingModels: ['llm'] })
  await page.locator('.cf-blocker').filter({ hasText: 'no_llm_model' }).first()
    .getByRole('button', { name: '配置模型' }).click()
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ timeout: 8000 })
  await page.waitForFunction(() => {
    const btn = Array.from(document.querySelectorAll('.ant-modal button'))
      .find((b) => b.textContent?.includes('保存并绑定'))
    return btn instanceof HTMLButtonElement && !btn.disabled
  }, { timeout: 10000 }).catch(() => undefined)
  const quickModal = {
    title: await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).count(),
    saveDisabled: await page.getByRole('button', { name: '保存并绑定' }).isDisabled(),
    switchAlert: await page.locator('.ant-modal').getByText('当前配方', { exact: false }).count(),
  }
  record('ui-quick-config-modal-opens-prefilled',
    quickModal.title >= 1 && !quickModal.saveDisabled && quickModal.switchAlert >= 1, JSON.stringify(quickModal))
  await page.getByRole('button', { name: '保存并绑定' }).click()
  // 保存成功必须关闭弹窗（design D6）：不吞超时
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ state: 'hidden', timeout: 8000 })
  const chipBound = await page.locator('.pd-head__chip--recipe').filter({ hasText: '默认配方' })
    .waitFor({ timeout: 8000 }).then(() => true).catch(() => false)
  const boundRecipe = await page.evaluate(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const play = await playsApi.get(3)
    return { name: play.agent_config?.name ?? null, id: play.agent_config?.id ?? null }
  })
  record('ui-quick-config-binds-default-recipe',
    chipBound && boundRecipe.name === '默认配方', JSON.stringify({ ...boundRecipe, chipBound }))

  // 加载窗口内手选 LLM，保存不得清空共享默认配方已有的 IMAGE/TTS：
  // 旧实现会在配方列表返回前允许保存且整体预填被手选短路 → PATCH null 清空。
  // 不整页刷新（mock db 是内存态）：沿用当前页刚保存的默认配方与 flow 场景。
  const raceSetup = await page.evaluate(async () => {
    const { aiProviderApi, agentConfigApi } = await import('/src/api/resources.ts')
    const configs = await agentConfigApi.list()
    const def = configs.find((c) => c.name === '默认配方')
    const models = (await aiProviderApi.list()).flatMap((p) => p.models)
    const image = models.find((m) => m.model_type === 'IMAGE' && m.is_active)
    const tts = models.find((m) => m.model_type === 'TTS' && m.is_active)
    const updated = def
      ? await agentConfigApi.patch(def.id, {
          llm_model_id: 1, image_model_id: image?.id ?? null, tts_model_id: tts?.id ?? null,
        })
      : null
    return {
      id: def?.id ?? null, llm: updated?.llm_model?.id ?? null,
      image: updated?.image_model?.id ?? null, tts: updated?.tts_model?.id ?? null,
    }
  })
  const raceBlocker = page.locator('.cf-blocker').filter({ hasText: 'no_llm_model' }).first()
  await raceBlocker.waitFor({ timeout: 8000 })
  await page.evaluate(async () => {
    const { agentConfigApi } = await import('/src/api/resources.ts')
    window.__qcOrigConfigList = agentConfigApi.list
    agentConfigApi.list = async () => {
      await new Promise((r) => setTimeout(r, 2000))
      return window.__qcOrigConfigList()
    }
  })
  await raceBlocker.getByRole('button', { name: '配置模型' }).click()
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ timeout: 8000 })
  // 配方列表尚在加载：先手选 GPT-4o（默认配方是 DeepSeek-V3 / id=1）
  await page.locator('.ant-modal .ant-select').first().click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: 'GPT-4o' }).waitFor({ timeout: 8000 })
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: 'GPT-4o' }).click()
  // 保存必须等预填就绪（配方/凭证加载完成）
  await page.waitForFunction(() => {
    const btn = Array.from(document.querySelectorAll('.ant-modal button'))
      .find((b) => b.textContent?.includes('保存并绑定'))
    return btn instanceof HTMLButtonElement && !btn.disabled
  }, { timeout: 15000 })
  await page.getByRole('button', { name: '保存并绑定' }).click()
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ state: 'hidden', timeout: 10000 })
  const raceSaved = await page.evaluate(async (recipeId) => {
    const { agentConfigApi } = await import('/src/api/resources.ts')
    const cfg = await agentConfigApi.get(recipeId)
    return { llm: cfg.llm_model?.id ?? null, image: cfg.image_model?.id ?? null, tts: cfg.tts_model?.id ?? null }
  }, raceSetup.id)
  await page.evaluate(async () => {
    const { agentConfigApi } = await import('/src/api/resources.ts')
    agentConfigApi.list = window.__qcOrigConfigList
  })
  record('ui-quick-config-manual-pick-save-preserves-other-models',
    raceSetup.id != null && raceSetup.llm === 1 && raceSetup.image != null && raceSetup.tts != null &&
      raceSaved.llm === 2 && raceSaved.image === raceSetup.image && raceSaved.tts === raceSetup.tts,
    JSON.stringify({ before: raceSetup, after: raceSaved }))

  // 清空配方后保存必须真的解绑：allowClear 给 undefined，JSON 会丢键导致静默 no-op
  await page.locator('.pd-head__actions').getByRole('button', { name: '更多操作' }).click()
  await page.locator('.ant-dropdown:visible .ant-dropdown-menu-item').filter({ hasText: '编辑制作规则' }).click()
  await page.locator('.ps-drawer .ant-drawer-body').waitFor({ timeout: 8000 })
  const recipeSelect = page.locator('.ps-drawer .ant-select').first()
  await recipeSelect.hover()
  await recipeSelect.locator('.ant-select-clear').click()
  await page.locator('.ps-drawer').getByRole('button', { name: /保\s*存/ }).click()
  await page.getByText('已保存', { exact: true }).last().waitFor({ timeout: 8000 })
  await page.locator('.ps-drawer .ant-drawer-body').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => undefined)
  const clearedRecipe = await page.evaluate(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const play = await playsApi.get(3)
    return play.agent_config?.id ?? null
  })
  record('ui-settings-clear-recipe-persists-null', clearedRecipe === null, String(clearedRecipe))

  // 保存失败不关闭弹窗：绑定 PATCH 失败必须保留用户选择并提示（不乐观更新）
  await openFlowWithScenario({ missingModels: ['llm'] })
  await page.evaluate(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    window.__qcOrigPlayUpdate = playsApi.update
    playsApi.update = async () => { throw new Error('bind failed') }
  })
  await page.locator('.cf-blocker').filter({ hasText: 'no_llm_model' }).first()
    .getByRole('button', { name: '配置模型' }).click()
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ timeout: 8000 })
  await page.waitForFunction(() => {
    const btn = Array.from(document.querySelectorAll('.ant-modal button'))
      .find((b) => b.textContent?.includes('保存并绑定'))
    return btn instanceof HTMLButtonElement && !btn.disabled
  }, { timeout: 10000 })
  await page.getByRole('button', { name: '保存并绑定' }).click()
  await page.getByText('保存模型配置失败').waitFor({ timeout: 8000 })
  const saveFailUi = {
    modalOpen: await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).isVisible(),
    saveEnabled: !(await page.getByRole('button', { name: '保存并绑定' }).isDisabled()),
  }
  record('ui-quick-config-save-failure-keeps-modal',
    saveFailUi.modalOpen && saveFailUi.saveEnabled, JSON.stringify(saveFailUi))
  await page.evaluate(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    playsApi.update = window.__qcOrigPlayUpdate
    delete window.__qcOrigPlayUpdate
  })
  await page.getByRole('button', { name: /取\s*消/ }).last().click()
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ state: 'hidden', timeout: 8000 })

  await openFlowWithScenario({ missingCredential: true })
  const credBlocker = page.locator('.cf-blocker').filter({ hasText: 'no_credential' }).first()
  const credActions = {
    credentials: await credBlocker.getByRole('button', { name: '配置凭证' }).count(),
    consoleCta: await credBlocker.getByRole('button', { name: '去控制台配置' }).count(),
  }
  record('ui-no-credential-config-action',
    credActions.credentials === 1 && credActions.consoleCta === 0,
    JSON.stringify(credActions))

  // 五步向导未选配方：提交前自动建/复用默认配方，create payload 必须带 agent_config_id
  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await page.locator('.cr-dock__input').waitFor({ state: 'visible', timeout: 20000 })
  await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const orig = http.post
    window.__spPlayCreatePayloads = []
    http.post = (url, data, config) => {
      if (url === '/plays/') window.__spPlayCreatePayloads.push(data)
      return orig(url, data, config)
    }
  })
  await page.getByLabel('故事梗概').fill('UI 默认配方自动绑定冒烟')
  await page.locator('.cr-dock__submit').click()
  await page.waitForURL(/\/plays\/\d+/, { timeout: 60000 }).catch(() => undefined)
  const autoRecipeCreate = await page.evaluate(() => ({
    payloads: window.__spPlayCreatePayloads ?? [],
    url: location.pathname,
  }))
  const autoRecipeConfigId = autoRecipeCreate.payloads[0]?.agent_config_id
  const autoRecipeBound = autoRecipeConfigId
    ? await page.evaluate(async (configId) => {
        const { agentConfigApi } = await import('/src/api/resources.ts')
        const cfg = await agentConfigApi.get(configId)
        return { name: cfg.name, llm: cfg.llm_model?.id ?? null }
      }, autoRecipeConfigId)
    : null
  record('ui-create-auto-default-recipe-bound',
    /\/plays\/\d+/.test(autoRecipeCreate.url) &&
    typeof autoRecipeConfigId === 'number' &&
    autoRecipeBound?.name === '默认配方' && autoRecipeBound?.llm != null,
    JSON.stringify({ url: autoRecipeCreate.url, configId: autoRecipeConfigId ?? null, recipe: autoRecipeBound }))

  // 无可用模型兜底：不建空配方、不阻断建剧（agent_config_id 为空）
  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await page.locator('.cr-dock__input').waitFor({ state: 'visible', timeout: 20000 })
  await page.evaluate(async () => {
    const { aiProviderApi } = await import('/src/api/resources.ts')
    aiProviderApi.list = async () => []
    const { http } = await import('/src/api/client.ts')
    const orig = http.post
    window.__spNoModelPayloads = []
    http.post = (url, data, config) => {
      if (url === '/plays/') window.__spNoModelPayloads.push(data)
      return orig(url, data, config)
    }
  })
  await page.getByLabel('故事梗概').fill('UI 无模型建剧兜底冒烟')
  await page.locator('.cr-dock__submit').click()
  await page.waitForURL(/\/plays\/\d+/, { timeout: 60000 }).catch(() => undefined)
  const noModelWarning = await page.getByText('未找到可用模型', { exact: false }).count()
  const noModelCreate = await page.evaluate(() => {
    const payload = window.__spNoModelPayloads?.[0] ?? null
    return {
      url: location.pathname,
      agent_config_id: payload?.agent_config_id ?? null,
      creator_flow: payload?.creator_flow ?? null,
    }
  })
  record('ui-create-no-models-still-creates',
    /\/plays\/\d+/.test(noModelCreate.url) &&
      noModelCreate.agent_config_id == null && noModelCreate.creator_flow === true &&
      noModelWarning >= 1,
    JSON.stringify({ ...noModelCreate, noModelWarning }))

  // 可用性挑选分支：属主 + 启用凭证的 custom 可用；无凭证/他人 custom/平台无 Key 不可用
  const defaultPick = await page.evaluate(async () => {
    const { pickDefaultModelIds } = await import('/src/api/agentConfigDefaults.ts')
    const mk = (id, visibility, hasKey, createdBy) => ({
      id, name: `P${id}`, provider_type: 'LLM', adapter_type: 'x', base_url: '',
      api_protocol: null, protocol_config: {}, api_key_encrypted: '', has_key: hasKey,
      visibility, created_by: createdBy, is_active: true, priority: 1,
      rate_limit: {}, timeout_seconds: 60, retry_count: 3, service_fee_per_call: null,
      models: [{
        id: id * 10, provider: id, model_name: `m${id}`, display_name: `M${id}`, model_type: 'LLM',
        api_protocol: null, capabilities: {}, cost_config: {}, is_active: true, created_at: '',
      }],
      created_at: '',
    })
    return {
      ownedWithCredential: pickDefaultModelIds([mk(91, 'custom', false, 2)], 2, new Set([91])).llm_model_id,
      ownedNoCredential: pickDefaultModelIds([mk(91, 'custom', false, 2)], 2, new Set()).llm_model_id,
      foreign: pickDefaultModelIds([mk(92, 'custom', false, 1)], 2, new Set([92])).llm_model_id,
      platformNoKey: pickDefaultModelIds([mk(93, 'platform', false, null)], 2, new Set()).llm_model_id,
      platformWithKey: pickDefaultModelIds([mk(94, 'platform', true, null)], 2, new Set()).llm_model_id,
    }
  })
  record('default-pick-model-usability-branches',
    defaultPick.ownedWithCredential === 910 && defaultPick.ownedNoCredential == null &&
      defaultPick.foreign == null && defaultPick.platformNoKey == null &&
      defaultPick.platformWithKey === 940,
    JSON.stringify(defaultPick))

  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await page.locator('.cr-dock__input').waitFor({ state: 'visible', timeout: 20000 })
  await page.locator('.cr-advanced__toggle').click()
  // 显式选择配方入口：展开项目设置后才拉取配方列表（manual + deps）
  await page.locator('.cr-advanced__field').filter({ hasText: '智能体配方' }).locator('.ant-select').click()
  await page.locator('.ant-select-item-option').first().waitFor({ timeout: 8000 }).catch(() => undefined)
  const recipeOptionCount = await page.locator('.ant-select-item-option').count()
  record('ui-create-recipe-options-loaded', recipeOptionCount >= 2, String(recipeOptionCount))
  await page.keyboard.press('Escape')
  await page.getByRole('radio', { name: '自动推进' }).click()
  await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const orig = http.post
    window.__spAutoFlowPayloads = []
    http.post = (url, data, config) => {
      if (url === '/plays/') window.__spAutoFlowPayloads.push(data)
      return orig(url, data, config)
    }
  })
  await page.getByLabel('故事梗概').fill('UI 自动推进回归冒烟')
  await page.locator('.cr-dock__submit').click()
  await page.waitForURL(/\/console\/\d+/, { timeout: 60000 }).catch(() => undefined)
  record('ui-auto-flow-still-goes-console', /\/console\/\d+/.test(page.url()), page.url())
  const autoFlow = await page.evaluate(async () => {
    const { agentConfigApi } = await import('/src/api/resources.ts')
    const payload = window.__spAutoFlowPayloads?.[0] ?? null
    const defaults = (await agentConfigApi.list()).filter((c) => c.name === '默认配方')
    return { creator_flow: payload?.creator_flow ?? null, agent_config_id: payload?.agent_config_id ?? null, defaults: defaults.length }
  })
  record('ui-auto-flow-skips-default-recipe',
    autoFlow.creator_flow === false && autoFlow.agent_config_id == null && autoFlow.defaults === 0,
    JSON.stringify(autoFlow))

  // 刷新后的归属：billingMock 回落默认 admin，POST /agent-configs/ 的 created_by 必须取认证用户
  // 注意 context 有注入 ADMIN 的 initScript，这里追加一个用户 2 的脚本覆盖（后续导航生效）
  await context.addInitScript(() => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', user: { id: 2, username: 'user2', is_platform_admin: false } }, version: 0,
    }))
  })
  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await page.locator('.cr-dock__input').waitFor({ state: 'visible', timeout: 20000 })
  const refreshedOwner = await page.evaluate(async () => {
    const { agentConfigApi } = await import('/src/api/resources.ts')
    const { playsApi } = await import('/src/api/plays.ts')
    const { flowApi } = await import('/src/api/flow.ts')
    const cfg = await agentConfigApi.create({ name: '刷新归属冒烟' })
    const play = await playsApi.create({
      title: '刷新归属剧', synopsis: '', genre: '测试',
      redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE', creator_flow: true,
    })
    // 归属写入与权限判定必须同一用户：刷新后 billingMock 回落 admin，但持久态是 user2。
    // PATCH 属 manage 层（owner），flow 读要求 active 成员——两者都必须按 user2 放行。
    const patched = await playsApi.update(play.id, { title: '刷新归属剧（属主改）' })
    const flow = await flowApi.get(play.id)
    return {
      configCreatedBy: cfg.created_by,
      playCreatedBy: play.created_by,
      owner: play.members?.find((m) => m.role === 'owner')?.user ?? null,
      patchTitle: patched.title,
      flowSteps: flow.steps.length,
    }
  })
  record('mock-created-by-uses-auth-user-after-refresh',
    refreshedOwner.configCreatedBy === 2 && refreshedOwner.playCreatedBy === 2 && refreshedOwner.owner === 2 &&
      refreshedOwner.patchTitle === '刷新归属剧（属主改）' && refreshedOwner.flowSteps === 5,
    JSON.stringify(refreshedOwner))

  // 建剧自动准备：凭证请求失败时按严格口径（空集）排除 custom，不 POST 必然 400 的配方
  const ensureStrict = await page.evaluate(async () => {
    const { aiProviderApi, agentConfigApi } = await import('/src/api/resources.ts')
    const { credentialApi } = await import('/src/api/credentials.ts')
    const { ensureDefaultRecipeForNewPlay } = await import('/src/api/agentConfigDefaults.ts')
    const custom = {
      id: 91, name: 'P91', provider_type: 'LLM', adapter_type: 'x', base_url: '',
      api_protocol: null, protocol_config: {}, api_key_encrypted: '', has_key: false,
      visibility: 'custom', created_by: 2, is_active: true, priority: 1,
      rate_limit: {}, timeout_seconds: 60, retry_count: 3, service_fee_per_call: null,
      models: [{
        id: 910, provider: 91, model_name: 'm91', display_name: 'M91', model_type: 'LLM',
        api_protocol: null, capabilities: {}, cost_config: {}, is_active: true, created_at: '',
      }],
      created_at: '',
    }
    aiProviderApi.list = async () => [custom]
    credentialApi.list = async () => { throw new Error('credentials down') }
    const recipe = await ensureDefaultRecipeForNewPlay(2)
    const defaults = (await agentConfigApi.list()).filter((c) => c.name === '默认配方').length
    return { recipe: recipe === null ? null : recipe.name, defaults }
  })
  record('default-recipe-skips-custom-when-credentials-unknown',
    ensureStrict.recipe === null && ensureStrict.defaults === 0, JSON.stringify(ensureStrict))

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
