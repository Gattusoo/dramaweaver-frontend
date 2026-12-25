import { Tag, Tooltip } from 'antd'
import { billingFailureHint } from '@/api/client'

export interface BillingFailureTagProps {
  /** TaskRecord.error_message（真实后端派发闸拒绝时写在这里，而不是 HTTP 402） */
  text?: string | null
  /** 是否附「查看钱包」入口（任务表内默认附） */
  walletLink?: boolean
}

/**
 * 异步生成/重做/发布被计费闸拒绝时，后端仍返回 202，但留下 FAILED 任务且
 * error_message 以「钱包余额不足 / 每日渲染时长超限 / 并发槽位已满」开头。
 * 同步 start 预检现在会直接返回 402/4001 或 402/4029（不落任务），本组件只处理
 * 异步失败任务，把这类失败与普通生成失败区分开，并给出钱包入口。
 */
export function BillingFailureTag({ text, walletLink = true }: BillingFailureTagProps) {
  const hint = billingFailureHint(text)
  if (!hint) return null
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <Tooltip title="任务在派发阶段被计费校验拒绝，未进入生成队列；请处理余额/额度后重新提交">
        <Tag color="error" style={{ marginInlineEnd: 0 }}>
          {hint.label}
        </Tag>
      </Tooltip>
      {walletLink && (
        <a href="/settings?tab=wallet" onClick={(e) => e.stopPropagation()}>
          查看钱包
        </a>
      )}
    </span>
  )
}

export default BillingFailureTag