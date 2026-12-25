import { DatePicker, Table, Tabs, Tag, type TableColumnsType } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useEffect, useMemo, useState } from 'react'
import './cost.css'
import { aiProviderApi, analyticsApi, type DateRange } from '@/api/resources'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import { providerTypeColor } from '@/theme/tokens'
import type { CostByModelRow, CostByProviderRow } from '@/types/api'
import type { ProviderType } from '@/types/models'
import { formatMoney, PROVIDER_TYPE_LABEL, PROVIDER_TYPES } from '@/utils/labels'
import { DashboardTabs } from '../DashboardTabs'
import { KpiStrip, Panel, RankBars, ShareBar } from '../widgets'
import { CostOptimizationTab } from './CostOptimizationTab'

type ProviderRow = CostByProviderRow & { type?: ProviderType | undefined }

const money = {
  call_count: { title: '调用次数', align: 'right' as const, render: (v: number) => <span className="sp-num">{v.toLocaleString('zh-CN')}</span> },
  total_cost: { title: '总费用', align: 'right' as const, render: (v: number) => <strong className="sp-num">{formatMoney(v)}</strong> },
  avg_cost: { title: '平均费用 / 次', align: 'right' as const, render: (v: number) => <span className="sp-num">¥{v.toFixed(4)}</span> },
}

const providerColumns: TableColumnsType<ProviderRow> = [
  { title: '供应商', dataIndex: 'provider', render: (v: string) => <strong>{v}</strong> },
  {
    title: '类型',
    dataIndex: 'type',
    width: 90,
    filters: PROVIDER_TYPES.map((t) => ({ text: t, value: t })),
    onFilter: (v, r) => r.type === v,
    render: (t?: ProviderType) =>
      t ? (
        <Tag variant="outlined" style={{ color: providerTypeColor[t], borderColor: providerTypeColor[t] }}>
          {t}
        </Tag>
      ) : (
        <span className="sp-muted">—</span>
      ),
  },
  { ...money.call_count, dataIndex: 'call_count', sorter: (a, b) => a.call_count - b.call_count },
  { ...money.total_cost, dataIndex: 'total_cost', defaultSortOrder: 'descend', sorter: (a, b) => a.total_cost - b.total_cost },
  { ...money.avg_cost, dataIndex: 'avg_cost', sorter: (a, b) => a.avg_cost - b.avg_cost },
]

/** 模型表：总费用列内嵌占比条，扫一眼就能看出谁最贵 */
const modelColumns = (max: number): TableColumnsType<CostByModelRow> => [
  { title: '模型', dataIndex: 'model', render: (v: string) => <strong className="sp-mono">{v || '—'}</strong> },
  { ...money.call_count, dataIndex: 'call_count', width: 110, sorter: (a, b) => a.call_count - b.call_count },
  {
    title: '总费用',
    dataIndex: 'total_cost',
    width: 220,
    defaultSortOrder: 'descend',
    sorter: (a, b) => a.total_cost - b.total_cost,
    render: (v: number) => (
      <div className="ct-cell-bar">
        <span aria-hidden="true"><i style={{ width: `${max ? (v / max) * 100 : 0}%` }} /></span>
        <strong className="sp-num">{formatMoney(v)}</strong>
      </div>
    ),
  },
  { ...money.avg_cost, dataIndex: 'avg_cost', width: 130, sorter: (a, b) => a.avg_cost - b.avg_cost },
]

const sum = (rows?: { total_cost: number }[]) => (rows ?? []).reduce((s, r) => s + r.total_cost, 0)

/**
 * 本地日期 → 后端日期参数。后端 TIME_ZONE=UTC，且只接受 start_date/end_date
 * （按 created_at__date 即 UTC 日期过滤），无法精确表达本地一天的起止时刻。
 * 取本地当天正午对应的 UTC 日期：时区偏移不超过 ±12h 时，这是与本地这一天重叠最多的 UTC 日期
 * （东八区下即同一日期，边界误差为本地 0:00–8:00 的记录归入前一天）。后端支持 datetime 过滤后应改为传 ISO 时间。
 */
const toBackendDate = (d: Dayjs) => new Date(d.year(), d.month(), d.date(), 12).toISOString().slice(0, 10)
const currentMonthStart = () => toBackendDate(dayjs().startOf('month'))

