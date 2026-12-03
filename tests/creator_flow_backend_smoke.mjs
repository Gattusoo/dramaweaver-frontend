/**
 * 创作者五步流程真实后端验收（tasks 11.2）：隔离 Django + 临时 sqlite + 真实 HTTP。
 *
 * 前置：
 *   "D:/pythonproject/ShortPlayGenerating/.venv/Scripts/python.exe" -I tests/smoke_creator_flow.py \
 *     "D:/pythonproject/ShortPlayGenerating" 8013
 *
 * 覆盖（后端代码契约，不是 mock）：
 *   - creator_flow=true 建剧默认：单集 / Episode1 / audit_mode=NONE / auto_advance=false / owner 成员
 *   - creator_flow 仅创建可写，PATCH 拒绝；旧客户端创建不受影响
 *   - flow GET：五步顺序、投影状态、episode 为 Episode 主键 id
 *   - script run：202 派发 → running；重复 run 409 active_task；viewer 403 / 非成员 404 / 匿名 401
 *   - 剧本 import / draft GET / PUT：201、版本递增、version_conflict、invalid_script、
 *     scene_removal_conflict（refs.scenes）与 confirm_remove=true
 *   - cast：真实建角色 + 默认声线（FEMALE/MALE 自动分配，UNKNOWN 不猜测）、不重复建同名角色
 *   - 冻结：4003 play_frozen（run/import/draft 写），解冻恢复
 *   - voice-profiles：已认证创作者可读、写 403（CharacterList 正常调用契约）
 *   - TTS 可选（D-020）：flow 顶层 tts_enabled、完整 gen_params 合并、cast no_voice 只 warning、
 *     缺 TTS 模型 assets 完成、tts_failed 关闭后恢复、missing_audio 不阻塞静音 compose
 *
 * 说明：Celery 传输 stub，真实 worker 未在隔离进程内运行（11.7 另记 blocked）。
 * 用法：node tests/creator_flow_backend_smoke.mjs [backend-url]
 */
const BACKEND = process.argv[2] ?? 'http://127.0.0.1:8013'
const PASSWORD = 'Local-CreatorFlow-2026!'

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

async function waitHealthy() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${BACKEND}/__smoke__/health`)
      if (res.ok) return
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`后端未就绪：${BACKEND}`)
}

async function login(username) {
  const res = await fetch(`${BACKEND}/api/auth/login/`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }),
  })
  const body = await res.json()
  const data = body?.data
  if (!data?.access) throw new Error(`登录失败 ${username}: ${JSON.stringify(body)}`)
  return { token: data.access, user: data.user }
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

async function grant(playId, username, role) {
  const res = await fetch(`${BACKEND}/__smoke__/grant`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ play_id: playId, username, role }),
  })
  if (!res.ok) throw new Error(`grant failed: ${await res.text()}`)
}

const dbState = async () => (await (await fetch(`${BACKEND}/__smoke__/db`)).json())
const codesOf = (body) => (body?.blockers ?? []).map((b) => b.code)
async function smokePost(path, payload) {
  const res = await fetch(`${BACKEND}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  return { status: res.status, body }
}

const SCRIPT_TEXT = [
  '第1场 夜 办公室',
  '林晚：这份合同，你签还是不签？',
  '顾承泽：你以为你还能逃吗？',
  '第2场 日 走廊',
  '顾承泽：站住。',
  '林晚：我们没什么好谈的。',
].join('\n')

await waitHealthy()
const owner = await login('smoke_cf_owner')
const editor = await login('smoke_cf_editor')
const viewer = await login('smoke_cf_viewer')
const stranger = await login('smoke_cf_stranger')
const admin = await login('smoke_cf_admin')
const OWNER_ID = owner.user.id

// ── 1. 建剧契约 ──────────────────────────────────────────────────────────
const cfgRes = await api(owner.token, 'GET', '/agent-configs/')
const configId = (cfgRes.body?.data?.results ?? cfgRes.body?.data ?? [])[0]?.id
record('seed: 平台配方可读', cfgRes.status === 200 && Number.isInteger(configId), String(configId))

