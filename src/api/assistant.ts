import type {
  ApprovalDecisionResponse,
  ApprovalStatus,
  AssistantApproval,
  AssistantMemory,
  AssistantProposal,
  AssistantSession,
  AssistantSessionDetail,
  CancelSessionResponse,
  CompactionData,
  EventsResponse,
  MarketplaceResponse,
  PlanCancelResponse,
  PlanResponse,
  ProposalPreview,
  ProposalStatus,
  RealtimeConfig,
  RunApprovalsResponse,
  SendMessageResponse,
  SessionTreeResponse,
  ToolCreatePayload,
  ToolDocsResponse,
  ToolInstallResult,
  ToolListResponse,
  ToolRateResult,
  ToolRegistryEntry,
  ToolReviewQueueResponse,
  ToolTryRunResult,
  ToolUpdatePayload,
  TreeForkResponse,
  TreeNavigateResponse,
  TrustLevelInfo,
  TurnTraceResponse,
} from '@/types/assistant'
import { http } from './client'
import { fetchAll } from './list'

/** 长轮询单次最长阻塞（秒），后端上限 25 */
export const POLL_WAIT_SECONDS = 25

export const assistantApi = {
  listSessions: (playId: number) => fetchAll<AssistantSession>('/assistant/sessions/', { play: playId }),
  getSession: (id: number) => http.get<AssistantSessionDetail>(`/assistant/sessions/${id}/`),
  createSession: (playId: number) => http.post<AssistantSession>('/assistant/sessions/', { play_id: playId }),
  /** 409：上一轮仍在进行；后端 body 字段为 text（≤8000 字） */
  sendMessage: (sessionId: number, content: string) =>
    http.post<SendMessageResponse>(`/assistant/sessions/${sessionId}/messages/`, { text: content }),
  /** 长轮询；请求超时比后端阻塞时间多留 10s，signal 用于卸载时中止 */
  pollEvents: (sessionId: number, cursor: string | null, signal?: AbortSignal) =>
    http.get<EventsResponse>(`/assistant/sessions/${sessionId}/events/`, {
      params: { cursor: cursor ?? undefined, wait: POLL_WAIT_SECONDS },
      timeout: (POLL_WAIT_SECONDS + 10) * 1000,
      ...(signal !== undefined ? { signal } : {}),
    }),
  /** 取消运行中/等待审批的轮次；返回作废的未消费审批数（等待态 409 无轮次由 UI 兜底） */
  cancel: (sessionId: number) =>
    http.post<CancelSessionResponse>(`/assistant/sessions/${sessionId}/cancel/`, undefined, { silentErrorToast: true }),

  /** 执行审批列表（可按 status/session/run/play 过滤；不触发惰性过期） */
  listApprovals: (params?: { status?: ApprovalStatus; session?: number; run?: number; play?: number }) =>
    fetchAll<AssistantApproval>('/assistant/approvals/', params),
  /** 单条审批（非成员/无权 404） */
  getApproval: (id: number) =>
    http.get<AssistantApproval>(`/assistant/approvals/${id}/`, { silentErrorToast: true }),
  /** 该运行的审批列表（后端会先对会话做惰性过期，返回按 requested_at 升序） */
  listRunApprovals: (runId: number, status?: ApprovalStatus) =>
    http.get<RunApprovalsResponse>(`/assistant/runs/${runId}/approvals/`, {
      params: { status },
      silentErrorToast: true,
    }),
  /** 批准：可带 expected_args_hash（不匹配 409 approval_invalidated，审批保持 PENDING） */
  approveApproval: (id: number, payload: { expected_args_hash?: string; reason?: string } = {}) =>
    http.post<ApprovalDecisionResponse>(`/assistant/approvals/${id}/approve/`, payload, { silentErrorToast: true }),
  /** 拒绝：reason 会转告模型（≤2000 字） */
  rejectApproval: (id: number, payload: { reason?: string } = {}) =>
    http.post<ApprovalDecisionResponse>(`/assistant/approvals/${id}/reject/`, payload, { silentErrorToast: true }),

  /** 实时通道降级判据（认证可读；开关关闭时恰是要探测的场景） */
  getRealtimeConfig: () => http.get<RealtimeConfig>('/assistant/realtime/config/'),
  /** 本人信任分与分档（只读；由提案采纳自动累积） */
  getTrustLevel: () => http.get<TrustLevelInfo>('/assistant/trust/'),

  /** 轮次 trace：task_record_id 来自用户消息的 task_record / 发送响应，不能用 tool_use_id 代替 */
  getTurnTrace: (sessionId: number, recordId: number) =>
    http.get<TurnTraceResponse>(`/assistant/sessions/${sessionId}/turns/${recordId}/trace/`),
  /** 会话树只读视图（条目 id 是后端 entry id，不是数组下标） */
  getSessionTree: (sessionId: number) => http.get<SessionTreeResponse>(`/assistant/sessions/${sessionId}/tree/`),
  /** 导航会改变后续模型上下文；运行中 / 无写权限时后端 409 / 403 */
  navigateTree: (sessionId: number, entryId: string) =>
    http.post<TreeNavigateResponse>(`/assistant/sessions/${sessionId}/tree/navigate/`, { entry_id: entryId }),
  /** fork 只返回路径预览，不会创建新会话 */
  forkTree: (sessionId: number, entryId: string) =>
    http.post<TreeForkResponse>(`/assistant/sessions/${sessionId}/tree/fork/`, { entry_id: entryId }),
  /** 手动压缩：instructions 可选（≤1000 字），运行中 409 */
  compactSession: (sessionId: number, instructions: string) =>
    http.post<CompactionData>(`/assistant/sessions/${sessionId}/compact/`, { instructions }),
  /** 活跃计划恢复（进入 / 刷新会话时）；无活跃计划返回 { plan: null } */
  getPlan: (sessionId: number) => http.get<PlanResponse>(`/assistant/sessions/${sessionId}/plan/`),
  cancelPlan: (sessionId: number) => http.post<PlanCancelResponse>(`/assistant/sessions/${sessionId}/plan/cancel/`),

  listProposals: (params: { play: number; session?: number; status?: ProposalStatus }) =>
    fetchAll<AssistantProposal>('/assistant/proposals/', params),
  /** 提案预览：before/after/diff + 重生成成本估算 + 过期原因（preview.py proposal_preview） */
  getProposalPreview: (id: number) => http.get<ProposalPreview>(`/assistant/proposals/${id}/preview/`),
  /** 409：状态不允许或已过期（响应体 status=STALE）；redo=true 会产生生成费用 */
  applyProposal: (id: number, redo = false) => http.post<AssistantProposal>(`/assistant/proposals/${id}/apply/`, { redo }),
  discardProposal: (id: number) => http.post<AssistantProposal>(`/assistant/proposals/${id}/discard/`),

  getMemory: (playId: number) => http.get<AssistantMemory>(`/assistant/memories/${playId}/`),
  /** 409：记忆已被他人修改，响应体带最新 { content, revision }；调用方需重新合并后再保存 */
  saveMemory: (playId: number, content: string, revision: string) =>
    http.put<AssistantMemory>(`/assistant/memories/${playId}/`, { content, revision }),
}

