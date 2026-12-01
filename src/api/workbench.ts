import { http, httpBinary } from './client'
import type {
  CancelTaskResult,
  ClearCacheResult,
  ConfirmRecoveryResponse,
  ExportSummary,
  ImportConfirmResult,
  ImportPrecheckResult,
  RecoveryTokenResponse,
  RetryFailedResult,
  SaveResult,
  SystemHealth,
} from '@/types/workbench'

/** 本地/共享工作台健康检查（需登录；60s 轮询由页面控制） */
export const healthApi = {
  get: () => http.get<SystemHealth>('/health/'),
}

const fileForm = (file: File) => {
  const form = new FormData()
  form.append('file', file)
  return form
}

/** TaskRecord 的取消 / 失败重派 / 恢复确认（后端 2026-11 本地工作台契约） */
export const taskActionApi = {
  cancel: (id: number) => http.post<CancelTaskResult>(`/task-records/${id}/cancel/`),
  /** 仅 FAILED；新任务 input_summary.retry_of = 原任务 id */
  retryFailed: (id: number) => http.post<RetryFailedResult>(`/task-records/${id}/retry-failed/`),
  /** 仅 RECOVERY_REQUIRED；明文令牌只回显一次，有效 24h */
  issueRecoveryToken: (id: number) =>
    http.post<RecoveryTokenResponse>(`/task-records/${id}/issue-recovery-token/`),
  confirmRecovery: (id: number, recoveryToken: string) =>
    http.post<ConfirmRecoveryResponse>(`/task-records/${id}/confirm-recovery/`, {
      recovery_token: recoveryToken,
    }),
}

/** 项目级会话保存、导出、导入、缓存清理 */
export const workbenchApi = {
  /** 手动保存：剧本/角色版本快照 + project.json（内容摘要判重） */
  save: (playId: number) => http.post<SaveResult>(`/plays/${playId}/save/`),
  /** 导出项目 ZIP；排除项、打包资产数、跳过远程数在响应头 */
  export: async (playId: number) => {
    const res = await httpBinary.post(`/plays/${playId}/export/`)
    const summary: ExportSummary = {
      excluded: (res.headers['x-export-excluded'] ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      packed_assets: Number(res.headers['x-export-packed-assets'] ?? 0),
      skipped_remote: Number(res.headers['x-export-skipped-remote'] ?? 0),
    }
    return { ...res, filename: res.filename ?? `project-${playId}.zip`, summary }
  },
  /** 导入预检：multipart file=ZIP，零写入；400 为包结构/路径/依赖错误 */
  importPrecheck: (file: File) => http.post<ImportPrecheckResult>('/plays/import-precheck/', fileForm(file)),
  /** 确认导入：创建新 DRAFT 项目；409 = 同 project_uuid 已存在 */
  importConfirm: (file: File) => http.post<ImportConfirmResult>('/plays/import-confirm/', fileForm(file)),
  /** 清理本项目 cache/（manage；不可逆） */
  clearCache: (playId: number) =>
    http.post<ClearCacheResult>(`/plays/${playId}/clear-cache/`, { target: 'cache' }),
}

/** 成片 / 预览鉴权下载；historyVersion 仅 VIDEO 支持 */
export const assetDownloadApi = {
  download: async (assetId: number, version?: number) => {
    const res = await httpBinary.get(`/assets/${assetId}/download/`, {
      params: version != null ? { version } : undefined,
    })
    return {
      ...res,
      artifactKind: res.headers['x-artifact-kind'],
      filename: res.filename ?? `asset-${assetId}.mp4`,
    }
  },
}