const createA = await api(owner.token, 'POST', '/plays/', {
  title: 'CF 真实后端 A', synopsis: 'creator flow 真实链路', genre: '霸总',
  redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
  creator_flow: true, agent_config_id: configId,
})
const playA = createA.body?.data
record('create: 201 + 单集 + Episode1 + NONE + auto_advance=false',
  createA.status === 201 && playA?.total_episodes === 1 && playA?.episodes?.length === 1 &&
  playA?.audit_mode === 'NONE' && playA?.gen_params?.auto_advance === false,
  JSON.stringify({ status: createA.status, total: playA?.total_episodes, eps: playA?.episodes?.length, audit: playA?.audit_mode, gp: playA?.gen_params }))
record('create: creator_flow 不回显', playA && !Object.prototype.hasOwnProperty.call(playA, 'creator_flow'))

const patchFlag = await api(owner.token, 'PATCH', `/plays/${playA.id}/`, { creator_flow: true })
record('update: creator_flow 只写，PATCH 400', patchFlag.status === 400, String(patchFlag.status))

const legacy = await api(owner.token, 'POST', '/plays/', { title: 'CF 旧客户端' })
record('legacy create: 默认 10 集且不自动建分集',
  legacy.status === 201 && legacy.body?.data?.total_episodes === 10 && legacy.body?.data?.episodes?.length === 0 &&
  !Object.prototype.hasOwnProperty.call(legacy.body?.data?.gen_params ?? {}, 'auto_advance'),
  JSON.stringify({ total: legacy.body?.data?.total_episodes, eps: legacy.body?.data?.episodes?.length }))

const episodeA = playA.episodes[0].id

// ── 2. flow 投影 ─────────────────────────────────────────────────────────
const flowA = await api(owner.token, 'GET', `/plays/${playA.id}/flow/`)
const flowABody = flowA.body?.data
record('flow: 200 + 五步顺序 + episode=主键 id',
  flowA.status === 200 && flowABody?.steps?.map((s) => s.id).join(',') === 'script,cast,storyboard,assets,compose' &&
  flowABody?.episode === episodeA && flowABody?.auto_advance === false,
  JSON.stringify({ episode: flowABody?.episode, steps: flowABody?.steps?.map((s) => s.id) }))
const scriptA = flowABody?.steps?.find((s) => s.id === 'script')
record('flow: 新剧 script ready/generate_outline，cast locked/no_script',
  scriptA?.status === 'ready' && scriptA?.next_action === 'generate_outline' &&
  flowABody?.steps?.find((s) => s.id === 'cast')?.blockers?.some((b) => b.code === 'no_script'),
  JSON.stringify({ script: scriptA?.status, cast: flowABody?.steps?.find((s) => s.id === 'cast')?.status }))

const flowExplicitEp = await api(owner.token, 'GET', `/plays/${playA.id}/flow/?episode=${episodeA}`)
record('flow: ?episode 接受 Episode 主键 id', flowExplicitEp.status === 200 && flowExplicitEp.body?.data?.episode === episodeA)

// ── 3. run 派发 + active_task + 权限 ─────────────────────────────────────
const runScript = await api(owner.token, 'POST', `/plays/${playA.id}/flow/script/run/`, {})
const dispatched = runScript.body?.data?.dispatched ?? []
record('run script: 202 + dispatched task + flow running',
  runScript.status === 202 && runScript.body?.data?.noop === false && dispatched.length >= 1 &&
  runScript.body?.data?.flow?.steps?.find((s) => s.id === 'script')?.status === 'running',
  JSON.stringify({ status: runScript.status, tasks: dispatched.map((d) => d.task_type) }))
const taskCount0 = (await dbState()).tasks.filter((t) => t.play_id === playA.id).length
record('run script: TaskRecord 真实落库（stub 传输）', taskCount0 >= 1, String(taskCount0))

