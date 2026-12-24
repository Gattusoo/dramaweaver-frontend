/**
 * 创作者五步流程（creator-mvp-flow）类型。
 * 契约源（以后端代码为准，mock 不是契约）：
 * - flow 响应由 `apps/creation/pipeline/creator_flow.py` 手工组装（非 DRF Serializer）
 * - 请求序列化器 `apps/creation/serializers/creator_flow.py`
 * - 逐键字段清单见 openspec change design.md D2.5
 * 注意：episode 参数为 Episode 主键 id（非集号）。
 */

/** 五步 id，顺序固定 script → cast → storyboard → assets → compose */
export type FlowStepId = 'script' | 'cast' | 'storyboard' | 'assets' | 'compose'

export type FlowStepStatus = 'ready' | 'running' | 'failed' | 'done' | 'locked'

export type FlowNextAction =
  | 'generate_outline'
  | 'generate_script'
  | 'cast_characters'
  | 'generate_storyboard'
  | 'generate_assets'
  | 'compose'
  | 'wait'
  | 'retry'
  | 'resolve_blockers'
  | 'rerun'
  | 'none'

/** blocker / warning 元素：refs 形状随 code 变化（如 {shots:[...]} / {names:[...]} / 声线数组），前端按需读取 */
export interface FlowBlocker {
  code: string
  message: string
  refs?: unknown
}

/** 后端会下发的 warning code；保留 string 兜底以便后端新增 warning 时不阻塞前端。 */
export type FlowWarningCode =
  | 'no_voice'
  | 'no_tts_model'
  | 'unassigned_dialogue'
  | 'missing_dialogue_beats'
  | 'missing_audio'
  | 'tts_failed'
  | 'shot_count_warning'
  | 'duration_warning'
  | 'reference_not_supported'
  | 'no_bgm'
  | (string & {})

export interface FlowWarning {
  code: FlowWarningCode
  message: string
  refs?: unknown
}

/**
 * 成本估算。后端 `_cost_pair()` 对每个任务返回 value,value，即 cost_min 与 cost_max 恒等，
 * 不是真正的区间；渲染时 cost_min === cost_max 显示单值。无价（未配置定价）时
 * cost_min/cost_max 为 null 且 confidence='none'，UI 显示「暂无定价」，不显示 0。
 */
export interface FlowEstimate {
  image_calls: number
  tts_seconds: number
  llm_calls: number
  /** 字符串化 Decimal 或 null */
  cost_min: string | null
  cost_max: string | null
  currency: string
  confidence: 'low' | 'medium' | 'none'
}

// ─── artifacts（各步固定键，mock 不得新增键）───────────────────────────────

/** script 无剧本时只有 script_asset/scene_count/character_count/shot_count 4 键 */
export interface ScriptArtifacts {
  script_asset: number | null
  version?: number
  text_length?: number
  scene_count: number
  character_count: number
  shot_count: number
  source?: 'generated' | 'imported'
  updated_at?: string
}

export interface CastCharacter {
  id: number
  name: string
  role: string
  /** 后端返回的是 voice_profile 主键 id（非嵌套对象） */
  voice_profile: number | null
  voice_name: string | null
  /** 后端返回的是 reference_image 资产 id */
  reference_image: number | null
}

export interface CastArtifacts {
  characters: CastCharacter[]
}

export interface StoryboardSceneInfo {
  id: number
  scene_number: number
  shot_count: number
}

export interface StoryboardArtifacts {
  scenes: StoryboardSceneInfo[]
  shot_count: number
}

export interface AssetsArtifacts {
  image_count: number
  audio_count: number
  subtitle_ready: boolean
  bgm_ready: boolean
  /** 缺图镜头主键 id 列表 */
  missing_image: number[]
  /** 缺配音镜头主键 id 列表 */
  missing_audio: number[]
}

export interface ComposeArtifacts {
  video_asset_id: number | null
  /** 无成片时为空串 */
  video_url: string
  version: number | null
}

/** artifacts 是各步 union；读取时按 step id 收窄 */
export type FlowArtifacts =
  | ScriptArtifacts
  | CastArtifacts
  | StoryboardArtifacts
  | AssetsArtifacts
  | ComposeArtifacts
  | Record<string, unknown>

export interface FlowStep {
  id: FlowStepId
  step: FlowStepId
  status: FlowStepStatus
  stale: boolean
  ready: boolean
  blockers: FlowBlocker[]
  warnings: FlowWarning[]
  next_action: FlowNextAction
  artifacts: FlowArtifacts
  estimate: FlowEstimate
}

export interface FlowEpisodeDetail {
  id: number
  episode_number: number
  status: string
}

