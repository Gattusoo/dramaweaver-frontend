import { DiffOutlined } from '@ant-design/icons'
import { Alert, Button, Descriptions, Empty, Modal, Skeleton, Space, Table, Tag, Typography, type TableColumnsType } from 'antd'
import dayjs from 'dayjs'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { isAxiosError } from 'axios'
import { getErrorMessage } from '@/api/client'
import { assetApi } from '@/api/plays'
import type {
  AssetCompareFieldDiff,
  AssetCompareResult,
  AssetVersionSummary,
  AssetVersionsList,
} from '@/types/assetOptimization'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { timeAgo } from '@/utils/labels'
import { safeMediaUrl } from '@/utils/media'
import { formatText } from '@/utils/text'
import { ImageViewer } from './ImageViewer'

const FIELD_LABEL: Record<string, string> = {
  artifact_url: '产物地址',
  prompt: '生成 Prompt',
  ai_model: '模型',
  parameters: '生成参数',
  metadata: '元数据',
  cost: '费用',
}

const showValue = (v: unknown): string => {
  if (v == null || v === '') return '—'
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  try {
    return JSON.stringify(v, null, 2)
  } catch {
    return formatText(v, '—')
  }
}

const money = (v: unknown): string => {
  const n = Number(v)
  return Number.isFinite(n) ? `¥${n.toFixed(6)}` : formatText(v, '—')
}

export interface AssetCompareModalProps {
  open: boolean
  /** 当前资产 id（版本内的「当前」行） */
  assetId?: number | undefined
  onClose: () => void
}

/**
 * 资产版本对比：先列同位置全部版本（含 SUPERSEDED），选定后按字段渲染差异。
 * 只读：viewer 可用；跨位置/跨剧由后端 400 拒绝。
 */