const runAgain = await api(owner.token, 'POST', `/plays/${playA.id}/flow/script/run/`, {})
record('run script: 重复 run 409 active_task',
  runAgain.status === 409 && runAgain.body?.reason === 'active_task',
  JSON.stringify({ status: runAgain.status, reason: runAgain.body?.reason }))

const flowRunning = await api(owner.token, 'GET', `/plays/${playA.id}/flow/`)
record('flow: GET 反映 running', flowRunning.body?.data?.steps?.find((s) => s.id === 'script')?.status === 'running')

await grant(playA.id, 'smoke_cf_viewer', 'viewer')
await grant(playA.id, 'smoke_cf_editor', 'editor')
const viewerRead = await api(viewer.token, 'GET', `/plays/${playA.id}/flow/`)
record('viewer: GET flow 200（只读可见）', viewerRead.status === 200, String(viewerRead.status))
const viewerRun = await api(viewer.token, 'POST', `/plays/${playA.id}/flow/script/run/`, {})
record('viewer: run 403（非属主写拒绝，业务码由全局权限中间件给出）',
  viewerRun.status === 403,
  JSON.stringify({ status: viewerRun.status, code: viewerRun.body?.code }))

const strangerRead = await api(stranger.token, 'GET', `/plays/${playA.id}/flow/`)
record('非成员: flow 404 不泄露', strangerRead.status === 404, String(strangerRead.status))
const anonRead = await api(null, 'GET', `/plays/${playA.id}/flow/`)
record('匿名: flow 401', anonRead.status === 401, String(anonRead.status))

const editorRead = await api(editor.token, 'GET', `/plays/${playA.id}/flow/`)
record('editor: GET flow 200', editorRead.status === 200, String(editorRead.status))

// ── 4. Play B：剧本 import / draft 冲突 / cast ───────────────────────────
const createB = await api(owner.token, 'POST', '/plays/', {
  title: 'CF 真实后端 B', synopsis: '剧本与角色链路', genre: '霸总',
  redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
  creator_flow: true, agent_config_id: configId,
})
const playB = createB.body?.data
await grant(playB.id, 'smoke_cf_editor', 'editor')
await grant(playB.id, 'smoke_cf_viewer', 'viewer')

const imported = await api(owner.token, 'POST', `/plays/${playB.id}/flow/script/import/`, { text: SCRIPT_TEXT })
const importData = imported.body?.data
record('import: 201 + 版本/场景/角色 + 三组别名',
  imported.status === 201 && importData?.version === 1 && importData?.draft?.scenes?.length === 2 &&
  importData?.draft?.characters?.length === 2 && importData?.asset_id === importData?.script_asset,
  JSON.stringify({ status: imported.status, version: importData?.version, scenes: importData?.draft?.scenes?.length }))

const draftGet = await api(owner.token, 'GET', `/plays/${playB.id}/flow/script/draft/`)
const draftData = draftGet.body?.data
record('draft GET: invalid=false + text + draft',
  draftGet.status === 200 && draftData?.invalid === false && draftData?.draft?.scenes?.length === 2 &&
  typeof draftData?.text === 'string' && draftData.text.length > 0,
  JSON.stringify({ version: draftData?.version, invalid: draftData?.invalid }))

const editedDraft = JSON.parse(JSON.stringify(draftData.draft))
editedDraft.scenes[0].location = '顶层办公室'
editedDraft.characters[0].gender_hint = 'FEMALE'
editedDraft.characters[1].gender_hint = 'MALE'
const save1 = await api(owner.token, 'PUT', `/plays/${playB.id}/flow/script/draft/`, {
  expected_version: draftData.version,
  draft: editedDraft,
  episode: playB.episodes[0].id,
})
record('draft PUT: 200 + 版本递增 + 修改落库',
  save1.status === 200 && save1.body?.data?.version === draftData.version + 1 &&
  save1.body?.data?.draft?.scenes?.[0]?.location === '顶层办公室',
  JSON.stringify({ status: save1.status, version: save1.body?.data?.version }))

