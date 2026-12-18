// 执行审批的前端展示映射与判定（与 ShortPlayGenerating/apps/creation/assistant/approvals.py 对齐）
import type { ApprovalStatus, AssistantApproval } from '@/types/assistant'

export const APPROVAL_STATUS_META: Record<ApprovalStatus, { label: string; color: string }> = {
  PENDING: { label: '待审批', color: 'gold' },
  APPROVED: { label: '已批准', color: 'blue' },
  REJECTED: { label: '已拒绝', color: 'default' },
  EXPIRED: { label: '已过期', color: 'default' },
  CONSUMED: { label: '已执行', color: 'success' },
  CANCELLED: { label: '已作废', color: 'default' },
}

export const APPROVAL_RISK_LABEL: Record<string, string> = {
  low: '低风险',
  medium: '中风险',
  high: '高风险',
  critical: '严重风险',
}

export const APPROVAL_EFFECT_LABEL: Record<string, string> = {
  write: '写入数据',
  cost: '产生费用',
  external: '外部访问',
  destructive: '破坏性操作',
}

export const APPROVAL_STAGE_LABEL: Record<string, string> = {
  execution: '执行前确认',
  proposal_apply: '应用提案时确认',
}

/** 后端 PolicyEngine 给出的审批原因码 → 可读短语（未知原因保留原文） */
export const APPROVAL_REASON_LABEL: Record<string, string> = {
  execution_approval_required: '该工具执行前需要你的确认',
  high_risk_tool: '高风险工具需要确认',
  requires_confirmation: '该操作需要确认',
}

export function approvalRiskText(risk: string): string {
  return APPROVAL_RISK_LABEL[risk.toLowerCase()] ?? risk
}

export function approvalEffectText(effect: string): string {
  return APPROVAL_EFFECT_LABEL[effect.toLowerCase()] ?? effect
}

export function approvalStageText(stage: string): string {
  return APPROVAL_STAGE_LABEL[stage.toLowerCase()] ?? stage
}

export function approvalReasonText(reason: string): string {
  if (!reason) return '需要你的确认后才能继续'
  return APPROVAL_REASON_LABEL[reason] ?? reason
}

/** 批准/拒绝接口的稳定错误文案（403 payer / 409 expired/consumed/not_pending/invalidated/policy_changed） */
export const APPROVAL_ACTION_ERROR_TEXT: Record<string, string> = {
  approval_payer_mismatch: '只有付款方可以审批这条操作',
  approval_expired: '审批已过期，此操作未执行',
  approval_consumed: '该审批已执行过，不能重复操作',
  approval_not_pending: '该审批已处理，不能重复操作',
  approval_policy_changed: '审批策略已变化，请重新发起',
  approval_invalidated: '审批参数或上下文已变化，请重新发起',
  approval_invalid_argument: '审批参数不正确',
  approval_unavailable: '审批暂不可用，请稍后重试',
  resume_failed: '恢复运行失败，请查看运行诊断',
}

export function approvalErrorText(reason: string | null | undefined, fallback = '审批操作失败'): string {
  if (reason && APPROVAL_ACTION_ERROR_TEXT[reason]) return APPROVAL_ACTION_ERROR_TEXT[reason]
  return fallback
}

/** 审批已落库但 resume_run 返回 ok=false 时的稳定原因文案 */
export const RESUME_FAILURE_TEXT: Record<string, string> = {
  approval_expired: '审批已过期，本轮已结束',
  approval_missing: '找不到可恢复的审批记录，本轮未恢复',
  approval_cancelled: '审批已作废，本轮未恢复',
  incompatible: '运行上下文已变化，本轮未恢复',
  unknown_tool_result: '存在无法确认结果的工具调用，本轮未恢复',
  not_resumable: '本轮当前状态不可恢复',
  spec_build_failed: '运行契约构建失败，本轮未恢复',
  missing_run_spec: '缺少运行契约，本轮未恢复',
  running: '本轮正在运行，无需重复恢复',
  resume_failed: '恢复运行失败，请查看运行诊断',
  insufficient_points: '积分不足，本轮未恢复',
  daily_render: '今日渲染额度已用完，本轮未恢复',
  daily_render_exhausted: '今日渲染额度已用完，本轮未恢复',
  quota_exceeded: '并发任务已达上限，本轮未恢复',
}

export function resumeFailureText(reason: string | null | undefined): string {
  if (reason && RESUME_FAILURE_TEXT[reason]) return RESUME_FAILURE_TEXT[reason]
  return '本轮暂未恢复，请稍后重试或查看运行诊断'
}

/** 后端事件 decision → 审批状态（approval_decided 的 decision 为 approved/rejected/expired/cancelled） */
export function statusFromDecision(decision: string): ApprovalStatus {
  switch (decision) {
    case 'approved':
      return 'APPROVED'
    case 'rejected':
      return 'REJECTED'
    case 'expired':
      return 'EXPIRED'
    case 'cancelled':
      return 'CANCELLED'
    default:
      return 'CANCELLED'
  }
}

/**
 * 是否可批准/拒绝：未过期的 PENDING 且当前用户就是 payer。
 * 会话 pending_approval 的后端序列化未传 request context（can_decide 恒 false），
 * 有当前用户 id 时以 payer 比较为准；无用户 id 时才回退到接口返回的 can_decide。
 */
export function canDecideApproval(approval: AssistantApproval, currentUserId: number | null | undefined): boolean {
  if (approval.status !== 'PENDING') return false
  if (currentUserId != null) return approval.payer === currentUserId
  return approval.can_decide
}

/** 参数摘要的紧凑展示（列表截断；弹层展示完整 JSON） */
export function approvalArgsPreview(args: Record<string, unknown>, max = 80): string {
  let text = ''
  try {
    text = JSON.stringify(args ?? {})
  } catch {
    text = ''
  }
  if (!text || text === '{}') return '（无参数）'
  return text.length > max ? `${text.slice(0, max)}…` : text
}

/** 本地时间（含秒），用于 expires_at / requested_at 展示 */
export function formatApprovalTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
}

/** 倒计时文案：mm:ss；<=0 显示「已过期」 */
export function formatRemaining(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '已过期'
  const total = Math.floor(ms / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/** 按 requested_at 升序（同时间按 id 升序），用于同组待办与弹层刷新顺序 */
export function sortApprovalsAsc(list: AssistantApproval[]): AssistantApproval[] {
  return [...list].sort((a, b) => {
    const diff = Date.parse(a.requested_at) - Date.parse(b.requested_at)
    return diff !== 0 ? diff : a.id - b.id
  })
}

/** 按 requested_at 降序（同时间按 id 降序），用于全局列表（与后端 -requested_at 一致） */
export function sortApprovalsDesc(list: AssistantApproval[]): AssistantApproval[] {
  return [...list].sort((a, b) => {
    const diff = Date.parse(b.requested_at) - Date.parse(a.requested_at)
    return diff !== 0 ? diff : b.id - a.id
  })
}
