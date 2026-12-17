import { Alert, DatePicker, Skeleton, Table, type TableColumnsType } from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { analyticsApi } from '@/api/resources'
import { useRequest } from '@/hooks/useRequest'
import type { CostOptimizationModelRow } from '@/types/api'
import { formatMoney } from '@/utils/labels'
import { recentUtcMonthKeys, utcMonthKey } from '@/utils/month'
import { KpiStrip, Panel } from '../widgets'

const MONTH_FORMAT = 'YYYY-MM'

/** 月度成本优化报告页签（analytics.py:cost_optimization_report，仅平台管理员）。 */
export function CostOptimizationTab() {
  // 后端按 UTC 月份分桶：默认月与可选边界统一取 UTC 月键（src/utils/month.ts）
  const [month, setMonth] = useState(() => utcMonthKey())
  const allowedMonths = recentUtcMonthKeys(12)
  const { data, loading, error } = useRequest(() => analyticsApi.costOptimizationReport(month), [month])
  const isLoading = loading && !data
  const zeroData = Boolean(data) && data!.total_calls === 0 && data!.cache.hit_count === 0 && data!.batch.batch_count === 0 && data!.models.length === 0

  const maxModelCost = Math.max(0, ...(data?.models ?? []).map((r) => r.total_cost))
  const totalCost = data?.total_cost ?? 0
  const modelColumns: TableColumnsType<CostOptimizationModelRow> = [
    {
      title: '模型',
      dataIndex: 'model',
      key: 'model',
      render: (v: string) => <strong className="sp-mono">{v || '—'}</strong>,
    },
    {
      title: '调用次数',
      dataIndex: 'call_count',
      key: 'call_count',
      align: 'right',
      width: 120,
      sorter: (a, b) => a.call_count - b.call_count,
      render: (v: number) => <span className="sp-num">{v.toLocaleString('zh-CN')}</span>,
    },
    {
      title: '总费用',
      dataIndex: 'total_cost',
      key: 'total_cost',
      align: 'right',
      width: 220,
      defaultSortOrder: 'descend',
      sorter: (a, b) => a.total_cost - b.total_cost,
      render: (v: number) => (
        <div className="ct-cell-bar">
          <span aria-hidden="true"><i style={{ width: `${maxModelCost ? (v / maxModelCost) * 100 : 0}%` }} /></span>
          <strong className="sp-num">{formatMoney(v)}</strong>
        </div>
      ),
    },
    {
      title: '占比',
      dataIndex: 'total_cost',
      key: 'share',
      align: 'right',
      width: 100,
      render: (v: number) => (
        <span className="sp-num">{totalCost > 0 ? `${((v / totalCost) * 100).toFixed(1)}%` : '0.0%'}</span>
      ),
    },
  ]

  return (
    <div>
      <div className="ct-opt__bar">
        <span className="sp-muted">统计月份（UTC 近 12 个月，缺省当月）</span>
        <DatePicker
          picker="month"
          aria-label="成本优化统计月份"
          value={dayjs(month)}
          allowClear={false}
          format="YYYY-MM"
          disabledDate={(cur) => !allowedMonths.includes(cur.format(MONTH_FORMAT))}
          onChange={(value) => value && setMonth(value.format(MONTH_FORMAT))}
        />
      </div>

      {error && !data ? (
        <Alert
          type="error"
          showIcon
          title="成本优化报告加载失败"
          description={getErrorMessage(error, '请稍后重试')}
        />
      ) : (
        <>
          <KpiStrip
            loading={isLoading}
            items={[
              { label: '月度总费用', value: data ? formatMoney(data.total_cost) : '—', hero: true, note: `${data?.month ?? month} 统计` },
              { label: '调用次数', value: data ? data.total_calls.toLocaleString('zh-CN') : '—', unit: data ? '次' : undefined },
              { label: '单次均价', value: data ? `¥${data.avg_cost_per_call.toFixed(4)}` : '—' },
              { label: '缓存命中率', value: data ? `${(data.cache.hit_rate * 100).toFixed(1)}%` : '—' },
            ]}
          />

          {zeroData && (
            <Alert
              type="info"
              showIcon
              style={{ marginTop: 16 }}
              title="该月暂无成本数据"
              description="该月没有模型调用、缓存命中或批量生成记录，可切换其他月份查看。"
            />
          )}

          <div className="dw-grid dw-grid--2">
            <Panel title="智能缓存" extra={data ? `当月命中 ${data.cache.hit_count} 次` : undefined}>
              {isLoading ? (
                <Skeleton active paragraph={{ rows: 2 }} />
              ) : (
                <>
                  <dl className="ct-stats">
                    <div>
                      <dt>缓存条目</dt>
                      <dd className="sp-num">{data?.cache.entries ?? 0}</dd>
                    </div>
                    <div>
                      <dt>当月命中</dt>
                      <dd className="sp-num">{data?.cache.hit_count ?? 0}</dd>
                    </div>
                    <div>
                      <dt>命中率</dt>
                      <dd className="sp-num">{((data?.cache.hit_rate ?? 0) * 100).toFixed(1)}%</dd>
                    </div>
                  </dl>
                  <p className="dw-foot">口径：条目为当前缓存总条目数（非当月）；命中为当月活跃缓存的累计命中数；命中率 = 命中 ÷（命中 + 本月调用次数）。</p>
                </>
              )}
            </Panel>

            <Panel title="批量生成节省估算" extra={data ? `${data.batch.batch_count} 批` : undefined}>
              {isLoading ? (
                <Skeleton active paragraph={{ rows: 2 }} />
              ) : (
                <>
                  <dl className="ct-stats">
                    <div>
                      <dt>批量提案</dt>
                      <dd className="sp-num">{data?.batch.batch_count ?? 0}<small> 批</small></dd>
                    </div>
                    <div>
                      <dt>覆盖镜头</dt>
                      <dd className="sp-num">{data?.batch.shot_count ?? 0}<small> 镜</small></dd>
                    </div>
                    <div>
                      <dt>预计节省调用</dt>
                      <dd className="sp-num">{data?.batch.estimated_saved_calls ?? 0}<small> 次</small></dd>
                    </div>
                    <div>
                      <dt>预计节省费用</dt>
                      <dd className="sp-num">{formatMoney(data?.batch.estimated_saved_cost ?? 0)}</dd>
                    </div>
                  </dl>
                  <p className="dw-foot">按本月批量提案 payload.batch_info 的批量数与镜头数差 × 本月单次均价估算。</p>
                </>
              )}
            </Panel>
          </div>

          <Panel title="模型分布（按费用降序）" className="dw-mt" flush extra={data ? `${data.models.length} 个模型` : undefined}>
            <Table
              rowKey="model"
              columns={modelColumns}
              dataSource={data?.models ?? []}
              loading={isLoading}
              pagination={false}
              size="middle"
              scroll={{ x: 560 }}
              locale={{ emptyText: isLoading ? ' ' : '该月暂无模型调用记录' }}
            />
          </Panel>
        </>
      )}
    </div>
  )
}

export default CostOptimizationTab
