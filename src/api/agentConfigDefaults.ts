import { credentialApi } from './credentials'
import { agentConfigApi, aiProviderApi, type AgentConfigPayload } from './resources'
import type { AgentConfig, AIModel, AIProvider, AssistantModels, ProviderType } from '@/types/models'

/**
 * 默认配方（个人）—— 降低五步创作流程的配置门槛。
 *
 * - 新建短剧未选择配方时，自动建/复用当前用户的「默认配方」，并让新剧绑定它；
 * - 流程阻塞（no_llm_model 等）时，配置弹窗把选中的模型写回同一配方并绑定本剧。
 *
 * 约定：只自动建/改当前用户自己的配方（模板与他人配方只读），不覆盖用户已选的模型；
 * 平台模型优先，custom 供应商仅属主且已有启用凭证时才作为候选（与后端
 * `is_model_usable_for_user` 同口径，apps/ai_gateway/credentials.py:55-74）。
 */

export const DEFAULT_RECIPE_NAME = '默认配方'

/** 写侧默认值：与 AgentConfigEditorPage 新建表单一致（AgentConfigSerializer 仅 name 必填） */
export const AGENT_CONFIG_DEFAULTS: AgentConfigPayload = {
  name: '',
  description: '',
  is_template: false,
  llm_model_id: null,
  tts_model_id: null,
  image_model_id: null,
  video_model_id: null,
  llm_failover: [],
  tts_failover: [],
  image_failover: [],
  video_failover: [],
  retry_count: 3,
  retry_backoff: {},
  fallback_on_limit: true,
  default_audit_mode: 'KEY_CHECKPOINTS',
  default_redo_granularity: 'SHOT',
  consistency_mode: 'REFERENCE_IMAGE',
  prompt_templates: {},
  style_params: { aspect_ratio: '9:16' },
  assistant_model_id: null,
  assistant_failover: [],
  assistant_budget: {
    max_cost: 5, max_iterations: 8, max_tool_calls: 12,
    max_tool_attempts: 3, max_total_tool_attempts: 0, tool_retry_backoff_ms: 250,
  },
  assistant_models: {},
}

const ASSISTANT_MODEL_TIERS = ['small', 'medium', 'large'] as const

/**
 * 归一 assistant_models 写侧对象：只保留三档中的正整数 pk，丢弃空档/null。
 * 后端 PATCH 的 null 是“删除该档”语义，PUT 则是整体替换——前端统一提交“仅已配置档位”，
 * 空对象 = 清空全部档位回退助手主模型（AgentConfigSerializer.validate_assistant_models/update）。
 */
export function normalizeAssistantModels(value: unknown): AssistantModels {
  const source = value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
  const out: AssistantModels = {}
  for (const tier of ASSISTANT_MODEL_TIERS) {
    const id = source[tier]
    if (typeof id === 'number' && Number.isInteger(id) && id > 0) out[tier] = id
  }
  return out
}

/** 读侧（嵌套 AIModel）→ 写侧 payload（*_model_id）；剔除只读字段，供 PUT 全量提交 */
export function agentConfigToPayload(cfg: AgentConfig): AgentConfigPayload {
  const { llm_model, tts_model, image_model, video_model, assistant_model, ...rest } = cfg
  const merged: AgentConfigPayload = {
    ...AGENT_CONFIG_DEFAULTS,
    ...rest,
    assistant_model_id: assistant_model?.id ?? null,
    assistant_budget: { ...AGENT_CONFIG_DEFAULTS.assistant_budget, ...rest.assistant_budget },
    assistant_models: normalizeAssistantModels(rest.assistant_models ?? AGENT_CONFIG_DEFAULTS.assistant_models),
    llm_model_id: llm_model?.id ?? null,
    tts_model_id: tts_model?.id ?? null,
    image_model_id: image_model?.id ?? null,
    video_model_id: video_model?.id ?? null,
  }
  return (Object.keys(AGENT_CONFIG_DEFAULTS) as (keyof AgentConfigPayload)[]).reduce(
    (acc, k) => ({ ...acc, [k]: merged[k] }),
    {} as AgentConfigPayload,
  )
}

export interface DefaultModelIds {
  llm_model_id: number | null
  image_model_id: number | null
  tts_model_id: number | null
  video_model_id: number | null
}

/**
 * 模型是否可用（与后端 `is_model_usable_for_user` 同口径，另加平台 Key 检查）：
 * 供应商/模型启用；平台行有 Key；custom 行属主为当前用户且有启用凭证。
 * credentialedProviderIds 为 undefined 表示凭证未知，不因未知而排除（交给后端兜底）。
 */
export function isModelUsable(
  provider: AIProvider | undefined,
  model: AIModel,
  userId: number | null,
  credentialedProviderIds?: Set<number>,
): boolean {
  if (!provider || !provider.is_active || !model.is_active) return false
  // 平台行没有 Key 时运行期必失败（serializer 可用性校验不拦平台 Key，这里按"可用"口径收敛）
  if (provider.visibility === 'platform') return provider.has_key !== false
  return provider.created_by === userId &&
    (credentialedProviderIds === undefined || credentialedProviderIds.has(provider.id))
}

