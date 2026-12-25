import { billingErrorOf, billingErrorMessage, getErrorMessage } from '@/api/client'

export interface BillingErrorContentProps {
  err: unknown
  /** 非计费错误时的兜底文案 */
  fallback: string
  /** 是否在文案后附「查看钱包」入口（默认附） */
  walletLink?: boolean
}

/**
 * 计费错误的内联提示内容：计费类错误给可操作文案 + 钱包入口；其他错误回落到
 * 统一的 getErrorMessage。可作为 antd message.error 的 content（ReactNode），
 * 因此不能用 router 的 <Link>（message 容器在 RouterProvider 之外，取不到 Router 上下文）。
 */
export function BillingErrorContent({ err, fallback, walletLink = true }: BillingErrorContentProps) {
  const info = billingErrorOf(err)
  if (!info) return <>{getErrorMessage(err, fallback)}</>
  return (
    <span>
      {billingErrorMessage(info)}
      {walletLink && (
        <a href="/settings?tab=wallet" style={{ marginLeft: 8, whiteSpace: 'nowrap' }}>
          查看钱包
        </a>
      )}
    </span>
  )
}