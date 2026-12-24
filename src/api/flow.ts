import { http } from './client'
import type {
  FlowResponse,
  FlowRunPayload,
  FlowRunResponse,
  FlowStepId,
  ScriptDraftResponse,
  ScriptDraftSavePayload,
  ScriptDraftSaveResponse,
  ScriptImportPayload,
  ScriptImportResponse,
} from '@/types/creatorFlow'

/** episode 为 Episode 主键 id（非集号），缺省第一集；用 params 传参，mock adapter 能读到 query */
function episodeParams(episode?: number | null): Record<string, number> | undefined {
  if (episode === undefined || episode === null) return undefined
  return { episode }
}

/**
 * 创作者五步流程 API（creator-mvp-flow）。
 * 契约以后端 `apps/creation/pipeline/creator_flow.py` 与 views/creator_flow.py 为准；
 * mock 不是契约。错误信封顶层 extras（reason/blockers/needed/balance）已被 client.ts
 * normalizeEnvelopeError 合并到 error.data，用 flowErrorOf 读取。
 */
export const flowApi = {
  /** GET 五步投影。episode 为 Episode 主键 id（非集号），缺省第一集。 */
  get: (playId: number, episode?: number | null, signal?: AbortSignal) => {
    const params = episodeParams(episode)
    return http.get<FlowResponse>(`/plays/${playId}/flow/`, {
      ...(signal !== undefined ? { signal } : {}),
      ...(params !== undefined ? { params } : {}),
    })
  },

  /** POST 幂等运行某步。202 noop=false 派发；200 noop=true 无任务。 */
  run: (playId: number, step: FlowStepId, payload: FlowRunPayload = {}) =>
    http.post<FlowRunResponse>(`/plays/${playId}/flow/${step}/run/`, payload),

  /** POST 粘贴文本导入剧本（确定性解析，不调 LLM 改写）。201 成功。 */
  importScript: (playId: number, payload: ScriptImportPayload) =>
    http.post<ScriptImportResponse>(`/plays/${playId}/flow/script/import/`, payload),

  /** GET 当前 READY 剧本草稿。无剧本 404 no_script。 */
  getDraft: (playId: number, episode?: number | null) =>
    http.get<ScriptDraftResponse>(`/plays/${playId}/flow/script/draft/`, { params: episodeParams(episode) }),

  /** PUT 保存结构化草稿（携带 expected_version 做乐观锁）。409 version_conflict。 */
  saveDraft: (playId: number, payload: ScriptDraftSavePayload) =>
    http.put<ScriptDraftSaveResponse>(`/plays/${playId}/flow/script/draft/`, payload),
}
