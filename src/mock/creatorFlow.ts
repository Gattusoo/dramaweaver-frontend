// 创作者五步流程 mock（creator-mvp-flow）。
// 契约源：后端 apps/creation/pipeline/creator_flow.py + views/creator_flow.py。
// 只返回真实序列化字段（design.md D2.5）；状态机按后端语义简化实现：
// - run → 任务 RUNNING（步骤 running）→ 2s 后 GET 时推进为 done/failed；
// - 剧本保存/导入使下游 stale（不删除已有镜头/素材/成片）；
// - 错误分支与权限矩阵按后端 reason/blockers 形状返回。
import type {
  FlowBlocker,
  FlowEstimate,
  FlowNextAction,
  FlowResponse,
  FlowStep,
  FlowStepId,
  FlowStepStatus,
  FlowWarning,
  ScriptDraft,
  ScriptDraftCharacter,
  ScriptScene,
} from '@/types/creatorFlow'
import type { Asset, Character, Episode, Play, Shot, TaskRecord } from '@/types/models'
import { state as S, type MockCtx } from './adapter'
import { billingReject, sessionUser } from './billing'
import { voiceProfiles } from './seed'
import { mockNow } from './deterministic'

const FLOW_STEPS: FlowStepId[] = ['script', 'cast', 'storyboard', 'assets', 'compose']

const LOCKING_CODES = new Set([
  'no_llm_model', 'no_image_model', 'no_credential', 'no_script', 'no_characters',
  'no_shots', 'missing_image', 'missing_subtitle', 'invalid_draft',
])

// ─── 场景开关（测试/演示）──────────────────────────────────────────────────
// 与 billingMock 同模式：挂 window，测试通过应用实际加载的实例操作。

export interface FlowScenario {
  /** 匿名访问（401） */
  anonymous?: boolean
  /** 缺失模型：llm / image / tts */
  missingModels?: Array<'llm' | 'image' | 'tts'>
  /** 属主缺少凭证 */
  missingCredential?: boolean
  /** 剧本生成不带角色（cast no_characters） */
  noCharacters?: boolean
  /** 有对白角色缺声线（no_voice） */
  noVoice?: boolean
  /** 无 BGM（warning） */
  noBgm?: boolean
  /** 未配置定价（estimate 全 null） */
  noPricing?: boolean
  /** 当前集剧本存在但 script_draft 结构非法（后端 ctx.script_invalid） */
  invalidDraft?: boolean
  /** 并发上限（run 409 quota_exceeded） */
  quotaExceeded?: boolean
  /** 下一次 run 该步骤失败（一次性，随后自动清除；显式 undefined 表示已清除） */
  failStep?: FlowStepId | undefined
  /** 覆盖 auto_advance（不传则按 play.gen_params） */
  autoAdvance?: boolean
  /** 覆盖 tts_enabled（不传则按 play.gen_params，缺省 true） */
  ttsEnabled?: boolean
  /** 下一次 assets 运行模拟 TTS 任务失败（失败后关闭 TTS 可恢复） */
  ttsFailed?: boolean
  /** 视觉演示：把图片视为全部 READY（不派发实际图片任务） */
  imagesReady?: boolean
  /** 视觉演示：把字幕轨视为 READY */
  subtitleReady?: boolean
  /** 视觉演示：忽略已有 AUDIO 资产（模拟静音合成） */
  noAudio?: boolean
  /** 视觉演示：忽略已有 VIDEO 资产（让合成步骤保持 ready，展示静音合成 CTA） */
  noVideo?: boolean
}

let scenario: FlowScenario = {}

export const flowMock = {
  setScenario(patch: Partial<FlowScenario>) {
    scenario = { ...scenario, ...patch }
  },
  reset() {
    scenario = {}
    flows.clear()
  },
  getScenario() {
    return { ...scenario }
  },
}

declare global {
  interface Window {
    __spCreatorFlowMock?: typeof flowMock
    /** visual_audit --mock-scenario 在应用脚本前注入 */
    __spCreatorFlowScenario?: Partial<FlowScenario>
  }
}
if (typeof window !== 'undefined') {
  window.__spCreatorFlowMock = flowMock
  if (window.__spCreatorFlowScenario) flowMock.setScenario(window.__spCreatorFlowScenario)
}

// ─── 每集流程状态（不落真实模型，mock 内存推导）───────────────────────────
interface RunMark {
  /** 完成时间戳（ms）；GET 时到期推进 */
  at: number
  taskId: number
}

interface EpisodeFlowState {
  draft?: ScriptDraft
  text?: string
  /** 覆盖脚本资产版本（首次导入/保存后递增） */
  version?: number
  running: Partial<Record<FlowStepId, RunMark>>
  failed: Partial<Record<FlowStepId, boolean>>
  castDone?: boolean
  storyboardDone?: boolean
  assetsDone?: boolean
  composeDone?: boolean
  subtitleReady?: boolean
  bgmReady?: boolean
  /** assets 曾因 TTS 任务失败（关闭 TTS 后不再算 failed） */
  ttsFailed?: boolean
  /** compose 完成后回填（mock 里 VIDEO 资产 id） */
  videoAssetId?: number
  stale: Partial<Record<FlowStepId, boolean>>
}

const flows = new Map<string, EpisodeFlowState>()
const flowKey = (play: Play, ep: Episode) => `${play.id}:${ep.id}`

function stateOf(play: Play, ep: Episode): EpisodeFlowState {
  const key = flowKey(play, ep)
  if (!flows.has(key)) flows.set(key, { running: {}, failed: {}, stale: {} })
  return flows.get(key)!
}

/** 新剧删除时清理对应状态（routes DELETE 调用） */
export function clearFlowForPlay(playId: number) {
  for (const key of [...flows.keys()]) {
    if (key.startsWith(`${playId}:`)) flows.delete(key)
  }
}

// ─── 基础数据访问 ──────────────────────────────────────────────────────────
const nowIso = () => S.nowIso()
const currentUser = () => sessionUser()

function httpError(status: number, data: Record<string, unknown>) {
  return S.httpError(status, data)
}

function memberRole(play: Play, userId: number) {
  return play.members.find((m) => m.user === userId)?.role
}

function resolveEpisode(play: Play, raw: unknown): Episode {
  if (raw !== undefined && raw !== null && raw !== '') {
    const id = Number(raw)
    const ep = play.episodes.find((e) => e.id === id)
    if (!ep) throw httpError(400, { detail: '分集不存在或不属于该短剧', reason: 'no_episode' })
    return ep
  }
  const first = [...play.episodes].sort((a, b) => a.episode_number - b.episode_number)[0]
  if (!first) throw httpError(400, { detail: '短剧没有分集', reason: 'no_episode' })
  return first
}

/** 读取上下文：play + 成员权限 + episode；写操作另行校验 */
function readContext(params: string[], query: Record<string, unknown>, body?: Record<string, unknown>) {
  const play = S.findPlay(Number(params[0]))
  if (scenario.anonymous) throw httpError(401, { detail: '身份认证信息未提供。' })
  const role = memberRole(play, currentUser().id)
  if (!role) throw httpError(404, { detail: '未找到。' })
  const raw = body?.episode ?? query.episode
  return { play, role, episode: resolveEpisode(play, raw) }
}

