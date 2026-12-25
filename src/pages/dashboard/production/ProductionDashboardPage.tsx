import { Alert, Skeleton } from 'antd'
import { analyticsApi } from '@/api/resources'
import { PageHeader } from '@/components/ui/PageHeader'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { useRequest } from '@/hooks/useRequest'
import { colors } from '@/theme/tokens'
import { formatMoney } from '@/utils/labels'
import { DashboardTabs } from '../DashboardTabs'
import { KpiStrip, Panel, ShareBar, StageFlow } from '../widgets'

export default function ProductionDashboardPage({ embedded = false }: { embedded?: boolean }) {
  const { data, loading, error } = useRequest(() => analyticsApi.production(), [])
  const isLoading = loading && !data
  const total = data?.total_plays ?? 0
  // 后端口径：in_progress = 总数 - 已完成 - 已发布（含草稿与审核暂停）
  const finished = (data?.completed ?? 0) + (data?.published ?? 0)
  const completionRate = total ? (finished / total) * 100 : 0
  const publishRate = finished ? ((data?.published ?? 0) / finished) * 100 : 0
  const hasDuration = !!data?.avg_duration_hours

  const stages = data
    ? [
        { key: 'in_progress', label: '进行中 / 草稿', value: data.in_progress, color: colors.info, hint: '含审核暂停' },
        { key: 'completed', label: '已完成待发布', value: data.completed, color: colors.success, hint: '成片已合成' },
        { key: 'published', label: '已发布', value: data.published, color: colors.primary, hint: '至少一个渠道上线' },
      ]
    : []

  return (
    <>
      {!embedded && (
        <PageHeader title="生产统计" subtitle="短剧在流水线上的分布、完成率与单部成本">
          <DashboardTabs />
        </PageHeader>
      )}

      {error !== undefined && !data && <Alert type="error" showIcon title="生产统计加载失败" style={{ marginBottom: 16 }} />}

      <KpiStrip
        loading={isLoading}
        items={[
          { label: '短剧总数', value: total, unit: '部', hero: true, note: `已完成 ${finished} 部，完成率 ${completionRate.toFixed(1)}%` },
          { label: '平均每部费用', value: data ? formatMoney(data.avg_cost_per_play) : '—' },
          { label: '平均生成时长', value: hasDuration ? data!.avg_duration_hours.toFixed(1) : '—', unit: hasDuration ? '小时' : undefined, note: hasDuration ? undefined : '后端暂未统计' },
          { label: '发布转化', value: finished ? publishRate.toFixed(1) : '—', unit: finished ? '%' : undefined, note: '已发布 ÷ 已完成（含已发布）' },
        ]}
      />

      <Panel title="流水线分布" extra={`共 ${total} 部`} className="dw-mt">
        {isLoading ? <Skeleton active paragraph={{ rows: 2 }} /> : <StageFlow stages={stages} total={total} unit="部" />}
      </Panel>

      <div className="dw-grid dw-grid--2">
        <Panel title="完成率">
          {isLoading ? (
            <Skeleton active />
          ) : (
            <div className="pd-ring">
              <ProgressRing percent={completionRate} size={148} color={colors.success} ariaLabel={`完成率 ${completionRate.toFixed(1)}%`} />
              <dl>
                <div><dt>已完成（含已发布）</dt><dd className="sp-num">{finished}<small> / {total} 部</small></dd></div>
                <div><dt>仍在流水线上</dt><dd className="sp-num">{data?.in_progress ?? 0}<small> 部</small></dd></div>
                {hasDuration && <div><dt>平均完成一部</dt><dd className="sp-num">{data?.avg_duration_hours}<small> 小时</small></dd></div>}
              </dl>
            </div>
          )}
        </Panel>
        <Panel title="状态占比">
          {isLoading ? <Skeleton active /> : <ShareBar unit=" 部" parts={stages} />}
          <p className="dw-foot">进行中包含草稿、生成中，以及停在大纲 / 剧本审核节点的短剧。</p>
        </Panel>
      </div>
    </>
  )
}
