// 后端 API 响应类型 —— 与 auth_views / gateway_views / distribution/analytics.py 保持一致
import type { CircuitState, ProviderType, User } from './models'

export interface Paginated<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export interface LoginPayload {
  username: string
  password: string
}

export interface RegisterPayload extends LoginPayload {
  email: string
}

export interface SendSmsCodePayload {
  phone: string
}

export interface SendSmsCodeResponse {
  /** 建议的重新发送间隔；前端仍按 429 处理服务端限流 */
  retry_after: number
}

export interface PhoneLoginPayload {
  phone: string
  code: string
}

export interface AuthResponse {
  access: string
  refresh: string
  user: User
}

// ---- AI Gateway ----
export interface ProviderStatus {
  id: number
  name: string
  type: ProviderType
  state: CircuitState
  healthy: boolean
  /** 是否有支持工具调用的模型（决定能否作为助手模型） */
  supports_tools: boolean
  /** 支持 tool use 的模型名列表 */
  tool_models: string[]
  stats: {
    total_calls: number
    /** 0~1 */
    success_rate: number
    avg_latency_ms: number
    total_cost: number
  }
  rate_limit: {
    current_rpm: number
    max_rpm: number
    current_concurrent: number
    max_concurrent: number
  }
}

export interface FailoverEvent {
  /** Unix 秒 */
  time: number
  /** provider id */
  from: number
  to: number | null
  reason: string
}

export interface GatewayStatus {
  providers: ProviderStatus[]
  failover_events_24h: FailoverEvent[]
}

export interface ConnectionTestResult {
  success: boolean
  latency_ms: number
  error: string | null
  /** 后端 provider_test 回显（views.py:378-383）：指定/自动选中的模型 */
  model_id?: number
  model_name?: string
  model_type?: ProviderType
  api_protocol?: string
  /** IMAGE/VIDEO 无 confirm_cost 时返回，确认后需带 confirm_cost:true 重发 */
  requires_confirm?: boolean
}

/** GET /ai-gateway/adapters/ 响应（views.py:282-329）。
 *  2026-12-07 起后端统一为五类协议家族（openai_compat / openai_responses / anthropic_messages /
 *  gemini_generate / custom）；protocols 是按能力分组的兼容视图（值已归一为家族实现键）。 */
export interface AdapterProtocolOption {
  protocol: string
  label: string
  /** 协议支持的能力（families[].protocols[] 提供；兼容视图不提供） */
  types?: ProviderType[]
}

export interface AdapterFamily {
  family: string
  label: string
  types: ProviderType[]
  protocols: AdapterProtocolOption[]
}

export interface AdaptersResult {
  count: number
  /** 新契约：五类协议家族（含每协议支持的能力）。旧后端无此字段。 */
  families?: AdapterFamily[]
  /** 兼容视图：按能力分组，CUSTOM 组挂厂商专有实现 */
  protocols?: {
    LLM?: AdapterProtocolOption[]
    IMAGE?: AdapterProtocolOption[]
    TTS?: AdapterProtocolOption[]
    VIDEO?: AdapterProtocolOption[]
    CUSTOM?: AdapterProtocolOption[]
  }
}

// ---- 供应商模型发现（按供应商拉取可用模型 + 批量导入） ----
/** 模型类型来源（model_catalog.py:347-355） */
export type ModelTypeSource = 'upstream_metadata' | 'name_heuristic' | 'unknown'
export type ModelTypeConfidence = 'high' | 'low' | 'none'

/** 拉取到的单个可用模型：source=live 实时拉取 / static 内置清单 */
export interface ProviderModelOption {
  model_name: string
  display_name: string
  /** unknown 时为 null，不默认 LLM */
  model_type: ProviderType | null
  capabilities?: Record<string, unknown>
  cost_config?: Record<string, unknown>
  suggested_model_type?: ProviderType | null
  suggested_protocol?: string | null
  model_type_source?: ModelTypeSource
  confidence?: ModelTypeConfidence
}

/** 已导入模型（model_catalog.py:738-758）；api_protocol=null 表示继承 provider */
export interface ExistingModel {
  model_name: string
  model_type: ProviderType | null
  api_protocol: string | null
  is_active: boolean
}

export interface ProviderModelsResult {
  source: 'live' | 'static'
  models: ProviderModelOption[]
  /** 该供应商已导入的 model_name，用于置灰去重（向后兼容保留） */
  existing: string[]
  existing_models?: ExistingModel[]
  /** 任一目录有未读下一页或达 200 上限（model_catalog.py:30-33） */
  models_truncated?: boolean
}

/** 导入冲突（model_catalog.py:883-964）：同 model_name 但类型/协议不同，不静默覆盖 */
export interface ImportConflict {
  model_name: string
  existing: { model_type: ProviderType | null; api_protocol: string | null }
  requested: { model_type: ProviderType | null; api_protocol?: string | null }
}

export interface ImportModelsResult {
  imported: string[]
  skipped: string[]
  failed?: string[]
  conflicts?: ImportConflict[]
  warnings?: string[]
}

/** 导入请求项（新契约首选路径；空 body 400 selection_required） */
export interface ImportModelItem {
  model_name: string
  model_type: ProviderType
  api_protocol?: string | null
}

/** POST /ai-models/bulk/ 响应（views.py:176-225） */
export interface BulkModelsResult {
  action: 'enable' | 'disable' | 'delete'
  updated: number[]
  deleted: number[]
  blocked: { id: number; reason?: string; references?: ModelReference[] }[]
}

/** model_in_use 引用清单（lifecycle.py:29-62） */
export interface ModelReference {
  config_id: number
  config_name: string
  field: string
}

// ---- Analytics ----
export interface CostByProviderRow {
  provider: string
  call_count: number
  total_cost: number
  avg_cost: number
}

export interface CostByModelRow {
  model: string
  call_count: number
  total_cost: number
  avg_cost: number
}

export interface ProductionStats {
  total_plays: number
  completed: number
  published: number
  in_progress: number
  avg_cost_per_play: number
  avg_duration_hours: number
}

export interface PublicationSummary {
  total: number
  published: number
  reviewing: number
  rejected: number
  uploading: number
  pending: number
  /** platform -> 发布记录数 */
  by_channel: Record<string, number>
}

/** GET /api/analytics/cost-optimization/report/ 模型分布行（analytics.py:cost_optimization_report） */
export interface CostOptimizationModelRow {
  model: string
  call_count: number
  total_cost: number
}

/**
 * GET /api/analytics/cost-optimization/report/?month=YYYY-MM（仅平台管理员）。
 * 后端无数据月份返回全零计数；非法 month 静默回退当月（响应 month 为准）。
 * cache.entries 是当前 SmartCache 全量条目数（非当月）；hit_count 是当月活跃缓存的累计命中数。
 */
export interface CostOptimizationReport {
  month: string
  total_calls: number
  total_cost: number
  avg_cost_per_call: number
  cache: {
    entries: number
    hit_count: number
    hit_rate: number
  }
  models: CostOptimizationModelRow[]
  batch: {
    batch_count: number
    shot_count: number
    estimated_saved_calls: number
    estimated_saved_cost: number
  }
}

export interface PublishResult {
  publication_ids: number[]
  play_status: string
}
