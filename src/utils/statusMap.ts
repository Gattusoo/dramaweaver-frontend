import type { PlayStatus, ReviewPoint } from '@/types/models'
import type { PublicationStatus, SubtitleStatus, SyncStatus } from '@/types/distribution'

/**
 * 状态 → 色调 + 中文标签 统一映射（覆盖后端 Play/Episode/Scene/Shot/Asset/Task/Publication/熔断器 状态）
 * 色调：草稿/等待/失效=灰，规划类=蓝，生成类=橙，完成=绿，失败=红，待审核=青
 * StatusBadge 同时渲染图标，不单靠颜色表达含义
 */
export type StatusTone = 'default' | 'processing' | 'warning' | 'success' | 'error' | 'review'

export interface StatusMeta {
  tone: StatusTone
  label: string
}

export const STATUS_MAP: Record<string, StatusMeta> = {
  // Play
  DRAFT: { tone: 'default', label: '草稿' },
  OUTLINING: { tone: 'processing', label: '大纲生成中' },
  SCRIPTING: { tone: 'processing', label: '剧本生成中' },
  STORYBOARDING: { tone: 'processing', label: '分镜生成中' },
  ASSET_GEN: { tone: 'warning', label: '素材生成中' },
  COMPOSING: { tone: 'warning', label: '合成中' },
  COMPLETED: { tone: 'success', label: '已完成' },
  PUBLISHED: { tone: 'success', label: '已发布' },
  PAUSED_AT_OUTLINE: { tone: 'review', label: '待审核·大纲' },
  PAUSED_AT_SCRIPT: { tone: 'review', label: '待审核·剧本' },
  PAUSED_AT_ASSETS: { tone: 'review', label: '待审核·素材' },
  // Episode / Scene / Shot / Asset
  PENDING: { tone: 'default', label: '等待中' },
  DONE: { tone: 'success', label: '完成' },
  READY: { tone: 'success', label: '就绪' },
  REDO: { tone: 'warning', label: '重做中' },
  GENERATING: { tone: 'warning', label: '生成中' },
  FAILED: { tone: 'error', label: '失败' },
  SUPERSEDED: { tone: 'default', label: '已失效' },
  // TaskRecord
  RUNNING: { tone: 'processing', label: '运行中' },
  RETRYING: { tone: 'warning', label: '重试中' },
  SUCCESS: { tone: 'success', label: '成功' },
  CANCELLED: { tone: 'default', label: '已取消' },
  RECOVERY_REQUIRED: { tone: 'error', label: '待恢复' },
  // Publication
  UPLOADING: { tone: 'processing', label: '上传中' },
  REVIEWING: { tone: 'processing', label: '平台审核中' },
  REJECTED: { tone: 'error', label: '被拒' },
  // 熔断器
  CLOSED: { tone: 'success', label: '正常' },
  HALF_OPEN: { tone: 'warning', label: '半开探测' },
  OPEN: { tone: 'error', label: '熔断中' },
  // 通用
  INACTIVE: { tone: 'default', label: '未启用' },
}

export function getStatusMeta(status: string): StatusMeta {
  return STATUS_MAP[status] ?? { tone: 'default', label: status }
}

/** 字幕轨状态 → 中文标签（SubtitlePage 状态徽章与 PublicationEditor 字幕下拉共用，避免两处各自维护后用词漂移）。 */
export const SUBTITLE_STATUS_LABELS: Record<SubtitleStatus, string> = {
  PENDING: '待处理',
  GENERATING: '生成中',
  REVIEW: '待审核',
  READY: '已就绪',
  SUPERSEDED: '已废弃',
}

/** 发布记录状态 → 中文标签 + Tag 颜色（表格徽章、状态筛选下拉、同步弹窗共用一份，避免用词漂移） */
export const PUBLICATION_STATUS_META: Record<PublicationStatus, { label: string; color: string }> = {
  PENDING: { label: '待发布', color: 'default' },
  UPLOADING: { label: '上传中', color: 'processing' },
  REVIEWING: { label: '平台审核中', color: 'warning' },
  PUBLISHED: { label: '已发布', color: 'success' },
  REJECTED: { label: '已拒绝', color: 'error' },
  FAILED: { label: '失败', color: 'error' },
}