const conflict = await api(owner.token, 'PUT', `/plays/${playB.id}/flow/script/draft/`, {
  expected_version: draftData.version, draft: editedDraft,
})
record('draft PUT: 旧版本 409 version_conflict',
  conflict.status === 409 && conflict.body?.reason === 'version_conflict',
  JSON.stringify({ status: conflict.status, reason: conflict.body?.reason }))

// 给第 2 场挂一个镜头，触发“删除有下游的场景需确认”的真实分支
const addShot = await fetch(`${BACKEND}/__smoke__/shot`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ episode_id: playB.episodes[0].id, scene_number: 2 }),
})
record('seed: 第 2 场挂镜头（用于删除冲突）', addShot.ok, String(addShot.status))

const removalDraft = JSON.parse(JSON.stringify(save1.body.data.draft))
removalDraft.scenes = removalDraft.scenes.filter((s) => s.scene_number === 1)
const removal = await api(owner.token, 'PUT', `/plays/${playB.id}/flow/script/draft/`, {
  expected_version: save1.body.data.version, draft: removalDraft,
})
record('draft PUT: 删除场景 409 scene_removal_conflict + refs.scenes',
  removal.status === 409 && removal.body?.reason === 'scene_removal_conflict' &&
  Array.isArray(removal.body?.blockers?.[0]?.refs?.scenes) && removal.body.blockers[0].refs.scenes.includes(2),
  JSON.stringify({ status: removal.status, refs: removal.body?.blockers?.[0]?.refs }))

const removalConfirm = await api(owner.token, 'PUT', `/plays/${playB.id}/flow/script/draft/`, {
  expected_version: save1.body.data.version, draft: removalDraft, confirm_remove: true,
})
record('draft PUT: confirm_remove=true 删除成功 + removed_scene_numbers',
  removalConfirm.status === 200 && removalConfirm.body?.data?.removed_scene_numbers?.includes(2),
  JSON.stringify({ status: removalConfirm.status, removed: removalConfirm.body?.data?.removed_scene_numbers }))

const invalidImport = await api(owner.token, 'POST', `/plays/${playB.id}/flow/script/import/`, { text: '   ' })
record('import: 空剧本 400 invalid_script + blockers',
  invalidImport.status === 400 && invalidImport.body?.reason === 'invalid_script' &&
  codesOf(invalidImport.body).includes('invalid_script'),
  JSON.stringify({ status: invalidImport.status, reason: invalidImport.body?.reason }))

const castRun = await api(owner.token, 'POST', `/plays/${playB.id}/flow/cast/run/`, {})
const castData = castRun.body?.data
const playBAfterCast = (await api(owner.token, 'GET', `/plays/${playB.id}/`)).body?.data
record('cast: 真实建角色 + created_character_ids（同步建角色，无付费派发时 200 noop）',
  [200, 202].includes(castRun.status) && (castData?.created_character_ids ?? []).length === 2 &&
  playBAfterCast?.characters?.length === 2,
  JSON.stringify({ status: castRun.status, created: castData?.created_character_ids?.length, characters: playBAfterCast?.characters?.length }))
const voiceByGender = (playBAfterCast?.characters ?? []).map((c) => ({ name: c.name, voice: c.voice_profile?.name ?? null }))
record('cast: FEMALE/MALE 自动分配默认声线',
  voiceByGender.filter((c) => c.voice).length === 2,
  JSON.stringify(voiceByGender))

const castAgain = await api(owner.token, 'POST', `/plays/${playB.id}/flow/cast/run/`, {})
record('cast: 重复 run 不重复建角色（active_task 或 noop）',
  (castAgain.status === 409 && castAgain.body?.reason === 'active_task') ||
  (castAgain.status === 200 && castAgain.body?.data?.noop === true),
  JSON.stringify({ status: castAgain.status, reason: castAgain.body?.reason }))
const playBAfterAgain = (await api(owner.token, 'GET', `/plays/${playB.id}/`)).body?.data
record('cast: 角色总数仍为 2（同名 upsert）', playBAfterAgain?.characters?.length === 2,
  String(playBAfterAgain?.characters?.length))

