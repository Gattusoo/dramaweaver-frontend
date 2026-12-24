import { http } from './client'
import { fetchAll } from './list'
import type { AxiosRequestConfig } from 'axios'
import type { ChannelPayload } from '@/types/distribution'
import type {
  AdaptersResult,
  BulkModelsResult,
  ConnectionTestResult,
  CostByModelRow,
  CostByProviderRow,
  CostOptimizationReport,
  GatewayStatus,
  ImportModelItem,
  ImportModelsResult,
  ProductionStats,
  ProviderModelsResult,
  PublicationSummary,
} from '@/types/api'
import type {
  AgentConfig,
  AIModel,
  AIProvider,
  AssetType,
  CreationModel,
  DistributionChannel,
  LibraryAsset,
  VoiceProfile,
} from '@/types/models'

// ---- 公共素材库 ----
/** 后端接受全部 AssetType；前端表单只提供内置的几种，但编辑已有条目时要原样保留类型 */
export type LibraryAssetPayload = Pick<
  LibraryAsset,
  'name' | 'asset_type' | 'file_url' | 'thumbnail_url' | 'metadata' | 'license' | 'source' | 'attribution' | 'is_public'
> & {
  asset_type: AssetType
}

export const assetLibraryApi = {
  list: () => fetchAll<LibraryAsset>('/asset-library/'),
  create: (data: LibraryAssetPayload) => http.post<LibraryAsset>('/asset-library/', data),
  update: (id: number, data: LibraryAssetPayload) => http.put<LibraryAsset>(`/asset-library/${id}/`, data),
  remove: (id: number) => http.delete(`/asset-library/${id}/`),
}

// ---- 声线（仅 admin） ----
export type VoiceProfilePayload = Pick<VoiceProfile, 'name' | 'gender' | 'provider' | 'voice_id' | 'preview_url' | 'parameters'>

export const voiceProfileApi = {
  /** config 可传 optionalEndpoint：角色编辑等普通用户场景按需静默降级（后端该端点仅平台管理员） */
  list: (config?: AxiosRequestConfig) => fetchAll<VoiceProfile>('/voice-profiles/', undefined, 10, undefined, config),
  create: (data: VoiceProfilePayload) => http.post<VoiceProfile>('/voice-profiles/', data),
  update: (id: number, data: VoiceProfilePayload) => http.put<VoiceProfile>(`/voice-profiles/${id}/`, data),
  remove: (id: number) => http.delete(`/voice-profiles/${id}/`),
}

// ---- 智能体配方（admin / producer） ----
/** 写侧：模型使用 *_model_id，其余字段与读侧同名 */
export type AgentConfigPayload = Omit<
  AgentConfig,
  'id' | 'created_at' | 'created_by' | 'llm_model' | 'tts_model' | 'image_model' | 'video_model' | 'assistant_model'
> & {
  assistant_model_id: number | null
  llm_model_id: number | null
  tts_model_id: number | null
  image_model_id: number | null
  video_model_id: number | null
}

export const agentConfigApi = {
  list: () => fetchAll<AgentConfig>('/agent-configs/'),
  /** config 可传 optionalEndpoint：流程快捷配置读取当前配方用于预填，403/404 静默降级 */
  get: (id: number, config?: AxiosRequestConfig) => http.get<AgentConfig>(`/agent-configs/${id}/`, config),
  create: (data: AgentConfigPayload) => http.post<AgentConfig>('/agent-configs/', data),
  update: (id: number, data: AgentConfigPayload) => http.put<AgentConfig>(`/agent-configs/${id}/`, data),
  /** 局部更新：快捷配置只改模型字段，未提交的降级链/Prompt/行为默认由后端保留 */
  patch: (id: number, data: Partial<AgentConfigPayload>) =>
    http.patch<AgentConfig>(`/agent-configs/${id}/`, data),
  remove: (id: number) => http.delete(`/agent-configs/${id}/`),
  clone: (id: number) => http.post<AgentConfig>(`/agent-configs/${id}/clone/`),
}

// ---- AI 供应商 / 模型 / 网关（供应商列表对所有登录用户可读；写操作行级受限） ----
export type AIProviderPayload = Pick<
  AIProvider,
  | 'name'
  | 'provider_type'
  | 'base_url'
  | 'visibility'
  | 'is_active'
  | 'priority'
  | 'rate_limit'
  | 'timeout_seconds'
  | 'retry_count'
