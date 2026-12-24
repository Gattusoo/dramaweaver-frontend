// 后端实体类型 —— 与 ShortPlayGenerating/shortplay/models.py + serializers.py 保持一致

export type PlayStatus =
  | 'DRAFT'
  | 'OUTLINING'
  | 'PAUSED_AT_OUTLINE'
  | 'SCRIPTING'
  | 'PAUSED_AT_SCRIPT'
  | 'STORYBOARDING'
  | 'ASSET_GEN'
  | 'PAUSED_AT_ASSETS'
  | 'COMPOSING'
  | 'COMPLETED'
  | 'PUBLISHED'

export type EpisodeStatus = 'PENDING' | 'SCRIPTING' | 'STORYBOARDING' | 'ASSET_GEN' | 'COMPOSING' | 'COMPLETED'
export type SceneStatus = 'PENDING' | 'DONE'
export type ShotStatus = 'PENDING' | 'READY' | 'REDO'
export type AssetStatus = 'PENDING' | 'GENERATING' | 'READY' | 'FAILED' | 'SUPERSEDED'
export type TaskStatus = 'PENDING' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'RETRYING' | 'CANCELLED' | 'RECOVERY_REQUIRED'

export type AuditMode = 'NONE' | 'KEY_CHECKPOINTS' | 'EVERY_STEP'
export type RedoGranularity = 'SHOT' | 'SCENE' | 'EPISODE'
export type ConsistencyMode = 'REFERENCE_IMAGE' | 'LORA' | 'NONE'
export type ProviderType = 'LLM' | 'TTS' | 'IMAGE' | 'VIDEO'
export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN'
export type Gender = 'MALE' | 'FEMALE'
export type ShotType = 'CLOSE_UP' | 'WIDE' | 'MEDIUM' | 'EXTREME_CLOSEUP'
export type TimeOfDay = 'DAY' | 'NIGHT' | 'DUSK' | 'DAWN'
export type CharacterRole = 'PROTAGONIST' | 'SUPPORTING' | 'ANTAGONIST'

/**
 * 创作参数（Play.gen_params）：创作首页按选中模型的 capabilities.gen_params 选出的值，
 * 创建短剧时随 payload 落库，详情页可读回。后端缺省为 {}，故各键可缺省。
 * 高级参数（模型 schema 的 advanced 项）以 key 直存，如 { cfg_scale: 7 }。
 */
export interface PlayGenParams {
  create_type?: string
  style?: string
  aspect_ratio?: string
  duration?: string
  count?: number
  /** creator-mvp-flow：false 关闭自动推进（后端写入布尔值） */
  auto_advance?: boolean
  /** creator-mvp-flow D-020：false 关闭配音（不派发 TTS，静音合成）；缺省 true */
  tts_enabled?: boolean
  /** 高级参数：key 由模型 schema 决定（cfg_scale / seed / motion 等）；
   *  后端 JSON 里也存布尔开关（如 fallback_on_limit），不能只允许 string | number */
  [key: string]: string | number | boolean | undefined
}

/**
 * 模型高级参数描述（capabilities.gen_params.advanced[]）：
 * 由模型自述支持的参数，前端按 schema 渲染控件，不预设固定集合。
 */
export interface GenParamSpec {
  key: string
  label: string
  type: 'enum' | 'range'
  /** enum 时的可选项 */
  options?: string[]
  /** range 时的取值范围 */
  min?: number
  max?: number
  step?: number
  default: string | number
}
/** 后端 2026-11-16 退役全局四级角色：身份只分平台管理员标记与普通用户；剧内角色见 PlayMember.role */
export interface User {
  id: number
  username: string
  email: string
  /** 平台管理员：只解锁管理菜单与 admin 端点；不赋予任何剧内业务权限（剧内权限只看成员表） */
  is_platform_admin?: boolean
  first_name?: string
  last_name?: string
}

/** 剧内成员角色（后端 MemberRole；owner 行是 created_by 的镜像） */
export type PlayMemberRole = 'owner' | 'editor' | 'viewer'

/** PlaySerializer.get_members 回显的 active 成员行（后端只返这四个字段） */
export interface PlayMember {
  user: number
  username: string
  role: PlayMemberRole
  accepted_at: string | null
}