// 编辑器可写：更新剧本简介（不改 draft，避开 active 任务）
const editorSave = await api(editor.token, 'PUT', `/plays/${playB.id}/flow/script/draft/`, {
  expected_version: removalConfirm.body.data.version,
  draft: removalConfirm.body.data.draft,
})
record('editor: draft PUT 200（可写成员）', editorSave.status === 200, String(editorSave.status))
const viewerSave = await api(viewer.token, 'PUT', `/plays/${playB.id}/flow/script/draft/`, {
  expected_version: editorSave.body?.data?.version,
  draft: editorSave.body?.data?.draft,
})
record('viewer: draft PUT 403', viewerSave.status === 403,
  JSON.stringify({ status: viewerSave.status, code: viewerSave.body?.code }))

// ── 5. 冻结 4003：run/import/draft 写全部拒绝 ────────────────────────────
const freeze = await api(admin.token, 'POST', `/admin/plays/${playB.id}/freeze/`, { reason: '真实后端冻结验收' })
record('freeze: 管理员冻结 200', freeze.status === 200, String(freeze.status))
const frozenFlow = await api(owner.token, 'GET', `/plays/${playB.id}/flow/`)
const frozenScript = frozenFlow.body?.data?.steps?.find((s) => s.id === 'script')
record('frozen: flow 每步 blocker=frozen，投影状态不强行改写',
  frozenFlow.status === 200 && frozenScript?.blockers?.some((b) => b.code === 'frozen') &&
  frozenScript?.status === 'done',
  JSON.stringify({ status: frozenScript?.status, codes: codesOf(frozenScript) }))

const frozenRun = await api(owner.token, 'POST', `/plays/${playB.id}/flow/cast/run/`, {})
record('frozen: run 403/4003 play_frozen',
  frozenRun.status === 403 && frozenRun.body?.code === 4003 && frozenRun.body?.reason === 'play_frozen',
  JSON.stringify({ status: frozenRun.status, code: frozenRun.body?.code, reason: frozenRun.body?.reason }))
const frozenImport = await api(owner.token, 'POST', `/plays/${playB.id}/flow/script/import/`, { text: SCRIPT_TEXT })
record('frozen: import 403/4003', frozenImport.status === 403 && frozenImport.body?.code === 4003,
  JSON.stringify({ status: frozenImport.status, code: frozenImport.body?.code }))
const frozenSave = await api(owner.token, 'PUT', `/plays/${playB.id}/flow/script/draft/`, {
  expected_version: editorSave.body?.data?.version, draft: editorSave.body?.data?.draft,
})
record('frozen: draft PUT 403/4003', frozenSave.status === 403 && frozenSave.body?.code === 4003,
  JSON.stringify({ status: frozenSave.status, code: frozenSave.body?.code }))

const unfreeze = await api(admin.token, 'POST', `/admin/plays/${playB.id}/unfreeze/`, {})
record('unfreeze: 200', unfreeze.status === 200, String(unfreeze.status))

// ── 6. 声线目录：读开放、写仅管理员 ──────────────────────────────────────
const voices = await api(owner.token, 'GET', '/voice-profiles/')
const voiceRows = voices.body?.data?.results ?? voices.body?.data ?? []
record('voice-profiles: 创作者可读（CharacterList 正常调用）',
  voices.status === 200 && Array.isArray(voiceRows) && voiceRows.length >= 2,
  JSON.stringify({ status: voices.status, count: voiceRows.length }))
const voiceWrite = await api(owner.token, 'POST', '/voice-profiles/', {
  name: 'x', gender: 'FEMALE', provider: voiceRows[0]?.provider, voice_id: 'x',
})
record('voice-profiles: 创作者写 403', voiceWrite.status === 403, String(voiceWrite.status))