/** 渠道适配状态 → 中文标签 + Tag 颜色 */
export const RENDITION_STATUS_META: Record<string, { label: string; color: string }> = {
  pending: { label: '等待适配', color: 'default' },
  processing: { label: '适配中', color: 'processing' },
  ready: { label: '就绪', color: 'success' },
  not_needed: { label: '无需适配', color: 'default' },
  failed: { label: '适配失败', color: 'error' },
}

/** 手动同步的目标状态（小写）→ 中文标签，取发布状态标签 */
export const SYNC_STATUS_LABELS: Record<SyncStatus, string> = {
  uploading: PUBLICATION_STATUS_META.UPLOADING.label,
  reviewing: PUBLICATION_STATUS_META.REVIEWING.label,
  published: PUBLICATION_STATUS_META.PUBLISHED.label,
  rejected: PUBLICATION_STATUS_META.REJECTED.label,
}

export function isRunningStatus(status: PlayStatus): boolean {
  const tone = getStatusMeta(status).tone
  return tone === 'processing' || tone === 'warning'
}

export function isPausedStatus(status: PlayStatus): boolean {
  return status.startsWith('PAUSED_AT_')
}

/** 无需轮询的状态：草稿 / 已完成 / 已发布 */
export function isTerminalStatus(status: PlayStatus): boolean {
  return status === 'COMPLETED' || status === 'PUBLISHED' || status === 'DRAFT'
}

/** 暂停态 → 对应审核检查点（approve/reject 的 review_point） */
export const REVIEW_POINT_OF: Partial<Record<PlayStatus, ReviewPoint>> = {
  PAUSED_AT_OUTLINE: 'OUTLINE',
  PAUSED_AT_SCRIPT: 'EPISODE_SCRIPT',
  PAUSED_AT_ASSETS: 'ASSETS',
}

export const REVIEW_POINT_LABEL: Record<ReviewPoint, string> = {
  OUTLINE: '大纲',
  EPISODE_SCRIPT: '分集剧本',
  CHARACTER_REF: '角色定妆',
  ASSETS: '素材',
  COMPLETED: '成片',
}

// ---- Pipeline 7 步 ----

export const PIPELINE_STEPS = [
  { key: 'OUTLINE', label: '大纲' },
  { key: 'SCRIPT', label: '剧本' },
  { key: 'CHARACTER', label: '定妆' },
  { key: 'STORYBOARD', label: '分镜' },
  { key: 'ASSET', label: '素材' },
  { key: 'COMPOSE', label: '合成' },
  { key: 'PUBLISH', label: '发布' },
] as const

/** 定妆（CHARACTER_REF）在后端与分镜并行派发，没有独立的 Play 状态 */
export const PARALLEL_STEP = { step: 2, with: 3 }

const STEP_OF_STATUS: Record<PlayStatus, number> = {
  DRAFT: -1,
  OUTLINING: 0,
  PAUSED_AT_OUTLINE: 0,
  SCRIPTING: 1,
  PAUSED_AT_SCRIPT: 1,
  STORYBOARDING: 3,
  ASSET_GEN: 4,
  PAUSED_AT_ASSETS: 4,
  COMPOSING: 5,
  COMPLETED: 6,
  PUBLISHED: 7,
}

export interface PipelineProgress {
  /** 当前步骤下标；DRAFT 为 -1，PUBLISHED 为 7（全部完成） */
  current: number
  state: 'wait' | 'process' | 'paused' | 'finish'
}

export function getPipelineProgress(status: PlayStatus): PipelineProgress {
  const current = STEP_OF_STATUS[status] ?? -1
  if (status === 'DRAFT') return { current, state: 'wait' }
  if (status === 'PUBLISHED') return { current, state: 'finish' }
  if (status === 'COMPLETED') return { current, state: 'wait' }
  return { current, state: isPausedStatus(status) ? 'paused' : 'process' }
}
