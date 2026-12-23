import type { AssetStatus, AssetType } from './models'

/** POST /assets/preview-generate/ 的 201 响应 */
export interface PreviewGenerateResponse {
  task_record_id: number
  shot_id: number
  preview: true
}

/** 同位置版本清单（GET /assets/{id}/compare/ 无 against） */
export interface AssetVersionSummary {
  id: number
  version: number
  status: AssetStatus
  /** DRF DecimalField 字符串 */
  cost: string
  created_at: string
  artifact_url: string
  prompt: string
}

export interface AssetVersionsList {
  asset_id: number
  asset_type: AssetType
  versions: AssetVersionSummary[]
}

export interface AssetCompareFieldDiff {
  field: string
  old: unknown
  new: unknown
  /** 当前后端返回 'modified'；保留 string 以兼容未来字段差异类型 */
  change: string
}

/** GET /assets/{id}/compare/?against= 的字段级对比 */
export interface AssetCompareResult {
  identical: boolean
  version_a: number
  version_b: number
  asset_a: number
  asset_b: number
  asset_type: AssetType
  status_a: AssetStatus
  status_b: AssetStatus
  cost_a: string
  cost_b: string
  /** 后端 Decimal：asset_b.cost - asset_a.cost */
  cost_delta: string
  created_at_a: string
  created_at_b: string
  field_diffs: AssetCompareFieldDiff[]
}

/** 视觉质检结论（后端写入 IMAGE asset.metadata.quality） */
export interface AssetQualityAnalysis {
  scene?: string
  characters?: string[]
  composition?: string
  mood?: string
  text?: string
  issues?: string[]
}

export interface AssetQualityComparison {
  /** 0-1；后端模型未返回分数时缺省 */
  consistency?: number | null
  matches?: string[]
  mismatches?: string[]
  reason?: string
  consistent?: boolean
}

/**
 * 后端 review_asset 返回的是 `{suggestions: string[], prompt_patch: string}`；
 * 这里兼容未来直接返回字符串数组的形态，渲染侧统一归一。
 */
export type AssetQualitySuggestions = { suggestions?: string[]; prompt_patch?: string } | string[]

export interface AssetQuality {
  asset_id?: number | null
  /** 质检因预算/模型不可用被跳过——不渲染面板（无质检信息不等于失败） */
  skipped: boolean
  needs_regeneration: boolean
  reason?: string
  analysis?: AssetQualityAnalysis | null
  comparison?: AssetQualityComparison | null
  suggestions?: AssetQualitySuggestions | null
  /** true = 预算中止，结论不完整 */
  budget_stopped?: boolean
}

export type BatchAssetType = 'IMAGE' | 'AUDIO'
export type BatchScope = 'scene' | 'episode'

export interface BatchGeneratePayload {
  scope: BatchScope
  target_id: number
  asset_types?: BatchAssetType[]
}

export interface BatchGenerateEntry {
  shot_id: number
  asset_type: BatchAssetType
  task_record_id?: number
  /** 已知值：already_ready | in_progress | no_dialogue | billing_gate | tts_disabled */
  reason?: string
  error?: string
}

export interface BatchGenerateResponse {
  dispatched: BatchGenerateEntry[]
  reused: BatchGenerateEntry[]
  skipped: BatchGenerateEntry[]
  summary: {
    dispatched: number
    reused: number
    skipped: number
    shot_count: number
  }
}
