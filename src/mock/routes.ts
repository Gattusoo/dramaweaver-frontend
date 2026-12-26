// Mock 路由表：路径与 ShortPlayGenerating/shortplay/urls.py 一致
import type {
  AIProvider, Asset, AuditMode, Character, CharacterRole, ConsistencyMode, Episode, Play, PlayGenParams,
  PlayInvitation, PlayMemberRole, PlayStatus, ProviderType, RedoGranularity, TaskRecord,
} from '@/types/models'
import { formatText } from '@/utils/text'
import { isRecord, state as S, type MockCtx, type MockBody } from './adapter'
import { assetLibraryRoutes } from './assetLibrary'
import { assistantRoutes } from './assistant'
import { billingMock, billingReject, billingRoutes, sessionUser } from './billing'
import { credentialRoutes } from './credentials'
import { distributionRoutes } from './distribution'
import { inspirationRoutes } from './inspiration'
import { learningRoutes } from './learning'
import { toolRoutes } from './tools'
import { clearFlowForPlay, flowRoutes } from './creatorFlow'
import * as seed from './seed'
import { MOCK_DETERMINISTIC, mockNow } from './deterministic'

type Ctx = MockCtx

const AUDIT_MODES: readonly AuditMode[] = ['NONE', 'KEY_CHECKPOINTS', 'EVERY_STEP']
const REDO_GRANULARITIES: readonly RedoGranularity[] = ['SHOT', 'SCENE', 'EPISODE']
const CONSISTENCY_MODES: readonly ConsistencyMode[] = ['REFERENCE_IMAGE', 'LORA', 'NONE']
const PLAY_STATUSES: readonly PlayStatus[] = [
  'DRAFT', 'OUTLINING', 'PAUSED_AT_OUTLINE', 'SCRIPTING', 'PAUSED_AT_SCRIPT', 'STORYBOARDING',
  'ASSET_GEN', 'PAUSED_AT_ASSETS', 'COMPOSING', 'COMPLETED', 'PUBLISHED',
]

/** 请求边界枚举收窄：命中允许值保留，缺失/非法回落默认值（mock 不替代后端校验） */
function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  if (typeof value !== 'string') return fallback
  return allowed.find((item) => item === value) ?? fallback
}

// ---- AIProvider 行级权限（与后端 AIProviderViewSet 对齐） ----
// 唯一当前用户解析：持久认证态优先，billingMock.setUser 为显式覆盖（登录/注册/测试）；
// 归属写入、剧内权限、供应商可见性必须共用同一口径，否则刷新后会出现写 user2、判 admin 的错位。
const mockUser = () => sessionUser()
const mockIsAdmin = () => Boolean(mockUser().is_platform_admin)
const authUser = () => ({ id: mockUser().id, username: mockUser().username })
const authUserId = () => authUser().id
const providerVisibleTo = (p: AIProvider) => p.visibility === 'platform' || p.created_by === mockUser().id
/** 读侧不回传 api_key_encrypted（后端 write_only），只回 has_key */
const publicProvider = (p: AIProvider) => {
  const { api_key_encrypted, ...rest } = p
  return { ...rest, has_key: Boolean(p.has_key || api_key_encrypted) }
}
const providerValidationError = (errors: Record<string, string[]>) =>
  S.httpError(400, { detail: '参数校验失败', errors })

// 后端 2026-11-16 退役全局四级角色：登录/注册响应只有 is_platform_admin 标记
const me = { id: 1, username: 'admin', email: 'admin@example.com', is_platform_admin: true, first_name: '', last_name: '' }

/** mock 邀请数据库（与后端 PlayInvitation 语义一致）；成员以各 play.members 为唯一事实来源 */
let invitations: PlayInvitation[] = []
const MEMBER_LIMIT = 20

/** 冻结原因登记表（play id → reason；空 = 未冻结）。后端 PlaySerializer 不回显 frozen_reason，
 * 业务侧只通过 403 code=4003 感知，管理员审核快照里可见——mock 同构。
 * 放在 adapter db 中，供 creatorFlow mock 共用。 */
const frozen = S.db.frozen

const ACTIVE_TASK = ['PENDING', 'RUNNING', 'RETRYING']

/** 剧内写权限（mock 以 play.members 为唯一事实来源） */
function writablePlay(play: Play) {
  return play.members.some((m) => m.user === mockUser().id && (m.role === 'owner' || m.role === 'editor'))
}

/** 在生产树中定位镜头及其所属集/场 */
function findShot(shotId: number) {
  for (const play of S.db.plays) {
    for (const episode of play.episodes) {
      for (const scene of episode.scenes) {
        const shot = scene.shots.find((x) => x.id === shotId)
        if (shot) return { play, episode, scene, shot }
      }
    }
  }
  return undefined
}

/** 全局定位资产（compare 需要识别跨剧目标） */
function findAsset(assetId: number) {
  for (const play of S.db.plays) {
    const asset = S.assetsOf(play).find((a) => a.id === assetId)
    if (asset) return { play, asset }
  }
  return undefined
}

/** 预览开关（mock 演示用；off 时按后端 ENABLE_ASSET_PREVIEW 关闭语义返回 404） */
const previewEnabled = () => typeof localStorage === 'undefined' || localStorage.getItem('sp-mock-asset-preview') !== 'off'

/** 剧级配音开关（对齐后端 dispatcher.tts_enabled：缺省 true，false/0/no/off 关闭） */
function ttsEnabledMock(play: Play) {
  const raw = play.gen_params?.tts_enabled
  if (typeof raw === 'boolean') return raw
  if (raw == null) return true
  return !['false', '0', 'no', 'off'].includes(String(raw).trim().toLowerCase())
}

/** 追加一条任务记录（mock 任务表与后端 TaskRecord 同形） */
function pushTask(play: Play, taskType: string, extra: Partial<TaskRecord> = {}): TaskRecord {
  const record: TaskRecord = {
    id: S.nextId(), play: play.id, episode: null, scene: null, shot: null, asset: null,
    task_type: taskType, status: 'RUNNING', celery_task_id: '', ai_provider: null, ai_model: '',
    input_summary: {}, output_summary: {}, error_message: '', retry_count: 0, cost: '0',
    started_at: S.nowIso(), completed_at: null, created_at: S.nowIso(), updated_at: S.nowIso(),
    ...extra,
  }
  S.tasksOf(play).unshift(record)
  return record
}

const samePosition = (a: Asset, b: Asset) =>
  a.play === b.play && a.episode === b.episode && a.scene === b.scene && a.shot === b.shot &&
  a.character === b.character && a.asset_type === b.asset_type

const frozenError = (play: Play) =>
  S.httpError(403, { code: 4003, reason: 'play_frozen', detail: `该作品已被平台管理员冻结：${frozen[play.id]}` })

/** mock 工作台开关：worker 停机时队列任务显示「排队中」、健康卡给出告警 */
const workerDown = () => typeof localStorage !== 'undefined' && localStorage.getItem('sp-mock-worker-down') === '1'

/** 全局定位任务记录（cancel/retry/recovery 使用） */
function findTaskRecord(id: number) {
  for (const play of S.db.plays) {
    const task = S.tasksOf(play).find((t) => t.id === id)
    if (task) return { play, task }
  }
  return undefined
}

const memberRole = (play: Play, userId: number) => play.members.find((m) => m.user === userId)?.role
const canReadPlay = (play: Play) => Boolean(memberRole(play, mockUser().id))
const canManagePlay = (play: Play) => memberRole(play, mockUser().id) === 'owner'
/** 后端 manage 层（PlayViewSet.manage_actions）动作：仅 owner；mock 必须与真实 403 一致 */
const requireManagePlay = (play: Play) => {
  if (!canManagePlay(play)) throw S.httpError(403, { detail: '无权修改该短剧' })
}
const requireWritePlay = (play: Play) => {
  if (!writablePlay(play)) throw S.httpError(403, { detail: '无权修改该短剧' })
}

/** 恢复令牌（mock 只保存 hash 语义的明文映射；确认即作废） */
const recoveryTokens = new Map<number, { token: string; expiresAt: number }>()

/** 导入项目：按「文件名+大小」生成稳定 project_uuid，便于演示同包重复导入 409 */
const importUuid = (file: File) => {
  const raw = `${file.name}:${file.size}`
  let hash = 2166136261
  for (let i = 0; i < raw.length; i++) hash = Math.imul(hash ^ raw.charCodeAt(i), 16777619) >>> 0
  return `mock-${hash.toString(16).padStart(8, '0')}-0000-4000-8000-${String(hash).padStart(12, '0')}`
}

const importedProjectUuids = new Set<string>()

function precheckFile(body: unknown) {
  const file = body instanceof FormData ? body.get('file') : null
  if (!(file instanceof File)) throw S.httpError(400, { detail: '缺少 file 字段（multipart 上传 ZIP）' })
  if (/bad/i.test(file.name)) throw S.httpError(400, { detail: '不是合法的项目 ZIP 归档' })
  if (/path|traversal/i.test(file.name)) throw S.httpError(400, { detail: '包内路径包含非法字符（绝对路径/穿越）' })
  // 与后端 import_precheck.py 文案一致：缺失清单 / 不支持的 schema_version
  if (/no-?manifest|missing/i.test(file.name)) throw S.httpError(400, { detail: '缺少 MANIFEST.sha256 校验清单' })
  if (/schema/i.test(file.name)) throw S.httpError(400, { detail: '不支持的清单版本 schema_version=2（当前支持 1）' })
  const title = file.name.replace(/\.zip$/i, '') || '导入项目'
  return {
    file,
    report: {
      project_uuid: importUuid(file),
      title,
      schema_version: 1,
      episodes: 3,
      characters: 2,
      assets: 5,
      dependencies: 0,
      files_verified: 8,
      bytes_total: file.size,
    },
  }
}

/** 项目会话保存：按内容摘要判重（同内容连续保存不制造新版本） */
const saveCache = new Map<number, { episodes: Record<number, { digest: string; version: number }>; charactersDigest: string }>()
const digestOf = (value: unknown) => {
  let hash = 2166136261
  const text = JSON.stringify(value)
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619) >>> 0
  return hash.toString(16).padStart(8, '0')
}
const cacheCleared = new Map<number, boolean>()

/** 各供应商类型的可拉取模型清单（mock 演示用；GET models 返回全量，existing_models 供前端置灰） */
const MODEL_CATALOG: Record<string, string[]> = {
  LLM: ['DeepSeek-V3', 'DeepSeek-R1', 'GPT-4o', 'GPT-4o-mini', 'Qwen-Max', 'Qwen-Plus', 'ds-experimental-9'],
  TTS: ['CosyVoice-2', 'CosyVoice-300M', 'Minimax-Speech-02'],
  IMAGE: ['SD-XL', 'SD-3.5', 'Flux.1-dev', 'Flux.1-schnell'],
  VIDEO: ['Kling-1.6', 'Kling-2.0', 'Hailuo-02'],
}

/** 后端 MODEL_TYPES（protocols.py:9） */
const MODEL_TYPES: ProviderType[] = ['LLM', 'IMAGE', 'TTS', 'VIDEO']

/** 发现结果的元数据（mock 演示用）：capabilities / cost_config / 建议类型字段均来自真实契约。 */
type CatalogMeta = {
  capabilities?: Record<string, unknown>
  cost_config?: Record<string, unknown>
  /** unknown 显式 null（不默认 LLM）；未写则用供应商类型 */
  suggested_model_type?: ProviderType | null
  suggested_protocol?: string | null
  model_type_source?: 'upstream_metadata' | 'name_heuristic' | 'unknown'
  confidence?: 'high' | 'low' | 'none'
}