// ── 7. 无模型玩家：script locked 且 run 不派发 ──────────────────────────
const noCfgPlay = await api(owner.token, 'POST', '/plays/', {
  title: 'CF 无配方', synopsis: '', genre: '霸总',
  redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE', creator_flow: true,
})
const noCfgId = noCfgPlay.body?.data?.id
const noCfgFlow = await api(owner.token, 'GET', `/plays/${noCfgId}/flow/`)
const noCfgScript = noCfgFlow.body?.data?.steps?.find((s) => s.id === 'script')
record('no agent_config: script locked/no_llm_model',
  noCfgScript?.status === 'locked' && codesOf(noCfgScript).includes('no_llm_model'),
  JSON.stringify({ status: noCfgScript?.status, codes: codesOf(noCfgScript) }))
const beforeNoCfgTasks = (await dbState()).tasks.filter((t) => t.play_id === noCfgId).length
const noCfgRun = await api(owner.token, 'POST', `/plays/${noCfgId}/flow/script/run/`, {})
const afterNoCfgTasks = (await dbState()).tasks.filter((t) => t.play_id === noCfgId).length
record('no agent_config: run 400 flow_blocked 不建 TaskRecord',
  noCfgRun.status === 400 && noCfgRun.body?.reason === 'flow_blocked' &&
  codesOf(noCfgRun.body).includes('no_llm_model') && beforeNoCfgTasks === afterNoCfgTasks,
  JSON.stringify({ status: noCfgRun.status, reason: noCfgRun.body?.reason, before: beforeNoCfgTasks, after: afterNoCfgTasks }))

// ── 7b. TTS 可选化（后端 D-020）──────────────────────────────────────────
const cfgAll = await api(owner.token, 'GET', '/agent-configs/')
const cfgRows = cfgAll.body?.data?.results ?? cfgAll.body?.data ?? []
const noTtsConfigId = cfgRows.find((c) => c.name === 'CF 无 TTS 配方')?.id
record('seed: 无 TTS 配方可读', Number.isInteger(noTtsConfigId), String(noTtsConfigId))

// TTS 关闭：flow 顶层字段、asssets/compose estimate、gen_params 完整合并
const ttsOffPlay = await api(owner.token, 'POST', '/plays/', {
  title: 'CF TTS 关闭', synopsis: 'TTS 可选真实验收', genre: '霸总',
  redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
  creator_flow: true, agent_config_id: configId,
})
const ttsOffPlayId = ttsOffPlay.body?.data?.id
const flowTtsDefault = await api(owner.token, 'GET', `/plays/${ttsOffPlayId}/flow/`)
record('tts: flow 顶层 tts_enabled 缺省 true',
  flowTtsDefault.status === 200 && flowTtsDefault.body?.data?.tts_enabled === true,
  JSON.stringify({ status: flowTtsDefault.status, tts: flowTtsDefault.body?.data?.tts_enabled }))
const ttsOffPatch = await api(owner.token, 'PATCH', `/plays/${ttsOffPlayId}/`, {
  gen_params: { ...(ttsOffPlay.body?.data?.gen_params ?? {}), tts_enabled: false },
})
record('tts: PATCH 合并完整 gen_params 且保留 auto_advance',
  ttsOffPatch.status === 200 &&
  ttsOffPatch.body?.data?.gen_params?.tts_enabled === false &&
  ttsOffPatch.body?.data?.gen_params?.auto_advance === false,
  JSON.stringify(ttsOffPatch.body?.data?.gen_params))
const flowTtsOff = await api(owner.token, 'GET', `/plays/${ttsOffPlayId}/flow/`)
const ttsOffSteps = Object.fromEntries((flowTtsOff.body?.data?.steps ?? []).map((s) => [s.id, s]))
record('tts: flow tts_enabled=false 且 assets/compose tts_seconds=0',
  flowTtsOff.status === 200 &&
  flowTtsOff.body?.data?.tts_enabled === false &&
  ttsOffSteps.assets?.estimate?.tts_seconds === 0 &&
  ttsOffSteps.compose?.estimate?.tts_seconds === 0,
  JSON.stringify({ tts: flowTtsOff.body?.data?.tts_enabled, assets: ttsOffSteps.assets?.estimate, compose: ttsOffSteps.compose?.estimate }))

