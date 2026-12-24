import { Button, Progress, Steps } from 'antd'
import type { PlanStep } from '@/types/assistant'
import type { PlanState } from '@/hooks/useAssistantSession'

const STEP_STATUS: Record<PlanStep['status'], 'wait' | 'process' | 'finish' | 'error'> = {
  PENDING: 'wait',
  IN_PROGRESS: 'process',
  COMPLETED: 'finish',
  FAILED: 'error',
}

const PLAN_STATUS_TEXT: Record<PlanState['status'], string> = {
  ACTIVE: '执行中',
  COMPLETED: '已完成',
  FAILED: '部分步骤失败',
  ABANDONED: '已放弃',
}

export interface PlanProgressIndicatorProps {
  plan: PlanState
  /** 活跃计划可放弃；服务端取消成功前不改变状态 */
  onCancel?: (() => void) | undefined
}

/** 计划进度（ENABLE_PLANNING）：goal + 总进度 + 分步状态；plan_finished/abandoned 转终态 */
export function PlanProgressIndicator({ plan, onCancel }: PlanProgressIndicatorProps) {
  const done = plan.status === 'COMPLETED'
  const failed = plan.status === 'FAILED'
  return (
    <section
      className="sp-plan"
      aria-label={`执行计划：${plan.goal}`}
      data-plan-status={plan.status.toLowerCase()}
    >
      <header className="sp-plan__head">
        <h3>执行计划</h3>
        <span className={`sp-plan__state${failed ? ' is-failed' : ''}`}>
          {PLAN_STATUS_TEXT[plan.status]}
        </span>
        {plan.status === 'ACTIVE' && onCancel && (
          <Button size="small" type="text" className="sp-plan__cancel" onClick={onCancel}>
            放弃计划
          </Button>
        )}
      </header>
      <p className="sp-plan__goal" title={plan.goal}>
        {plan.goal}
      </p>
      <Progress
        percent={Math.round(plan.progress)}
        size="small"
        status={failed ? 'exception' : done ? 'success' : 'active'}
        aria-label={`计划总进度 ${Math.round(plan.progress)}%`}
      />
      <Steps
        size="small"
        direction="vertical"
        items={plan.steps.map((s) => ({
          title: s.description,
          status: STEP_STATUS[s.status],
          description: s.note,
        }))}
      />
    </section>
  )
}
