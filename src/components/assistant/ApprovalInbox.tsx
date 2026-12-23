import { CheckCircleOutlined } from '@ant-design/icons'
import { Button, Empty, Tag } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import type { ApprovalStatus, AssistantApproval } from '@/types/assistant'
import {
  APPROVAL_STATUS_META,
  approvalArgsPreview,
  approvalEffectText,
  approvalRiskText,
  canDecideApproval,
  formatApprovalTime,
  sortApprovalsAsc,
} from '@/utils/approval'
import { toolLabel } from './labels'

export interface ApprovalInboxProps {
  approvals: AssistantApproval[]
  /** 当前登录用户 id：决定 PENDING 条目显示「审批」还是只读「查看」 */
  currentUserId: number | null
  onOpen: (approvalId: number) => void
}

type RunGroup = { run: number; items: AssistantApproval[] }

/** 按 run 分组：组内按 requested_at 升序；组间按最近请求时间倒序（最近的 run 在上） */
function groupByRun(list: AssistantApproval[]): RunGroup[] {
  const map = new Map<number, AssistantApproval[]>()
  for (const a of sortApprovalsAsc(list)) {
    const items = map.get(a.run) ?? []
    items.push(a)
    map.set(a.run, items)
  }
  return [...map.entries()]
    .map(([run, items]) => ({ run, items }))
    .sort((a, b) => {
      const at = Date.parse(a.items.at(-1)!.requested_at)
      const bt = Date.parse(b.items.at(-1)!.requested_at)
      return bt !== at ? bt - at : b.run - a.run
    })
}

function nonActionableNote(status: ApprovalStatus): string | null {
  // oxlint-disable-next-line typescript/switch-exhaustiveness-check -- PENDING 是可操作状态无提示，其余状态逐一给出文案
  switch (status) {
    case 'EXPIRED':
      return '已过期，不可操作'
    case 'CONSUMED':
      return '已执行，不可操作'
    case 'CANCELLED':
      return '已作废，不可操作'
    case 'REJECTED':
      return '已拒绝，不可操作'
    case 'APPROVED':
      return '已批准，待执行'
    default:
      return null
  }
}

/**
 * 工作区「审批」页签：本会话全部执行审批按 run 分组；PENDING 置顶，
 * 其余状态收进可展开的历史区（只读查看）。过期/已消费等禁用审批操作。
 */
export function ApprovalInbox({ approvals, currentUserId, onOpen }: ApprovalInboxProps) {
  const [now, setNow] = useState(() => Date.now())
  const hasPending = approvals.some((a) => a.status === 'PENDING')
  useEffect(() => {
    if (!hasPending) return
    // 每秒重算本地倒计时；首帧 now 由 useState 初始化，不在此同步 setState（避免级联渲染）
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [hasPending])

  // 本地时间已过 expires_at 的 PENDING 视作过期：移出待审批分组，归入历史（等待服务端惰性过期/刷新）
  const pendingGroups = useMemo(
    () => groupByRun(approvals.filter((a) => a.status === 'PENDING' && Date.parse(a.expires_at) > now)),
    [approvals, now],
  )
  const history = useMemo(
    () => approvals.filter((a) => a.status !== 'PENDING' || Date.parse(a.expires_at) <= now),
    [approvals, now],
  )
  const historyGroups = useMemo(() => groupByRun(history), [history])

  const renderItem = (a: AssistantApproval) => {
    const locallyExpired = a.status === 'PENDING' && Date.parse(a.expires_at) <= now
    const effectiveStatus: ApprovalStatus = locallyExpired ? 'EXPIRED' : a.status
    const meta = APPROVAL_STATUS_META[effectiveStatus]
    const isPayer = currentUserId != null && a.payer === currentUserId
    const actionable =
      a.status === 'PENDING' && !locallyExpired && canDecideApproval(a, currentUserId)
    const note = locallyExpired ? nonActionableNote('EXPIRED') : nonActionableNote(a.status)
    return (
      <article
        key={a.id}
        className={`sp-approval-item${actionable ? ' is-pending' : ''}`}
        data-approval-id={a.id}
        data-status={effectiveStatus}
      >
        <div className="sp-approval-item__top">
          <span className="sp-approval-item__tool">{toolLabel(a.tool_name, a.args_summary)}</span>
          <span className="sp-muted sp-approval-item__code">{a.tool_name}</span>
          <Tag color={meta.color}>{meta.label}</Tag>
        </div>
        <div className="sp-approval-item__meta">
          <span>
            {approvalRiskText(a.risk)} · {approvalEffectText(a.effect)}
          </span>
          <span className="sp-muted">审批 #{a.id} · 运行 #{a.run}</span>
        </div>
        <p className="sp-approval-item__args">{approvalArgsPreview(a.args_summary)}</p>
        <div className="sp-approval-item__meta">
          <code className="sp-approval-item__hash" title={a.args_hash}>
            {a.args_hash.slice(0, 12)}…
          </code>
          <span className="sp-muted">有效期至 {formatApprovalTime(a.expires_at)}</span>
        </div>
        {a.status === 'PENDING' && !locallyExpired && !isPayer && (
          <p className="sp-muted sp-approval-item__note">仅付款方可审批</p>
        )}
        {note && <p className="sp-muted sp-approval-item__note">{note}</p>}
        <div className="sp-approval-item__actions">
          {actionable ? (
            <Button size="small" type="primary" onClick={() => onOpen(a.id)}>
              审批
            </Button>
          ) : (
            <Button size="small" onClick={() => onOpen(a.id)}>
              查看
            </Button>
          )}
        </div>
      </article>
    )
  }

  if (approvals.length === 0) {
    return (
      <div className="sp-canvas__pane sp-approval-inbox">
        <Empty
          image={<CheckCircleOutlined className="sp-canvas__empty-icon" aria-hidden="true" />}
          description="本会话还没有执行审批记录。当助手要执行需要确认的操作时，会先在这里和弹层中请求你批准。"
        />
      </div>
    )
  }

  return (
    <div className="sp-canvas__pane sp-approval-inbox">
      {pendingGroups.length > 0 ? (
        <section className="sp-approval-inbox__section" aria-label="待审批">
          <h3 className="sp-canvas__subtitle">待审批</h3>
          {pendingGroups.map((g) => (
            <div key={g.run} className="sp-approval-group">
              <header className="sp-approval-group__head">
                <span className="sp-approval-group__run">运行 #{g.run}</span>
                <span className="sp-muted">{g.items.length} 项待审批</span>
              </header>
              <div className="sp-approval-group__items">{g.items.map(renderItem)}</div>
            </div>
          ))}
        </section>
      ) : (
        <p className="sp-muted sp-approval-inbox__none">当前没有待审批的操作。</p>
      )}

      {history.length > 0 && (
        <details className="sp-approval-inbox__history">
          <summary>
            历史审批 · {history.length}
            <span className="sp-muted">（点击展开只读查看）</span>
          </summary>
          <div className="sp-approval-inbox__history-body">
            {historyGroups.map((g) => (
              <div key={g.run} className="sp-approval-group">
                <header className="sp-approval-group__head">
                  <span className="sp-approval-group__run">运行 #{g.run}</span>
                  <span className="sp-muted">{g.items.length} 项</span>
                </header>
                <div className="sp-approval-group__items">
                  {g.items.map((a) => renderItem(a))}
                </div>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