function requireWrite(play: Play, role: string | undefined) {
  if (role !== 'owner' && role !== 'editor') {
    throw httpError(403, { detail: '无权执行该短剧的流程操作' })
  }
  const frozen = S.db.frozen[play.id]
  if (frozen) {
    throw httpError(403, {
      code: 4003,
      reason: 'play_frozen',
      detail: `短剧已被平台管理员冻结：${frozen}`,
    })
  }
}

const assetsOf = (play: Play) => S.assetsOf(play)
const scriptAssetOf = (play: Play, ep: Episode) =>
  assetsOf(play)
    .filter((a) => a.asset_type === 'EPISODE_SCRIPT' && a.episode === ep.id && a.status === 'READY')
    .sort((a, b) => b.version - a.version)[0]

const videoAssetOf = (play: Play, ep: Episode) =>
  scenario.noVideo ? undefined : assetsOf(play)
    .filter((a) => a.asset_type === 'VIDEO' && a.episode === ep.id && a.status === 'READY')
    .sort((a, b) => b.version - a.version)[0]

const shotHasAsset = (play: Play, shotId: number, type: 'IMAGE' | 'AUDIO') => {
  if (type === 'IMAGE' && scenario.imagesReady) return true
  if (type === 'AUDIO' && scenario.noAudio) return false
  return assetsOf(play).some((a) => a.asset_type === type && a.shot === shotId && a.status === 'READY')
}

/** Play 是否启用 TTS：字段缺失视为 true；scenario 可覆盖，供测试/视觉演示。 */
function ttsEnabled(play: Play) {
  return scenario.ttsEnabled ?? play.gen_params?.tts_enabled !== false
}

/** TTS 是否可用：关闭开关或模型/凭证不可用时，不派发 TTS，也不要求音频齐备。 */
function ttsUsable(play: Play) {
  return ttsEnabled(play) && !scenario.missingModels?.includes('tts') && !scenario.missingCredential
}

function shotHasVoice(play: Play, shot: Shot) {
  if (scenario.noVoice) return false
  if (shot.dialogue_character == null) return false
  const character = play.characters.find((c) => c.id === shot.dialogue_character)
  return Boolean(character?.voice_profile?.voice_id)
}

/** 应配音且尚无 READY AUDIO 的镜头（后端 shots_missing_voiced_audio 的 mock 对应）。 */
function missingVoicedAudioShots(play: Play, ep: Episode): number[] {
  if (!ttsUsable(play)) return []
  return allShots(ep)
    .filter((shot) => shot.dialogue.trim() && shotHasVoice(play, shot) && !shotHasAsset(play, shot.id, 'AUDIO'))
    .map((shot) => shot.id)
}

// ─── 剧本草稿派生 ──────────────────────────────────────────────────────────
const normalizeName = (name: string) => name.trim().toLowerCase()

function draftFromEpisode(play: Play, ep: Episode): ScriptDraft {
  const characters: ScriptDraftCharacter[] = play.characters.map((c, i) => ({
    key: `c${i + 1}`,
    name: c.name,
    role: c.role,
    description: c.description,
    appearance_prompt: c.appearance_prompt,
    gender_hint: (c.voice_profile?.gender === 'MALE' || c.voice_profile?.gender === 'FEMALE'
      ? c.voice_profile.gender
      : 'UNKNOWN'),
  }))
  const byName = new Map(play.characters.map((c) => [c.id, c]))
  const byCharacterName = new Map(characters.map((c) => [normalizeName(c.name), c.key]))
  const scenes: ScriptScene[] = ep.scenes.map((sc) => ({
    scene_number: sc.scene_number,
    location: sc.location,
    time_of_day: sc.time_of_day,
    description: sc.description,
    mood: sc.mood,
    beats: sc.shots.flatMap((shot) => {
      const out: ScriptScene['beats'] = []
      const owner = shot.dialogue_character ? byName.get(shot.dialogue_character) : undefined
      if (shot.dialogue.trim() && owner) {
        out.push({
          type: 'dialogue',
          character_key: byCharacterName.get(normalizeName(owner.name)) ?? 'c1',
          dialogue: shot.dialogue,
        })
      }
      if (shot.visual_prompt || shot.action_note) {
        out.push({ type: 'action', action: shot.action_note || shot.visual_prompt })
      }
      return out
    }),
  }))
  return { schema_version: 1, source: 'imported', characters, scenes }
}

/** 剧本资产存在但 script_draft 结构非法（后端 ctx.script_invalid） */
const scriptInvalid = (play: Play, ep: Episode, st: EpisodeFlowState) =>
  Boolean(scenario.invalidDraft && (st.draft || scriptAssetOf(play, ep)))

/** 当前集有效草稿：flow 状态优先，其次从真实剧本资产/场景派生；非法草稿视为不可用 */
function effectiveDraft(play: Play, ep: Episode, st: EpisodeFlowState): ScriptDraft | undefined {
  if (scriptInvalid(play, ep, st)) return undefined
  if (st.draft) return st.draft
  if (!scriptAssetOf(play, ep)) return undefined
  return draftFromEpisode(play, ep)
}

const effectiveVersion = (play: Play, ep: Episode, st: EpisodeFlowState) =>
  st.version ?? scriptAssetOf(play, ep)?.version ?? 0

const effectiveText = (play: Play, ep: Episode, st: EpisodeFlowState) =>
  st.text ?? (scriptAssetOf(play, ep)?.metadata.text as string | undefined) ?? ''

function draftToText(draft: ScriptDraft): string {
  const lines: string[] = []
  const byKey = new Map(draft.characters.map((c) => [c.key, c.name]))
  for (const scene of draft.scenes) {
    lines.push(`第${scene.scene_number}场 ${scene.location}`)
    for (const beat of scene.beats) {
      if (beat.type === 'dialogue') lines.push(`${byKey.get(beat.character_key) ?? '角色'}：${beat.dialogue}`)
      else lines.push(beat.action)
    }
    lines.push('')
  }
  return lines.join('\n').trim()
}