/** 被邀人视角的待接受邀请（GET /api/plays/invitations/）；invitee 仅 mock 内部登记用 */
export interface PlayInvitation {
  id: number
  play: number
  play_title: string
  role: PlayMemberRole
  invitee?: number
  created_at: string
  expires_at: string
  expired: boolean
}
export type ReviewPoint = 'OUTLINE' | 'EPISODE_SCRIPT' | 'CHARACTER_REF' | 'ASSETS' | 'COMPLETED'

// ---- 积分钱包（backend-billing-wallet；金额一律为整数「分」，1 元 = 100 分）----

/** 流水类型（后端 WalletEntry.type；meter 为第二期存储计量，本期只记量不改余额） */
export type WalletEntryType = 'grant' | 'hold' | 'settle' | 'refund' | 'adjust' | 'fee' | 'meter'
/** 仅 hold 有生命周期：ACTIVE 冻结中 → SETTLED 已结算 / RELEASED 已释放；其余类型恒 SETTLED */
export type WalletEntryStatus = 'ACTIVE' | 'SETTLED' | 'RELEASED'

/** 只追加流水（GET /api/wallet/ 的 entries[]；后端无更新/删除端点） */
export interface WalletEntry {
  id: number
  /** 管理员钱包列表的嵌套流水带 wallet；用户自查也回显该字段 */
  wallet?: number
  type: WalletEntryType
  status: WalletEntryStatus
  /** 带符号金额（分）：正=加余额，负=扣余额 */
  amount: number
  /** 写入后余额快照（分），可重放校验 */
  balance_after: number
  ref_kind: string
  ref_id: string
  note: string
  expires_at: string | null
  created_at: string
}

/**
 * 用户钱包：MyWalletSerializer 只返回 id/balance/entries/updated_at；
 * 管理员 WalletSerializer 额外返回 user/username/created_at。
 */
export interface Wallet {
  id: number
  /** 余额（分） */
  balance: number
  entries: WalletEntry[]
  updated_at: string
  user?: number
  username?: string
  created_at?: string
}

export interface WalletAdjustPayload {
  /** 整数分，可正可负，不可为 0 */
  amount: number
  /** 调整原因（必填，写审计） */
  note: string
}

/** POST /api/admin/wallets/{user}/adjust/ 响应 */
export interface WalletAdjustResult {
  balance: number
  entry_id: number
  amount: number
  balance_after: number
}

/**
 * 降级链计价口径（后端 annotate_chain_with_source 的节点字段）。
 * - source=platform：平台内置渠道，按用量计价（price_points 为 null）
 * - source=credential：用户自带凭证，按服务费率（分/次）
 * 当前消费端点尚未暴露这两个字段；页面必须显示「未提供」，不得猜 0。
 */
export type ProviderSource = 'platform' | 'credential'
export interface FailoverNodePricing {
  source?: ProviderSource
  price_points?: number | null
}

export type AssetType =
  | 'OUTLINE'
  | 'EPISODE_SCRIPT'
  | 'STORYBOARD'
  | 'CHARACTER_REF'
  | 'IMAGE'
  | 'AUDIO'
  | 'BGM'
  | 'VIDEO'
  | 'SUBTITLE'
  | 'TRANSITION'
  | 'INTRO'
  | 'OUTRO'
  | 'BG_IMAGE'
  | 'PREVIEW'
  | 'TRAILER'
  | 'SFX'

/** 公共素材库前端内置展示元数据的类型子集（后端 AssetLibrarySerializer 接受全部 AssetType，读取时须做兜底） */
export type LibraryAssetType = 'BGM' | 'TRANSITION' | 'INTRO' | 'OUTRO' | 'BG_IMAGE'

/** DRF DecimalField 序列化为字符串 */
export type Decimal = string | number

export interface VoiceProfile {
  id: number
  name: string
  gender: Gender
  provider: number
  voice_id: string
  parameters: Record<string, unknown>
  preview_url: string
  created_at: string
}

export interface Character {
  id: number
  play: number
  name: string
  role: CharacterRole
  description: string
  appearance_prompt: string
  reference_image: number | null
  /** 读：嵌套对象；写：voice_profile_id */
  voice_profile: VoiceProfile | null
  lora_model_id: string
  created_at: string
  updated_at: string
}

export interface Shot {
  id: number
  scene: number
  shot_number: number
  shot_type: ShotType
  visual_prompt: string
  dialogue: string
  dialogue_character: number | null
  action_note: string
  emotion_tag: string
  /** 整数秒 */
  duration_estimate: number
  status: ShotStatus
  current_image_asset: number | null
  current_audio_asset: number | null
  created_at: string
  updated_at: string
}

