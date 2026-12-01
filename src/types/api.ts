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
}

export interface AdapterOption {
  adapter_type: string
  label: string
}

// ---- 供应商模型发现（按供应商拉取可用模型 + 批量导入） ----
/** 拉取到的单个可用模型：source=live 实时拉取 / static 内置清单 */
export interface ProviderModelOption {
  model_name: string
  display_name: string
  model_type: ProviderType
  capabilities?: Record<string, unknown>
  cost_config?: Record<string, unknown>
}

export interface ProviderModelsResult {
  source: 'live' | 'static'
  models: ProviderModelOption[]
  /** 该供应商已导入的 model_name，用于置灰去重 */
  existing: string[]
}

export interface ImportModelsResult {
  imported: string[]
  skipped: string[]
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

export interface PublishResult {
  publication_ids: number[]
  play_status: string
}
