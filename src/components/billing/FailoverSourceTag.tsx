import { Tag, Tooltip } from 'antd'
import type { AIProvider, FailoverNodePricing, ProviderSource } from '@/types/models'

/**
 * 降级链计价口径：
 * - 平台内置供应商（visibility=platform）→ source=platform，按用量计价；
 * - 用户自建供应商（visibility=custom）→ source=credential，凭证计费（分/次）。
 *
 * 说明（2026-11-25 只读核对后端）：`annotate_chain_with_source` 只在网关路由内部使用，
 * 尚未由 AIProvider/AgentConfig 的消费端点返回；因此这里只能从 API 已有的
 * `visibility` 推导 source，`price_points` 一律按「未提供」展示——不得猜 0 或假装已确认扣费。
 * 后端把这两个字段接到消费端点后，用 `pricing` 覆盖推导结果即可（与凭证变更共用）。
 */
function sourceOfProvider(provider?: Pick<AIProvider, 'visibility'> | null): ProviderSource | undefined {
  if (provider?.visibility === 'platform') return 'platform'
  if (provider?.visibility === 'custom') return 'credential'
  return undefined
}

export interface FailoverSourceTagProps {
  provider?: AIProvider | null | undefined
  /** 后端已返回的节点计价信息（当前消费端点未提供） */
  pricing?: FailoverNodePricing
  /**
   * 当前用户是否已为该 custom 供应商配置启用中的凭证。
   * undefined = 未知/未加载（按旧口径展示）；false = 明确无凭证，节点不可用（后端也会跳过）。
   */
  hasCredential?: boolean | undefined
}

export function FailoverSourceTag({ provider, pricing, hasCredential }: FailoverSourceTagProps) {
  const source = pricing?.source ?? sourceOfProvider(provider)
  const price = pricing?.price_points
  if (source === 'credential' && hasCredential === false) {
    return (
      <Tooltip title="该自定义供应商还没有你的启用凭证；降级链会跳过此节点。请到「我的凭证」添加或启用。">
        <Tag color="warning" style={{ marginInlineEnd: 0 }}>
          未配置凭证 · 不可用
        </Tag>
      </Tooltip>
    )
  }
  if (source === 'platform') {
    return (
      <Tooltip title="平台内置渠道，按实际用量计价；节点单价由平台结算，不在供应商接口回显">
        <Tag color="blue" style={{ marginInlineEnd: 0 }}>
          平台按量计价
        </Tag>
      </Tooltip>
    )
  }
  if (source === 'credential') {
    const known = typeof price === 'number' && Number.isFinite(price)
    return (
      <Tooltip
        title={
          known
            ? `自带凭证渠道，按服务费率 ${price} 分/次计费`
            : '自带凭证渠道；后端尚未在供应商/降级链接口暴露 price_points，服务费率未提供'
        }
      >
        <Tag color="purple" style={{ marginInlineEnd: 0 }}>
          我的渠道 · {known ? `服务费 ${price} 分/次` : '服务费率未提供'}
        </Tag>
      </Tooltip>
    )
  }
  return (
    <Tooltip title="后端响应未提供 source / price_points；不按 0 处理，也不推断计费方式">
      <Tag style={{ marginInlineEnd: 0 }}>来源/单价未提供</Tag>
    </Tooltip>
  )
}

export default FailoverSourceTag