// ─── 生成路径的默认草稿（mock 演示用，不调用 LLM）────────────────────────
function generatedDraft(): ScriptDraft {
  const characters: ScriptDraftCharacter[] = scenario.noCharacters
    ? []
    : [
        { key: 'c1', name: '顾承泽', role: 'PROTAGONIST', description: '冷面总裁，外冷内热', appearance_prompt: '28岁男性，剑眉星目，黑色西装', gender_hint: 'MALE' },
        { key: 'c2', name: '林晚', role: 'PROTAGONIST', description: '倔强独立的设计师', appearance_prompt: '25岁女性，长发，白色衬衫', gender_hint: 'FEMALE' },
      ]
  return {
    schema_version: 1,
    source: 'generated',
    characters,
    scenes: [
      {
        scene_number: 1,
        location: '顾氏集团·总裁办公室',
        time_of_day: 'DAY',
        description: '女主前来解约，男主步步紧逼',
        mood: '紧张对峙',
        beats: [
          { type: 'action', action: '林晚推门而入，将解约书拍在桌上。' },
          { type: 'dialogue', character_key: 'c2', dialogue: '这份合同，你签还是不签？' },
          { type: 'dialogue', character_key: 'c1', dialogue: '你以为你还能逃吗？' },
        ],
      },
      {
        scene_number: 2,
        location: '城中村街头',
        time_of_day: 'NIGHT',
        description: '女主雨夜离开，男主驱车追赶',
        mood: '压抑悲伤',
        beats: [
          { type: 'action', action: '大雨，林晚独自离开，身后车灯亮起。' },
          { type: 'dialogue', character_key: 'c2', dialogue: '三年之约，今天到期了。' },
        ],
      },
    ],
  }
}

/** 粘贴文本的确定性解析（对齐后端 parse_script_text 的常见格式，不调用 LLM） */
function parseImportText(text: string): ScriptDraft {
  const lines = text.split(/\r?\n/)
  const characters: ScriptDraftCharacter[] = []
  const byName = new Map<string, ScriptDraftCharacter>()
  const scenes: ScriptScene[] = []
  let current: ScriptScene | null = null
  const headerRe = /^(?:第\s*(\d+)\s*场|场景\s*(\d+)|(\d+)[.、])\s*(.*)$/
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    const header = line.match(headerRe)
    if (header) {
      current = {
        scene_number: scenes.length + 1,
        location: (header[4] || '').trim() || '未标注场景',
        time_of_day: 'DAY',
        description: '',
        mood: '',
        beats: [],
      }
      scenes.push(current)
      continue
    }
    if (!current) {
      current = { scene_number: 1, location: '未标注场景', time_of_day: 'DAY', description: '', mood: '', beats: [] }
      scenes.push(current)
    }
    const dialogue = line.match(/^([^：:]{1,20})[：:]\s*(.+)$/)
    if (dialogue) {
      const name = (dialogue[1] ?? '').trim()
      let character = byName.get(name)
      if (!character) {
        character = {
          key: `c${characters.length + 1}`,
          name,
          role: characters.length === 0 ? 'PROTAGONIST' : 'SUPPORTING',
          description: '',
          appearance_prompt: '',
          gender_hint: 'UNKNOWN',
        }
        byName.set(name, character)
        characters.push(character)
      }
      current.beats.push({ type: 'dialogue', character_key: character.key, dialogue: (dialogue[2] ?? '').trim() })
    } else {
      current.beats.push({ type: 'action', action: line })
    }
  }
  if (!scenes.length) {
    scenes.push({
      scene_number: 1,
      location: '未标注场景',
      time_of_day: 'DAY',
      description: '',
      mood: '',
      beats: [{ type: 'action', action: text.trim() }],
    })
  }
  if (!characters.length) {
    characters.push({ key: 'c1', name: '旁白', role: 'SUPPORTING', description: '', appearance_prompt: '', gender_hint: 'UNKNOWN' })
    for (const scene of scenes) {
      for (const beat of scene.beats) {
        if (beat.type === 'dialogue') beat.character_key = 'c1'
      }
    }
  }
  return { schema_version: 1, source: 'imported', characters, scenes }
}

// ─── 步骤状态推导 ──────────────────────────────────────────────────────────
function scriptDone(play: Play, ep: Episode, st: EpisodeFlowState) {
  if (scriptInvalid(play, ep, st)) return false
  return Boolean(st.draft) || Boolean(scriptAssetOf(play, ep))
}

function dialogueCharacters(draft: ScriptDraft): ScriptDraftCharacter[] {
  const keys = new Set<string>()
  for (const scene of draft.scenes) {
    for (const beat of scene.beats) {
      if (beat.type === 'dialogue') keys.add(beat.character_key)
    }
  }
  return draft.characters.filter((c) => keys.has(c.key))
}

function missingScriptCharacters(play: Play, draft: ScriptDraft): string[] {
  const names = new Set(play.characters.map((c) => normalizeName(c.name)))
  return draft.characters.filter((c) => !names.has(normalizeName(c.name))).map((c) => c.name)
}

function budgetVoiceMissing(play: Play, draft: ScriptDraft) {
  const byName = new Map(play.characters.map((c) => [normalizeName(c.name), c]))
  if (scenario.noVoice) {
    // 演示开关：强制所有对白角色缺声线（模拟 UNKNOWN 不自动匹配后未手动选择）
    return dialogueCharacters(draft).map((c) => ({
      character: byName.get(normalizeName(c.name))?.id ?? null,
      name: c.name,
    }))
  }
  return dialogueCharacters(draft)
    .map((c) => byName.get(normalizeName(c.name)))
    .filter((c): c is Character => Boolean(c))
    .filter((c) => !c.voice_profile || !c.voice_profile.voice_id)
    .map((c) => ({ character: c.id, name: c.name }))
}

function castDone(play: Play, ep: Episode, st: EpisodeFlowState) {
  if (st.castDone) return true
  if (!scriptDone(play, ep, st)) return false
  const draft = effectiveDraft(play, ep, st)
  if (!draft) return false
  if (!draft.characters.length && !play.characters.length) return false
  if (missingScriptCharacters(play, draft).length) return false
  // TTS 可选：声线缺失只影响配音派发，不是 cast 完成条件。
  return true
}

function storyboardDone(play: Play, ep: Episode, st: EpisodeFlowState) {
  if (st.storyboardDone) return true
  if (!castDone(play, ep, st)) return false
  if (!ep.scenes.length) return false
  return ep.scenes.every((scene) => scene.shots.length > 0)
}

function allShots(ep: Episode): Shot[] {
  return ep.scenes.flatMap((scene) => scene.shots)
}

function missingImageShots(play: Play, ep: Episode): number[] {
  return allShots(ep).filter((shot) => !shotHasAsset(play, shot.id, 'IMAGE')).map((shot) => shot.id)
}

function missingAudioShots(play: Play, ep: Episode): number[] {
  return allShots(ep)
    .filter((shot) => shot.dialogue.trim() && !shotHasAsset(play, shot.id, 'AUDIO'))
    .map((shot) => shot.id)
}

function subtitleReady(play: Play, ep: Episode, st: EpisodeFlowState) {
  return scenario.subtitleReady || Boolean(st.subtitleReady) || ep.status === 'COMPLETED' || Boolean(videoAssetOf(play, ep))
}

function unassignedDialogue(ep: Episode) {
  return allShots(ep)
    .filter((shot) => shot.dialogue.trim() && shot.dialogue_character === null)
    .map((shot) => ({ shot: shot.id, scene: shot.scene, shot_number: shot.shot_number, dialogue: shot.dialogue }))
}

