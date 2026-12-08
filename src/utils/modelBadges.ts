import type { ProviderType } from '@/types/models'

/** 供应商卡片与发现弹窗共用的最小模型形状（AIModel / ProviderModelOption 都满足）。
 *  unknown 类型（ProviderModelOption.model_type=null）时 model_type 为 null，调用方需自行处理（badges 不展示类型标签）。 */
export interface ModelBadgeSource {
  model_type: ProviderType | null
  capabilities?: Record<string, unknown>
  cost_config?: Record<string, unknown>
}

export type ModelBadgeKind = 'type' | 'multimodal' | 'free' | 'context'

export interface ModelBadge {
  kind: ModelBadgeKind
  label: string
}

const TYPE_LABEL: Record<ProviderType, string> = {
  LLM: '文本',
  TTS: '语音',
  IMAGE: '图像',
  VIDEO: '视频',
}

/** 只接受显式正数（数字或数字字符串）；0 / 空 / 非法值返回 null。 */
function positiveNumber(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (typeof value === 'string' && value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * 供应商侧免费：只认显式 is_free === true。
 * 空 cost_config、单价为 0 都不算免费——避免把「未配置价格」误标成免费。
 */
export function isProviderFree(model: ModelBadgeSource): boolean {
  const caps = model.capabilities ?? {}
  const cost = model.cost_config ?? {}
  return caps.is_free === true || cost.is_free === true
}

/** 上下文窗口：只认显式正数；缺失返回 null，调用方不得显示占位。 */
export function contextWindowOf(model: ModelBadgeSource): number | null {
  const caps = model.capabilities ?? {}
  return positiveNumber(caps.context_window) ?? positiveNumber(caps.context_length)
}

/** 多模态：与后端视觉路由同义，严格 supports_vision === true。 */
export function isMultimodal(model: ModelBadgeSource): boolean {
  return model.capabilities?.supports_vision === true
}

export function formatContextWindow(tokens: number): string {
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`
  }
  if (tokens >= 1000) {
    const thousands = tokens / 1000
    return `${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}K`
  }
  return String(tokens)
}

/**
 * 生成只读标签。默认含类型；发现弹窗已有类型列时传 showType:false 去重。
 * 顺序：类型 → 多模态 → 免费 → 上下文。
 */
export function modelBadges(
  model: ModelBadgeSource,
  options: { showType?: boolean } = {},
): ModelBadge[] {
  const badges: ModelBadge[] = []
  if (options.showType !== false && model.model_type) {
    badges.push({ kind: 'type', label: TYPE_LABEL[model.model_type] ?? model.model_type })
  }
  if (isMultimodal(model)) badges.push({ kind: 'multimodal', label: '多模态' })
  if (isProviderFree(model)) badges.push({ kind: 'free', label: '免费' })
  const context = contextWindowOf(model)
  if (context != null) badges.push({ kind: 'context', label: `${formatContextWindow(context)} 上下文` })
  return badges
}