export interface Scene {
  id: number
  episode: number
  scene_number: number
  location: string
  time_of_day: TimeOfDay
  description: string
  mood: string
  status: SceneStatus
  shots: Shot[]
  created_at: string
  updated_at: string
}

export interface Episode {
  id: number
  play: number
  episode_number: number
  title: string
  synopsis: string
  status: EpisodeStatus
  duration_seconds: number
  video_url: string
  current_video_asset: number | null
  scenes: Scene[]
  subtitle_tracks: number[]
  created_at: string
  updated_at: string
}

export interface AgentConfigBrief {
  id: number
  name: string
  description: string
}

/** GET /api/plays/ 与 /api/plays/{id}/ 返回同一结构（含完整生产树） */
export interface Play {
  id: number
  title: string
  synopsis: string
  genre: string
  total_episodes: number
  status: PlayStatus
  audit_mode: AuditMode
  redo_granularity: RedoGranularity
  consistency_mode: ConsistencyMode
  /** 创作参数（后端 Play.gen_params，缺省 {}） */
  gen_params: PlayGenParams
  agent_config: AgentConfigBrief | null
  created_by: number | null
  /** 剧内 active 成员（后端 PlaySerializer.get_members；权限判定唯一来源） */
  members: PlayMember[]
  thumbnail_url: string
  episodes: Episode[]
  characters: Character[]
  created_at: string
  updated_at: string
}

export interface Asset {
  id: number
  play: number
  episode: number | null
  scene: number | null
  shot: number | null
  character: number | null
  asset_type: AssetType
  version: number
  status: AssetStatus
  artifact_url: string
  thumbnail_url: string
  /** 文本类产出（大纲/剧本）存于 metadata.text；音频时长存于 metadata.duration_seconds */
  metadata: { text?: string; duration_seconds?: number; [k: string]: unknown }
  ai_provider: number | null
  /** CharField：使用的模型名（后端 blank=True，空为 ''） */
  ai_model: string
  prompt: string
  /** 生成参数（JSONField） */
  parameters: Record<string, unknown>
  cost: Decimal
  /** 依赖的上游资产（M2M，读侧嵌套） */
  depends_on: Asset[]
  created_at: string
  updated_at: string
}

export interface TaskRecord {
  id: number
  play: number
  episode: number | null
  scene: number | null
  shot: number | null
  asset: number | null
  task_type: string
  status: TaskStatus
  celery_task_id: string
  ai_provider: number | null
  /** CharField：使用的模型名 */
  ai_model: string
  input_summary: Record<string, unknown>
  output_summary: Record<string, unknown>
  error_message: string
  retry_count: number
  cost: Decimal
  started_at: string | null
  completed_at: string | null
  created_at: string
  updated_at: string
}

export interface LibraryAsset {
  id: number
  name: string
  /** 后端不限于 LibraryAssetType 五种（如 SFX/IMAGE 也可入库），渲染侧用 typeMetaOf/typeLabelOf 兜底 */
  asset_type: AssetType
  file_url: string
  thumbnail_url: string
  /** 约定：metadata.duration（秒）、metadata.tags（标签）；显式 undefined 保留为对象自有键 */
  metadata: { duration?: number | undefined; tags?: string[] | undefined; [k: string]: unknown }
  /** 授权协议（≤100；公开 BGM 必填，后端去首尾空白） */
  license: string
  /** 来源（≤500；公开 BGM 必填） */
  source: string
  /** 署名文案（公开 BGM 必填） */
  attribution: string
  is_public: boolean
  owner: number | null
  created_at: string
}

export interface AIModel {
  id: number
  provider: number
  model_name: string
  display_name: string
  model_type: ProviderType
  capabilities: Record<string, unknown>
  cost_config: Record<string, unknown>
  is_active: boolean
  /** 模型级协议（models.py:161-165）；null 表示继承 provider.api_protocol */
  api_protocol?: string | null
  created_at: string
}

/**
 * 创作模型（GET /api/ai-models/creation/ 的轻量视图）。
 * 后端 AIModelCreationSerializer 只返回这 4 个字段（不含 cost_config / model_name / provider / is_active），
 * 服务端已按 is_active=True 过滤——前端不要再依赖 is_active 判断可用性。
 */
export interface CreationModel {
  id: number
  display_name: string
  model_type: ProviderType
  capabilities: Record<string, unknown>
}