> & {
  /** legacy 兼容字段：前端新代码不再提交，保存只提交归一后的 api_protocol（serializers.py:221-254） */
  adapter_type?: string | null
  api_key_encrypted?: string
  /** 归一后的协议（写时优先于 adapter_type；serializers.py:222-254） */
  api_protocol?: string | null
  /** 仅 openai_compat 合法；其他协议必须为空（serializers.py:256-277） */
  protocol_config?: Record<string, unknown> | null
}

export const aiProviderApi = {
  list: () => fetchAll<AIProvider>('/ai-providers/'),
  create: (data: AIProviderPayload) => http.post<AIProvider>('/ai-providers/', data),
  update: (id: number, data: Partial<AIProviderPayload>) => http.patch<AIProvider>(`/ai-providers/${id}/`, data),
  remove: (id: number) => http.delete(`/ai-providers/${id}/`),
  /** provider_test（views.py:332-416）：model_id 指定模型；IMAGE/VIDEO 需 confirm_cost:true 确认费用 */
  test: (id: number, opts: { model_id?: number | undefined; mode?: 'tools'; confirm_cost?: boolean } = {}) =>
    http.post<ConnectionTestResult>(`/ai-gateway/providers/${id}/test/`, opts),
}

export const aiModelApi = {
  list: () => fetchAll<AIModel>('/ai-models/'),
  /** 创作用可用模型（创作者可读，仅 id/display_name/model_type/capabilities.gen_params，不泄露 cost_config）。
   *  后端 endpoint 待 openspec 2026-11-12-backend-play-gen-params 实现。
   *  optionalEndpoint：未实现（404）或无权限（401/403）时静默降级为 []，不弹登录、不全局 toast；
   *  页面参数行退化为占位，创作主流程不受影响。 */
  creationList: () =>
    fetchAll<CreationModel>('/ai-models/creation/', undefined, 10, undefined, { optionalEndpoint: true })
      .catch(() => [] as CreationModel[]),
  /** 批量启停/删除（views.py:176-225，IsAdminOnly）；delete 被引用单项 409 model_in_use */
  bulk: (ids: number[], action: 'enable' | 'disable' | 'delete') =>
    http.post<BulkModelsResult>('/ai-models/bulk/', { ids, action }),
}

export const gatewayApi = {
  status: () => http.get<GatewayStatus>('/ai-gateway/status/'),
  /** 按能力族分组的协议列表：{count, families[], protocols{LLM,IMAGE,TTS,VIDEO,CUSTOM}}（views.py:300-329，design D2.5）。
   *  families 为五类协议家族（新契约）；protocols 是按能力的兼容视图（custom 族实现只在 CUSTOM 组）。 */
  adapters: () => http.get<AdaptersResult>('/ai-gateway/adapters/'),
  /** 按供应商拉取可用模型（openai_compat 家族实时拉 / 失败回退内置清单，D-034 后放开到 IMAGE/VIDEO）。
   *  source 如实区分 live/static；existing_models[].api_protocol=null 表示继承 provider。 */
  providerModels: (id: number) => http.get<ProviderModelsResult>(`/ai-gateway/providers/${id}/models/`),
  /** 显式导入（新契约首选路径）：{models:[{model_name,model_type,api_protocol?}]}；
   *  空数组不发（前端禁用，避免 selection_required 400）。幂等；冲突进 conflicts 不静默覆盖。 */
  importProviderModels: (id: number, models: ImportModelItem[]) =>
    http.post<ImportModelsResult>(`/ai-gateway/providers/${id}/models/import/`, { models }),
}

export const channelApi = {
  list: () => fetchAll<DistributionChannel>('/distribution-channels/', undefined, 200),
  create: (data: ChannelPayload) => http.post<DistributionChannel>('/distribution-channels/', data),
  update: (id: number, data: Partial<ChannelPayload>) => http.patch<DistributionChannel>(`/distribution-channels/${id}/`, data),
  remove: (id: number) => http.delete(`/distribution-channels/${id}/`),
}

// ---- 数据分析（仅 admin） ----
export interface DateRange {
  start_date?: string
  end_date?: string
}

export const analyticsApi = {
  costByProvider: (range?: DateRange) => http.get<CostByProviderRow[]>('/analytics/cost/by-provider/', { params: range }),
  costByModel: (range?: DateRange) => http.get<CostByModelRow[]>('/analytics/cost/by-model/', { params: range }),
  /** 月度成本优化报告（analytics_views.py:cost_optimization_report_view，仅平台管理员）；month 缺省当月 */
  costOptimizationReport: (month?: string) =>
    http.get<CostOptimizationReport>('/analytics/cost-optimization/report/', { params: month ? { month } : undefined }),
  production: () => http.get<ProductionStats>('/analytics/production/stats/'),
  publications: () => http.get<PublicationSummary>('/analytics/publications/summary/'),
}
