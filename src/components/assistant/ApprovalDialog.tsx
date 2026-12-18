import { Alert, Button, Input, Modal, Tag } from 'antd'
import { useEffect, useRef, useState } from 'react'
import type { ApprovalDecisionOutcome, CancelWaitingOutcome } from '@/hooks/useAssistantSession'
import type { AssistantApproval } from '@/types/assistant'
import {
  APPROVAL_STATUS_META,
  approvalEffectText,
  approvalReasonText,
  approvalRiskText,
  approvalStageText,
  canDecideApproval,
  formatApprovalTime,
  formatRemaining,
} from '@/utils/approval'
import { toolLabel } from './labels'

export interface ApprovalDialogProps {
  approval: AssistantApproval
  /** 当前登录用户 id（与会话 pending_approval 的 can_decide 兜底比较） */
  currentUserId: number | null
  /** 当前会话是否有等待审批的轮次 */
  waiting: boolean
  /** 本会话内该审批已知的恢复失败原因（resume.ok=false；关闭弹层/历史重开仍显示失败告警） */
  resumeFailedReason?: string | null
  onClose: () => void
  onApprove: (approval: AssistantApproval, reason: string) => Promise<ApprovalDecisionOutcome>
  onReject: (approval: AssistantApproval, reason: string) => Promise<ApprovalDecisionOutcome>
  onCancelRound: () => Promise<CancelWaitingOutcome>
  /** 倒计时归零时触发一次服务端刷新（惰性过期） */
  onRefresh: () => void
}

/**
 * 执行审批弹层：展示工具名、风险摘要、参数摘要/hash、expires_at 倒计时；
 * 仅付款方且 PENDING（未过期）可批准/拒绝；其他状态只读展示。
 * 父级按 approval.id 作为 key 重挂载，避免理由/错误残留到另一条审批。
 */