const MODEL_CATALOG_META: Record<string, CatalogMeta> = {
  'deepseek-v3': { capabilities: { context_window: 128000 } },
  'deepseek-r1': { capabilities: { context_window: 128000 } },
  'gpt-4o': { capabilities: { supports_vision: true, context_window: 128000 } },
  // 低置信示例：名称启发式猜出 LLM，前端预选但标注「低置信」
  'gpt-4o-mini': { capabilities: { context_window: 128000 }, model_type_source: 'name_heuristic', confidence: 'low' },
  'qwen-max': { capabilities: { context_window: 32768 } },
  'qwen-plus': { capabilities: { context_window: 131072 } },
  // 未识别示例：类型 null、来源 unknown，前端必须显式选择类型后才能勾选
  'ds-experimental-9': { suggested_model_type: null, suggested_protocol: null, model_type_source: 'unknown', confidence: 'none' },
  'sd-xl': { capabilities: { is_free: true }, cost_config: { cost_per_image: 0 } },
  'sd-3.5': { cost_config: { cost_per_image: 0.02 } },
  // 参数契约示例：管理弹窗参数列读取 capabilities.parameters.fields
  'flux.1-dev': {
    cost_config: { cost_per_image: 0.03 },
    capabilities: {
      parameters: {
        schema_version: 1, source: 'static', strict: true,
        fields: {
          size: { type: 'enum', values: ['1024x1024', '1024x1792', '1792x1024'], default: '1024x1024' },
          steps: { type: 'integer', min: 1, max: 50, default: 20 },
        },
      },
    },
  },
  'flux.1-schnell': { cost_config: { cost_per_image: 0.01 } },
  'kling-1.6': { cost_config: { cost_per_second: 0.1 } },
  'kling-2.0': { cost_config: { cost_per_second: 0.15 } },
  'hailuo-02': { cost_config: { cost_per_second: 0.12 } },
  'minimax-speech-02': {
    cost_config: { cost_per_second: 0.01 },
    capabilities: {
      parameters: {
        schema_version: 1, source: 'static', strict: true,
        fields: {
          voice_id: { type: 'string' },
          speed: { type: 'number', min: 0.5, max: 2, default: 1 },
          response_format: { type: 'enum', values: ['mp3', 'wav'], default: 'mp3' },
        },
      },
    },
  },
}

type MockProtocolInfo = { family: string; label: string; types: ProviderType[]; path_uses_model?: boolean }

/** 五类协议家族（与后端 protocols.py PROTOCOLS / PROTOCOL_FAMILIES 对齐，2026-12-07 核实）。
 *  openai_compat 一个协议服务四类能力；custom 家族挂厂商专有单能力实现。 */
const PROTOCOLS: Record<string, MockProtocolInfo> = {
  openai_compat: { family: 'openai_compat', label: 'OpenAI 兼容（Chat/Images/Audio/Videos）', types: ['LLM', 'IMAGE', 'TTS', 'VIDEO'] },
  openai_responses: { family: 'openai_responses', label: 'OpenAI Responses', types: ['LLM'] },
  anthropic_messages: { family: 'anthropic_messages', label: 'Anthropic 兼容（Messages）', types: ['LLM'] },
  gemini_generate: { family: 'gemini_generate', label: 'Gemini 兼容（generateContent）', types: ['LLM'], path_uses_model: true },
  comfyui_workflow: { family: 'custom', label: 'ComfyUI Workflow', types: ['IMAGE'] },
  bfl_async: { family: 'custom', label: 'BFL Async', types: ['IMAGE'] },
  azure_speech: { family: 'custom', label: 'Azure Speech', types: ['TTS'] },
  cosyvoice_http: { family: 'custom', label: 'CosyVoice HTTP', types: ['TTS'] },
  edge_speech: { family: 'custom', label: 'Edge Speech', types: ['TTS'] },
  minimax_t2a: { family: 'custom', label: 'MiniMax T2A', types: ['TTS'] },
  kling_async: { family: 'custom', label: 'Kling Async', types: ['VIDEO'] },
  hailuo_async: { family: 'custom', label: 'Hailuo Async', types: ['VIDEO'] },
}

const PROTOCOL_FAMILY_LABELS: Record<string, string> = {
  openai_compat: 'OpenAI 兼容',
  openai_responses: 'OpenAI Responses',
  anthropic_messages: 'Anthropic 兼容',
  gemini_generate: 'Gemini 兼容',
  custom: '自定义协议',
}
const PROTOCOL_FAMILY_ORDER = ['openai_compat', 'openai_responses', 'anthropic_messages', 'gemini_generate', 'custom']

/** adapters 响应（views.py:300-329）：families（五类家族）+ protocols（按能力兼容视图） */
const adaptersPayload = () => {
  const families = PROTOCOL_FAMILY_ORDER.map((family) => {
    const protocols = Object.entries(PROTOCOLS)
      .filter(([, info]) => info.family === family)
      .map(([protocol, info]) => ({ protocol, label: info.label, types: info.types }))
    const supported = new Set(protocols.flatMap((p) => p.types))
    return {
      family,
      label: PROTOCOL_FAMILY_LABELS[family],
      types: MODEL_TYPES.filter((t) => supported.has(t)),
      protocols,
    }
  })
  const groups: Record<ProviderType | 'CUSTOM', { protocol: string; label: string }[]> = { LLM: [], IMAGE: [], TTS: [], VIDEO: [], CUSTOM: [] }
  for (const family of families) {
    for (const impl of family.protocols) {
      if (family.family === 'custom') {
        groups.CUSTOM.push({ protocol: impl.protocol, label: impl.label })
        continue
      }
      for (const modelType of impl.types) groups[modelType].push({ protocol: impl.protocol, label: impl.label })
    }
  }
  return { count: families.length, families, protocols: groups }
}

/** 旧 adapter_type / 旧协议名 → 五类协议（protocols.py PROTOCOL_ALIASES） */
const PROTOCOL_ALIASES: Record<string, string> = {
  openai_chat: 'openai_compat', openai_completions: 'openai_compat', openai_images: 'openai_compat',
  openai_audio_speech: 'openai_compat', openai_videos: 'openai_compat', custom_openai: 'openai_compat',
  custom: 'openai_compat', openai: 'openai_compat', deepseek: 'openai_compat', qwen: 'openai_compat',
  sensenova: 'openai_compat', zhipu: 'openai_compat', kimi: 'openai_compat', moonshot: 'openai_compat',
  wenxin: 'openai_compat', doubao: 'openai_compat', hunyuan: 'openai_compat', minimax: 'openai_compat',
  gemini: 'openai_compat', ollama: 'openai_compat', siliconflow: 'openai_compat',
  openrouter: 'openai_compat', groq: 'openai_compat', dall_e: 'openai_compat', seedream: 'openai_compat',
  jimeng: 'openai_compat', custom_openai_image: 'openai_compat', openai_tts: 'openai_compat',
  volcengine_doubao: 'openai_compat', custom_openai_tts: 'openai_compat',
  claude: 'anthropic_messages',
  sd_comfyui: 'comfyui_workflow', comfyui: 'comfyui_workflow', flux: 'bfl_async',
  azure_tts: 'azure_speech', cosyvoice: 'cosyvoice_http', edge_tts: 'edge_speech', edge: 'edge_speech',
  minimax_tts: 'minimax_t2a', kling: 'kling_async', hailuo: 'hailuo_async',
}

/** 协议解析失败时按能力回退（protocols.py RUNTIME_DEFAULT_BY_TYPE，全部为 openai_compat） */
const RUNTIME_DEFAULT_BY_TYPE: Record<string, string> = {
  LLM: 'openai_compat', IMAGE: 'openai_compat', TTS: 'openai_compat', VIDEO: 'openai_compat',
}

/** openai_compat 允许覆盖的路径键（protocols.py PROTOCOL_CONFIG_KEYS） */
const PROTOCOL_CONFIG_KEYS = ['models_path', 'chat_path', 'images_path', 'audio_path', 'videos_path']

/** 协议名归一：已知协议/旧别名 → 五类协议；未知返回 null（protocols.py normalize_protocol） */
const normalizeProtocolName = (value?: string | null): string | null => {
  const key = String(value ?? '').trim().toLowerCase()
  if (!key) return null
  if (PROTOCOLS[key]) return key
  return PROTOCOL_ALIASES[key] ?? null
}

/** provider.api_protocol → 旧 adapter_type 别名；无配置返回 null（protocols.py resolve_provider_protocol） */
const resolveProviderProtocol = (p: { api_protocol?: string | null; adapter_type?: string }): string | null => {
  const configured = String(p.api_protocol ?? '').trim()
  if (configured) return normalizeProtocolName(configured)
  return normalizeProtocolName(p.adapter_type)
}

/** 协议是否支持某能力（protocols.py protocol_matches_type） */
const protocolMatchesType = (protocol: string, modelType: string): boolean =>
  Boolean(PROTOCOLS[protocol]?.types.includes(modelType as ProviderType))

/** 发现结果的建议协议：provider 协议同族优先，否则 openai_compat（protocol_for_suggestion 简化） */
const protocolForSuggestion = (p: { api_protocol?: string | null; adapter_type?: string }, modelType: ProviderType): string | null => {
  const resolved = resolveProviderProtocol(p)
  if (resolved && protocolMatchesType(resolved, modelType)) return resolved
  return RUNTIME_DEFAULT_BY_TYPE[modelType] ?? null
}

/** 导入冲突比较用：显式协议优先，否则继承 provider（model_catalog.py _effective_protocol） */
const effectiveProtocol = (p: { api_protocol?: string | null; adapter_type?: string }, explicit?: string | null): string | null =>
  (explicit && String(explicit).trim() ? normalizeProtocolName(String(explicit)) : null) ?? resolveProviderProtocol(p)

/** 供应商写侧协议校验（serializers.py:222-277）：adapter_type 归一、protocol_conflict、
 *  协议能力匹配、protocol_config 仅 openai_compat。返回生效协议与应存储的协议。 */
const validateProviderProtocol = (
  body: MockBody,
  providerType: string,
  fallbackProtocol: string | null = null,
): { effective: string | null; stored: string | null } => {
  const source = isRecord(body) ? body : null
  const adapterSubmitted = source != null && 'adapter_type' in source
  const apiSubmitted = source != null && 'api_protocol' in source
  let aliasProtocol: string | null = null
  if (adapterSubmitted) {
    const key = formatText(source?.adapter_type ?? '', '').trim().toLowerCase()
    if (key) {
      aliasProtocol = normalizeProtocolName(key)
      if (!aliasProtocol) throw S.httpError(400, { detail: `未知的 adapter_type: ${key}` })
    }
  }
  let explicit: string | null = null
  if (apiSubmitted) {
    const raw = source?.api_protocol
    explicit = raw ? normalizeProtocolName(formatText(raw, '')) : null
    if (raw && !explicit) throw S.httpError(400, { detail: `未知的 api_protocol: ${formatText(raw, '')}` })
  }
  if (apiSubmitted && adapterSubmitted && explicit && aliasProtocol && explicit !== aliasProtocol) {
    throw S.httpError(400, {
      detail: `protocol_conflict: api_protocol=${explicit} 与 adapter_type=${formatText(source?.adapter_type ?? '', '')}（归一为 ${aliasProtocol}）不一致`,
    })
  }
  const stored = apiSubmitted ? explicit : (adapterSubmitted ? aliasProtocol : fallbackProtocol)
  const effective = stored ?? fallbackProtocol
  if (effective) {
    if (!PROTOCOLS[effective]) throw S.httpError(400, { detail: `未知的 api_protocol: ${effective}` })
    if (providerType && !protocolMatchesType(effective, providerType)) {
      throw S.httpError(400, {
        detail: `protocol_capability_mismatch: ${effective} 不属于 ${providerType} 能力族`,
      })
    }
  }
  const config = source?.protocol_config
  if (isRecord(config) && Object.keys(config).length) {
    // 与后端 validate_protocol_config 对齐：仅五个路径键，未知键 400
    const unknownKeys = Object.keys(config).filter((k) => !PROTOCOL_CONFIG_KEYS.includes(k))
    if (unknownKeys.length) {
      throw S.httpError(400, { detail: `protocol_config 含未知键: ${unknownKeys.sort().join(', ')}` })
    }
    if (effective !== 'openai_compat') {
      throw S.httpError(400, { detail: 'protocol_config: 仅 openai_compat 协议支持路径覆盖。' })
    }
  }
  return { effective, stored }
}