export interface AIProvider {
  id: number
  name: string
  provider_type: ProviderType
  adapter_type: string
  /** 归一后的协议（models.py:43-47）；读侧只归一已存储值，legacy adapter_type（api_protocol=null）由前端本地 alias 兜底（design D2.5）；写时优先于 adapter_type */
  api_protocol?: string | null
  /** 仅 openai_compat 合法的路径覆盖配置（serializers.py:300-330）；其他协议必须为空 */
  protocol_config?: Record<string, unknown> | null
  base_url: string
  /** 仅写（platform 行的平台 Key）；读取永远不回显，改用 has_key 判断是否已配置 */
  api_key_encrypted?: string
  /** 平台行是否已配置 Key；custom 行永远 false（Key 走 UserProviderCredential） */
  has_key?: boolean
  /** platform=平台内置（按量计价）；custom=用户自建（凭证计费）。后端始终回显 */
  visibility: 'platform' | 'custom'
  /** custom 行的属主；platform 行为 null */
  created_by?: number | null
  is_active: boolean
  priority: number
  rate_limit: { max_rpm?: number | undefined; max_concurrent?: number | undefined }
  timeout_seconds: number
  retry_count: number
  models: AIModel[]
  /** 只读费率披露：custom 行每次调用向属主收取的固定服务费（分）；platform 行为 null */
  service_fee_per_call: number | null
  created_at: string
}

/** 用户对 custom 供应商的私有凭证（Key 只写；读取仅回末 4 位） */
export interface UserProviderCredential {
  id: number
  user: number
  provider: number
  provider_name: string
  label: string
  key_last4: string
  is_active: boolean
  last_verified_at: string | null
  created_at: string
  updated_at: string
}

export interface CredentialPayload {
  provider: number
  label?: string
  is_active?: boolean
  /** 仅创建/换 Key 时提交；留空表示保持不变 */
  api_key?: string
}

export interface CredentialVerifyResult {
  ok: boolean
  reason: string
  last_verified_at: string
}

export interface AgentConfig {
  id: number
  name: string
  description: string
  /** 读侧为嵌套 AIModel，写侧使用 *_model_id */
  llm_model: AIModel | null
  tts_model: AIModel | null
  image_model: AIModel | null
  video_model: AIModel | null
  llm_failover: number[]
  tts_failover: number[]
  image_failover: number[]
  video_failover: number[]
  retry_count: number
  retry_backoff: Record<string, unknown>
  fallback_on_limit: boolean
  default_audit_mode: AuditMode
  default_redo_granularity: RedoGranularity
  consistency_mode: ConsistencyMode
  prompt_templates: Record<string, string>
  style_params: Record<string, unknown>
  is_template: boolean
  created_by: number | null
  created_at: string
  // ---- 创作助手（backend-play-assistant 任务 2.2，后端未上线前可能缺省） ----
  /** 为空时使用 llm_model；必须 capabilities.supports_tools 为真 */
  assistant_model?: AIModel | null
  assistant_failover?: number[]
  assistant_budget?: AssistantBudget
  /** 多级助手模型（backend-cost-optimization / assistant-models-wiring）：空档回退 assistant_model 单档 */
  assistant_models?: AssistantModels
}

/**
 * 助手多级模型三档（AgentConfigSerializer.validate_assistant_models）。
 * 值均为 AIModel pk；字段可缺省或为 null（读侧可能为 {}）。
 * 后端约束：small 档允许不支持工具调用的 LLM（摘要/压缩），medium/large 须 supports_tools=true。
 */
export interface AssistantModels {
  small?: number | null
  medium?: number | null
  large?: number | null
}

export interface AssistantBudget {
  /** 单会话费用上限（元） */
  max_cost?: number
  /** 单轮最多调用模型次数 */
  max_iterations?: number
  /** 单轮最多工具调用次数 */
  max_tool_calls?: number
  /** 单个工具最多尝试次数（含首次；后端正整数） */
  max_tool_attempts?: number
  /** 整轮工具尝试总上限；0 表示按 max_tool_calls*2 推导 */
  max_total_tool_attempts?: number
  /** 工具重试退避基数（毫秒） */
  tool_retry_backoff_ms?: number
}

export interface DistributionChannel {
  id: number
  name: string
  platform: string
  api_config: Record<string, unknown>
  format_requirements: Record<string, unknown>
  is_active: boolean
  created_at: string
}