export function ApprovalDialog({
  approval,
  currentUserId,
  waiting,
  resumeFailedReason = null,
  onClose,
  onApprove,
  onReject,
  onCancelRound,
  onRefresh,
}: ApprovalDialogProps) {
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState<'approve' | 'reject' | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** 审批已记录但后端恢复失败（resume.ok=false）：覆盖“正在恢复/已继续”的成功文案 */
  const [resumeFailed, setResumeFailed] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const refreshedRef = useRef(false)

  const pending = approval.status === 'PENDING'
  const remainingMs = Date.parse(approval.expires_at) - now
  const expired = pending && Number.isFinite(remainingMs) && remainingMs <= 0
  const isPayer = currentUserId != null && approval.payer === currentUserId
  const canDecide = canDecideApproval(approval, currentUserId) && !expired
  const showCancel = pending && !expired && isPayer && waiting
  const busy = submitting != null || cancelling
  const failed = resumeFailed || resumeFailedReason != null

  useEffect(() => {
    if (!pending) return
    // 每秒重算本地倒计时；首帧 now 由 useState 初始化，不在此同步 setState（避免级联渲染）
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [pending, approval.expires_at])

  useEffect(() => {
    if (!pending || !expired || refreshedRef.current) return
    refreshedRef.current = true
    onRefresh()
  }, [pending, expired, onRefresh])

  const submit = async (decision: 'approved' | 'rejected') => {
    if (!canDecide || busy) return
    setError(null)
    setResumeFailed(false)
    setSubmitting(decision === 'approved' ? 'approve' : 'reject')
    const res =
      decision === 'approved' ? await onApprove(approval, reason) : await onReject(approval, reason)
    setSubmitting(null)
    if (!res.ok) {
      setError(res.text)
      if (res.resumeFailed) setResumeFailed(true)
    }
  }

  const cancelRound = async () => {
    if (busy) return
    setError(null)
    setCancelling(true)
    const res = await onCancelRound()
    setCancelling(false)
    if (!res.ok) setError(res.text)
  }

  const toolTitle = toolLabel(approval.tool_name, approval.args_summary)
  const statusMeta = APPROVAL_STATUS_META[expired ? 'EXPIRED' : approval.status]
  const argsText = JSON.stringify(approval.args_summary ?? {}, null, 2)

  return (
    <Modal
      open
      title="执行审批"
      onCancel={() => {
        if (!busy) onClose()
      }}
      footer={null}
      width={580}
      destroyOnHidden
      mask={{ closable: false }}
      className="sp-approval-dialog"
    >
      <div className="sp-approval-dialog__body">
        {expired || approval.status === 'EXPIRED' ? (
          <Alert
            type="warning"
            showIcon
            title="审批已过期"
            description="该操作未执行，本轮已结束。该审批只读，不能再批准或拒绝。"
          />
        ) : approval.status === 'APPROVED' ? (
          failed ? (
            <Alert
              type="warning"
              showIcon
              title="已批准，但未能恢复执行"
              description={`审批已记录，但助手未能继续本轮${resumeFailedReason ? `（${resumeFailedReason}）` : ''}；可稍后在运行诊断中查看恢复情况。`}
            />
          ) : (
            <Alert
              type="success"
              showIcon
              title="已批准"
              description="审批已通过，等待执行；若长时间未继续，请在运行诊断中查看。"
            />
          )
        ) : approval.status === 'CONSUMED' ? (
          <Alert
            type="success"
            showIcon
            title="已批准并执行"
            description="该审批已消费，操作已执行，不可重复操作。"
          />
        ) : approval.status === 'REJECTED' ? (
          failed ? (
            <Alert
              type="warning"
              showIcon
              title="已拒绝，但未能恢复执行"
              description={`拒绝已记录，但助手未能继续本轮${resumeFailedReason ? `（${resumeFailedReason}）` : ''}；可稍后在运行诊断中查看恢复情况。`}
            />
          ) : (
            <Alert
              type="info"
              showIcon
              title="已拒绝"
              description="该操作不会执行；拒绝结果会回传给助手，若长时间未继续请在运行诊断中查看。"
            />
          )
        ) : approval.status === 'CANCELLED' ? (
          <Alert
            type="warning"
            showIcon
            title="审批已作废"
            description="未消费的审批已随轮次取消或上下文变化作废，不可再操作。"
          />
        ) : !canDecide ? (
          <Alert
            type="info"
            showIcon
            title="仅付款方可审批"
            description="你可以查看审批内容，但只有发起本会话的付款方可以批准或拒绝。"
          />
        ) : null}

        <header className="sp-approval-dialog__head">
          <div className="sp-approval-dialog__title">
            <span className="sp-approval-dialog__tool">{toolTitle}</span>
            <span className="sp-muted sp-approval-dialog__code">{approval.tool_name}</span>
          </div>
          <Tag color={statusMeta.color}>{statusMeta.label}</Tag>
        </header>

        <dl className="sp-approval-dialog__meta">
          <div>
            <dt>风险与作用</dt>
            <dd className="sp-approval-dialog__tags">
              <Tag>{approvalRiskText(approval.risk)}</Tag>
              <Tag>{approvalEffectText(approval.effect)}</Tag>
              <Tag>{approvalStageText(approval.stage)}</Tag>
              <Tag>{approval.scope === 'once' ? '单次授权' : approval.scope}</Tag>
            </dd>
          </div>
          <div>
            <dt>审批原因</dt>
            <dd>{approvalReasonText(approval.reason)}</dd>
          </div>
          <div>
            <dt>参数摘要</dt>
            <dd>
              <pre className="sp-approval-dialog__args">{argsText}</pre>
            </dd>
          </div>
          <div>
            <dt>参数哈希</dt>
            <dd>
              <code className="sp-approval-dialog__hash">{approval.args_hash}</code>
            </dd>
          </div>
          <div>
            <dt>{pending ? '有效期至' : '过期时间'}</dt>
            <dd>
              <span>{formatApprovalTime(approval.expires_at)}</span>
              {pending && (
                <span className={`sp-approval-dialog__countdown${expired ? ' is-expired' : ''}`} aria-live="off">
                  {expired ? '（已过期）' : `（剩余 ${formatRemaining(remainingMs)}）`}
                </span>
              )}
            </dd>
          </div>
          {approval.decision_reason && approval.status !== 'PENDING' && (
            <div>
              <dt>处理说明</dt>
              <dd className="sp-approval-dialog__decision">{approval.decision_reason}</dd>
            </div>
          )}
          <div>
            <dt>审批记录</dt>
            <dd className="sp-approval-dialog__ids">
              审批 #{approval.id} · 运行 #{approval.run} · 申请于 {formatApprovalTime(approval.requested_at)}
            </dd>
          </div>
        </dl>

        <div className="sp-approval-dialog__reason">
          <label htmlFor={`sp-approval-reason-${approval.id}`}>审批意见（可选）</label>
          <Input.TextArea
            id={`sp-approval-reason-${approval.id}`}
            aria-label="审批意见"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={2000}
            autoSize={{ minRows: 2, maxRows: 4 }}
            disabled={!canDecide || busy}
            placeholder="填写批准或拒绝说明；拒绝原因会转告助手"
          />
        </div>

        {error && <Alert className="sp-approval-dialog__error" type="error" showIcon title={error} />}

        <footer className="sp-approval-dialog__foot">
          {showCancel ? (
            <Button danger type="text" loading={cancelling} disabled={submitting != null} onClick={() => void cancelRound()}>
              取消本轮
            </Button>
          ) : (
            <span />
          )}
          <div className="sp-approval-dialog__actions">
            <Button disabled={busy} onClick={onClose}>
              关闭
            </Button>
            <Button
              danger
              disabled={!canDecide || busy}
              loading={submitting === 'reject'}
              onClick={() => void submit('rejected')}
            >
              拒绝
            </Button>
            <Button
              type="primary"
              disabled={!canDecide || busy}
              loading={submitting === 'approve'}
              onClick={() => void submit('approved')}
            >
              批准
            </Button>
          </div>
        </footer>
      </div>
    </Modal>
  )
}
