import { CheckOutlined, ClockCircleOutlined, CloseOutlined, LoadingOutlined, RightOutlined } from '@ant-design/icons'
import { useId, useState } from 'react'
import type { ToolResultBlock, ToolUseBlock } from '@/types/assistant'
import { toolLabel } from './labels'

export interface ToolStep {
  use: ToolUseBlock
  result?: ToolResultBlock | undefined
}

type StepState = 'running' | 'done' | 'error' | 'rejected' | 'awaiting'

const STATE_META: Record<StepState, { icon: React.ReactNode; text: string }> = {
  running: { icon: <LoadingOutlined />, text: '进行中' },
  done: { icon: <CheckOutlined />, text: '完成' },
  error: { icon: <CloseOutlined />, text: '失败' },
  rejected: { icon: <CloseOutlined />, text: '已拒绝' },
  awaiting: { icon: <ClockCircleOutlined />, text: '待审批' },
}

const resultText = (r?: ToolResultBlock) =>
  !r ? '' : typeof r.content === 'string' ? r.content : r.content.map((b) => b.text).join('')

/** 用户拒绝执行审批不是工具失败：后端以 is_error 的 approval_rejected 结果回传模型 */
function isApprovalRejected(r?: ToolResultBlock): boolean {
  if (!r?.is_error) return false
  const text = resultText(r)
  try {
    return JSON.parse(text)?.error === 'approval_rejected'
  } catch {
    return text.includes('approval_rejected')
  }
}

function stepState(step: ToolStep, running: boolean, pendingToolUseId?: string | null): StepState {
  if (!step.result) {
    // 等待执行审批：该工具调用尚未执行，不是失败（running=false 时不显示为 error）
    if (pendingToolUseId && step.use.id === pendingToolUseId) return 'awaiting'
    return running ? 'running' : 'error'
  }
  if (isApprovalRejected(step.result)) return 'rejected'
  return step.result.is_error ? 'error' : 'done'
}

/** 时间线上的一步：圆点（图标+文字双重表达状态）+ 动词短语；点击展开参数与结果 */
function PlanStep({ step, running, pendingToolUseId }: { step: ToolStep; running: boolean; pendingToolUseId?: string | null | undefined }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const state = stepState(step, running, pendingToolUseId)
  const meta = STATE_META[state]
  return (
    <li className={`sp-plan__step sp-plan__step--${state}`}>
      <span className="sp-plan__dot" aria-hidden="true">
        {meta.icon}
      </span>
      <div className="sp-plan__body">
        <button type="button" className="sp-plan__head" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((v) => !v)}>
          <span className="sp-plan__name">{toolLabel(step.use.name, step.use.input)}</span>
          <span className="sp-plan__state">{meta.text}</span>
          <RightOutlined className="sp-plan__caret" rotate={open ? 90 : 0} aria-hidden="true" />
        </button>
        {open && (
          <pre id={panelId} className="sp-plan__detail sp-mono">
            {JSON.stringify(step.use.input, null, 2)}
            {step.result ? `\n\n→ ${resultText(step.result).slice(0, 2000)}` : ''}
          </pre>
        )}
      </div>
    </li>
  )
}

/**
 * 执行计划：同一轮的工具调用按时间线展示（借鉴 Devin / Cursor Agent 的步骤视图）。
 * 运行中默认展开，便于看到进度；结束后折叠为一行摘要，不占对话篇幅。
 * 后端没有预先下发的 plan 事件，所以这里只展示已发生的步骤。
 */
export function ToolCallGroup({
  steps,
  running,
  pendingApprovalToolUseId,
}: {
  steps: ToolStep[]
  running: boolean
  /** 当前等待执行审批的 tool_use_id：对应步骤显示「待审批」而不是「失败」 */
  pendingApprovalToolUseId?: string | null | undefined
}) {
  const live = running && steps.some((s) => !s.result)
  const [userOpen, setUserOpen] = useState<boolean | null>(null)
  const open = userOpen ?? live
  const panelId = useId()
  const states = steps.map((s) => stepState(s, running, pendingApprovalToolUseId))
  const failed = states.filter((s) => s === 'error').length
  const done = states.filter((s) => s === 'done').length
  const awaiting = states.filter((s) => s === 'awaiting').length

  return (
    <section className="sp-plan" aria-label="执行计划">
      <button type="button" className="sp-plan__summary" aria-expanded={open} aria-controls={panelId} onClick={() => setUserOpen(!open)}>
        <RightOutlined className="sp-plan__caret" rotate={open ? 90 : 0} aria-hidden="true" />
        <span className="sp-plan__title">执行计划</span>
        <span className="sp-plan__count sp-num">
          {live ? `进行中 · ${done}/${steps.length}` : awaiting ? `等待审批 · ${awaiting}/${steps.length}` : `${steps.length} 个步骤`}
          {failed ? ` · ${failed} 个失败` : ''}
        </span>
      </button>
      {open && (
        <ol id={panelId} className="sp-plan__list">
          {steps.map((s) => (
            <PlanStep key={s.use.id} step={s} running={running} pendingToolUseId={pendingApprovalToolUseId} />
          ))}
        </ol>
      )}
    </section>
  )
}