export const routes: Record<string, (ctx: Ctx) => unknown> = {
  // ---- 认证 ----
  'POST /auth/login/': ({ body }) => {
    if (body?.password === 'wrong') throw S.httpError(401, { detail: '用户名或密码错误' })
    const username = typeof body?.username === 'string' && body.username ? body.username : 'admin'
    const user = { ...me, username }
    billingMock.setUser(user)
    return { access: 'mock-access', refresh: 'mock-refresh', user }
  },
  'POST /auth/register/': ({ body }) => {
    const user = {
      ...me, id: 2, username: formatText(body.username, ''), email: formatText(body.email, ''), is_platform_admin: false,
    }
    billingMock.setUser(user)
    return { access: 'mock-access', refresh: 'mock-refresh', user }
  },
  'POST /auth/sms/send/': ({ body }) => {
    const phone = formatText(body?.phone, '')
    if (!/^1\d{10}$/.test(phone)) throw S.httpError(400, { detail: '请输入正确的手机号' })
    return { retry_after: 60 }
  },
  'POST /auth/sms/login/': ({ body }) => {
    const phone = formatText(body?.phone, '')
    if (!/^1\d{10}$/.test(phone)) throw S.httpError(400, { detail: '请输入正确的手机号' })
    if (body?.code !== '123456') throw S.httpError(400, { detail: '验证码错误或已过期' })
    const user = { ...me, username: `用户${phone.slice(-4)}` }
    billingMock.setUser(user)
    return { access: 'mock-access', refresh: 'mock-refresh', user }
  },
  'POST /auth/refresh/': () => ({ access: 'mock-access' }),
  'POST /auth/logout/': () => ({ detail: '已登出' }),
  'GET /auth/me/': () => me,

  // ---- 本地工作台健康检查（GET /api/health/）----
  'GET /health/': () => {
    // 测试钩子：模拟首次健康检查失败（验证恢复入口不被一次失败锁死）
    if (typeof localStorage !== 'undefined' && localStorage.getItem('sp-mock-health-down') === '1') {
      throw S.httpError(500, { detail: '健康检查故障' })
    }
    const tasks = S.db.plays.flatMap((p) => S.tasksOf(p))
    const queued = tasks.filter((t) => t.status === 'PENDING').length
    const recovery = tasks.filter((t) => t.status === 'RECOVERY_REQUIRED').length
    const down = workerDown()
    const shared = typeof localStorage !== 'undefined' && localStorage.getItem('sp-mock-deployment-mode') === 'shared'
    return {
      deployment_mode: shared ? 'shared' : 'local',
      task_backend: shared ? 'celery' : 'local',
      database: { ok: true },
      worker: {
        alive: !down,
        active_leases: tasks.filter((t) => t.status === 'RUNNING').length,
        stale_leases: down ? Math.max(1, recovery) : 0,
      },
      queue: { queued, ready_now: down ? 0 : queued, recovery_required: recovery, recovery_records: recovery },
      media: { available: true, writable: true },
      ffmpeg: { available: true, version: '6.0-mock' },
      ffprobe: { available: true, version: '6.0-mock' },
      checked_at: S.nowIso(),
    }
  },

  // ---- 短剧 ----
  'GET /plays/': ({ query }) => S.paginate(S.db.plays, query),
  'GET /plays/(\\d+)/': ({ params }) => {
    const p = S.findPlay(Number(params[0]))
    S.tick(p)
    return p
  },
  'POST /plays/': ({ body }) => {
    const cfg = S.db.agentConfigs.find((a) => a.id === body.agent_config_id)
    // 创作者五步流程（creator-mvp-flow）：creator_flow 为只写字段，不落模型、不回显。
    // true 时默认单集 / audit_mode=NONE / auto_advance=false，并在同一事务建 Episode 1。
    const creatorFlow = Boolean(body.creator_flow)
    // 缺省值对齐后端 Play 模型：total_episodes=10、audit_mode=KEY_CHECKPOINTS、redo_granularity=SHOT、consistency_mode=NONE
    const totalEpisodes = typeof body.total_episodes === 'number' && Number.isFinite(body.total_episodes)
      ? body.total_episodes
      : creatorFlow ? 1 : 10
    const auditMode = pickEnum(body.audit_mode, AUDIT_MODES, creatorFlow ? 'NONE' : 'KEY_CHECKPOINTS')
    const redoGranularity = pickEnum(body.redo_granularity, REDO_GRANULARITIES, 'SHOT')
    const consistencyMode = pickEnum(body.consistency_mode, CONSISTENCY_MODES, 'NONE')
    // 写边界：gen_params 由模型 capabilities 约定为标量键值，原样落库；不带时缺省 {}
    const rawGenParams = isRecord(body.gen_params) ? body.gen_params : {}
    const genParams = (creatorFlow ? { auto_advance: false, ...rawGenParams } : rawGenParams) as unknown as PlayGenParams
    const firstEpisode: Episode | null = creatorFlow
      ? {
          id: S.nextId(), play: 0, episode_number: 1, title: '第1集', synopsis: '',
          status: 'PENDING', duration_seconds: 0, video_url: '', current_video_asset: null,
          scenes: [], subtitle_tracks: [], created_at: S.nowIso(), updated_at: S.nowIso(),
        }
      : null
    const playId = S.nextId()
    if (firstEpisode) firstEpisode.play = playId
    const play: Play = {
      id: playId, title: formatText(body.title, ''), synopsis: formatText(body.synopsis, ''), genre: formatText(body.genre, ''),
      total_episodes: totalEpisodes, status: 'DRAFT', audit_mode: auditMode, redo_granularity: redoGranularity,
      consistency_mode: consistencyMode,
      gen_params: genParams,
      agent_config: cfg ? { id: cfg.id, name: cfg.name, description: cfg.description } : null,
      // 与后端一致归属请求用户（刷新后 billingMock 可能已回落 admin，不能用它）
      created_by: authUserId(),
      members: [{ user: authUserId(), username: authUser().username, role: 'owner', accepted_at: S.nowIso() }],
      thumbnail_url: '', episodes: firstEpisode ? [firstEpisode] : [], characters: [],
      created_at: S.nowIso(), updated_at: S.nowIso(),
    }
    S.db.plays.unshift(play)
    return play
  },
  '(?:PUT|PATCH) /plays/(\\d+)/': ({ params, body }) => {
    const p = S.findPlay(Number(params[0]))
    requireManagePlay(p)
    const { status, agent_config_id, ...rest } = body
    Object.assign(p, rest, { updated_at: S.nowIso() })
    if (agent_config_id !== undefined) {
      const cfg = S.db.agentConfigs.find((a) => a.id === agent_config_id)
      p.agent_config = cfg ? { id: cfg.id, name: cfg.name, description: cfg.description } : null
    }
    const nextStatus = pickEnum(status, PLAY_STATUSES, p.status)
    if (nextStatus !== p.status) S.setStatus(p, nextStatus)
    return p
  },
  'DELETE /plays/(\\d+)/': ({ params }) => {
    requireManagePlay(S.findPlay(Number(params[0])))
    clearFlowForPlay(Number(params[0]))
    S.db.plays = S.db.plays.filter((p) => p.id !== Number(params[0]))
    return null
  },
  // 与真实后端对齐的显式启动入口（status 对客户端只读，PATCH status 无效）
  'POST /plays/(\\d+)/start/': ({ params }) => {
    const p = S.findPlay(Number(params[0]))
    requireManagePlay(p)
    if (!p.episodes.length) throw S.httpError(400, { detail: '短剧没有分集，无法启动；请先补齐分集' })
    if (p.status !== 'DRAFT') throw S.httpError(409, { detail: `短剧当前状态为 ${p.status}，只有草稿可启动` })
    // 与真实后端一致：状态/分集校验通过后才做计费预检
    billingReject('render')
    S.setStatus(p, 'OUTLINING')
    return p
  },
  'POST /plays/(\\d+)/approve/': ({ params, body }) => {
    const p = S.findPlay(Number(params[0]))
    requireWritePlay(p)
    if (!body.review_point) throw S.httpError(400, { detail: 'review_point 必填' })
    const reviewPoint = formatText(body.review_point, '')
    if (p.status.startsWith('PAUSED_AT_')) S.setStatus(p, S.RESUME[reviewPoint] ?? p.status)
    return p
  },
  'POST /plays/(\\d+)/reject/': ({ params, body }) => {
    const p = S.findPlay(Number(params[0]))
    requireWritePlay(p)
    if (!body.review_point) throw S.httpError(400, { detail: 'review_point 必填' })
    const reviewPoint = formatText(body.review_point, '')
    S.setStatus(p, S.REJECT_BACK[reviewPoint] ?? p.status)
    return p
  },
  'POST /plays/(\\d+)/redo/': ({ params, body }) => {
    const p = S.findPlay(Number(params[0]))
    requireWritePlay(p)
    if (!body.granularity || !body.target_id) throw S.httpError(400, { detail: 'granularity 和 target_id 必填' })
    // 参数校验后再计费；真实后端此处是异步 FAILED 任务，mock 用同步 402 近似
    billingReject('render')
    S.assetsOf(p).forEach((a) => {
      const hit = body.granularity === 'SHOT' ? a.shot === body.target_id : body.granularity === 'SCENE' ? a.scene === body.target_id : a.episode === body.target_id
      if (hit && a.status === 'READY') a.status = 'SUPERSEDED'
    })
    if (p.status === 'COMPLETED') S.setStatus(p, 'ASSET_GEN')
    return p
  },
  'POST /plays/(\\d+)/publish/': ({ params }) => {
    const p = S.findPlay(Number(params[0]))
    requireManagePlay(p)
    const left = p.episodes.filter((e) => e.status !== 'COMPLETED').length
    if (!p.episodes.length) throw S.httpError(400, { detail: '短剧没有分集，无法发布' })
    if (left) throw S.httpError(400, { detail: `有 ${left} 集未完成，无法发布` })
    // 状态校验后再计费；真实后端计费为异步 FAILED 任务，mock 用同步 402 近似
    billingReject('render')
    S.setStatus(p, 'PUBLISHED')
    return { publication_ids: p.episodes.map((e) => e.id), play_status: 'PUBLISHED' }
  },

  // ---- 本地工作台：保存版本 / 导出 ZIP / 导入预检与确认 / 清理缓存 ----
  'POST /plays/(\\d+)/save/': ({ params }) => {
    const play = S.findPlay(Number(params[0]))
    if (!writablePlay(play)) throw S.httpError(403, { detail: '无权保存该短剧' })
    const prev = saveCache.get(play.id)
    const episodes: Record<number, { digest: string; version: number }> = {}
    const episodeVersions = play.episodes.map((ep) => {
      const digest = digestOf({ title: ep.title, synopsis: ep.synopsis, scenes: ep.scenes })
      const old = prev?.episodes[ep.id]
      const created = !old || old.digest !== digest
      const version = old ? old.version + (created ? 1 : 0) : 1
      episodes[ep.id] = { digest, version }
      return { episode_number: ep.episode_number, version, created }
    })
    const charactersDigest = digestOf(play.characters)
    const characterVersions = prev?.charactersDigest === charactersDigest ? 0 : play.characters.length
    saveCache.set(play.id, { episodes, charactersDigest })
    return {
      saved: true,
      manifest_digest: `sha256:${digestOf({ play: play.id, episodes: Object.values(episodes), char: charactersDigest })}`,
      episode_versions: episodeVersions,
      character_versions: characterVersions,
    }
  },
  'POST /plays/(\\d+)/export/': ({ params }) => {
    const play = S.findPlay(Number(params[0]))
    if (!writablePlay(play)) throw S.httpError(403, { detail: '无权导出该短剧' })
    const assets = S.assetsOf(play).filter((a) => a.status === 'READY')
    const remote = assets.filter((a) => typeof a.metadata.remote_url === 'string').length
    const body = `mock project export\n${play.title}\n${assets.length} assets\n`
    const excluded = ['agent_sessions', 'proposal_history', 'play_scoped_skills', 'evaluation_metrics', 'agent_communications', 'cache', 'logs', 'credentials']
    return S.mockResponse(new Blob([body], { type: 'application/zip' }), {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="project-${play.id}.zip"`,
      'x-export-excluded': excluded.join(','),
      'x-export-packed-assets': String(assets.length),
      'x-export-skipped-remote': String(remote),
    })
  },
  'POST /plays/import-precheck/': ({ body }) => precheckFile(body).report,
  'POST /plays/import-confirm/': ({ body }) => {
    const { report } = precheckFile(body)
    if (importedProjectUuids.has(report.project_uuid)) {
      throw S.httpError(409, { detail: '该项目已存在（同 project_uuid），不会覆盖既有项目' })
    }
    importedProjectUuids.add(report.project_uuid)
    const playId = S.nextId()
    const episodes: Play['episodes'] = Array.from({ length: report.episodes }, (_, i) => ({
      id: S.nextId(), play: playId, episode_number: i + 1, title: `第${i + 1}集`, synopsis: '',
      status: 'PENDING', duration_seconds: 0, video_url: '', current_video_asset: null,
      scenes: [], subtitle_tracks: [], created_at: S.nowIso(), updated_at: S.nowIso(),
    }))
    const play: Play = {
      id: playId, title: report.title, synopsis: '从项目包导入', genre: '', total_episodes: report.episodes,
      status: 'DRAFT', audit_mode: 'KEY_CHECKPOINTS', redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
      gen_params: {}, agent_config: null, created_by: mockUser().id,
      members: [{ user: mockUser().id, username: mockUser().username, role: 'owner', accepted_at: S.nowIso() }],
      thumbnail_url: '', episodes, characters: seed.mkCharacters(playId).slice(0, report.characters),
      created_at: S.nowIso(), updated_at: S.nowIso(),
    }
    S.db.plays.unshift(play)
    return {
      play_id: playId,
      project_uuid: report.project_uuid,
      title: report.title,
      episodes: report.episodes,
      characters: play.characters.length,
      assets_local: report.assets - 2,
      assets_remote: 2,
    }
  },
  'POST /plays/(\\d+)/clear-cache/': ({ params, body }) => {
    const play = S.findPlay(Number(params[0]))
    if (!canManagePlay(play)) throw S.httpError(403, { detail: '仅项目所有者可清理缓存' })
    if ((body?.target ?? 'cache') !== 'cache') throw S.httpError(400, { detail: 'target 仅支持 cache' })
    const already = cacheCleared.get(play.id)
    cacheCleared.set(play.id, true)
    return { cleared: 'cache', files_removed: already ? 0 : 4, bytes_freed: already ? 0 : 8_388_608 }
  },

  // ---- 冻结闸（4003）：后端 PlayFrozenError 语义——生成/重做/发布等写操作全部拦截 ----
  // 声明在 routes 对象内部靠 key 覆盖（后定义的同名 key 覆盖前面的），实现见 freezeGateRoutes

  // ---- 剧内成员与邀请（邀请接受制；对齐 apps/creation/views/play.py）----
  // mock 语义：当前登录用户恒为 me（id=1）；「对方接受邀请」在 mock 中即时模拟为 user 2 加入
  'GET /plays/(\\d+)/members/': ({ params }) => {
    const play = S.findPlay(Number(params[0]))
    return { data: play.members }
  },
  'POST /plays/(\\d+)/invite/': ({ params, body }) => {
    const playId = Number(params[0])
    const play = S.findPlay(playId)
    requireManagePlay(play)
    const rawRole = body?.role
    if (rawRole !== 'editor' && rawRole !== 'viewer') throw S.httpError(400, { role: '邀请角色仅支持 editor / viewer' })
    const role: PlayMemberRole = rawRole === 'editor' ? 'editor' : 'viewer'
    const ids: number[] = Array.isArray(body?.user_ids) ? body.user_ids : []
    if (!ids.length || ids.some((i) => !Number.isInteger(i) || i <= 0)) throw S.httpError(400, { user_ids: 'user_ids 须为非空正整数列表' })
    // mock 全部用户存在，保留 ID 999 演示「用户不存在」
    const missing = ids.filter((id) => id === 999)
    if (missing.length) throw S.httpError(400, { user_ids: `用户不存在: [${missing.join(', ')}]` })
    const targets = [...new Set(ids.filter((id) => id !== play.created_by))]
    if (!targets.length) throw S.httpError(400, { user_ids: '没有可邀请的用户' })
    if (play.members.length >= MEMBER_LIMIT) throw S.httpError(429, { detail: `成员数已达上限（${MEMBER_LIMIT}）` })
    const expiresAt = new Date(mockNow() + 7 * 86400_000).toISOString()
    const rows = targets.map((invitee) => {
      // 同一 (play, invitee) 待接受邀请重复提交 = 刷新角色与过期时间（后端 get_or_create）
      const existing = invitations.find((i) => i.play === playId && i.invitee === invitee && !i.expired)
      const inv = existing
        ? { ...existing, role, expires_at: expiresAt }
        : { id: S.nextId(), play: playId, play_title: play.title, role, invitee, created_at: S.nowIso(), expires_at: expiresAt, expired: false }
      invitations = [...invitations.filter((i) => i.id !== inv.id), inv]
      return inv
    })
    return { detail: '邀请已发送，待对方接受', invitations: rows.map((i) => ({ id: i.id, invitee: i.invitee, role: i.role, status: 'pending', expires_at: i.expires_at })) }
  },
  'POST /plays/(\\d+)/members/remove/': ({ params, body }) => {
    const play = S.findPlay(Number(params[0]))
    requireManagePlay(play)
    const ids: number[] = Array.isArray(body?.user_ids) ? body.user_ids : []
    if (!ids.length || ids.some((i) => !Number.isInteger(i) || i <= 0)) throw S.httpError(400, { user_ids: 'user_ids 须为非空正整数列表' })
    if (ids.includes(play.created_by ?? -1)) throw S.httpError(400, { user_ids: '属主不能被移除，请走转让流程' })
    const before = play.members
    play.members = before.filter((m) => !ids.includes(m.user) || m.role === 'owner')
    const removed = before.filter((m) => ids.includes(m.user) && m.role !== 'owner').map((m) => m.user)
    return { detail: '已移除', removed }
  },
  'GET /plays/invitations/': () => ({
    data: invitations
      // 当前用户是 me(id=1)；mock 把所有 PENDING 邀请视为发给 me 的（单用户演示形态）
      .map((i) => ({ id: i.id, play: i.play, play_title: i.play_title, role: i.role, created_at: i.created_at, expires_at: i.expires_at, expired: new Date(i.expires_at).getTime() < mockNow() })),
  }),
  'POST /plays/invitations/accept/': ({ body }) => {
    const inv = invitations.find((i) => i.id === body?.invitation_id)
    if (!inv) throw S.httpError(404, { detail: '邀请不存在' })
    if (new Date(inv.expires_at).getTime() < mockNow()) throw S.httpError(409, { detail: '邀请已过期' })
    invitations = invitations.filter((i) => i.id !== inv.id)
    const play = S.findPlay(inv.play)
    // mock 单登录用户是 me(=1, owner)；「接受」模拟被邀人（invitee，缺省 2）加入，
    // 而不是把 me 再塞进成员表——me 已经是 owner，重复行会被去重导致演示失效
    const invitee = inv.invitee ?? 2
    const inviteeName = `user${invitee}`
    if (inv.role === 'owner') {
      // 接受转让：接受人成 owner，原属主降为 editor（后端 _accept_transfer 同构）
      const oldOwner = play.created_by
      play.members = play.members.map((m) => (m.user === oldOwner ? { ...m, role: 'editor' as const } : m))
      play.members = [...play.members.filter((m) => m.user !== invitee), { user: invitee, username: inviteeName, role: 'owner' as const, accepted_at: S.nowIso() }]
      play.created_by = invitee
      return { detail: '已接受转让', play: inv.play, role: 'owner' }
    }
    play.members = [...play.members.filter((m) => m.user !== invitee), { user: invitee, username: inviteeName, role: inv.role, accepted_at: S.nowIso() }]
    return { detail: '已加入', play: inv.play, role: inv.role }
  },
  'POST /plays/(\\d+)/transfer-ownership/': ({ params, body }) => {
    const play = S.findPlay(Number(params[0]))
    requireManagePlay(play)
    const toUser = body?.to_user
    if (typeof toUser !== 'number' || !Number.isInteger(toUser)) throw S.httpError(400, { to_user: 'to_user 必填（用户 ID）' })
    if (toUser === play.created_by) throw S.httpError(400, { to_user: '不能转让给自己' })
    if (!play.members.some((m) => m.user === toUser && m.role === 'editor')) throw S.httpError(400, { detail: '只能转让给现有 active editor 成员' })
    // 同剧换人自动撤销旧转让请求（后端语义）
    invitations = invitations.filter((i) => !(i.play === play.id && i.role === 'owner'))
    const inv = { id: S.nextId(), play: play.id, play_title: play.title, role: 'owner' as const, invitee: toUser, created_at: S.nowIso(), expires_at: new Date(mockNow() + 7 * 86400_000).toISOString(), expired: false }
    invitations = [...invitations, inv]
    return { detail: '转让请求已发送，待对方接受', invitation_id: inv.id }
  },

  // ---- 平台管理员审核通道（GET review / POST freeze|unfreeze；每次写审计——mock 无审计表，注释登记语义）----
  'GET /admin/plays/(\\d+)/review/': ({ params }) => {
    const p = S.findPlay(Number(params[0]))
    return {
      id: p.id, title: p.title, genre: p.genre, synopsis: p.synopsis, status: p.status,
      created_by: p.created_by, frozen_reason: frozen[p.id] ?? '', audit_mode: p.audit_mode,
      created_at: p.created_at, updated_at: p.updated_at,
      episodes: p.episodes.map((e) => ({ id: e.id, episode_number: e.episode_number, title: e.title, status: e.status, duration_seconds: e.duration_seconds })),
      scene_count: p.episodes.reduce((n, e) => n + e.scenes.length, 0),
      assets: S.assetsOf(p).slice(0, 200).map((a) => ({ id: a.id, asset_type: a.asset_type, status: a.status })),
      recent_tasks: S.tasksOf(p).slice(0, 50).map((t) => ({ id: t.id, task_type: t.task_type, status: t.status, created_at: t.created_at })),
    }
  },
  'POST /admin/plays/(\\d+)/freeze/': ({ params, body }) => {
    const p = S.findPlay(Number(params[0]))
    const reason = formatText(body?.reason, '').trim()
    if (!reason) throw S.httpError(400, { detail: '冻结必须填写原因（属主可见）' })
    frozen[p.id] = reason
    return { detail: '已冻结', frozen_reason: reason }
  },
  'POST /admin/plays/(\\d+)/unfreeze/': ({ params }) => {
    const p = S.findPlay(Number(params[0]))
    delete frozen[p.id]
    return { detail: '已解冻' }
  },

  // ---- 生产树 ----
  'POST /episodes/': ({ body }) => {
    const p = S.findPlay(Number(body.play))
    const episodeNumber = Number(body.episode_number)
    if (p.episodes.some((e) => e.episode_number === episodeNumber)) throw S.httpError(400, { non_field_errors: ['字段 play, episode_number 必须能构成唯一集合。'] })
    // 序列化器可写字段：duration_seconds / video_url / current_video_asset；status / created_at / updated_at 只读不取请求值
    const rawDuration = body.duration_seconds
    const durationSeconds = typeof rawDuration === 'number' && Number.isFinite(rawDuration) ? rawDuration : 0
    const rawCurrentVideoAsset = body.current_video_asset
    const currentVideoAsset = typeof rawCurrentVideoAsset === 'number' ? rawCurrentVideoAsset : null
    const ep: Episode = {
      id: S.nextId(), play: p.id, episode_number: episodeNumber,
      title: formatText(body.title, ''), synopsis: formatText(body.synopsis, ''),
      status: 'PENDING', duration_seconds: durationSeconds, video_url: formatText(body.video_url, ''), current_video_asset: currentVideoAsset,
      scenes: [], subtitle_tracks: [], created_at: S.nowIso(), updated_at: S.nowIso(),
    }
    p.episodes.push(ep)
    p.episodes.sort((a, b) => a.episode_number - b.episode_number)
    return ep
  },
  '(?:PUT|PATCH) /(episodes|scenes|shots)/(\\d+)/': ({ params, body }) => Object.assign(S.locate(params[0] ?? '', Number(params[1])).target, body, { updated_at: S.nowIso() }),
  'POST /characters/': ({ body }) => {
    const p = S.findPlay(Number(body.play))
    const voiceProfileId = body.voice_profile_id
    const voiceProfile = typeof voiceProfileId === 'number'
      ? S.db.voices.find((v) => v.id === voiceProfileId) ?? null
      : null
    // 序列化器可写字段：reference_image / lora_model_id
    const rawReferenceImage = body.reference_image
    const referenceImage = typeof rawReferenceImage === 'number' ? rawReferenceImage : null
    const c: Character = {
      id: S.nextId(), play: p.id, name: formatText(body.name, ''),
      // role 为后端必填枚举；旧 mock 原样透传（缺失/非法不编造默认值，也不替代后端校验），仅在此写边界收口类型
      role: body.role as CharacterRole,
      description: formatText(body.description, ''), appearance_prompt: formatText(body.appearance_prompt, ''),
      reference_image: referenceImage, voice_profile: voiceProfile, lora_model_id: formatText(body.lora_model_id, ''),
      created_at: S.nowIso(), updated_at: S.nowIso(),
    }
    p.characters.push(c)
    return c
  },
  '(?:PUT|PATCH) /characters/(\\d+)/': ({ params, body }) => {
    const { target } = S.locate('characters', Number(params[0]))
    const { voice_profile_id, ...rest } = body
    Object.assign(target, rest)
    if (voice_profile_id !== undefined) target.voice_profile = S.db.voices.find((v) => v.id === voice_profile_id) ?? null
    return target
  },
  'DELETE /characters/(\\d+)/': ({ params }) => {
    const { play } = S.locate('characters', Number(params[0]))
    play.characters = play.characters.filter((c: { id: number }) => c.id !== Number(params[0]))
    return null
  },
  'GET /assets/': ({ query }) => S.paginate(S.db.plays.filter(canReadPlay).flatMap((p) => S.assetsOf(p)), query),
  'GET /assets/(\\d+)/': ({ params }) => {
    const found = findAsset(Number(params[0]))
    if (!found || !canReadPlay(found.play)) throw S.httpError(404, { detail: '未找到。' })
    return found.asset
  },
  'PATCH /assets/(\\d+)/': ({ params, body }) => {
    const a = S.db.plays.flatMap((p) => S.assetsOf(p)).find((x) => x.id === Number(params[0]))
    if (!a) throw S.httpError(404, { detail: '未找到。' })
    return Object.assign(a, body)
  },
  // 资产版本对比：无 against → 同位置版本清单；有 against → 字段级 diff
  'GET /assets/(\\d+)/compare/': ({ params, query }) => {
    const found = findAsset(Number(params[0]))
    // AssetViewSet(PlayScopedViewSet)：非成员不可见（404）
    if (!found || !canReadPlay(found.play)) throw S.httpError(404, { detail: '未找到。' })
    const { play, asset } = found
    const versions = S.assetsOf(play).filter((a) => samePosition(a, asset)).sort((a, b) => a.version - b.version)
    const against = query.against == null ? undefined : Number(query.against)
    if (against == null || Number.isNaN(against)) {
      return {
        asset_id: asset.id,
        asset_type: asset.asset_type,
        versions: versions.map((a) => ({
          id: a.id, version: a.version, status: a.status, cost: a.cost,
          created_at: a.created_at, artifact_url: a.artifact_url, prompt: a.prompt,
        })),
      }
    }
    const target = findAsset(against)
    if (!target) throw S.httpError(404, { detail: `对比目标 ${against} 不存在` })
    if (target.play.id !== play.id || !samePosition(target.asset, asset)) {
      throw S.httpError(400, { detail: '对比目标与该资产不在同一目标位置' })
    }
    const other = target.asset
    const fields = ['artifact_url', 'prompt', 'ai_model', 'parameters', 'metadata', 'cost'] as const
    const fieldDiffs = fields
      .filter((field) => JSON.stringify(other[field]) !== JSON.stringify(asset[field]))
      .map((field) => ({ field, old: other[field], new: asset[field], change: 'modified' }))
    return {
      identical: fieldDiffs.length === 0,
      version_a: other.version, version_b: asset.version,
      asset_a: other.id, asset_b: asset.id,
      asset_type: asset.asset_type,
      status_a: other.status, status_b: asset.status,
      cost_a: other.cost, cost_b: asset.cost,
      cost_delta: (Number(asset.cost) - Number(other.cost)).toFixed(6),
      created_at_a: other.created_at, created_at_b: asset.created_at,
      field_diffs: fieldDiffs,
    }
  },
  // 低分辨率预览草稿图（ENABLE_ASSET_PREVIEW 关闭时 404；同镜头进行中 409）
  'POST /assets/preview-generate/': ({ body }) => {
    if (!previewEnabled()) throw S.httpError(404, { detail: '资产预览生成未启用' })
    const shotId = Number(body?.shot_id)
    if (!shotId) throw S.httpError(400, { detail: 'shot_id 必填' })
    const found = findShot(shotId)
    if (!found) throw S.httpError(404, { detail: '镜头不存在' })
    const { play, episode, scene, shot } = found
    // 后端预览端点：读不到即 404（不泄露他剧镜头存在性）；读得到但无写权限 403
    if (!canReadPlay(play)) throw S.httpError(404, { detail: '镜头不存在' })
    if (!writablePlay(play)) throw S.httpError(403, { detail: '无权修改该短剧' })
    if (frozen[play.id]) throw frozenError(play)
    const active = S.tasksOf(play).some(
      (t) => ACTIVE_TASK.includes(t.status) && t.task_type === 'IMAGE_GEN' &&
        (t.shot === shotId || t.input_summary?.preview_of_shot === shotId),
    )
    if (active) throw S.httpError(409, { detail: '该镜头已有进行中的预览任务' })
    const record = pushTask(play, 'IMAGE_GEN', {
      episode: episode.id, scene: scene.id, shot: shot.id,
      input_summary: { preview_of_shot: shot.id },
    })
    window.setTimeout(() => {
      if (record.status !== 'RUNNING') return
      const assets = S.assetsOf(play)
      const version = Math.max(
        0,
        ...assets.filter((a) => a.metadata.preview_of_shot === shot.id).map((a) => a.version),
      ) + 1
      const preview: Asset = {
        id: S.nextId(), play: play.id, episode: null, scene: null, shot: null, character: null,
        asset_type: 'IMAGE', version, status: 'READY', artifact_url: '', thumbnail_url: '',
        metadata: {
          preview: true, preview_of_shot: shot.id, preview_size: '512x896',
          media_validated: false, cost_basis: 'preview_low_res',
        },
        ai_provider: 6, ai_model: '',
        parameters: { size: '512x896', quality: 'low' },
        prompt: shot.visual_prompt, cost: '0.020000', depends_on: [],
        created_at: S.nowIso(), updated_at: S.nowIso(),
      }
      assets.push(preview)
      record.status = 'SUCCESS'
      record.asset = preview.id
      record.output_summary = { asset_id: preview.id, preview: true, preview_of_shot: shot.id }
      record.completed_at = record.updated_at = S.nowIso()
    }, 1200)
    return { task_record_id: record.id, shot_id: shot.id, preview: true }
  },
  // 智能批量生成：逐镜头逐类型走既有守卫，三桶聚合
  'POST /plays/(\\d+)/batch-generate/': ({ params, body }) => {
    const play = S.findPlay(Number(params[0]))
    // 后端 PlayViewSet.get_object 按成员可见范围过滤：非成员 404，成员但无写权限 403
    if (!canReadPlay(play)) throw S.httpError(404, { detail: '未找到。' })
    if (!writablePlay(play)) throw S.httpError(403, { detail: '无权修改该短剧' })
    if (frozen[play.id]) throw frozenError(play)
    const scope = body?.scope
    const targetId = Number(body?.target_id)
    if (!targetId) throw S.httpError(400, { detail: 'target_id 必填' })
    let shots: Play['episodes'][number]['scenes'][number]['shots'] = []
    if (scope === 'scene') {
      const scene = play.episodes.flatMap((e) => e.scenes).find((s) => s.id === targetId)
      if (!scene) throw S.httpError(400, { detail: `场景 ${targetId} 不存在或不属于该剧` })
      shots = scene.shots
    } else if (scope === 'episode') {
      const episode = play.episodes.find((e) => e.id === targetId)
      if (!episode) throw S.httpError(400, { detail: `分集 ${targetId} 不存在或不属于该剧` })
      shots = episode.scenes.flatMap((s) => s.shots)
    } else {
      throw S.httpError(400, { detail: `未知 scope: ${formatText(scope)}（支持 scene | episode）` })
    }
    const rawTypes: unknown[] = body?.asset_types == null
      ? ['IMAGE', 'AUDIO']
      : Array.isArray(body.asset_types) ? body.asset_types : [body.asset_types]
    const unknown = rawTypes.filter((t) => typeof t !== 'string' || !['IMAGE', 'AUDIO'].includes(t))
    if (unknown.length) throw S.httpError(400, { detail: `asset_types 仅支持 IMAGE/AUDIO，收到: ${unknown.map((t) => formatText(t)).join(', ')}` })
    if (!rawTypes.length) throw S.httpError(400, { detail: 'asset_types 不能为空' })
    const types = ['IMAGE', 'AUDIO'].filter((t) => rawTypes.includes(t))

    const dispatched: Record<string, unknown>[] = []
    const reused: Record<string, unknown>[] = []
    const skipped: Record<string, unknown>[] = []
    for (const shot of shots) {
      for (const assetType of types) {
        const entry = { shot_id: shot.id, asset_type: assetType }
        const assets = S.assetsOf(play)
        if (assets.some((a) => a.shot === shot.id && a.asset_type === assetType && a.status === 'READY')) {
          reused.push({ ...entry, reason: 'already_ready' })
          continue
        }
        if (assetType === 'AUDIO' && !ttsEnabledMock(play)) {
          skipped.push({ ...entry, reason: 'tts_disabled' })
          continue
        }
        if (assetType === 'AUDIO' && !(shot.dialogue ?? '').trim()) {
          skipped.push({ ...entry, reason: 'no_dialogue' })
          continue
        }
        const taskType = assetType === 'IMAGE' ? 'IMAGE_GEN' : 'TTS_GEN'
        if (S.tasksOf(play).some((t) => ACTIVE_TASK.includes(t.status) && t.task_type === taskType && t.shot === shot.id)) {
          skipped.push({ ...entry, reason: 'in_progress' })
          continue
        }
        try {
          billingReject('render')
        } catch (e) {
          const data = (e as { data?: { detail?: string } }).data ?? {}
          const failed = pushTask(play, taskType, {
            episode: play.episodes.find((ep) => ep.scenes.some((s) => s.shots.includes(shot)))?.id ?? null,
            scene: shot.scene, shot: shot.id,
            status: 'FAILED', error_message: data.detail ?? '计费闸拒绝',
            completed_at: S.nowIso(),
          })
          skipped.push({ ...entry, reason: 'billing_gate', task_record_id: failed.id, error: failed.error_message })
          continue
        }
        const episode = play.episodes.find((ep) => ep.scenes.some((s) => s.shots.includes(shot)))
        const record = pushTask(play, taskType, {
          episode: episode?.id ?? null, scene: shot.scene, shot: shot.id,
          input_summary: { batch: true, asset_type: assetType },
        })
        dispatched.push({ ...entry, task_record_id: record.id })
        window.setTimeout(() => {
          if (record.status !== 'RUNNING') return
          record.status = 'SUCCESS'
          record.completed_at = record.updated_at = S.nowIso()
        }, 1500)
      }
    }
    return {
      dispatched, reused, skipped,
      summary: {
        dispatched: dispatched.length,
        reused: reused.length,
        skipped: skipped.length,
        shot_count: shots.length,
      },
    }
  },
  // 成片/预览鉴权下载（?version= 仅 VIDEO，历史版本允许 SUPERSEDED；REMOTE 无对象 410）
  'GET /assets/(\\d+)/download/': ({ params, query }) => {
    const found = findAsset(Number(params[0]))
    if (!found || !canReadPlay(found.play)) throw S.httpError(404, { detail: '未找到。' })
    let { asset } = found
    const version = query.version == null ? undefined : Number(query.version)
    if (version !== undefined) {
      if (!Number.isInteger(version) || version <= 0) throw S.httpError(400, { detail: 'version 须为正整数' })
      if (asset.asset_type !== 'VIDEO') throw S.httpError(400, { detail: '仅 VIDEO 支持指定历史版本' })
      const target = S.assetsOf(found.play).find(
        (a) => a.asset_type === 'VIDEO' && a.episode === asset.episode && a.version === version &&
          (a.status === 'READY' || a.status === 'SUPERSEDED'),
      )
      if (!target) throw S.httpError(404, { detail: `VIDEO v${version} 不存在或未就绪` })
      asset = target
    } else if (asset.status !== 'READY') {
      throw S.httpError(410, { detail: '产物未就绪', reason: 'not_ready' })
    }
    if (asset.metadata.remote_no_object) throw S.httpError(410, { detail: '远程资产没有受控副本，无法下载', reason: 'remote_no_object' })
    if (asset.asset_type !== 'VIDEO' && asset.asset_type !== 'PREVIEW') {
      throw S.httpError(400, { detail: '仅成片/预览支持下载' })
    }
    const isPreview = asset.asset_type === 'PREVIEW'
    const blob = new Blob([`mock ${isPreview ? 'preview' : 'video'} asset ${asset.id} v${asset.version}`], {
      type: 'video/mp4',
    })
    return S.mockResponse(blob, {
      'content-type': 'video/mp4',
      'content-disposition': `attachment; filename="${isPreview ? 'preview' : 'video'}-${asset.episode ?? 'x'}-v${asset.version}.mp4"`,
      ...(isPreview ? { 'x-artifact-kind': 'preview' } : {}),
    })
  },
  'GET /task-records/': ({ query }) => S.paginate(
    S.db.plays.filter(canReadPlay).flatMap((p) => S.tasksOf(p)).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    query,
  ),
  'GET /task-records/(\\d+)/': ({ params }) => {
    // 测试钩子：模拟任务状态核对失败（验证预览提交后的降级提示）
    if (typeof localStorage !== 'undefined' && localStorage.getItem('sp-mock-task-probe-down') === '1') {
      throw S.httpError(500, { detail: '任务状态核对故障' })
    }
    const found = findTaskRecord(Number(params[0]))
    // PlayScopedViewSet.get_queryset：非成员不可见（404），成员按读权限可见
    if (!found || !canReadPlay(found.play)) throw S.httpError(404, { detail: '未找到。' })
    return found.task
  },

  // ---- 本地工作台任务动作：取消 / 失败重派 / 崩溃恢复 ----
  'POST /task-records/(\\d+)/cancel/': ({ params }) => {
    const found = findTaskRecord(Number(params[0]))
    if (!found || !canReadPlay(found.play)) throw S.httpError(404, { detail: '未找到。' })
    if (!writablePlay(found.play)) throw S.httpError(403, { detail: '无权操作该短剧的任务' })
    if (found.task.status === 'SUCCESS' || found.task.status === 'CANCELLED') {
      throw S.httpError(400, { detail: `任务已终态（${found.task.status}），无需取消` })
    }
    found.task.status = 'CANCELLED'
    found.task.completed_at = found.task.updated_at = S.nowIso()
    return { cancelled: true, task_id: found.task.id }
  },
  'POST /task-records/(\\d+)/retry-failed/': ({ params }) => {
    const found = findTaskRecord(Number(params[0]))
    if (!found || !canReadPlay(found.play)) throw S.httpError(404, { detail: '未找到。' })
    if (!writablePlay(found.play)) throw S.httpError(403, { detail: '无权操作该短剧的任务' })
    if (found.task.status !== 'FAILED') throw S.httpError(400, { detail: `仅失败任务可重派（当前 ${found.task.status}）` })
    const record = pushTask(found.play, found.task.task_type, {
      episode: found.task.episode, scene: found.task.scene, shot: found.task.shot,
      status: 'PENDING', input_summary: { ...found.task.input_summary, retry_of: found.task.id },
      started_at: null,
    })
    window.setTimeout(() => {
      if (record.status !== 'PENDING') return
      record.status = 'SUCCESS'
      record.started_at = S.nowIso()
      record.completed_at = record.updated_at = S.nowIso()
    }, 1800)
    return { retried: true, new_task_id: record.id }
  },
  'POST /task-records/(\\d+)/issue-recovery-token/': ({ params }) => {
    const found = findTaskRecord(Number(params[0]))
    if (!found || !canReadPlay(found.play)) throw S.httpError(404, { detail: '未找到。' })
    if (!writablePlay(found.play)) throw S.httpError(403, { detail: '无权操作该短剧的任务' })
    if (found.task.status !== 'RECOVERY_REQUIRED') throw S.httpError(400, { detail: '仅待恢复确认的任务可签发恢复令牌' })
    const existing = recoveryTokens.get(found.task.id)
    if (existing && existing.expiresAt > mockNow()) {
      throw S.httpError(400, { detail: '恢复令牌已签发且未过期，请使用既有令牌确认' })
    }
    const token = `mock-recovery-${found.task.id}-${S.nextId()}`
    const expiresAt = mockNow() + 24 * 3600_000
    recoveryTokens.set(found.task.id, { token, expiresAt })
    return {
      task_record_id: found.task.id,
      recovery_token: token,
      expires_at: new Date(expiresAt).toISOString(),
      disclosure: [{ kind: 'paid_request', note: '付费请求已受理但产物未落库；确认重试将创建新执行重新生成' }],
    }
  },
  'POST /task-records/(\\d+)/confirm-recovery/': ({ params, body }) => {
    const found = findTaskRecord(Number(params[0]))
    if (!found || !canReadPlay(found.play)) throw S.httpError(404, { detail: '未找到。' })
    if (!writablePlay(found.play)) throw S.httpError(403, { detail: '无权操作该短剧的任务' })
    const token = formatText(body?.recovery_token, '')
    const issued = recoveryTokens.get(found.task.id)
    if (!token) throw S.httpError(400, { detail: '缺少恢复令牌' })
    if (!issued || issued.expiresAt <= mockNow()) throw S.httpError(400, { detail: '恢复令牌缺失或已过期，请重新发起恢复' })
    if (issued.token !== token) throw S.httpError(400, { detail: '恢复令牌不匹配' })
    recoveryTokens.delete(found.task.id)
    found.task.status = 'FAILED'
    found.task.error_message = '已确认恢复：创建关联新执行重试（原付费请求已受理）'
    found.task.completed_at = found.task.updated_at = S.nowIso()
    const record = pushTask(found.play, found.task.task_type, {
      episode: found.task.episode, scene: found.task.scene, shot: found.task.shot,
      status: 'PENDING', input_summary: { ...found.task.input_summary, recovery_of: found.task.id },
      started_at: null,
    })
    window.setTimeout(() => {
      if (record.status !== 'PENDING') return
      record.status = 'SUCCESS'
      record.started_at = S.nowIso()
      record.completed_at = record.updated_at = S.nowIso()
    }, 1800)
    return {
      recovered: true,
      original_record_id: found.task.id,
      new_record_id: record.id,
      new_execution_uuid: `mock-exec-${record.id}`,
      disclosure: [{ kind: 'paid_request', note: '付费请求已受理但产物未落库；确认重试将创建新执行重新生成' }],
    }
  },

  // ---- 素材库 / 声线 / AI 配置 ----
  ...assetLibraryRoutes,
  ...S.crud(() => S.db.voices, (l) => (S.db.voices = l), '/voice-profiles'),
  // 写边界：body 字段由序列化器契约约定，合并后仍是读侧 AIProvider 形状
  ...S.crud(() => S.db.providers, (l) => (S.db.providers = l), '/ai-providers', (b, old) => ({ models: [], ...old, ...b, api_key_encrypted: '' }) as unknown as AIProvider),
  // 覆盖 crud 的供应商读写：普通用户只看到 platform + 自己的 custom；只能改自己的 custom
  'GET /ai-providers/': ({ query }) =>
    S.paginate(S.db.providers.filter(providerVisibleTo).map(publicProvider), query),
  'POST /ai-providers/': ({ body }) => {
    const errors: Record<string, string[]> = {}
    // 与后端一致：普通用户提交 platform（或省略，默认 platform）→ 400；自定义行强制 created_by=自己
    const visibility: AIProvider['visibility'] = body?.visibility === 'custom' ? 'custom' : 'platform'
    if (visibility === 'platform' && !mockIsAdmin()) errors.visibility = ['platform 行仅平台管理员可创建/修改。']
    if (visibility === 'custom' && body?.api_key_encrypted) errors.api_key_encrypted = ['custom 行不携带平台 Key；请使用 UserProviderCredential。']
    if (visibility === 'custom' && typeof body?.base_url === 'string' && !/^https:\/\//i.test(body.base_url)) {
      errors.base_url = ['custom 行仅允许 https 公网地址（http 与内网均不允许）。']
    }
    if (Object.keys(errors).length) throw providerValidationError(errors)
    // 写侧协议契约：归一 alias、拒绝 protocol_conflict / 能力不匹配 / 非法 protocol_config
    const { stored: apiProtocol } = validateProviderProtocol(body, formatText(body?.provider_type, ''))
    // 写边界：body 字段由 AIProviderPayload 契约约定，合并后仍是读侧 AIProvider 形状
    const provider = {
      models: [],
      api_key_encrypted: '',
      ...body,
      api_protocol: apiProtocol,
      protocol_config: isRecord(body?.protocol_config) ? body.protocol_config : {},
      id: S.nextId(),
      visibility,
      created_by: visibility === 'custom' ? mockUser().id : null,
      has_key: visibility === 'platform' ? Boolean(body?.api_key_encrypted) : false,
      created_at: S.nowIso(),
    } as unknown as AIProvider
    S.db.providers.push(provider)
    return publicProvider(provider)
  },
  '(?:PUT|PATCH) /ai-providers/(\\d+)/': ({ params, body }) => {
    const index = S.db.providers.findIndex((p) => p.id === Number(params[0]))
    const old = S.db.providers[index]
    if (index < 0 || !old) throw S.httpError(404, { detail: '未找到。' })
    if (!mockIsAdmin() && (old.visibility !== 'custom' || old.created_by !== mockUser().id)) {
      throw S.httpError(403, { detail: '仅可管理自己创建的 custom 供应商；platform 行由平台管理员维护。' })
    }
    const visibility = old.visibility
    const errors: Record<string, string[]> = {}
    if (visibility === 'custom' && body?.api_key_encrypted) errors.api_key_encrypted = ['custom 行不携带平台 Key；请使用 UserProviderCredential。']
    const baseUrl = body?.base_url ?? old.base_url
    if (visibility === 'custom' && typeof baseUrl === 'string' && !/^https:\/\//i.test(baseUrl)) {
      errors.base_url = ['custom 行仅允许 https 公网地址（http 与内网均不允许）。']
    }
    if (Object.keys(errors).length) throw providerValidationError(errors)
    // 仅当请求触碰协议字段时校验（与后端 validate 条件一致；纯 is_active 切换不重验旧值）。
    // 只把请求里显式出现的协议字段交给校验器，不能把旧 adapter_type 混进请求——
    // 否则同能力内改协议会被旧别名误判 protocol_conflict（真实 serializer 只在显式提交 adapter_type 时比较）。
    const touchesProtocol = ['adapter_type', 'api_protocol', 'provider_type', 'protocol_config'].some((k) => k in (body ?? {}))
    const fallbackProtocol = resolveProviderProtocol(old)
    const protocolBody: Record<string, unknown> = {}
    for (const key of ['adapter_type', 'api_protocol', 'provider_type', 'protocol_config']) {
      if (body && key in body) protocolBody[key] = body[key]
    }
    const nextProtocol = touchesProtocol
      ? validateProviderProtocol(protocolBody, formatText(body?.provider_type ?? old.provider_type, ''), fallbackProtocol).stored
      : old.api_protocol ?? null
    const next = { ...old, ...body, api_protocol: nextProtocol, api_key_encrypted: '' }
    if (body?.api_key_encrypted) next.has_key = true
    S.db.providers[index] = next
    return publicProvider(next)
  },
  'DELETE /ai-providers/(\\d+)/': ({ params }) => {
    const provider = S.db.providers.find((p) => p.id === Number(params[0]))
    if (!provider) throw S.httpError(404, { detail: '未找到。' })
    if (!mockIsAdmin() && (provider.visibility !== 'custom' || provider.created_by !== mockUser().id)) {
      throw S.httpError(403, { detail: '仅可管理自己创建的 custom 供应商；platform 行由平台管理员维护。' })
    }
    S.db.providers = S.db.providers.filter((p) => p.id !== provider.id)
    return null
  },
  'POST /agent-configs/(\\d+)/clone/': ({ params }) => {
    const src = S.db.agentConfigs.find((a) => a.id === Number(params[0]))
    if (!src) throw S.httpError(404, { detail: '未找到。' })
    const copy = { ...structuredClone(src), id: S.nextId(), name: `${src.name} (副本)`, is_template: false, created_at: S.nowIso() }
    S.db.agentConfigs.push(copy)
    return copy
  },
  ...S.crud(() => S.db.agentConfigs, (l) => (S.db.agentConfigs = l), '/agent-configs', S.mapAgentConfig, true),
  // PATCH assistant_models 按档合并（null 删档、{} 清空全部、未提交档位保留），对齐 AgentConfigSerializer.update；
  // 只校验本次提交的 incoming（旧档位即使引用已停用模型也不应阻塞其他档位删除），合并结果直接落库，
  // 不再经过 mapAgentConfig 的 replace 全量校验。PUT 仍走 crud 的整体替换语义。其余字段行为与原 crud 一致。
  'PATCH /agent-configs/(\\d+)/': ({ params, body }) => {
    const list = S.db.agentConfigs
    const index = list.findIndex((a) => a.id === Number(params[0]))
    const old = list[index]
    if (index < 0 || !old) throw S.httpError(404, { detail: '未找到。' })
    const patch: Record<string, unknown> = body && typeof body === 'object' ? { ...body } : {}
    let assistantModels: Record<string, number | null> | undefined
    if ('assistant_models' in patch) {
      assistantModels = S.normalizeAgentModels(
        patch.assistant_models,
        'merge',
        old.assistant_models as Record<string, unknown> | undefined,
      )
      delete patch.assistant_models
    }
    const updated = S.mapAgentConfig(patch, old)
    if (assistantModels !== undefined) updated.assistant_models = assistantModels
    list[index] = updated
    return updated
  },
  // 与后端 perform_create 对齐：POST 写入 created_by（默认配方归属判定依赖它）。
  // S.crud 的通用 POST 不写 created_by；这里用显式路由覆盖同名 key。
  'POST /agent-configs/': ({ body }) => {
    const cfg = S.mapAgentConfig({ ...body, id: S.nextId(), created_at: S.nowIso(), created_by: authUserId() })
    S.db.agentConfigs.push(cfg)
    return cfg
  },
  'GET /ai-models/': ({ query }) => S.paginate(seed.aiModels, query),
  // 创作可用模型（创作者可读）：与后端 AIModelCreationSerializer 对齐——只返带 gen_params 的模型，
  // 且只含 id / display_name / model_type / capabilities（不含 cost_config / model_name / is_active）
  'GET /ai-models/creation/': ({ query }) => S.paginate(
    seed.aiModels
      .filter((m) => m.capabilities?.gen_params)
      .map((m) => ({ id: m.id, display_name: m.display_name, model_type: m.model_type, capabilities: m.capabilities })),
    query,
  ),
  'GET /distribution-channels/': ({ query }) => S.paginate(seed.channels, query),

  // ---- AI Gateway ----
  // 五类协议家族 + 按能力兼容视图（views.py:300-329）
  'GET /ai-gateway/adapters/': () => adaptersPayload(),
  // 连通性测试（views.py:332-416）：model_id 可选；IMAGE/VIDEO 需 confirm_cost；回显选中的模型
  'POST /ai-gateway/providers/(\\d+)/test/': ({ params, body }) => {
    const p = S.db.providers.find((x) => x.id === Number(params[0]))
    if (!p) throw S.httpError(404, { detail: 'provider 不存在' })
    // 保留原演示：SD-XL 熔断失败
    if (p.id === 5) return { success: false, latency_ms: 0, error: '连接超时：熔断器处于 OPEN 状态' }
    const active = p.models.filter((m) => m.is_active !== false)
    let target: (typeof active)[number] | undefined
    if (body?.model_id != null && body.model_id !== '') {
      target = active.find((m) => m.id === Number(body.model_id))
      if (!target) throw S.httpError(400, { detail: 'model_not_found: 模型不属于该供应商、不存在或已下线' })
    } else {
      target = active.find((m) => m.model_type === p.provider_type)
      if (!target) {
        return { success: false, latency_ms: 0, error: 'no_model_for_provider_type: 该供应商没有与默认类型匹配的启用模型' }
      }
    }
    const echo = {
      model_id: target.id,
      model_name: target.model_name,
      model_type: target.model_type,
      api_protocol: normalizeProtocolName(target.api_protocol) ?? resolveProviderProtocol(p) ?? RUNTIME_DEFAULT_BY_TYPE[target.model_type] ?? null,
    }
    if ((target.model_type === 'IMAGE' || target.model_type === 'VIDEO') && !body?.confirm_cost) {
      return {
        success: false, latency_ms: 0, requires_confirm: true,
        error: '图像/视频连通性测试会产生一次真实生成费用，请传 confirm_cost=true 确认', ...echo,
      }
    }
    return { success: true, latency_ms: MOCK_DETERMINISTIC ? 350 : Math.round(300 + Math.random() * 900), error: null, ...echo }
  },
  // 供应商模型发现（model_catalog.py:725-799）：返回全量候选 + existing_models 置灰信息。
  // source 如实区分：openai_compat 家族（含未配置）所有 provider_type 演示 live；
  // responses/anthropic/gemini 仅 LLM 走实时；custom 家族实现无标准目录端点 → static。
  // mock 不模拟网络失败，live 成功即返回内置目录（失败回退 static 由前端按 source 标签如实展示）。
  'GET /ai-gateway/providers/(\\d+)/models/': ({ params }) => {
    const p = S.db.providers.find((x) => x.id === Number(params[0]))
    if (!p) throw S.httpError(404, { detail: '供应商不存在。' })
    const resolvedProtocol = resolveProviderProtocol(p)
    const canLive = resolvedProtocol === null || resolvedProtocol === 'openai_compat'
      || (['openai_responses', 'anthropic_messages', 'gemini_generate'].includes(resolvedProtocol)
        && p.provider_type === 'LLM' && protocolMatchesType(resolvedProtocol, 'LLM'))
    const existingModels = p.models.map((m) => ({
      model_name: m.model_name,
      model_type: m.model_type,
      api_protocol: normalizeProtocolName(m.api_protocol),
      is_active: m.is_active !== false,
    }))
    const models = (MODEL_CATALOG[p.provider_type] ?? []).map((name) => {
      const key = name.toLowerCase()
      const meta = MODEL_CATALOG_META[key] ?? {}
      // unknown 行 model_type 必须为 null（前端不默认 LLM，design D2 Q8）
      const suggested = meta.model_type_source === 'unknown'
        ? null
        : (meta.suggested_model_type !== undefined ? meta.suggested_model_type : p.provider_type)
      const suggestedProtocol = meta.suggested_protocol !== undefined
        ? meta.suggested_protocol
        : (suggested ? protocolForSuggestion(p, suggested) : null)
      return {
        model_name: key,
        display_name: name,
        model_type: suggested,
        suggested_model_type: suggested,
        suggested_protocol: suggestedProtocol,
        model_type_source: meta.model_type_source ?? 'name_heuristic',
        confidence: meta.confidence ?? 'high',
        capabilities: meta.capabilities ?? {},
        cost_config: meta.cost_config ?? {},
      }
    })
    return {
      source: canLive ? 'live' : 'static',
      models,
      existing: existingModels.map((m) => m.model_name),
      existing_models: existingModels,
      // OpenAI 行演示截断提示（真实后端按目录 200 上限判定）
      models_truncated: p.id === 2,
    }
  },
  // 批量导入（model_catalog.py:825-964）：models 优先；兼容 model_names 并告警 legacy_default_type；
  // 空选择 400 selection_required；同名不同类型/协议进 conflicts，不静默覆盖
  'POST /ai-gateway/providers/(\\d+)/models/import/': ({ params, body }) => {
    const p = S.db.providers.find((x) => x.id === Number(params[0]))
    if (!p) throw S.httpError(404, { detail: '供应商不存在。' })
    const warnings: string[] = []
    let items: { model_name: string; model_type: ProviderType; api_protocol?: string | null }[]
    if (Array.isArray(body?.models)) {
      if (!body.models.length) throw S.httpError(400, { detail: 'selection_required: models 不能为空；请显式选择要导入的模型' })
      items = body.models
    } else if (Array.isArray(body?.model_names)) {
      if (!body.model_names.length) throw S.httpError(400, { detail: 'selection_required: model_names 不能为空；请显式选择要导入的模型' })
      // 兼容旧契约：按供应商默认类型导入（后端返回 legacy_default_type 警告）
      items = body.model_names.map((n: string) => ({ model_name: String(n), model_type: p.provider_type }))
      warnings.push('legacy_default_type')
    } else {
      throw S.httpError(400, { detail: 'selection_required: 必须显式提供 models 或兼容字段 model_names；不再默认导入全部' })
    }
    const imported: string[] = []
    const skipped: string[] = []
    const failed: string[] = []
    const conflicts: {
      model_name: string
      existing: { model_type: ProviderType | null; api_protocol: string | null }
      requested: { model_type: ProviderType | null; api_protocol: string | null }
    }[] = []
    for (const raw of items) {
      const name = String(raw?.model_name ?? '').trim().toLowerCase()
      const modelType = raw?.model_type
      if (!name || !MODEL_TYPES.includes(modelType)) {
        throw S.httpError(400, { detail: `model_type 必须是 ${MODEL_TYPES.join('/')}` })
      }
      // 与 model_catalog._validate_import_item 对齐：有效协议必须支持该模型能力（五类协议 types）
      const effective = effectiveProtocol(p, raw.api_protocol)
      if (effective && !protocolMatchesType(effective, modelType)) {
        throw S.httpError(400, {
          detail: raw.api_protocol
            ? `protocol_capability_mismatch: ${raw.api_protocol} 不属于 ${modelType} 能力族`
            : `protocol_capability_mismatch: provider 默认协议 ${effective} 不匹配 ${modelType}；请显式指定 api_protocol`,
        })
      }
      const existing = p.models.find((m) => m.model_name === name)
      if (existing) {
        const existingProtocol = effectiveProtocol(p, existing.api_protocol)
        const requestedProtocol = effectiveProtocol(p, raw.api_protocol)
        if (existing.model_type === modelType && existingProtocol === requestedProtocol) {
          skipped.push(name)
        } else {
          conflicts.push({
            model_name: name,
            existing: { model_type: existing.model_type, api_protocol: existingProtocol },
            requested: { model_type: modelType, api_protocol: requestedProtocol },
          })
        }
        continue
      }
      const meta = MODEL_CATALOG_META[name] ?? {}
      const display = (MODEL_CATALOG[p.provider_type] ?? []).find((c) => c.toLowerCase() === name) ?? name
      p.models = [...p.models, {
        id: S.nextId(), provider: p.id, model_name: name, display_name: display,
        model_type: modelType,
        api_protocol: raw.api_protocol ? normalizeProtocolName(String(raw.api_protocol)) : null,
        capabilities: meta.capabilities ?? {}, cost_config: meta.cost_config ?? {},
        is_active: true, created_at: S.nowIso(),
      }]
      imported.push(name)
    }
    return { imported, skipped, failed, conflicts, warnings }
  },
  // 批量启停/删除（views.py:176-225）：enable/disable 幂等；delete 逐项引用保护（lifecycle.py:29-62）
  'POST /ai-models/bulk/': ({ body }) => {
    const action = body?.action
    const rawIds = body?.ids
    if (action !== 'enable' && action !== 'disable' && action !== 'delete') {
      throw S.httpError(400, { detail: 'action 必须是 enable/disable/delete' })
    }
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      throw S.httpError(400, { detail: 'ids 必须是非空数组' })
    }
    const ids: number[] = rawIds.map((v: unknown) => Number(v))
    const findModel = (id: number) => {
      for (const p of S.db.providers) {
        const model = p.models.find((m) => m.id === id)
        if (model) return { provider: p, model }
      }
      return null
    }
    const referencesOf = (id: number) => {
      const refs: { config_id: number; config_name: string; field: string }[] = []
      for (const cfg of S.db.agentConfigs) {
        const fkFields = ['llm_model', 'tts_model', 'image_model', 'video_model', 'assistant_model'] as const
        for (const field of fkFields) {
          const value = cfg[field]
          if (value && typeof value === 'object' && value.id === id) {
            refs.push({ config_id: cfg.id, config_name: cfg.name, field })
          }
        }
        const failoverFields = ['llm_failover', 'tts_failover', 'image_failover', 'video_failover', 'assistant_failover'] as const
        for (const field of failoverFields) {
          const values = cfg[field]
          if (Array.isArray(values) && values.includes(id)) {
            refs.push({ config_id: cfg.id, config_name: cfg.name, field })
          }
        }
        // assistant_models.small/medium/large（lifecycle.py:56-61 用 _as_int(value) == model_pk）
        const assistantModels = cfg.assistant_models
        if (assistantModels && typeof assistantModels === 'object') {
          const refId = (value: unknown): number | null => {
            if (value == null || typeof value === 'boolean') return null
            if (typeof value !== 'number' && typeof value !== 'string') return null
            const n = Number(value)
            return Number.isInteger(n) ? n : null
          }
          for (const slot of ['small', 'medium', 'large'] as const) {
            if (refId((assistantModels as Record<string, unknown>)[slot]) === id) {
              refs.push({ config_id: cfg.id, config_name: cfg.name, field: `assistant_models.${slot}` })
            }
          }
        }
      }
      return refs
    }
    const updated: number[] = []
    const deleted: number[] = []
    const blocked: { id: number; reason?: string; references?: { config_id: number; config_name: string; field: string }[] }[] = []
    for (const id of ids) {
      const found = findModel(id)
      if (!found) {
        blocked.push({ id, reason: 'not_found' })
        continue
      }
      if (action === 'delete') {
        const references = referencesOf(id)
        if (references.length) blocked.push({ id, references })
        else {
          found.provider.models = found.provider.models.filter((m) => m.id !== id)
          deleted.push(id)
        }
      } else {
        // 返回新对象/新数组：真实后端每次响应都是新数据，原地改引用会让 React effect 漏检
        found.provider.models = found.provider.models.map((m) => (
          m.id === id ? { ...m, is_active: action === 'enable' } : m
        ))
        updated.push(id)
      }
    }
    return { action, updated, deleted, blocked }
  },
  'GET /ai-gateway/status/': () => {
    const j = (n: number, r = 0.1) =>
      MOCK_DETERMINISTIC ? n : Math.round(n * (1 + (Math.random() - 0.5) * r))
    const row = (id: number, state: string, rate: number, lat: number, rpm: number, maxRpm: number, cc: number, maxCc: number, cost: number) => {
      const p = S.db.providers.find((x) => x.id === id)!
      return { id, name: p.name, type: p.provider_type, state, healthy: state !== 'OPEN', stats: { total_calls: j(400, 0.3), success_rate: rate, avg_latency_ms: j(lat), total_cost: cost }, rate_limit: { current_rpm: j(rpm, 0.5), max_rpm: maxRpm, current_concurrent: cc, max_concurrent: maxCc } }
    }
    const t = (h: number) => mockNow() / 1000 - h * 3600
    return {
      providers: [
        row(1, 'CLOSED', 0.987, 1200, 30, 60, 2, 5, 12.5),
        row(2, 'CLOSED', 0.992, 1850, 8, 60, 1, 5, 45),
        row(4, 'HALF_OPEN', 0.884, 900, 12, 30, 1, 3, 3.2),
        row(5, 'OPEN', 0.72, 8400, 0, 20, 0, 4, 0),
        row(6, 'CLOSED', 0.961, 6200, 15, 20, 3, 4, 28.6),
        row(7, 'CLOSED', 0.935, 42000, 2, 10, 2, 2, 86.4),
      ],
      failover_events_24h: [
        { time: t(0.7), from: 5, to: 6, reason: 'circuit_breaker_open' },
        { time: t(1.8), from: 1, to: 2, reason: 'timeout' },
        { time: t(5), from: 4, to: null, reason: 'rate_limited' },
      ],
    }
  },

  // ---- 数据分析 ----
  'GET /analytics/plays/(\\d+)/cost/': () => ({ total: 128.4, by_type: { LLM: 12.3, TTS: 6.1, IMAGE: 48, VIDEO: 62 } }),
  'GET /analytics/cost/by-provider/': () => [
    { provider: 'DeepSeek', call_count: 500, total_cost: 15, avg_cost: 0.03 },
    { provider: 'OpenAI', call_count: 120, total_cost: 45, avg_cost: 0.375 },
    { provider: 'SD-XL', call_count: 300, total_cost: 0, avg_cost: 0 },
    { provider: 'Flux', call_count: 860, total_cost: 398, avg_cost: 0.4628 },
    { provider: 'CosyVoice', call_count: 2400, total_cost: 42.1, avg_cost: 0.0175 },
    { provider: 'Kling', call_count: 312, total_cost: 624, avg_cost: 2 },
  ],
  'GET /analytics/cost/by-model/': () => [
    { model: 'deepseek-v3', call_count: 500, total_cost: 15, avg_cost: 0.03 },
    { model: 'gpt-4o', call_count: 120, total_cost: 45, avg_cost: 0.375 },
    { model: 'flux.1-dev', call_count: 860, total_cost: 398, avg_cost: 0.4628 },
    { model: 'cosyvoice-2', call_count: 2400, total_cost: 42.1, avg_cost: 0.0175 },
    { model: 'kling-1.6', call_count: 312, total_cost: 624, avg_cost: 2 },
  ],
  'GET /analytics/production/stats/': () => ({ total_plays: 50, completed: 22, published: 8, in_progress: 20, avg_cost_per_play: 125.5, avg_duration_hours: 0 }),
  'GET /analytics/publications/summary/': () => ({ total: 320, published: 250, reviewing: 20, rejected: 30, uploading: 8, pending: 12, by_channel: { douyin: 190, kuaishou: 130 } }),
  // 月度成本优化报告（analytics.py:cost_optimization_report，仅平台管理员）：
  // 当月返回示例数据，其余合法月份返回零计数；非法 month 与后端一致静默回退当月。
  // 后端用 month[:4] / month[5:7] 切片 int() 解析（"2020-2" 也是 2020-02；无效/越界回退当月），mock 同口径。
  'GET /analytics/cost-optimization/report/': ({ query }) => {
    if (!mockIsAdmin()) throw S.httpError(403, { detail: '仅平台管理员可执行此操作。' })
    const currentMonth = new Date(mockNow()).toISOString().slice(0, 7)
    const parseMonth = (raw: unknown): string | null => {
      if (typeof raw !== 'string' || !raw) return null
      const yearPart = raw.slice(0, 4).trim()
      const monPart = raw.slice(5, 7).trim()
      if (!yearPart || !monPart) return null
      const year = Number(yearPart)
      const mon = Number(monPart)
      if (!Number.isInteger(year) || !Number.isInteger(mon)) return null
      if (year < 1 || year > 9999 || mon < 1 || mon > 12) return null
      return `${String(year).padStart(4, '0')}-${String(mon).padStart(2, '0')}`
    }
    const month = parseMonth(query.month) ?? currentMonth
    const hasData = month === currentMonth
    const totalCalls = hasData ? 6 : 0
    const totalCost = hasData ? 47.5 : 0
    const avgRaw = totalCalls ? totalCost / totalCalls : 0
    const cacheHit = hasData ? 30 : 0
    const batchCount = hasData ? 2 : 0
    const batchShots = hasData ? 8 : 0
    const savedCalls = batchCount ? Math.max(0, batchShots - batchCount) : 0
    return {
      month,
      total_calls: totalCalls,
      total_cost: totalCost,
      avg_cost_per_call: Number(avgRaw.toFixed(6)),
      cache: {
        // 与后端 analytics.py 同口径：entries 是 SmartCache 当前总条目数（全局，不随 month 变为 0）
        entries: 12,
        hit_count: cacheHit,
        hit_rate: (cacheHit + totalCalls) ? Number((cacheHit / (cacheHit + totalCalls)).toFixed(4)) : 0,
      },
      models: hasData
        ? [
            { model: 'flux.1-dev', call_count: 2, total_cost: 32.5 },
            { model: 'deepseek-v3', call_count: 4, total_cost: 15 },
          ]
        : [],
      batch: {
        batch_count: batchCount,
        shot_count: batchShots,
        estimated_saved_calls: savedCalls,
        estimated_saved_cost: Number((savedCalls * avgRaw).toFixed(6)),
      },
    }
  },

  // ---- 后端已有的字幕、发布与衍生品（覆盖旧简化演示路由） ----
  ...distributionRoutes,
  // ---- 学习 / 评估 / 剧本版本 ----
  ...learningRoutes,
  // ---- 灵感库（GLOBAL + 短剧级，权限与错误文案同后端 InspirationViewSet）----
  ...inspirationRoutes,
  // ---- 积分钱包（余额/只追加流水/管理员调整） ----
  ...billingRoutes,
  ...credentialRoutes,
  // ---- 创作助手 ----
  ...assistantRoutes,
  // ---- 工具注册表 / 市场 / 审核 ----
  ...toolRoutes,
  // ---- 创作者五步流程（creator-mvp-flow）----
  ...flowRoutes,
}

// ---- 冻结闸（4003）：包装生成/重做/发布等写操作路由 ----
// start 与真实后端同序：permission（wrapper）→ frozen → validation（handler）→ billing（handler）。
// redo 冻结在 dispatch_task（同步 4003）；publish 冻结在视图层；两者的计费均为异步 FAILED 任务，
// mock 用同步 402/4003 近似；这里只保证权限先于冻结/计费，不宣称 redo/publish 的计费时机等价。
// 放在 routes 构建后执行（key 覆盖），避免 IIFE 里自引用
for (const act of ['start', 'redo', 'publish']) {
  const key = `POST /plays/(\\d+)/${act}/`
  const original = routes[key]
  if (!original) continue
  routes[key] = (ctx) => {
    const play = S.findPlay(Number(ctx.params[0]))
    if (act === 'redo') requireWritePlay(play)
    else requireManagePlay(play)
    if (frozen[play.id]) {
      throw S.httpError(403, { code: 4003, reason: 'play_frozen', detail: `该作品已被平台管理员冻结：${frozen[play.id]}` })
    }
    return original(ctx)
  }
}