function assetsDone(play: Play, ep: Episode, st: EpisodeFlowState) {
  if (st.assetsDone) return true
  if (!storyboardDone(play, ep, st)) return false
  const shots = allShots(ep)
  if (!shots.length) return false
  if (missingImageShots(play, ep).length) return false
  // 只有 TTS 可用且有有效声线的镜头才等音频；未绑定对白/无声线/关闭 TTS 不阻塞。
  if (missingVoicedAudioShots(play, ep).length) return false
  return subtitleReady(play, ep, st)
}

function composeDone(play: Play, ep: Episode, st: EpisodeFlowState) {
  if (st.composeDone) return true
  return Boolean(videoAssetOf(play, ep)) && assetsDone(play, ep, st)
}

// ─── 阻塞 / 警告（与后端 code 形状一致）────────────────────────────────────
function blocker(code: string, message: string, refs?: unknown): FlowBlocker {
  return refs ? { code, message, refs } : { code, message }
}

function modelBlockers(field: 'llm' | 'image' | 'tts'): FlowBlocker[] {
  if (scenario.missingModels?.includes(field)) {
    const label = { llm: 'LLM', image: '图像', tts: 'TTS' }[field]
    return [blocker(`no_${field}_model`, `未配置${label}模型`)]
  }
  if (scenario.missingCredential) {
    return [blocker('no_credential', `${field} 缺少属主凭证`)]
  }
  return []
}

function stepBlockers(play: Play, ep: Episode, st: EpisodeFlowState, step: FlowStepId): FlowBlocker[] {
  const out: FlowBlocker[] = []
  const frozen = S.db.frozen[play.id]
  if (frozen) out.push(blocker('frozen', `短剧已被平台管理员冻结：${frozen}`))

  const draft = effectiveDraft(play, ep, st)
  if (step === 'script') {
    if (!scriptDone(play, ep, st)) out.push(...modelBlockers('llm'))
    if (scriptInvalid(play, ep, st)) out.push(blocker('invalid_draft', 'ScriptDraft 结构非法，请重新生成剧本'))
  } else if (step === 'cast') {
    if (!scriptDone(play, ep, st) || !draft) {
      out.push(blocker('no_script', '当前集尚无可用剧本'))
    } else {
      if (!draft.characters.length && !play.characters.length) {
        out.push(blocker('no_characters', '剧本未解析出角色，请手动补角色'))
      }
      const missing = missingScriptCharacters(play, draft)
      if (missing.length) out.push(blocker('no_characters', '剧本角色尚未落库', { names: missing }))
      // no_voice 只进 warnings；不再阻塞 cast。
    }
  } else if (step === 'storyboard') {
    if (!scriptDone(play, ep, st) || !draft) {
      out.push(blocker('no_script', '当前集尚无可用剧本'))
    } else if (!castDone(play, ep, st)) {
      out.push(blocker('no_characters', '角色步骤尚未完成'))
    }
    if (!ep.scenes.length) out.push(blocker('no_shots', '当前集尚无场景'))
    out.push(...modelBlockers('llm'))
  } else if (step === 'assets') {
    if (!storyboardDone(play, ep, st)) out.push(blocker('no_shots', '分镜尚未完成'))
    // no_voice / unassigned_dialogue / no_tts_model 只进 warnings；assets 硬门禁只有图片与字幕。
    out.push(...modelBlockers('image'))
  } else {
    const missingImage = missingImageShots(play, ep)
    if (missingImage.length) out.push(blocker('missing_image', '缺少分镜图片', { shots: missingImage }))
    if (!subtitleReady(play, ep, st)) out.push(blocker('missing_subtitle', '缺少 zh-CN 字幕轨', { episode: ep.id }))
    if (!allShots(ep).length) out.push(blocker('no_shots', '当前集尚无镜头'))
  }
  return out
}

function stepWarnings(play: Play, ep: Episode, st: EpisodeFlowState, step: FlowStepId): FlowWarning[] {
  const out: FlowWarning[] = []
  if (step === 'cast') {
    if (scenario.missingModels?.includes('image') || scenario.missingCredential) {
      out.push({ code: 'reference_not_supported', message: '图像模型不可用，角色定妆图不可用' })
    }
    if (ttsEnabled(play) && castDone(play, ep, st)) {
      const voices = budgetVoiceMissing(play, draftOr(play, ep, st))
      if (voices.length) {
        out.push({
          code: 'no_voice',
          message: '部分对白角色未分配声线，将跳过这些角色的配音',
          refs: voices,
        })
      }
    }
  } else if (step === 'storyboard') {
    const unassigned = unassignedDialogue(ep)
    if (unassigned.length) {
      out.push({ code: 'unassigned_dialogue', message: '有对白镜头未匹配角色', refs: { shots: unassigned.map((u) => u.shot) } })
    }
    // 后端按“整集镜头总数”判断 15–25，且只在分镜完成后提示；不是每场单独判断。
    const shotCount = allShots(ep).length
    if (storyboardDone(play, ep, st) && shotCount > 0 && (shotCount < 15 || shotCount > 25)) {
      out.push({ code: 'shot_count_warning', message: `本集有 ${shotCount} 个镜头，建议 15–25`, refs: { episode: ep.id } })
    }
  } else if (step === 'assets') {
    if (ttsEnabled(play)) {
      const draft = draftOr(play, ep, st)
      const voices = draft ? budgetVoiceMissing(play, draft) : []
      const silentShots = allShots(ep)
        .filter((shot) => shot.dialogue.trim() && shot.dialogue_character != null && !shotHasVoice(play, shot))
        .map((shot) => shot.id)
      if (voices.length || silentShots.length) {
        out.push({
          code: 'no_voice',
          message: '部分对白角色未分配声线，将跳过这些角色的配音',
          refs: { characters: voices, ...(silentShots.length ? { shots: silentShots } : {}) },
        })
      }
      const unassigned = unassignedDialogue(ep)
      if (unassigned.length) {
        out.push({
          code: 'unassigned_dialogue',
          message: '有对白镜头未绑定角色，将跳过这些镜头的配音',
          refs: { shots: unassigned.map((u) => u.shot) },
        })
      }
      if (!ttsUsable(play)) {
        const reasons = scenario.missingModels?.includes('tts') ? ['no_tts_model'] : ['no_credential']
        out.push({ code: 'no_tts_model', message: 'TTS 模型或凭证不可用，将跳过配音', refs: { reasons } })
      }
      if (st.ttsFailed) {
        out.push({ code: 'tts_failed', message: '部分配音任务失败，可重试或关闭 TTS 后静音合成' })
      }
    }
    const bgmReady = st.bgmReady ?? assetsOf(play).some((a) => a.asset_type === 'BGM' && a.episode === ep.id && a.status === 'READY')
    if (scenario.noBgm || !bgmReady) out.push({ code: 'no_bgm', message: 'BGM 不可用或生成失败，将跳过' })
  } else if (step === 'compose') {
    const missingAudio = missingAudioShots(play, ep)
    if (missingAudio.length) {
      out.push({ code: 'missing_audio', message: '部分对白镜头无配音，将静音合成', refs: { shots: missingAudio } })
    }
    const bgmReady = st.bgmReady ?? assetsOf(play).some((a) => a.asset_type === 'BGM' && a.episode === ep.id && a.status === 'READY')
    if (scenario.noBgm || !bgmReady) out.push({ code: 'no_bgm', message: 'BGM 不可用或生成失败，将跳过' })
  }
  for (const shot of allShots(ep)) {
    if (shot.duration_estimate && (shot.duration_estimate < 3 || shot.duration_estimate > 6)) {
      out.push({ code: 'duration_warning', message: `镜头 ${shot.shot_number} 时长 ${shot.duration_estimate}s，建议 3–6s`, refs: { shot: shot.id } })
      break
    }
  }
  return out
}