/**
 * 工具注册表与市场（ENABLE_TOOL_REGISTRY）。
 * - 开关关闭时 list/marketplace 返回 {tools: [], enabled: false}，其余端点 404
 * - update 必须带 expected_version（乐观锁，409 表示已被他人修改）
 * - try_run 沙箱失败仍是 HTTP 200 的 {ok: false, error}，属确定性错误不重试
 * - install 为复制式：{installed:false} 表示同源已安装；副本名冲突 409
 */
export const toolApi = {
  list: () => http.get<ToolListResponse>('/assistant/tools/'),
  create: (data: ToolCreatePayload) => http.post<ToolRegistryEntry>('/assistant/tools/', data),
  update: (id: number, data: ToolUpdatePayload) => http.patch<ToolRegistryEntry>(`/assistant/tools/${id}/`, data),
  remove: (id: number) => http.delete(`/assistant/tools/${id}/`),
  activate: (id: number) => http.post<ToolRegistryEntry>(`/assistant/tools/${id}/activate/`),
  deactivate: (id: number) => http.post<ToolRegistryEntry>(`/assistant/tools/${id}/deactivate/`),
  tryRun: (id: number, args: Record<string, unknown>) =>
    http.post<ToolTryRunResult>(`/assistant/tools/${id}/try_run/`, { args }),
  marketplace: (params?: { category?: string | undefined; q?: string | undefined }) =>
    http.get<MarketplaceResponse>('/assistant/tools/marketplace/', { params }),
  install: (id: number) => http.post<ToolInstallResult>(`/assistant/tools/${id}/marketplace/install/`),
  rate: (id: number, data: { rating: number; comment?: string }) =>
    http.post<ToolRateResult>(`/assistant/tools/${id}/rate/`, data),
  docs: (id: number) => http.get<ToolDocsResponse>(`/assistant/tools/${id}/docs/`),
  /** 审核队列（仅平台管理员；开关关闭 404） */
  reviews: () => http.get<ToolReviewQueueResponse>('/assistant/tools/reviews/'),
  submit: (id: number, note = '') => http.post<{ detail: string; target: number }>(`/assistant/tools/${id}/submit/`, { note }),
  verify: (id: number, note = '') => http.post<ToolRegistryEntry>(`/assistant/tools/${id}/verify/`, { note }),
  reject: (id: number, note: string) => http.post<ToolRegistryEntry>(`/assistant/tools/${id}/reject/`, { note }),
  revoke: (id: number, note: string) => http.post<ToolRegistryEntry>(`/assistant/tools/${id}/revoke/`, { note }),
}