// 缺声线：cast 不再阻塞，仅 warning；真实建角色
const voicePlay = await api(owner.token, 'POST', '/plays/', {
  title: 'CF 缺声线', synopsis: 'no_voice 告警验收', genre: '霸总',
  redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
  creator_flow: true, agent_config_id: configId,
})
const voicePlayId = voicePlay.body?.data?.id
const voiceEpisode = voicePlay.body?.data?.episodes?.[0]?.id
await api(owner.token, 'POST', `/plays/${voicePlayId}/flow/script/import/`, { text: SCRIPT_TEXT })
const voiceFlowBefore = await api(owner.token, 'GET', `/plays/${voicePlayId}/flow/`)
const voiceCast = await api(owner.token, 'POST', `/plays/${voicePlayId}/flow/cast/run/`, {})
const voiceFlowAfter = await api(owner.token, 'GET', `/plays/${voicePlayId}/flow/`)
const voiceCastStep = voiceFlowAfter.body?.data?.steps?.find((s) => s.id === 'cast')
record('cast: no_voice 只 warning，200/202 且无 flow_blocked',
  [200, 202].includes(voiceCast.status) &&
  voiceCast.body?.reason !== 'flow_blocked' &&
  voiceCastStep?.status === 'done' &&
  (voiceCastStep?.warnings ?? []).some((w) => w.code === 'no_voice') &&
  !codesOf(voiceCastStep).includes('no_voice'),
  JSON.stringify({ status: voiceCast.status, cast: voiceCastStep?.status, warnings: (voiceCastStep?.warnings ?? []).map((w) => w.code), beforeBlockers: codesOf(voiceFlowBefore.body?.data?.steps?.find((s) => s.id === 'cast')) }))

// 缺 TTS 模型：assets 可完成（图片+字幕），no_tts_model 只 warning
async function prepareAssetsPlay(title, config, withVoice = false) {
  const created = await api(owner.token, 'POST', '/plays/', {
    title, synopsis: 'TTS assets 真实验收', genre: '霸总',
    redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
    creator_flow: true, agent_config_id: config,
  })
  const id = created.body?.data?.id
  const episode = created.body?.data?.episodes?.[0]?.id
  await api(owner.token, 'POST', `/plays/${id}/flow/script/import/`, { text: SCRIPT_TEXT })
  if (withVoice) {
    const draft = (await api(owner.token, 'GET', `/plays/${id}/flow/script/draft/`)).body?.data
    const edited = JSON.parse(JSON.stringify(draft.draft))
    edited.characters[0].gender_hint = 'FEMALE'
    edited.characters[1].gender_hint = 'MALE'
    await api(owner.token, 'PUT', `/plays/${id}/flow/script/draft/`, {
      expected_version: draft.version, draft: edited, episode,
    })
  }
  await api(owner.token, 'POST', `/plays/${id}/flow/cast/run/`, {})
  const playAfterCast = (await api(owner.token, 'GET', `/plays/${id}/`)).body?.data
  const characterId = playAfterCast?.characters?.[0]?.id
  // 两场各加一个有对白的镜头（真实 Shot 行），再用 smoke 端点铺图片与字幕
  await smokePost('/__smoke__/shot', {
    episode_id: episode, scene_number: 1, dialogue: '这份合同，你签还是不签？', character_id: characterId,
  })
  await smokePost('/__smoke__/shot', {
    episode_id: episode, scene_number: 2, dialogue: '你以为你还能逃吗？', character_id: characterId,
  })
  await smokePost('/__smoke__/seed-assets', { episode_id: episode })
  return { id, episode, characterId }
}

const noTtsPlay = await prepareAssetsPlay('CF 缺 TTS 模型', noTtsConfigId)
const noTtsFlow = await api(owner.token, 'GET', `/plays/${noTtsPlay.id}/flow/`)
const noTtsAssets = noTtsFlow.body?.data?.steps?.find((s) => s.id === 'assets')
record('tts: 缺 TTS 模型时 assets 由图片+字幕完成，只 warning',
  noTtsFlow.status === 200 &&
  noTtsAssets?.status === 'done' &&
  (noTtsAssets?.warnings ?? []).some((w) => w.code === 'no_tts_model') &&
  !codesOf(noTtsAssets).includes('no_tts_model'),
  JSON.stringify({ status: noTtsAssets?.status, warnings: (noTtsAssets?.warnings ?? []).map((w) => w.code), blockers: codesOf(noTtsAssets) }))