function draftOr(play: Play, ep: Episode, st: EpisodeFlowState): ScriptDraft {
  return effectiveDraft(play, ep, st) ?? { schema_version: 1, source: 'generated', characters: [], scenes: [] }
}

// ─── estimate（cost_min/cost_max 恒等，与后端 _cost_pair 一致）──────────────
const PRICE = { image: '0.12', ttsPerSecond: '0.05', video: '1.20' }

function pricedEstimate(base: FlowEstimate, cost: string | null, confidence: 'medium' | 'none'): FlowEstimate {
  return { ...base, cost_min: cost, cost_max: cost, confidence }
}

function estimateFor(play: Play, ep: Episode, st: EpisodeFlowState, step: FlowStepId): FlowEstimate {
  const priced = !scenario.noPricing
  const base: FlowEstimate = {
    image_calls: 0, tts_seconds: 0, llm_calls: 0,
    cost_min: null, cost_max: null, currency: 'CNY', confidence: 'none',
  }
  if (step === 'script') {
    const hasOutline = assetsOf(play).some((a) => a.asset_type === 'OUTLINE' && a.status === 'READY')
    return { ...base, llm_calls: hasOutline ? 1 : 2 }
  }
  if (step === 'cast') {
    const draft = effectiveDraft(play, ep, st)
    const missing = draft ? missingScriptCharacters(play, draft).length : 0
    const next = { ...base, image_calls: missing }
    if (!priced || !missing) return next
    const cost = (Number(PRICE.image) * missing).toFixed(2)
    return pricedEstimate(next, cost, 'medium')
  }
  if (step === 'storyboard') {
    return { ...base, llm_calls: ep.scenes.length || 1 }
  }
  if (step === 'assets') {
    const shots = allShots(ep)
    const ttsSeconds = ttsUsable(play)
      ? Number(
          shots.reduce((sum, shot) => sum + (
            shot.dialogue.trim() && shotHasVoice(play, shot)
              ? Math.max(0.5, shot.dialogue.trim().length / 4)
              : 0
          ), 0).toFixed(2),
        )
      : 0
    const next = { ...base, image_calls: shots.length, tts_seconds: ttsSeconds }
    if (!priced || !shots.length) return next
    const cost = (Number(PRICE.image) * shots.length + Number(PRICE.ttsPerSecond) * ttsSeconds).toFixed(2)
    return pricedEstimate(next, cost, 'medium')
  }
  // compose 不产生配音成本；后端 estimate compose 的 tts_seconds 恒为 0。
  return priced ? pricedEstimate(base, PRICE.video, 'medium') : base
}

// ─── artifacts（各步固定键）───────────────────────────────────────────────
function artifactsFor(play: Play, ep: Episode, st: EpisodeFlowState, step: FlowStepId): Record<string, unknown> {
  if (step === 'script') {
    const asset = scriptAssetOf(play, ep)
    const draft = effectiveDraft(play, ep, st)
    if (!asset && !draft) {
      return { script_asset: null, scene_count: 0, character_count: play.characters.length, shot_count: allShots(ep).length }
    }
    return {
      script_asset: asset?.id ?? null,
      version: effectiveVersion(play, ep, st),
      text_length: effectiveText(play, ep, st).length,
      scene_count: draft?.scenes.length ?? 0,
      character_count: draft?.characters.length ?? 0,
      shot_count: allShots(ep).length,
      source: draft?.source,
      updated_at: asset?.created_at ?? nowIso(),
    }
  }
  if (step === 'cast') {
    return {
      characters: play.characters.map((c) => ({
        id: c.id,
        name: c.name,
        role: c.role,
        voice_profile: c.voice_profile?.id ?? null,
        voice_name: c.voice_profile?.name ?? null,
        reference_image: c.reference_image,
      })),
    }
  }
  if (step === 'storyboard') {
    return {
      scenes: ep.scenes.map((scene) => ({ id: scene.id, scene_number: scene.scene_number, shot_count: scene.shots.length })),
      shot_count: allShots(ep).length,
    }
  }
  if (step === 'assets') {
    const shots = allShots(ep)
    return {
      image_count: shots.filter((shot) => shotHasAsset(play, shot.id, 'IMAGE')).length,
      audio_count: shots.filter((shot) => shotHasAsset(play, shot.id, 'AUDIO')).length,
      subtitle_ready: subtitleReady(play, ep, st),
      bgm_ready: st.bgmReady ?? assetsOf(play).some((a) => a.asset_type === 'BGM' && a.episode === ep.id && a.status === 'READY'),
      missing_image: missingImageShots(play, ep),
      missing_audio: missingAudioShots(play, ep),
    }
  }
  const video = videoAssetOf(play, ep)
  return {
    video_asset_id: video?.id ?? st.videoAssetId ?? null,
    video_url: video?.artifact_url ?? '',
    version: video?.version ?? null,
  }
}

// ─── 状态 / 下一动作 / 步骤投影 ───────────────────────────────────────────
function nextActionFor(step: FlowStepId, status: FlowStepStatus, stale: boolean, play: Play): FlowNextAction {
  if (status === 'running') return 'wait'
  if (status === 'failed') return 'retry'
  if (status === 'locked') return 'resolve_blockers'
  if (status === 'done') return stale ? 'rerun' : 'none'
  if (step === 'script') {
    const hasOutline = assetsOf(play).some((a) => a.asset_type === 'OUTLINE' && a.status === 'READY')
    return hasOutline ? 'generate_script' : 'generate_outline'
  }
  return {
    cast: 'cast_characters',
    storyboard: 'generate_storyboard',
    assets: 'generate_assets',
    compose: 'compose',
  }[step] as FlowNextAction
}

function stepDone(play: Play, ep: Episode, st: EpisodeFlowState, step: FlowStepId) {
  if (step === 'script') return scriptDone(play, ep, st)
  if (step === 'cast') return castDone(play, ep, st)
  if (step === 'storyboard') return storyboardDone(play, ep, st)
  if (step === 'assets') return assetsDone(play, ep, st)
  return composeDone(play, ep, st)
}

function stepStale(st: EpisodeFlowState, step: FlowStepId) {
  return Boolean(st.stale[step])
}

