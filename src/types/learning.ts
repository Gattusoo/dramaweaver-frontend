/** 学习 / 评估 / 剧本版本后端实体（与 ShortPlayGenerating apps/creation/assistant 序列化器对齐） */

export type SkillScope = 'GLOBAL' | 'PLAY'
export type SkillType = 'STYLE' | 'STRUCTURE' | 'TOOL_SEQUENCE' | 'RECOVERY' | 'OTHER'

/** GET /api/assistant/skill-library/（AssistantSkillLibrarySerializer） */
export interface SkillLibraryEntry {
  id: number
  name: string
  scope: SkillScope
  /** GLOBAL 为 null；PLAY 为短剧 id */
  play: number | null
  skill_type: SkillType
  description: string
  /** ≤8 条，后端保存时去空并截断 */
  trigger_conditions: string[]
  /** ≤8 条，后端保存时去空并截断 */
  execution_steps: string[]
  success_count: number
  failure_count: number
  /** Laplace 平滑置信度 0..1，由学习流程维护，只读 */
  confidence: number
  /** success_count + failure_count，只读 */
  samples: number
  source_turn: number | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export type SkillLibraryPayload = Pick<
  SkillLibraryEntry,
  'name' | 'scope' | 'skill_type' | 'description' | 'trigger_conditions' | 'execution_steps' | 'is_active'
> & { play: number | null }

export type ExperimentStatus = 'RUNNING' | 'COMPLETED' | 'ABORTED'

/** 后端 normalize_variants 接受的写侧形状；cost_record_ids 仅成本对比实验使用 */
export interface ExperimentVariantInput {
  key?: string
  name?: string
  weight?: number
  success?: number
  failure?: number
  cost_record_ids?: number[]
}

export interface ExperimentVariant extends Required<Omit<ExperimentVariantInput, 'cost_record_ids'>> {
  cost_record_ids?: number[]
}

export interface StrategyExperiment {
  id: number
  name: string
  description: string
  variants: ExperimentVariant[]
  status: ExperimentStatus
  created_by: number | null
  created_at: string
  updated_at: string
}

export interface ExperimentPayload {
  name: string
  description?: string
  variants: ExperimentVariantInput[]
}

/** 普通实验报告（learning.experiment_report） */
export interface ExperimentReportVariant {
  key: string
  name: string
  weight: number
  success: number
  failure: number
  samples: number
  /** 无样本时后端返回 null */
  success_rate: number | null
  confidence: number
  /** 仅 cost_comparison 型报告返回 */
  cost_total?: number
  cost_avg?: number | null
  cost_samples?: number
}

export interface ExperimentReport {
  id: number
  name: string
  status: ExperimentStatus
  variants: ExperimentReportVariant[]
  best_variant: string | null
  winner: ExperimentReportVariant | null
  /** 仅 cost_comparison 型报告返回 */
  cost_conclusion?: {
    variant_a: string
    variant_b: string
    avg_diff: number
    cheaper_variant: string
  } | null
  cost_samples_sufficient?: boolean
}

/** GET /api/assistant/evaluation/（evaluation.aggregate_metrics） */
export interface EvaluationMetricStat {
  avg: number
  count: number
}

export interface EvaluationTrendPoint {
  day: string
  avg: number
  n: number
}

export interface EvaluationResponse {
  period_days: number
  since: string
  metrics: Record<string, EvaluationMetricStat>
  trend: Record<string, EvaluationTrendPoint[]>
}

/** GET /api/scripts/{play_id}/versions/（ScriptVersionSerializer） */
export interface ScriptVersion {
  id: number
  play: number
  episode: number | null
  version: number
  branch_name: string
  parent: number | null
  content: {
    text?: string
    scenes?: Record<string, Record<string, unknown>>
  }
  summary: string
  created_by: number | null
  created_at: string
}

export interface ScriptBranchSummary {
  branch_name: string
  version: number
  id: number
  created_at: string
  summary: string
}

export interface ScriptVersionsResponse {
  branches: ScriptBranchSummary[]
  versions: ScriptVersion[]
}

export interface ScriptTextChange {
  kind: 'add' | 'remove'
  line: string
}

export interface ScriptSceneFieldChange {
  from: unknown
  to: unknown
}

export interface ScriptDiff {
  from: { id: number; branch: string; version: number }
  to: { id: number; branch: string; version: number }
  text_changes: ScriptTextChange[]
  scene_changes: Record<string, Record<string, ScriptSceneFieldChange>>
  identical: boolean
}

export interface ScriptVersionCreatePayload {
  /** 集数（后端按 episode_number 查找） */
  episode?: number
  branch_name: string
  summary?: string
}

/** POST /scripts/{play_id}/versions/merge/ 的 resolutions：字段路径 → ours | theirs | 值 */
export type MergeResolutions = Record<string, 'ours' | 'theirs' | string | Record<string, unknown>>

export interface ScriptMergePayload {
  base: number
  ours: number
  theirs: number
  branch_name: string
  resolutions?: MergeResolutions
}