// TTS 失败：assets failed 可重试；关闭 TTS 后 failed 清除，compose 只 warning
const ttsFailPlay = await prepareAssetsPlay('CF TTS 失败恢复', configId, true)
const ttsFailShotId = (await smokePost('/__smoke__/tts-failure', {
  play_id: ttsFailPlay.id, episode_id: ttsFailPlay.episode, shot_id: undefined,
})).body?.shot_id
const ttsFailFlow = await api(owner.token, 'GET', `/plays/${ttsFailPlay.id}/flow/`)
const ttsFailAssets = ttsFailFlow.body?.data?.steps?.find((s) => s.id === 'assets')
record('tts: TTS 任务失败时 assets=failed + tts_failed warning',
  ttsFailAssets?.status === 'failed' &&
  (ttsFailAssets?.warnings ?? []).some((w) => w.code === 'tts_failed'),
  JSON.stringify({ shot: ttsFailShotId, status: ttsFailAssets?.status, warnings: (ttsFailAssets?.warnings ?? []).map((w) => w.code) }))
const ttsFailPlayData = (await api(owner.token, 'GET', `/plays/${ttsFailPlay.id}/`)).body?.data
const ttsFailPatch = await api(owner.token, 'PATCH', `/plays/${ttsFailPlay.id}/`, {
  gen_params: { ...(ttsFailPlayData?.gen_params ?? {}), tts_enabled: false },
})
const ttsRecoveredFlow = await api(owner.token, 'GET', `/plays/${ttsFailPlay.id}/flow/`)
const ttsRecoveredAssets = ttsRecoveredFlow.body?.data?.steps?.find((s) => s.id === 'assets')
const ttsRecoveredCompose = ttsRecoveredFlow.body?.data?.steps?.find((s) => s.id === 'compose')
record('tts: 关闭 TTS 后历史失败清除且静音 compose 不被 missing_audio 阻塞',
  ttsFailPatch.status === 200 &&
  ttsRecoveredFlow.body?.data?.tts_enabled === false &&
  ttsRecoveredAssets?.status === 'done' &&
  !(ttsRecoveredAssets?.warnings ?? []).some((w) => w.code === 'tts_failed') &&
  (ttsRecoveredCompose?.warnings ?? []).some((w) => w.code === 'missing_audio') &&
  !codesOf(ttsRecoveredCompose).includes('missing_audio'),
  JSON.stringify({ assets: ttsRecoveredAssets?.status, warnings: (ttsRecoveredAssets?.warnings ?? []).map((w) => w.code), composeBlockers: codesOf(ttsRecoveredCompose), composeWarnings: (ttsRecoveredCompose?.warnings ?? []).map((w) => w.code) }))
const silentComposeRun = await api(owner.token, 'POST', `/plays/${ttsFailPlay.id}/flow/compose/run/`, {})
record('tts: 静音 compose run 202 且不是 compose_incomplete',
  [200, 202].includes(silentComposeRun.status) &&
  silentComposeRun.body?.reason !== 'compose_incomplete',
  JSON.stringify({ status: silentComposeRun.status, reason: silentComposeRun.body?.reason }))

// ── 8. 数据库侧核对 ──────────────────────────────────────────────────────
const db = await dbState()
const ownerMember = db.members.find((m) => m.play_id === playA.id && m.user_id === OWNER_ID)
record('db: owner PlayMember active 行自动创建',
  ownerMember?.role === 'owner' && ownerMember?.status === 'active',
  JSON.stringify(ownerMember))

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
if (failed.length) {
  console.log('FAILED:')
  for (const f of failed) console.log(`- ${f.name}${f.detail ? `: ${f.detail}` : ''}`)
  process.exit(1)
}