function buildStep(play: Play, ep: Episode, st: EpisodeFlowState, step: FlowStepId): FlowStep {
  const running = Boolean(st.running[step])
  const ttsFailureCleared = step === 'assets' && st.ttsFailed && !ttsUsable(play)
  const failed = Boolean(st.failed[step]) && !ttsFailureCleared
  const done = stepDone(play, ep, st, step)
  const stale = done && stepStale(st, step)
  const blockers = stepBlockers(play, ep, st, step)
  if (stale) blockers.push(blocker('upstream_stale', '上游已更新，当前产物可能过期'))
  let status: FlowStepStatus = 'ready'
  if (running) status = 'running'
  else if (failed) status = 'failed'
  else if (done) status = 'done'
  else if (blockers.some((b) => LOCKING_CODES.has(b.code))) status = 'locked'
  return {
    id: step,
    step,
    status,
    stale,
    ready: status === 'ready' || status === 'done' || status === 'failed',
    blockers,
    warnings: stepWarnings(play, ep, st, step),
    next_action: nextActionFor(step, status, stale, play),
    artifacts: artifactsFor(play, ep, st, step),
    estimate: estimateFor(play, ep, st, step),
  }
}

export function buildFlow(play: Play, ep: Episode): FlowResponse {
  expireRuns(play, ep)
  const st = stateOf(play, ep)
  return {
    play: play.id,
    episode: ep.id,
    episode_detail: { id: ep.id, episode_number: ep.episode_number, status: ep.status },
    auto_advance: scenario.autoAdvance ?? play.gen_params?.auto_advance !== false,
    tts_enabled: ttsEnabled(play),
    steps: FLOW_STEPS.map((step) => buildStep(play, ep, st, step)),
  }
}

// ─── 派发 / 任务 ──────────────────────────────────────────────────────────
const TASK_TYPE: Record<FlowStepId, string> = {
  script: 'EPISODE_SCRIPT',
  cast: 'CHARACTER_REF',
  storyboard: 'STORYBOARD',
  assets: 'IMAGE_GEN',
  compose: 'VIDEO_COMPOSE',
}

function pushTask(play: Play, ep: Episode, taskType: string, status: TaskRecord['status'], error = ''): TaskRecord {
  const record: TaskRecord = {
    id: S.nextId(), play: play.id, episode: ep.id, scene: null, shot: null, asset: null,
    task_type: taskType, status,
    celery_task_id: '', ai_provider: null, ai_model: '', input_summary: {}, output_summary: {},
    error_message: error, retry_count: 0, cost: '0',
    started_at: nowIso(), completed_at: status === 'SUCCESS' || status === 'FAILED' ? nowIso() : null,
    created_at: nowIso(), updated_at: nowIso(),
  }
  S.tasksOf(play).unshift(record)
  return record
}

function makeAsset(play: Play, ep: Episode, assetType: Asset['asset_type'], extra: Partial<Asset> = {}): Asset {
  const asset: Asset = {
    id: S.nextId(), play: play.id, episode: ep.id, scene: null, shot: null, character: null,
    asset_type: assetType, version: 1, status: 'READY',
    artifact_url: '', thumbnail_url: '', metadata: {},
    ai_provider: null, ai_model: '', prompt: '', parameters: {}, cost: '0.050000',
    depends_on: [], created_at: nowIso(), updated_at: nowIso(),
    ...extra,
  }
  assetsOf(play).push(asset)
  return asset
}

function upsertCharactersFromDraft(play: Play, draft: ScriptDraft) {
  const byName = new Map(play.characters.map((c) => [normalizeName(c.name), c]))
  for (const item of draft.characters) {
    const existing = byName.get(normalizeName(item.name))
    if (existing) {
      existing.role = item.role
      existing.description = item.description
      existing.appearance_prompt = item.appearance_prompt
      if (!existing.voice_profile) assignDefaultVoice(existing, item.gender_hint)
      continue
    }
    const character: Character = {
      id: S.nextId(), play: play.id, name: item.name, role: item.role,
      description: item.description, appearance_prompt: item.appearance_prompt,
      reference_image: null, voice_profile: null, lora_model_id: '',
      created_at: nowIso(), updated_at: nowIso(),
    }
    assignDefaultVoice(character, item.gender_hint)
    play.characters.push(character)
    byName.set(normalizeName(item.name), character)
  }
}

/** 后端 _assign_default_voice：MALE/FEMALE 取同性别最小 id；UNKNOWN 不猜 */
function assignDefaultVoice(character: Character, genderHint: ScriptDraftCharacter['gender_hint']) {
  if (genderHint !== 'MALE' && genderHint !== 'FEMALE') return
  const profile = voiceProfiles.filter((v) => v.gender === genderHint).sort((a, b) => a.id - b.id)[0]
  if (profile) character.voice_profile = profile
}

/** 剧本保存后同步场景（对齐后端 sync_scenes：剧本步骤建 Scene，分镜步骤才建 Shot） */
function syncSceneStubs(ep: Episode, draft: ScriptDraft) {
  if (ep.scenes.length) return
  ep.scenes = draft.scenes.map((scene) => ({
    id: S.nextId(), episode: ep.id, scene_number: scene.scene_number,
    location: scene.location, time_of_day: scene.time_of_day,
    description: scene.description, mood: scene.mood,
    status: 'PENDING', shots: [], created_at: nowIso(), updated_at: nowIso(),
  }))
}

function applyStoryboard(play: Play, ep: Episode, draft: ScriptDraft) {
  const byKey = new Map(draft.characters.map((c) => [c.key, c.name]))
  for (const draftScene of draft.scenes) {
    const scene = ep.scenes.find((s) => s.scene_number === draftScene.scene_number)
    if (!scene || scene.shots.length) continue
    scene.shots = draftScene.beats.map((beat, index) => {
      const name = beat.type === 'dialogue' ? byKey.get(beat.character_key) : undefined
      const owner = name ? play.characters.find((c) => normalizeName(c.name) === normalizeName(name)) : undefined
      return {
        id: S.nextId(), scene: scene.id, shot_number: index + 1,
        shot_type: index === 0 ? 'WIDE' : index === 1 ? 'MEDIUM' : 'CLOSE_UP',
        visual_prompt: `竖屏 9:16，${scene.location}，电影感光影`,
        dialogue: beat.type === 'dialogue' ? beat.dialogue : '',
        dialogue_character: owner?.id ?? null,
        action_note: beat.type === 'action' ? beat.action : '',
        emotion_tag: scene.mood, duration_estimate: 3, status: 'PENDING',
        current_image_asset: null, current_audio_asset: null,
        created_at: nowIso(), updated_at: nowIso(),
      }
    })
  }
}

