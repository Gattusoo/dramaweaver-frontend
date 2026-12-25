import { ReloadOutlined, SwapRightOutlined } from '@ant-design/icons'
import { Alert, Button, Segmented, Skeleton, Tag, Timeline } from 'antd'
import dayjs from 'dayjs'
import { useMemo, useState } from 'react'
import { aiProviderApi, gatewayApi } from '@/api/resources'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { useRequest } from '@/hooks/useRequest'
import { colors, providerTypeColor } from '@/theme/tokens'
import type { ProviderStatus } from '@/types/api'
import { FAILOVER_REASON_LABEL, formatMoney } from '@/utils/labels'
import { DashboardTabs, MeterBar } from '../DashboardTabs'
import { KpiStrip, Panel } from '../widgets'
import './provider.css'

function rateColor(rate: number) {
  if (rate >= 95) return colors.success
  if (rate >= 85) return colors.warning
  return colors.error
}

function formatLatency(ms: number) {
  if (!ms) return '—'
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`
}

const SEVERITY: Record<ProviderStatus['state'], number> = { OPEN: 0, HALF_OPEN: 1, CLOSED: 2 }
type SortKey = 'state' | 'calls' | 'cost'
const SORTERS: Record<SortKey, (a: ProviderStatus, b: ProviderStatus) => number> = {
  state: (a, b) => SEVERITY[a.state] - SEVERITY[b.state] || a.stats.success_rate - b.stats.success_rate,
  calls: (a, b) => b.stats.total_calls - a.stats.total_calls,
  cost: (a, b) => b.stats.total_cost - a.stats.total_cost,
}

/** 单个供应商健康卡：成功率是主指标，下面是调用/延迟/费用与限流计量 */
function ProviderTile({ p }: { p: ProviderStatus }) {
  const { total_calls, success_rate, avg_latency_ms, total_cost } = p.stats
  const pct = +(success_rate * 100).toFixed(1)
  const { current_rpm, max_rpm, current_concurrent, max_concurrent } = p.rate_limit
  return (
    <li className={`pv-tile is-${p.state.toLowerCase()}`}>
      <div className="pv-tile__head">
        <strong title={p.name}>{p.name}</strong>
        <Tag variant="outlined" style={{ color: providerTypeColor[p.type], borderColor: providerTypeColor[p.type], marginInlineEnd: 0 }}>
          {p.type}
        </Tag>
        <StatusBadge status={p.state} />
      </div>
      {p.state === 'OPEN' && <p className="pv-tile__alert">熔断中，等待恢复探测</p>}
      <div className="pv-tile__rate">
        {total_calls ? (
          <>
            <span className="sp-num" style={{ color: rateColor(pct) }}>
              {pct}
              <small>%</small>
            </span>
            <span className="pv-tile__rate-label">24h 成功率</span>
            <span className="pv-tile__rate-bar" role="img" aria-label={`成功率 ${pct}%`}>
              <i style={{ width: `${pct}%`, background: rateColor(pct) }} />
            </span>
          </>
        ) : (
          <span className="pv-tile__idle">24h 内无调用</span>
        )}
      </div>
      <dl className="pv-tile__stats">
        <div><dt>调用</dt><dd className="sp-num">{total_calls.toLocaleString('zh-CN')}</dd></div>
        <div><dt>平均延迟</dt><dd className="sp-num">{formatLatency(avg_latency_ms)}</dd></div>
        <div><dt>费用</dt><dd className="sp-num">{formatMoney(total_cost)}</dd></div>
      </dl>
      <div className="pv-tile__meters">
        <span>RPM</span>
        {max_rpm ? <MeterBar value={current_rpm} max={max_rpm} label={`${p.name} 每分钟请求 ${current_rpm}/${max_rpm}`} /> : <span className="sp-num pv-tile__nolimit">{current_rpm} / 不限</span>}
        <span>并发</span>
        {max_concurrent ? (
          <MeterBar value={current_concurrent} max={max_concurrent} label={`${p.name} 并发 ${current_concurrent}/${max_concurrent}`} />
        ) : (
          <span className="sp-num pv-tile__nolimit">{current_concurrent} / 不限</span>
        )}
      </div>
    </li>
  )
}

export default function ProviderDashboardPage({ embedded = false }: { embedded?: boolean }) {
  const [updatedAt, setUpdatedAt] = useState<Date>()
  const [sort, setSort] = useState<SortKey>('state')
  const { data, loading, error, refresh } = useRequest(
    () => gatewayApi.status().then((res) => (setUpdatedAt(new Date()), res)),
    [],
    { pollInterval: 10_000 },
  )
  // 降级事件只带 provider id；状态接口只含启用中的供应商，用完整列表兜底解析名称
  const { data: allProviders = [] } = useRequest(() => aiProviderApi.list().catch(() => []))

  const providers = useMemo(() => [...(data?.providers ?? [])].sort(SORTERS[sort]), [data, sort])
  const count = (s: ProviderStatus['state']) => providers.filter((p) => p.state === s).length
  const calls = providers.reduce((s, p) => s + p.stats.total_calls, 0)
  const ok = providers.reduce((s, p) => s + p.stats.total_calls * p.stats.success_rate, 0)
  const totalCost = providers.reduce((s, p) => s + p.stats.total_cost, 0)
  const events = [...(data?.failover_events_24h ?? [])].sort((a, b) => b.time - a.time)
  const nameOf = (id: number | null) =>
    id === null ? '无可用供应商' : (providers.find((p) => p.id === id)?.name ?? allProviders.find((p) => p.id === id)?.name ?? `#${id}`)
  const isLoading = loading && !data
  const liveMeta = (
    <span className="sp-dash-meta" aria-live="polite">
      <span className="pv-live" aria-hidden="true" />
      每 10 秒自动刷新 · 上次更新 {updatedAt ? dayjs(updatedAt).format('HH:mm:ss') : '--:--:--'}
    </span>
  )
  const refreshButton = (
    <Button icon={<ReloadOutlined />} onClick={() => { void refresh() }} loading={loading}>
      刷新
    </Button>
  )

  return (
    <>
      {embedded ? (
        <div className="dw-embedded-bar">
          <span className="dw-embedded-bar__meta">{liveMeta}</span>
          {refreshButton}
        </div>
      ) : (
        <PageHeader title="AI 供应商健康状态" subtitle={liveMeta} extra={refreshButton}>
          <DashboardTabs />
        </PageHeader>
      )}

      {error !== undefined && !data && <Alert type="error" showIcon title="供应商状态加载失败" description="该接口仅管理员可访问" style={{ marginBottom: 16 }} />}

      <KpiStrip
        loading={isLoading}
        items={[
          { label: '正常运行', value: count('CLOSED'), unit: '个', tone: colors.success },
          { label: '半开探测', value: count('HALF_OPEN'), unit: '个', tone: colors.warning },
          { label: '熔断中', value: count('OPEN'), unit: '个', tone: colors.error },
          { label: '24h 调用', value: calls.toLocaleString('zh-CN'), unit: '次' },
          { label: '24h 综合成功率', value: calls ? ((ok / calls) * 100).toFixed(1) : '—', unit: calls ? '%' : undefined, note: '按调用量加权' },
          { label: '24h 总费用', value: formatMoney(totalCost) },
        ]}
      />

      <div className="dw-grid dw-grid--main">
        <Panel
          title={`供应商矩阵（启用中 ${providers.length} 个）`}
          extra={
            <Segmented
              size="small"
              aria-label="排序方式"
              value={sort}
              onChange={(v) => setSort(v as SortKey)}
              options={[
                { value: 'state', label: '异常优先' },
                { value: 'calls', label: '调用量' },
                { value: 'cost', label: '费用' },
              ]}
            />
          }
        >
          {isLoading ? (
            <Skeleton active />
          ) : providers.length === 0 ? (
            <EmptyState title="暂无启用中的供应商" />
          ) : (
            <ul className="pv-matrix">
              {providers.map((p) => (
                <ProviderTile key={p.id} p={p} />
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="降级事件（24h）" extra={events.length ? `${events.length} 次` : undefined}>
          {events.length === 0 ? (
            <EmptyState title="24 小时内无降级事件" />
          ) : (
            <Timeline
              items={events.map((e, i) => ({
                key: i,
                color: e.reason.startsWith('circuit') ? 'red' : 'blue',
                title: <span className="sp-num sp-muted">{dayjs.unix(e.time).format('HH:mm')}</span>,
                content: (
                  <div>
                    <div>
                      <strong>{nameOf(e.from)}</strong> <SwapRightOutlined aria-label="降级到" /> <strong>{nameOf(e.to)}</strong>
                    </div>
                    <div className="sp-muted" style={{ fontSize: 12 }}>
                      原因：{FAILOVER_REASON_LABEL[e.reason] ?? e.reason}
                    </div>
                  </div>
                ),
              }))}
            />
          )}
        </Panel>
      </div>
    </>
  )
}
