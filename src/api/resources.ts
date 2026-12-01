import { http } from './client'
import { fetchAll } from './list'
import type { AxiosRequestConfig } from 'axios'
import type { ChannelPayload } from '@/types/distribution'
import type {
  AdapterOption,
  ConnectionTestResult,
  CostByModelRow,
  CostByProviderRow,
  GatewayStatus,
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
export type LibraryAssetPayload = Pick<LibraryAsset, 'name' | 'asset_type' | 'file_url' | 'thumbnail_url' | 'metadata' | 'is_public'> & {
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
  get: (id: number) => http.get<AgentConfig>(`/agent-configs/${id}/`),
  create: (data: AgentConfigPayload) => http.post<AgentConfig>('/agent-configs/', data),
  update: (id: number, data: AgentConfigPayload) => http.put<AgentConfig>(`/agent-configs/${id}/`, data),
  remove: (id: number) => http.delete(`/agent-configs/${id}/`),
  clone: (id: number) => http.post<AgentConfig>(`/agent-configs/${id}/clone/`),
}

// ---- AI 供应商 / 模型 / 网关（供应商列表对所有登录用户可读；写操作行级受限） ----
export type AIProviderPayload = Pick<
  AIProvider,
  | 'name'
  | 'provider_type'
  | 'adapter_type'
  | 'base_url'
  | 'visibility'
  | 'is_active'
  | 'priority'
  | 'rate_limit'
  | 'timeout_seconds'
  | 'retry_count'
> & { api_key_encrypted?: string }

export const aiProviderApi = {
  list: () => fetchAll<AIProvider>('/ai-providers/'),
  create: (data: AIProviderPayload) => http.post<AIProvider>('/ai-providers/', data),
  update: (id: number, data: Partial<AIProviderPayload>) => http.patch<AIProvider>(`/ai-providers/${id}/`, data),
  remove: (id: number) => http.delete(`/ai-providers/${id}/`),
  test: (id: number) => http.post<ConnectionTestResult>(`/ai-gateway/providers/${id}/test/`),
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
}

export const gatewayApi = {
  status: () => http.get<GatewayStatus>('/ai-gateway/status/'),
  adapters: () => http.get<{ count: number; adapters: AdapterOption[] }>('/ai-gateway/adapters/').then((r) => r.adapters),
  /** 按供应商拉取可用模型（LLM 实时拉 / 其余内置清单），existing 为已导入的 model_name */
  providerModels: (id: number) => http.get<ProviderModelsResult>(`/ai-gateway/providers/${id}/models/`),
  /** 批量导入勾选的模型为 AIModel；缺省 model_names 导入全部未导入项。幂等，重复导入进 skipped */
  importProviderModels: (id: number, modelNames?: string[]) =>
    http.post<ImportModelsResult>(`/ai-gateway/providers/${id}/models/import/`, modelNames ? { model_names: modelNames } : {}),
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
  production: () => http.get<ProductionStats>('/analytics/production/stats/'),
  publications: () => http.get<PublicationSummary>('/analytics/publications/summary/'),
}
