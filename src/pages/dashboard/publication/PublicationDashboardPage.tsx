import { Alert, Skeleton } from 'antd'
import { analyticsApi } from '@/api/resources'
import { PageHeader } from '@/components/ui/PageHeader'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { useRequest } from '@/hooks/useRequest'
import { colors, platformColor } from '@/theme/tokens'
import { DashboardTabs } from '../DashboardTabs'
import { KpiStrip, Panel, RankBars, StageFlow } from '../widgets'

const PLATFORM_LABEL: Record<string, string> = { douyin: '抖音', kuaishou: '快手', bilibili: 'B 站', wechat_channels: '视频号', xiaohongshu: '小红书' }
const PLATFORM_COLOR: Record<string, string> = {
  douyin: platformColor.douyin,
  kuaishou: platformColor.kuaishou,
  bilibili: platformColor.bilibili,
  wechat_channels: platformColor.wechatChannels,
  xiaohongshu: platformColor.xiaohongshu,
}

/**
 * 发布汇总（GET /api/analytics/publications/summary/）：
 * 后端 by_channel 只按平台返回记录总数，不区分状态，因此过审率只统计整体
 */
export default function PublicationDashboardPage({ embedded = false }: { embedded?: boolean }) {
  const { data, loading, error } = useRequest(() => analyticsApi.publications(), [])
  const isLoading = loading && !data
  const total = data?.total ?? 0
  const decided = (data?.published ?? 0) + (data?.rejected ?? 0)
  const passRate = decided ? ((data?.published ?? 0) / decided) * 100 : 0
  const inFlight = (data?.pending ?? 0) + (data?.uploading ?? 0) + (data?.reviewing ?? 0)

  const stages = data
    ? [
        { key: 'pending', label: '待发布', value: data.pending, color: platformColor.pending },
        { key: 'uploading', label: '上传中', value: data.uploading, color: colors.accent },
        { key: 'reviewing', label: '平台审核中', value: data.reviewing, color: colors.info },
        { key: 'published', label: '已发布', value: data.published, color: colors.success },
        { key: 'rejected', label: '被拒', value: data.rejected, color: colors.error, hint: '可修改后重新提交' },
      ]
    : []

  const channels = Object.entries(data?.by_channel ?? {})
    .sort((a, b) => b[1] - a[1])
    .map(([platform, count]) => ({
      key: platform,
      label: PLATFORM_LABEL[platform] ?? platform,
      value: count,
      display: `${count} 条`,
      color: PLATFORM_COLOR[platform],
    }))

  return (
    <>
      {!embedded && (
        <PageHeader title="发布汇总" subtitle="各平台发布与审核情况（按分集计）">
          <DashboardTabs />
        </PageHeader>
      )}

      {error !== undefined && !data && <Alert type="error" showIcon title="发布数据加载失败" description="该接口仅管理员可访问" style={{ marginBottom: 16 }} />}

      <KpiStrip
        loading={isLoading}
        items={[
          { label: '发布记录总数', value: total, unit: '条', hero: true, note: `覆盖 ${channels.length} 个平台` },
          { label: '已上线', value: data?.published ?? 0, unit: '集', tone: colors.success },
          { label: '流转中', value: inFlight, unit: '集', tone: colors.info, note: '待发布 + 上传中 + 审核中' },
          { label: '被拒', value: data?.rejected ?? 0, unit: '集', tone: colors.error },
        ]}
      />

      <Panel title="发布流转" extra="一条记录 = 一集 × 一个平台" className="dw-mt">
        {isLoading ? <Skeleton active paragraph={{ rows: 2 }} /> : <StageFlow stages={stages} total={total} unit="条" />}
      </Panel>

      <div className="dw-grid dw-grid--2">
        <Panel title="过审率">
          {isLoading ? (
            <Skeleton active />
          ) : (
            <div className="pd-ring">
              <ProgressRing percent={passRate} size={148} color={passRate >= 80 ? colors.success : passRate >= 60 ? colors.warning : colors.error} ariaLabel={`过审率 ${passRate.toFixed(1)}%`} />
              <dl>
                <div><dt>已发布</dt><dd className="sp-num">{data?.published ?? 0}<small> 集</small></dd></div>
                <div><dt>被拒</dt><dd className="sp-num">{data?.rejected ?? 0}<small> 集</small></dd></div>
              </dl>
            </div>
          )}
          <p className="dw-foot">过审率 = 已发布 ÷（已发布 + 被拒），审核中与待发布不计入。</p>
        </Panel>
        <Panel title="按平台" extra="记录数，不区分状态">
          {isLoading ? <Skeleton active /> : <RankBars items={channels} empty="暂无发布记录" />}
        </Panel>
      </div>
    </>
  )
}
