import { http } from './client'
import { fetchAll } from './list'
import type {
  EvaluationResponse,
  ExperimentPayload,
  ExperimentReport,
  ScriptDiff,
  ScriptMergePayload,
  ScriptVersion,
  ScriptVersionCreatePayload,
  ScriptVersionsResponse,
  SkillLibraryEntry,
  SkillLibraryPayload,
  StrategyExperiment,
} from '@/types/learning'

/** 技能库（REST 管理面无功能开关；GLOBAL 作用域写入仅平台管理员） */
export const skillLibraryApi = {
  /** 后端已按可访问短剧收敛（普通用户显式含 GLOBAL），这里拉全量供页面组合过滤 */
  list: () => fetchAll<SkillLibraryEntry>('/assistant/skill-library/', undefined, 20),
  create: (data: SkillLibraryPayload) => http.post<SkillLibraryEntry>('/assistant/skill-library/', data),
  update: (id: number, data: Partial<SkillLibraryPayload>) =>
    http.patch<SkillLibraryEntry>(`/assistant/skill-library/${id}/`, data),
  remove: (id: number) => http.delete(`/assistant/skill-library/${id}/`),
  archive: (id: number) => http.post<SkillLibraryEntry>(`/assistant/skill-library/${id}/archive/`),
}

export const experimentApi = {
  list: () => fetchAll<StrategyExperiment>('/assistant/experiments/', undefined, 20),
  create: (data: ExperimentPayload) => http.post<StrategyExperiment>('/assistant/experiments/', data),
  update: (id: number, data: Partial<ExperimentPayload>) =>
    http.patch<StrategyExperiment>(`/assistant/experiments/${id}/`, data),
  report: (id: number) => http.get<ExperimentReport>(`/assistant/experiments/${id}/report/`),
  /** {variant_key, success}；响应为更新后的报告（finish_if_conclusive） */
  outcome: (id: number, data: { variant_key: string; success: boolean }) =>
    http.post<ExperimentReport>(`/assistant/experiments/${id}/outcome/`, data),
}

export const evaluationApi = {
  /** GET /assistant/evaluation/?play=&period=7d；后端把 period 收敛到 1..3650 天 */
  get: (params?: { play?: number | undefined; period?: string }) =>
    http.get<EvaluationResponse>('/assistant/evaluation/', { params }),
}

export const scriptVersionApi = {
  list: (playId: number, params?: { episode?: number; branch?: string }) =>
    http.get<ScriptVersionsResponse>(`/scripts/${playId}/versions/`, { params }),
  /** episode 传集数（后端 episode_number），不是 Episode pk */
  create: (playId: number, data: ScriptVersionCreatePayload) =>
    http.post<ScriptVersion>(`/scripts/${playId}/versions/`, data),
  branch: (playId: number, id: number, data: { branch_name: string; summary?: string }) =>
    http.post<ScriptVersion>(`/scripts/${playId}/versions/${id}/branch/`, data),
  diff: (playId: number, id: number, against: number) =>
    http.get<ScriptDiff>(`/scripts/${playId}/versions/${id}/diff/`, { params: { against } }),
  merge: (playId: number, data: ScriptMergePayload) =>
    http.post<ScriptVersion>(`/scripts/${playId}/versions/merge/`, data),
}