export function AssetCompareModal({ open, assetId, onClose }: AssetCompareModalProps) {
  const [versions, setVersions] = useState<AssetVersionsList>()
  const [listLoading, setListLoading] = useState(false)
  const [against, setAgainst] = useState<number>()
  const [diff, setDiff] = useState<AssetCompareResult>()
  const [diffLoading, setDiffLoading] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!open || !assetId) return
    let cancelled = false
    // oxlint-disable-next-line react/set-state-in-effect -- 发起资产对比请求前重置版本/差异/错误（外部数据同步）
    setVersions(undefined)
    setAgainst(undefined)
    setDiff(undefined)
    setError(undefined)
    setListLoading(true)
    assetApi
      .compare(assetId)
      .then((data) => {
        if (cancelled) return
        if ('versions' in data) setVersions(data)
        else setError('版本清单响应异常')
      })
      .catch((e) => {
        if (!cancelled) setError(getErrorMessage(e, '加载版本清单失败'))
      })
      .finally(() => {
        if (!cancelled) setListLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, assetId])

  const selectAgainst = useCallback(async (otherId: number) => {
    if (!assetId || otherId === assetId) return
    setAgainst(otherId)
    setDiff(undefined)
    setError(undefined)
    setDiffLoading(true)
    try {
      const data = await assetApi.compare(assetId, otherId)
      if ('field_diffs' in data) setDiff(data)
      else setError('版本对比响应异常')
    } catch (e) {
      // 400：跨位置/跨剧；404：目标已删除。文案由后端给出，前端不臆测。
      setError(
        isAxiosError(e) && e.response?.status === 400
          ? `该版本不可对比：${getErrorMessage(e, '对比目标与当前资产不在同一目标位置')}`
          : getErrorMessage(e, '版本对比失败'),
      )
    } finally {
      setDiffLoading(false)
    }
  }, [assetId])

  const columns: TableColumnsType<AssetVersionSummary> = useMemo(
    () => [
      {
        title: '版本',
        dataIndex: 'version',
        width: 110,
        render: (v: number, row) => (
          <Space size={4} wrap>
            <strong className="sp-num">v{v}</strong>
            {row.id === assetId && <Tag color="cyan">当前</Tag>}
          </Space>
        ),
      },
      {
        title: '状态',
        dataIndex: 'status',
        width: 100,
        render: (v: AssetVersionSummary['status']) => <StatusBadge status={v} size="small" />,
      },
      {
        title: '缩略图',
        key: 'thumb',
        width: 76,
        render: (_, row) => (
          <div style={{ width: 36 }}>
            <ImageViewer src={safeMediaUrl(row.artifact_url)} alt={`版本 v${row.version}`} />
          </div>
        ),
      },
      { title: '费用', dataIndex: 'cost', width: 110, align: 'right', render: (v: string) => <span className="sp-num">{money(v)}</span> },
      {
        title: '创建',
        dataIndex: 'created_at',
        width: 104,
        render: (v: string) => <span title={dayjs(v).format('YYYY-MM-DD HH:mm:ss')}>{timeAgo(v)}</span>,
      },
      {
        title: 'Prompt',
        dataIndex: 'prompt',
        ellipsis: true,
        render: (v: string) => (v ? <Typography.Text ellipsis={{ tooltip: v }}>{v}</Typography.Text> : <span className="sp-muted">—</span>),
      },
      {
        title: '操作',
        key: 'op',
        width: 112,
        render: (_, row) =>
          row.id === assetId ? (
            <span className="sp-muted" style={{ fontSize: 12 }}>基准版本</span>
          ) : (
            <Button
              type="link"
              size="small"
              icon={<DiffOutlined />}
              loading={diffLoading && against === row.id}
              onClick={() => void selectAgainst(row.id)}
            >
              对比此版本
            </Button>
          ),
      },
    ],
    [assetId, against, diffLoading, selectAgainst],
  )

  const diffColumns: TableColumnsType<AssetCompareFieldDiff & { key: string }> = [
    { title: '字段', dataIndex: 'field', width: 130, render: (v: string) => FIELD_LABEL[v] ?? v },
    {
      title: '旧值',
      dataIndex: 'old',
      render: (v: unknown) => <pre className="sp-mono" style={{ margin: 0, whiteSpace: 'pre-wrap', maxHeight: 160, overflow: 'auto', fontSize: 12 }}>{showValue(v)}</pre>,
    },
    {
      title: '新值',
      dataIndex: 'new',
      render: (v: unknown) => <pre className="sp-mono" style={{ margin: 0, whiteSpace: 'pre-wrap', maxHeight: 160, overflow: 'auto', fontSize: 12 }}>{showValue(v)}</pre>,
    },
  ]

  const delta = diff ? Number(diff.cost_delta) : 0
  const currentVersion = versions?.versions.find((v) => v.id === assetId)

  return (
    <Modal
      open={open}
      title={currentVersion ? `版本对比：${versions?.asset_type ?? ''} v${currentVersion.version}` : '版本对比'}
      onCancel={onClose}
      footer={<Button onClick={onClose}>关闭</Button>}
      destroyOnHidden
      width={900}
    >
      {listLoading ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : error && !versions ? (
        <Alert type="error" showIcon title={error} />
      ) : versions ? (
        <>
          <p className="sp-muted" style={{ marginTop: 0 }}>
            同一目标位置的 {versions.versions.length} 个版本；选择一个历史版本查看字段级差异。状态单独展示，不参与内容 diff。
          </p>
          <Table<AssetVersionSummary>
            rowKey="id"
            size="small"
            columns={columns}
            dataSource={versions.versions}
            pagination={false}
            scroll={{ x: 760 }}
            locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无历史版本" /> }}
          />

          {error && <Alert type="error" showIcon title={error} style={{ marginTop: 12 }} />}

          {diffLoading ? (
            <Skeleton active paragraph={{ rows: 5 }} style={{ marginTop: 16 }} />
          ) : diff ? (
            <div style={{ marginTop: 16 }}>
              <Space wrap style={{ marginBottom: 12 }}>
                <Tag color="blue">v{diff.version_a} → v{diff.version_b}</Tag>
                {diff.cost_delta && Number.isFinite(delta) && delta !== 0 && (
                  <Tag color={delta > 0 ? 'red' : 'green'}>
                    费用差额 {delta > 0 ? '+' : '−'}{money(Math.abs(delta))}
                  </Tag>
                )}
              </Space>
              <Descriptions
                size="small"
                column={{ xs: 1, sm: 2 }}
                style={{ marginBottom: 12 }}
                items={[
                  { key: 'sa', label: `v${diff.version_a} 状态`, children: <StatusBadge status={diff.status_a} size="small" /> },
                  { key: 'sb', label: `v${diff.version_b} 状态`, children: <StatusBadge status={diff.status_b} size="small" /> },
                  { key: 'ca', label: `v${diff.version_a} 费用`, children: <span className="sp-num">{money(diff.cost_a)}</span> },
                  { key: 'cb', label: `v${diff.version_b} 费用`, children: <span className="sp-num">{money(diff.cost_b)}</span> },
                ]}
              />
              {diff.identical ? (
                <Alert type="success" showIcon title="两个版本内容一致" description="产物地址、Prompt、模型、参数、元数据与费用均无差异。" />
              ) : (
                <Table<AssetCompareFieldDiff & { key: string }>
                  rowKey="key"
                  size="small"
                  columns={diffColumns}
                  dataSource={diff.field_diffs.map((d) => ({ ...d, key: d.field }))}
                  pagination={false}
                  locale={{ emptyText: '没有字段差异' }}
                />
              )}
            </div>
          ) : (
            !error && <p className="sp-muted" style={{ marginBottom: 0 }}>选择上表中的一个非当前版本开始对比。</p>
          )}
        </>
      ) : null}
    </Modal>
  )
}

export default AssetCompareModal