/**
 * 从可见供应商的嵌套模型中挑每类第一个可用模型。
 * 顺序：平台（有平台 Key 优先）→ custom（属主 + 启用凭证），供应商按 priority/id。
 */
export function pickDefaultModelIds(
  providers: AIProvider[],
  userId: number | null,
  credentialedProviderIds?: Set<number>,
): DefaultModelIds {
  const providerRank = (p: AIProvider) => {
    if (p.visibility === 'platform') return p.has_key === false ? 1 : 0
    return 2
  }
  const ordered = [...providers].sort(
    (a, b) => providerRank(a) - providerRank(b) || a.priority - b.priority || a.id - b.id,
  )
  const usable = (p: AIProvider, m: AIModel) => isModelUsable(p, m, userId, credentialedProviderIds)
  const first = (type: ProviderType) => {
    for (const p of ordered) {
      const m = [...p.models].sort((a, b) => a.id - b.id).find((x) => x.model_type === type && usable(p, x))
      if (m) return m.id
    }
    return null
  }
  return {
    llm_model_id: first('LLM'),
    image_model_id: first('IMAGE'),
    tts_model_id: first('TTS'),
    video_model_id: first('VIDEO'),
  }
}

/** 当前用户的「默认配方」；模板与他人同名配方不算（admin 列表也含他人配方） */
export function isDefaultRecipe(cfg: AgentConfig, userId: number): boolean {
  return !cfg.is_template && cfg.name === DEFAULT_RECIPE_NAME && cfg.created_by === userId
}

async function loadProviderContext(): Promise<{ providers: AIProvider[]; credentialedProviderIds?: Set<number> }> {
  const providers = await aiProviderApi.list()
  let credentialedProviderIds: Set<number> | undefined
  try {
    const credentials = await credentialApi.list()
    credentialedProviderIds = new Set(credentials.filter((c) => c.is_active).map((c) => c.provider))
  } catch {
    // 凭证未知时按严格口径取空集：不把无凭证 custom 模型选进自动配方，
    // 否则 POST 会因可用性校验 400，导致整份默认配方创建失败（连平台模型也一起丢）
    credentialedProviderIds = new Set()
  }
  return { providers, credentialedProviderIds }
}

/**
 * 新建短剧时准备默认配方：复用当前用户的「默认配方」，只补空缺模型（不覆盖已选）；
 * 没有默认配方时用可用模型创建。没有可用 LLM 或请求失败返回 null——调用方继续建剧，
 * 由流程阻塞项的一键配置兜底。
 */
export async function ensureDefaultRecipeForNewPlay(userId: number): Promise<AgentConfig | null> {
  let configs: AgentConfig[]
  try {
    configs = await agentConfigApi.list()
  } catch {
    return null
  }
  const existing = configs.find((c) => isDefaultRecipe(c, userId))
  const needsFill = !existing || !existing.llm_model || !existing.image_model || !existing.tts_model
  let picked: DefaultModelIds | null = null
  if (needsFill) {
    try {
      const { providers, credentialedProviderIds } = await loadProviderContext()
      picked = pickDefaultModelIds(providers, userId, credentialedProviderIds)
    } catch {
      picked = null
    }
  }
  if (!existing) {
    if (!picked?.llm_model_id) return null
    try {
      return await agentConfigApi.create({
        ...AGENT_CONFIG_DEFAULTS,
        name: DEFAULT_RECIPE_NAME,
        description: '新建短剧时自动创建，可在配方管理中调整模型与降级链',
        ...picked,
      })
    } catch {
      return null
    }
  }
  // 只补空缺：PATCH 未提交的降级链/Prompt/行为默认由后端保留，也避免重放陈旧降级链
  const patch: Partial<AgentConfigPayload> = {}
  if (!existing.llm_model && picked?.llm_model_id) patch.llm_model_id = picked.llm_model_id
  if (!existing.image_model && picked?.image_model_id) patch.image_model_id = picked.image_model_id
  if (!existing.tts_model && picked?.tts_model_id) patch.tts_model_id = picked.tts_model_id
  if (Object.keys(patch).length === 0) return existing
  try {
    return await agentConfigApi.patch(existing.id, patch)
  } catch {
    return existing
  }
}

/**
 * 流程内「配置模型」保存：把用户显式选择的模型写回当前用户的默认配方（没有则创建），
 * 其余字段（降级链、Prompt、行为默认）原样保留。video 不在快捷配置范围内。
 * modelIds 只传已知字段：未传的字段 PATCH 不提交，避免加载窗口内用 null 清空共享配方的既有模型。
 */
export async function saveDefaultRecipeModels(
  userId: number,
  modelIds: Partial<Pick<DefaultModelIds, 'llm_model_id' | 'image_model_id' | 'tts_model_id'>>,
): Promise<AgentConfig> {
  const configs = await agentConfigApi.list()
  const existing = configs.find((c) => isDefaultRecipe(c, userId))
  if (!existing) {
    return agentConfigApi.create({
      ...AGENT_CONFIG_DEFAULTS,
      name: DEFAULT_RECIPE_NAME,
      description: '新建短剧时自动创建，可在配方管理中调整模型与降级链',
      ...modelIds,
    })
  }
  return agentConfigApi.patch(existing.id, modelIds)
}