function applyAssets(play: Play, ep: Episode, st: EpisodeFlowState) {
  const failTts = Boolean(scenario.ttsFailed) && ttsUsable(play)
  for (const shot of allShots(ep)) {
    if (!shotHasAsset(play, shot.id, 'IMAGE')) {
      const asset = makeAsset(play, ep, 'IMAGE', { scene: shot.scene, shot: shot.id })
      shot.current_image_asset = asset.id
    }
    if (!failTts && ttsUsable(play) && shot.dialogue.trim() && shotHasVoice(play, shot) && !shotHasAsset(play, shot.id, 'AUDIO')) {
      const asset = makeAsset(play, ep, 'AUDIO', {
        scene: shot.scene, shot: shot.id,
        metadata: { duration_seconds: shot.duration_estimate },
      })
      shot.current_audio_asset = asset.id
    }
    shot.status = 'READY'
  }
  st.subtitleReady = true
  if (!scenario.noBgm) {
    st.bgmReady = true
    if (!assetsOf(play).some((a) => a.asset_type === 'BGM' && a.episode === ep.id)) {
      makeAsset(play, ep, 'BGM')
    }
  }
  if (failTts) {
    // 模拟 TTS 子任务失败：图片/字幕可就绪，但 assets 仍为 failed；关闭 TTS 后由 buildStep 忽略该失败。
    scenario = { ...scenario, ttsFailed: false }
    st.failed.assets = true
    st.ttsFailed = true
    st.assetsDone = false
    return
  }
  st.failed.assets = false
  st.ttsFailed = false
  st.assetsDone = true
}

function applyCompose(play: Play, ep: Episode, st: EpisodeFlowState) {
  const existing = videoAssetOf(play, ep)
  const video = existing ?? makeAsset(play, ep, 'VIDEO', { ai_provider: 7, cost: '1.200000' })
  ep.current_video_asset = video.id
  ep.status = 'COMPLETED'
  ep.video_url = video.artifact_url
  st.videoAssetId = video.id
  st.composeDone = true
}

/** 运行完成效果（mock 简化：直接生成演示数据，不调用真实模型） */
function completeStep(play: Play, ep: Episode, st: EpisodeFlowState, step: FlowStepId) {
  const task = st.running[step]?.taskId
  const record = task ? S.tasksOf(play).find((t) => t.id === task) : undefined
  if (scenario.failStep === step) {
    scenario = { ...scenario, failStep: undefined }
    st.failed[step] = true
    if (record) {
      record.status = 'FAILED'
      record.error_message = 'mock 演示：生成失败'
      record.completed_at = nowIso()
      record.updated_at = nowIso()
    }
    return
  }
  if (step === 'script') {
    st.draft = generatedDraft()
    st.text = draftToText(st.draft)
    st.version = (scriptAssetOf(play, ep)?.version ?? 0) + 1
    makeAsset(play, ep, 'EPISODE_SCRIPT', {
      version: st.version,
      metadata: { text: st.text, script_draft: st.draft },
    })
    syncSceneStubs(ep, st.draft)
  } else if (step === 'cast') {
    const draft = effectiveDraft(play, ep, st)
    if (draft) upsertCharactersFromDraft(play, draft)
    st.castDone = true
  } else if (step === 'storyboard') {
    const draft = effectiveDraft(play, ep, st)
    if (draft) applyStoryboard(play, ep, draft)
    st.storyboardDone = true
  } else if (step === 'assets') {
    applyAssets(play, ep, st)
  } else {
    applyCompose(play, ep, st)
  }
  if (st.failed[step]) {
    if (record) {
      record.status = 'FAILED'
      record.error_message = 'mock 演示：配音任务失败'
      record.completed_at = nowIso()
      record.updated_at = nowIso()
    }
    return
  }
  st.failed[step] = false
  if (record) {
    record.status = 'SUCCESS'
    record.completed_at = nowIso()
    record.updated_at = nowIso()
  }
}

/** GET/run 前推进到期的运行中任务 */
function expireRuns(play: Play, ep: Episode) {
  const st = stateOf(play, ep)
  const now = mockNow()
  for (const step of FLOW_STEPS) {
    const run = st.running[step]
    if (run && now >= run.at) {
      delete st.running[step]
      completeStep(play, ep, st, step)
    }
  }
}

// ─── run ──────────────────────────────────────────────────────────────────
function handleRun(play: Play, ep: Episode, step: string) {
  if (!FLOW_STEPS.includes(step as FlowStepId)) {
    throw httpError(400, { detail: '未知步骤', reason: 'step_unknown' })
  }
  const typed = step as FlowStepId
  expireRuns(play, ep)
  const st = stateOf(play, ep)
  if (st.running[typed]) throw httpError(409, { detail: '当前步骤已有任务在运行', reason: 'active_task' })
  const projected = buildStep(play, ep, st, typed)
  if (typed === 'compose') {
    const incomplete = projected.blockers.filter((b) =>
      ['missing_image', 'missing_subtitle', 'no_shots'].includes(b.code),
    )
    if (incomplete.length) {
      throw httpError(400, { detail: '合成所需素材不完整', reason: 'compose_incomplete', blockers: incomplete })
    }
  }
  if (projected.status === 'locked' && typed !== 'cast') {
    throw httpError(400, { detail: '步骤前置条件未满足', reason: 'flow_blocked', blockers: projected.blockers })
  }
  const force = false // mock 简化：force 语义仅影响 noop，不单独建模
  if (projected.status === 'done' && !(force && projected.stale)) {
    return { step: typed, status: projected.status, noop: true, message: '步骤已完成', blockers: projected.blockers, warnings: projected.warnings, flow: buildFlow(play, ep) }
  }
  if (scenario.quotaExceeded) {
    throw httpError(409, { detail: '并发任务已达上限，请稍后重试', reason: 'quota_exceeded' })
  }
  // 后端 flow 预检对非 compose 步骤也带 daily_exhausted_only=True（每日额度对全流程生效），
  // 因此这里统一按 render 口径触发 4029；积分不足两种口径都会检查。
  billingReject('render')

  // cast 与后端一致：同步建角色/声线，仍有阻塞则 400 flow_blocked（已建角色不回滚）
  if (typed === 'cast') {
    const draft = effectiveDraft(play, ep, st)
    if (draft) upsertCharactersFromDraft(play, draft)
    const remain = stepBlockers(play, ep, st, 'cast')
    if (remain.length) {
      throw httpError(400, { detail: '角色步骤仍有阻塞项', reason: 'flow_blocked', blockers: remain })
    }
    st.castDone = true
    st.failed.cast = false
    const withTask = !scenario.missingModels?.includes('image')
    const task = withTask ? pushTask(play, ep, TASK_TYPE.cast, 'SUCCESS') : null
    const flow = buildFlow(play, ep)
    const payload = flow.steps.find((s) => s.id === typed)
    return {
      step: typed,
      status: payload?.status,
      noop: !withTask,
      ...(withTask ? {} : { message: '没有需要派发的任务' }),
      dispatched: task
        ? [{ task_id: task.id, task_type: task.task_type, status: task.status, target: { episode: ep.id } }]
        : [],
      reused: [],
      blockers: payload?.blockers ?? [],
      warnings: payload?.warnings ?? [],
      flow,
      created_character_ids: play.characters.map((c) => c.id),
    }
  }

  const task = pushTask(play, ep, TASK_TYPE[typed], 'RUNNING')
  st.running[typed] = { at: mockNow() + 1800, taskId: task.id }
  st.failed[typed] = false
  const flow = buildFlow(play, ep)
  const payload = flow.steps.find((s) => s.id === typed)
  return {
    step: typed,
    status: payload?.status,
    noop: false,
    dispatched: [{ task_id: task.id, task_type: task.task_type, status: task.status, target: { episode: ep.id } }],
    reused: [],
    blockers: payload?.blockers ?? [],
    warnings: payload?.warnings ?? [],
    flow,
  }
}