/** 当前月份 1 日；页面跨月常开时定时 / 切回页面时检查并滚动到新月份 */
function useMonthStart() {
  const [monthStart, setMonthStart] = useState(currentMonthStart)
  useEffect(() => {
    const check = () => {
      const next = currentMonthStart()
      if (next !== monthStart) setMonthStart(next)
    }
    const timer = window.setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [monthStart])
  return monthStart
}

/**
 * 后端无费用总览接口：总费用 = 按供应商汇总求和；本月费用 = start_date 取本月 1 日再查一次；
 * 按类型分组通过供应商名称关联 provider_type（名称重复时可能不准）。
 */
export default function CostDashboardPage({ embedded = false }: { embedded?: boolean }) {
  const [range, setRange] = useState<[Dayjs, Dayjs] | null>(null)
  const [activeTab, setActiveTab] = useState<'overview' | 'optimization'>('overview')
  const params: DateRange | undefined = range ? { start_date: toBackendDate(range[0]), end_date: toBackendDate(range[1]) } : undefined
  const key = params ? `${params.start_date}~${params.end_date}` : 'all'

  const byProvider = useRequest(() => analyticsApi.costByProvider(params), [key])
  const byModel = useRequest(() => analyticsApi.costByModel(params), [key])
  const monthStart = useMonthStart()
  const month = useRequest(() => analyticsApi.costByProvider({ start_date: monthStart }), [monthStart])
  const { data: providers = [] } = useRequest(() => aiProviderApi.list().catch(() => []))

  const rows: ProviderRow[] = useMemo(
    () => (byProvider.data ?? []).map((r) => ({ ...r, type: providers.find((p) => p.name === r.provider)?.provider_type })),
    [byProvider.data, providers],
  )
  const byType = useMemo(() => {
    const out: Record<ProviderType, number> = { LLM: 0, TTS: 0, IMAGE: 0, VIDEO: 0 }
    rows.forEach((r) => r.type && (out[r.type] += r.total_cost))
    return out
  }, [rows])
  const total = sum(rows)
  const typeTotal = PROVIDER_TYPES.reduce((s, t) => s + byType[t], 0)
  const loadingSummary = byProvider.loading && !byProvider.data
  const calls = rows.reduce((n, r) => n + r.call_count, 0)
  const maxModel = Math.max(0, ...(byModel.data ?? []).map((r) => r.total_cost))

  const overview = (
    <>
      <KpiStrip
        loading={loadingSummary}
        items={[
          { label: range ? '区间总费用' : '累计总费用', value: formatMoney(total), hero: true, note: range ? `${range[0].format('M月D日')} – ${range[1].format('M月D日')}` : '全部时间' },
          { label: '本月费用', value: month.loading && !month.data ? '…' : formatMoney(sum(month.data)), note: `${dayjs().format('M')} 月 1 日至今` },
          { label: '调用次数', value: calls.toLocaleString('zh-CN'), unit: '次' },
          { label: '平均每次', value: calls ? `¥${(total / calls).toFixed(4)}` : '—' },
        ]}
      />

      <div className="dw-grid dw-grid--wide">
        <Panel title="费用构成（按供应商类型）" extra={formatMoney(typeTotal)}>
          <ShareBar format={formatMoney} parts={PROVIDER_TYPES.map((t) => ({ key: t, label: `${t} · ${PROVIDER_TYPE_LABEL[t]}`, value: byType[t], color: providerTypeColor[t] }))} />
          {total > typeTotal + 0.005 && <p className="dw-foot">另有 {formatMoney(total - typeTotal)} 无法匹配到供应商类型（供应商已删除或无权读取供应商列表）</p>}
        </Panel>
        <Panel title="供应商费用排行" extra={`共 ${rows.length} 个`}>
          <RankBars
            items={[...rows].sort((a, b) => b.total_cost - a.total_cost).slice(0, 6).map((r) => ({
              key: r.provider,
              label: r.provider,
              value: r.total_cost,
              display: formatMoney(r.total_cost),
              color: r.type ? providerTypeColor[r.type] : undefined,
              sub: <span className="sp-num">{r.call_count.toLocaleString('zh-CN')} 次 · ¥{r.avg_cost.toFixed(4)}/次</span>,
            }))}
          />
        </Panel>
      </div>

      <div className="dw-grid dw-grid--2">
        <Panel title="按供应商明细" flush>
          <Table rowKey="provider" columns={providerColumns} dataSource={rows} loading={byProvider.loading} pagination={false} size="middle" scroll={{ x: 560 }} />
        </Panel>
        <Panel title="按模型明细" flush>
          <Table rowKey="model" columns={modelColumns(maxModel)} dataSource={byModel.data} loading={byModel.loading} pagination={false} size="middle" scroll={{ x: 560 }} />
        </Panel>
      </div>
    </>
  )

  const rangePicker = activeTab === 'overview' ? (
    <DatePicker.RangePicker
      aria-label="时间范围"
      value={range}
      onChange={(v) => setRange(v && v[0] && v[1] ? [v[0], v[1]] : null)}
      allowClear
    />
  ) : undefined

  return (
    <>
      {embedded ? (
        <div className="dw-embedded-bar">
          <span className="dw-embedded-bar__meta">按供应商类型、供应商与模型维度汇总 AI 调用费用</span>
          {rangePicker}
        </div>
      ) : (
        <PageHeader
          title="费用分析"
          subtitle="按供应商类型、供应商与模型维度汇总 AI 调用费用，并提供月度成本优化报告"
          extra={rangePicker}
        >
          <DashboardTabs />
        </PageHeader>
      )}

      <Tabs
        activeKey={activeTab}
        onChange={(key) => setActiveTab(key as 'overview' | 'optimization')}
        items={[
          { key: 'overview', label: '费用总览', children: overview },
          { key: 'optimization', label: '成本优化', children: <CostOptimizationTab /> },
        ]}
      />
    </>
  )
}
