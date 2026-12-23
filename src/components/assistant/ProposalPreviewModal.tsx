import { Alert, Descriptions, Modal, Skeleton, Table } from 'antd'
import { useEffect, useState } from 'react'
import { assistantApi } from '@/api/assistant'
import { getErrorMessage } from '@/api/client'
import { IMPACT_TYPE_LABEL, canRedo } from './labels'
import type { AssistantProposal, CostBreakdownItem, ProposalPreview, RawCostBreakdownItem } from '@/types/assistant'

export interface ProposalPreviewModalProps {
  proposal: AssistantProposal
  onClose: () => void
  /** 过期后基于最新版本重新生成（透传 ProposalCard 现有逻辑） */
  onRegenerate: (p: AssistantProposal) => void
}

/** 字段值 → 展示文本（null/undefined → —，对象/数组 JSON 化） */
const show = (v: unknown) => {
  if (v == null) return '—'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

/** 后端两种 breakdown 形状归一化：redo_* 用 asset_type/unit_cost；
 *  preview_episode 直接透传成本估算器的 provider_type/unit/count_unit（按秒时 count 即秒数）。 */
function normalizeBreakdown(items: RawCostBreakdownItem[]): CostBreakdownItem[] {
  return items.map((r) => {
    const seconds =
      r.seconds ?? (r.count_unit === 'seconds' || r.unit_per === 'second' ? String(r.count) : undefined)
    return {
      asset_type: r.asset_type ?? r.provider_type ?? 'UNKNOWN',
      count: Number(r.count),
      unit_cost: r.unit_cost ?? r.unit ?? '0',
      subtotal: r.subtotal,
      ...(seconds != null ? { seconds: String(seconds) } : {}),
    }
  })
}

/**
 * 提案预览（GET /assistant/proposals/{id}/preview/）：
 * before/after 字段级 diff + 重生成成本估算 + 过期原因。只读预览，不落库；
 * 加载失败不阻塞应用流程。
 */
export function ProposalPreviewModal({ proposal, onClose, onRegenerate }: ProposalPreviewModalProps) {
  const [preview, setPreview] = useState<ProposalPreview | null>(null)
  const [error, setError] = useState<string>()
  // 重试计数：proposal.id 不变时也要能重新触发加载 effect
  const [attempt, setAttempt] = useState(0)
  const retry = () => {
    setError(undefined)
    setAttempt((n) => n + 1)
  }

  useEffect(() => {
    let alive = true
    // oxlint-disable-next-line react/set-state-in-effect -- 发起预览请求前重置上一次预览与错误（外部数据同步）
    setPreview(null)
    setError(undefined)
    assistantApi
      .getProposalPreview(proposal.id)
      .then((p) => {
        if (alive) setPreview(p)
      })
      .catch((e) => {
        if (alive) setError(getErrorMessage(e, '预览加载失败'))
      })
    return () => {
      alive = false
    }
  }, [proposal.id, attempt])

  return (
    <Modal
      open
      onCancel={onClose}
      footer={null}
      width={720}
      title={`提案预览：${proposal.target_label}`}
    >
      {preview ? (
        <>
          {preview.stale_reason && (
            <Alert
              type="warning"
              showIcon
              title="提案已过期"
              description={
                <>
                  <p style={{ margin: '0 0 8px' }}>{preview.stale_reason}，应用将不能写入（后端会拒绝）。</p>
                  {proposal.status === 'PENDING' && (
                    <a
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        onClose()
                        onRegenerate(proposal)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          onClose()
                          onRegenerate(proposal)
                        }
                      }}
                    >
                      基于最新版本重新生成提案
                    </a>
                  )}
                </>
              }
              style={{ marginBottom: 16 }}
            />
          )}

          <Descriptions
            column={1}
            size="small"
            bordered
            items={[
              { key: 'summary', label: '提案说明', children: preview.summary || '—' },
              { key: 'status', label: '状态', children: preview.status },
              { key: 'impact', label: '受影响资产', children: `${preview.impacted_count} 个` },
            ]}
            style={{ marginBottom: 16 }}
          />

          {preview.diff.length > 0 && (
            <section aria-label="字段级修改对比" style={{ marginBottom: 16 }}>
              <h4 style={{ margin: '0 0 8px' }}>修改对比（{preview.diff.length} 处）</h4>
              <ul className="sp-proposal__fields sp-proposal__fields--diff" style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>
                {preview.diff.map((d) => (
                  <li key={d.field} style={{ marginBottom: 8 }}>
                    <div style={{ fontSize: 12, color: 'var(--sp-muted, #999)' }}>
                      {d.field} · {d.change === 'added' ? '新增' : d.change === 'removed' ? '移除' : '修改'}
                    </div>
                    {d.change === 'added' ? (
                      <div className="sp-mono" style={{ whiteSpace: 'pre-wrap' }}>+ {show(d.new)}</div>
                    ) : d.change === 'removed' ? (
                      <div className="sp-mono" style={{ whiteSpace: 'pre-wrap' }}>- {show(d.old)}</div>
                    ) : (
                      <div className="sp-mono" style={{ whiteSpace: 'pre-wrap' }}>
                        <span style={{ textDecoration: 'line-through', opacity: 0.7 }}>{show(d.old)}</span>
                        {' → '}
                        <span>{show(d.new)}</span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <span className="sp-visually-hidden">共 {preview.diff.length} 处修改</span>
            </section>
          )}

          {/* 成本估算只对会产生费用的动作有意义：GENERATION 派发，或可「应用并重做」的 kind。
              OUTLINE / SHOT_DELETE 后端虽按受影响资产返回金额，但没有重做入口，应用不会触发重生成。 */}
          {preview.cost_estimate.estimated_cost !== '0' &&
            (proposal.kind === 'GENERATION' || canRedo(proposal.kind)) && (
            <section aria-label="重生成成本估算" style={{ marginBottom: 16 }}>
              <h4 style={{ margin: '0 0 8px' }}>
                重生成成本估算
                {preview.cost_estimate.requires_confirm && (
                  <span style={{ color: 'var(--sp-color-warning)', marginLeft: 8 }}>
                    {proposal.kind === 'GENERATION'
                      ? '费用较高，派发生成前请确认'
                      : '费用较高，应用「并重做」前请确认'}
                  </span>
                )}
              </h4>
              <Table<CostBreakdownItem>
                rowKey={(r) => r.asset_type}
                dataSource={normalizeBreakdown(preview.cost_estimate.breakdown)}
                pagination={false}
                size="small"
                columns={[
                  { title: '资产类型', dataIndex: 'asset_type', render: (t: string) => IMPACT_TYPE_LABEL[t] ?? t },
                  { title: '数量', dataIndex: 'count', className: 'sp-num' },
                  {
                    title: '时长',
                    dataIndex: 'seconds',
                    className: 'sp-num',
                    render: (v?: string) => (v != null ? `${v}s` : '—'),
                  },
                  {
                    title: '单价',
                    dataIndex: 'unit_cost',
                    className: 'sp-num',
                    render: (v: string, r) => `¥${v}${r.seconds != null ? ' / 秒' : ' / 个'}`,
                  },
                  { title: '小计', dataIndex: 'subtotal', className: 'sp-num', render: (v: string) => `¥${v}` },
                ]}
                summary={() => (
                  <Table.Summary.Row>
                    <Table.Summary.Cell index={0} colSpan={4} align="right">
                      合计
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={1} className="sp-num">
                      ¥{preview.cost_estimate.estimated_cost}
                    </Table.Summary.Cell>
                  </Table.Summary.Row>
                )}
              />
            </section>
          )}
        </>
      ) : error ? (
        <Alert
          type="error"
          showIcon
          title={error}
          description="预览不影响提案本身，可直接在工作区审阅或稍后重试。"
          action={
            <a
              role="button"
              tabIndex={0}
              onClick={retry}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  retry()
                }
              }}
            >
              重试
            </a>
          }
        />
      ) : (
        <Skeleton active paragraph={{ rows: 8 }} />
      )}
    </Modal>
  )
}
