/** 本地创作工作台（local/shared 双模式）后端契约的前端类型 */

export interface SystemHealth {
  /** 已知值：local | shared */
  deployment_mode: string
  task_backend: string
  database: { ok: boolean }
  worker: { alive: boolean; active_leases: number; stale_leases: number }
  queue: { queued: number; ready_now: number; recovery_required: number; recovery_records: number }
  media: { available: boolean; writable: boolean }
  ffmpeg: { available: boolean; version: string | null }
  ffprobe: { available: boolean; version: string | null }
  checked_at: string
}

export interface CancelTaskResult {
  cancelled: boolean
  task_id: number
}

export interface RetryFailedResult {
  retried: boolean
  new_task_id: number
}

export interface RecoveryDisclosure {
  kind: string
  note: string
  session_id?: number | null
}

export interface RecoveryTokenResponse {
  task_record_id: number
  /** 明文仅本次响应回显一次 */
  recovery_token: string
  expires_at: string
  disclosure: RecoveryDisclosure[]
}

export interface ConfirmRecoveryResponse {
  recovered: boolean
  original_record_id: number
  new_record_id: number
  new_execution_uuid: string
  disclosure: RecoveryDisclosure[]
}

export interface EpisodeVersionSave {
  episode_number: number
  version: number
  created: boolean
}

export interface SaveResult {
  saved: boolean
  manifest_digest: string
  episode_versions: EpisodeVersionSave[]
  character_versions: number
}

export interface ClearCacheResult {
  cleared: string
  files_removed: number
  bytes_freed: number
}

export interface ExportSummary {
  excluded: string[]
  packed_assets: number
  skipped_remote: number
}

export interface ImportPrecheckResult {
  project_uuid: string
  title: string
  schema_version: number
  episodes: number
  characters: number
  assets: number
  dependencies: number
  files_verified: number
  bytes_total: number
}

export interface ImportConfirmResult {
  play_id: number
  project_uuid: string
  title: string
  episodes: number
  characters: number
  assets_local: number
  /** 远程资产恢复为 PENDING 元数据行，不下载外部文件 */
  assets_remote: number
}

/** 已知值：preview */
export type ArtifactKind = string