/** GET /api/plays/{id}/flow/?episode= 响应 */
export interface FlowResponse {
  play: number
  episode: number
  episode_detail: FlowEpisodeDetail
  auto_advance: boolean
  /** gen_params.tts_enabled；缺省 true，旧后端可能不返回（前端按 true 兜底） */
  tts_enabled: boolean
  steps: FlowStep[]
}

/** run 响应里 dispatched 元素 */
export interface FlowDispatchedTask {
  task_id: number
  task_type: string
  status: string
  target: {
    shot?: number
    scene?: number
    episode?: number
  }
}

/**
 * POST /api/plays/{id}/flow/{step}/run/ 响应。
 * 202 noop=false 有派发；200 noop=true 无任务（另有 message）。
 */
export interface FlowRunResponse {
  step: FlowStepId
  status: FlowStepStatus
  noop: boolean
  /** noop=true 时存在 */
  message?: string
  /** noop=false 时存在 */
  dispatched?: FlowDispatchedTask[]
  /** 恒为空数组（占位对齐 batch-generate 形状） */
  reused?: unknown[]
  blockers: FlowBlocker[]
  warnings: FlowWarning[]
  flow: FlowResponse
  /** cast 步可能附加 */
  created_character_ids?: number[]
}

/** POST run 请求体 */
export interface FlowRunPayload {
  /** Episode 主键 id（非集号）；undefined 与缺省等价（JSON 序列化时省略） */
  episode?: number | null | undefined
  force?: boolean
  confirm_remove?: boolean
}

// ─── ScriptDraft ───────────────────────────────────────────────────────────

export type ScriptCharacterRole = 'PROTAGONIST' | 'SUPPORTING' | 'ANTAGONIST'
export type ScriptGenderHint = 'MALE' | 'FEMALE' | 'UNKNOWN'
export type ScriptTimeOfDay = 'DAY' | 'NIGHT' | 'DUSK' | 'DAWN'

export interface ScriptDraftCharacter {
  key: string
  name: string
  role: ScriptCharacterRole
  description: string
  appearance_prompt: string
  gender_hint: ScriptGenderHint
}

export type ScriptBeat =
  | { type: 'dialogue'; character_key: string; dialogue: string }
  | { type: 'action'; action: string }

export interface ScriptScene {
  scene_number: number
  location: string
  time_of_day: ScriptTimeOfDay
  description: string
  mood: string
  beats: ScriptBeat[]
}

/** 存 Asset(EPISODE_SCRIPT).metadata.script_draft 的结构化剧本 */
export interface ScriptDraft {
  schema_version: 1
  source: 'generated' | 'imported'
  characters: ScriptDraftCharacter[]
  scenes: ScriptScene[]
}

/** POST flow/script/import/ 响应（后端刻意冗余三组同值别名） */
export interface ScriptImportResponse {
  asset_id: number
  script_asset: number
  version: number
  scenes: number[]
  scene_ids: number[]
  removed_scene_numbers: number[]
  draft: ScriptDraft
  script_draft: ScriptDraft
}

/** PUT flow/script/draft/ 响应与 import 同形状 */
export type ScriptDraftSaveResponse = ScriptImportResponse

/** GET flow/script/draft/ 响应 */
export interface ScriptDraftResponse {
  asset_id: number
  script_asset: number
  version: number
  text: string
  draft: ScriptDraft | null
  script_draft: ScriptDraft | null
  invalid: boolean
}

/** POST flow/script/import/ 请求体 */
export interface ScriptImportPayload {
  text: string
  /** Episode 主键 id（非集号）；undefined 与缺省等价（JSON 序列化时省略） */
  episode?: number | null | undefined
  confirm_remove?: boolean
}

/** PUT flow/script/draft/ 请求体 */
export interface ScriptDraftSavePayload {
  expected_version: number
  draft: ScriptDraft
  /** Episode 主键 id（非集号）；undefined 与缺省等价（JSON 序列化时省略） */
  episode?: number | null | undefined
  confirm_remove?: boolean
}

// ─── 错误 ──────────────────────────────────────────────────────────────────

// reason 类型单一定义在 src/api/client.ts（flowErrorOf 所在处），这里只再导出，避免两份漂移。
export type { FlowErrorReason } from '@/api/client'

/** client.ts normalizeEnvelopeError 规整后的 flow 错误体（信封顶层 extras 已合并到 error.data） */
export interface FlowErrorBody {
  code?: number
  detail?: string
  reason?: string
  blockers?: FlowBlocker[]
  /** 计费 4001 附加 */
  needed?: number
  balance?: number
  [k: string]: unknown
}