// ─── 剧本导入 / 草稿 ───────────────────────────────────────────────────────
const MAX_SCRIPT_LENGTH = 200_000

function invalidScript(message: string) {
  return httpError(400, {
    detail: message,
    reason: 'invalid_script',
    blockers: [{ code: 'invalid_script', message }],
  })
}

function assertNoRunningScript(st: EpisodeFlowState) {
  if (st.running.script) throw httpError(409, { detail: '当前集剧本任务正在运行', reason: 'active_task' })
}

function assertSceneRemovalOk(play: Play, ep: Episode, st: EpisodeFlowState, draft: ScriptDraft, confirmRemove: boolean) {
  const current = effectiveDraft(play, ep, st)
  if (!current || confirmRemove) return
  if (!storyboardDone(play, ep, st)) return
  const nextNumbers = new Set(draft.scenes.map((s) => s.scene_number))
  const removed = current.scenes.map((s) => s.scene_number).filter((n) => !nextNumbers.has(n))
  if (removed.length) {
    const message = `删除场景 ${removed.join('、')} 将同时删除关联镜头 / 素材`
    throw httpError(409, {
      detail: message,
      reason: 'scene_removal_conflict',
      blockers: [{ code: 'scene_removal_conflict', message, refs: { scenes: removed } }],
    })
  }
}

function saveScript(play: Play, ep: Episode, st: EpisodeFlowState, draft: ScriptDraft, text: string) {
  const version = (scriptAssetOf(play, ep)?.version ?? st.version ?? 0) + 1
  st.draft = draft
  st.text = text
  st.version = version
  makeAsset(play, ep, 'EPISODE_SCRIPT', {
    version,
    metadata: { text, script_draft: draft },
  })
  syncSceneStubs(ep, draft)
  // 保存成功后下游过期（不删除已有镜头/素材/成片）
  for (const step of ['storyboard', 'assets', 'compose'] as const) {
    if (stepDone(play, ep, st, step)) st.stale[step] = true
  }
}

function handleImport(play: Play, ep: Episode, body: Record<string, unknown>) {
  expireRuns(play, ep)
  const st = stateOf(play, ep)
  assertNoRunningScript(st)
  const text = typeof body.text === 'string' ? body.text : ''
  if (!text.trim()) throw invalidScript('剧本不能为空')
  if (text.length > MAX_SCRIPT_LENGTH) throw invalidScript('剧本超过长度上限')
  const draft = parseImportText(text)
  assertSceneRemovalOk(play, ep, st, draft, Boolean(body.confirm_remove))
  saveScript(play, ep, st, draft, text)
  const asset = scriptAssetOf(play, ep)
  const sceneIds = ep.scenes.map((s) => s.id)
  return {
    asset_id: asset?.id ?? 0,
    script_asset: asset?.id ?? 0,
    version: st.version,
    scenes: sceneIds,
    scene_ids: sceneIds,
    removed_scene_numbers: [],
    draft,
    script_draft: draft,
  }
}

function handleGetDraft(play: Play, ep: Episode) {
  expireRuns(play, ep)
  const st = stateOf(play, ep)
  const asset = scriptAssetOf(play, ep)
  const draft = effectiveDraft(play, ep, st)
  if (!asset && !draft) throw httpError(404, { detail: '当前集尚无剧本', reason: 'no_script' })
  const invalid = scriptInvalid(play, ep, st)
  return {
    asset_id: asset?.id ?? 0,
    script_asset: asset?.id ?? 0,
    version: effectiveVersion(play, ep, st),
    text: effectiveText(play, ep, st),
    draft: invalid ? null : draft,
    script_draft: invalid ? null : draft,
    invalid,
  }
}

function handleSaveDraft(play: Play, ep: Episode, body: Record<string, unknown>) {
  expireRuns(play, ep)
  const st = stateOf(play, ep)
  assertNoRunningScript(st)
  const expected = Number(body.expected_version)
  const current = effectiveVersion(play, ep, st)
  if (!Number.isFinite(expected) || expected < 1) {
    throw httpError(409, {
      detail: 'expected_version 必填',
      reason: 'version_conflict',
      blockers: [{ code: 'version_conflict', message: 'expected_version 必填' }],
    })
  }
  if (expected !== current) {
    throw httpError(409, {
      detail: `剧本版本已变化（当前 ${current}）`,
      reason: 'version_conflict',
      blockers: [{ code: 'version_conflict', message: '剧本已被其他窗口修改' }],
    })
  }
  const draft = body.draft as ScriptDraft | undefined
  if (!draft || !Array.isArray(draft.scenes) || !draft.scenes.length || !Array.isArray(draft.characters)) {
    throw invalidScript('ScriptDraft 结构非法')
  }
  assertSceneRemovalOk(play, ep, st, draft, Boolean(body.confirm_remove))
  const text = draftToText(draft)
  saveScript(play, ep, st, draft, text)
  return {
    asset_id: scriptAssetOf(play, ep)?.id ?? 0,
    script_asset: scriptAssetOf(play, ep)?.id ?? 0,
    version: st.version,
    scenes: ep.scenes.map((s) => s.id),
    scene_ids: ep.scenes.map((s) => s.id),
    removed_scene_numbers: [],
    draft,
    script_draft: draft,
  }
}

// ─── 路由 ─────────────────────────────────────────────────────────────────
export const flowRoutes: Record<string, (ctx: MockCtx) => unknown> = {
  'GET /plays/(\\d+)/flow/': ({ params, query }) => {
    const { play, episode } = readContext(params, query)
    return buildFlow(play, episode)
  },
  'POST /plays/(\\d+)/flow/([^/.]+)/run/': ({ params, query, body }) => {
    const { play, role, episode } = readContext(params, query, body)
    requireWrite(play, role)
    return handleRun(play, episode, params[1] ?? '')
  },
  'POST /plays/(\\d+)/flow/script/import/': ({ params, query, body }) => {
    const { play, role, episode } = readContext(params, query, body)
    requireWrite(play, role)
    return handleImport(play, episode, body ?? {})
  },
  'GET /plays/(\\d+)/flow/script/draft/': ({ params, query }) => {
    const { play, episode } = readContext(params, query)
    return handleGetDraft(play, episode)
  },
  '(?:PUT|PATCH) /plays/(\\d+)/flow/script/draft/': ({ params, query, body }) => {
    const { play, role, episode } = readContext(params, query, body)
    requireWrite(play, role)
    return handleSaveDraft(play, episode, body ?? {})
  },
}
