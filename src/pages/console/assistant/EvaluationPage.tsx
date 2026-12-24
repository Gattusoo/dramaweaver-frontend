import { ReloadOutlined, WarningOutlined } from '@ant-design/icons'
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Row,
  Segmented,
  Select,
  Skeleton,
  Space,
  Statistic,
  Table,
  Tag,
  type TableColumnsType,
} from 'antd'
import dayjs from 'dayjs'
import { useMemo, useState } from 'react'
import { evaluationApi } from '@/api/learning'
import { playsApi } from '@/api/plays'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import type { EvaluationMetricStat, EvaluationTrendPoint } from '@/types/learning'
import './learning.css'

const METRIC_META: Record<string, { label: string; kind: 'ratio' | 'cost' | 'latency' | 'number'; hint?: string }> = {
  task_completion: { label: '任务完成率', kind: 'ratio', hint: '本轮成功完成（done / awaiting_user）的占比' },
  user_satisfaction: { label: '用户满意度', kind: 'ratio', hint: '已决议提案中 APPLIED 的占比（STALE 不计入分母）' },
  cost: { label: '单轮成本', kind: 'cost', hint: '每轮助手任务的平均费用' },
  latency: { label: '单轮耗时', kind: 'latency', hint: '任务开始到结束的平均秒数' },
  tool_success_rate: { label: '工具成功率', kind: 'ratio', hint: '工具调用中非错误的占比' },
}

const PERIOD_OPTIONS = [
  { value: '7d', label: '近 7 天' },
  { value: '30d', label: '近 30 天' },
  { value: '90d', label: '近 90 天' },
]

function formatMetric(name: string, v: number): string {
  const meta = METRIC_META[name]
  if (meta?.kind === 'ratio') return `${(v * 100).toFixed(2)}%`
  if (meta?.kind === 'cost') return `¥${v.toFixed(6)}`
  if (meta?.kind === 'latency') return `${v.toFixed(2)}s`
  return v.toLocaleString('zh-CN', { maximumFractionDigits: 4 })
}

/** 迷你折线图：不引入图表库，直接 SVG；同时给 screen reader 完整数据摘要 */
function MetricTrend({ name, points }: { name: string; points: EvaluationTrendPoint[] }) {
  const meta = METRIC_META[name]
  const label = meta?.label ?? name
  const first = points[0]
  const last = points[points.length - 1]
  if (first === undefined || last === undefined) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无趋势数据" />
  const W = 320
  const H = 96
  const PAD = 8
  const values = points.map((p) => p.avg)
  let min = Math.min(...values)
  let max = Math.max(...values)
  if (min === max) {
    min -= 0.5
    max += 0.5
  }
  const x = (i: number) => PAD + (points.length === 1 ? (W - PAD * 2) / 2 : (i / (points.length - 1)) * (W - PAD * 2))
  const y = (v: number) => H - PAD - ((v - min) / (max - min)) * (H - PAD * 2)
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)},${y(p.avg).toFixed(2)}`).join(' ')
  const summary = points.map((p) => `${dayjs(p.day).format('M月D日')} ${formatMetric(name, p.avg)}（${p.n} 条）`).join('；')

  return (
    <div className="sp-trend">
      <div className="sp-trend__head">
        <span>{label}</span>
        <span className="sp-num">
          最新 {formatMetric(name, last.avg)}
          <span className="sp-muted"> · {dayjs(last.day).format('M/D')}</span>
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height={H}
        role="img"
        aria-label={`${label}趋势：${summary}`}
        preserveAspectRatio="none"
        style={{ display: 'block' }}
      >
        <line x1={PAD} y1={H - PAD} x2={W - PAD} y2={H - PAD} stroke="var(--sp-color-border)" strokeWidth="1" />
        <line x1={PAD} y1={PAD} x2={PAD} y2={H - PAD} stroke="var(--sp-color-border)" strokeWidth="1" />
        <path d={path} fill="none" stroke="var(--sp-color-primary)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <circle key={p.day} cx={x(i)} cy={y(p.avg)} r={points.length > 40 ? 1.5 : 3} fill="var(--sp-color-primary)" />
        ))}
      </svg>
      <div className="sp-trend__axis sp-muted">
        <span>{dayjs(first.day).format('M/D')}</span>
        <span>{dayjs(last.day).format('M/D')}</span>
      </div>
    </div>
  )
}

export default function EvaluationPage() {
  const [play, setPlay] = useState<number | 'all'>('all')
  const [period, setPeriod] = useState('7d')
  const plays = useRequest(() => playsApi.list(), [])
  const evaluation = useRequest(
    () => evaluationApi.get({ play: play === 'all' ? undefined : play, period }),
    [play, period],
  )
  const data = evaluation.data

  const metricNames = useMemo(() => {
    const known = Object.keys(METRIC_META)
    const extra = Object.keys(data?.metrics ?? {}).filter((k) => !known.includes(k))
    return [...known.filter((k) => data?.metrics[k]), ...extra]
  }, [data])
  const trendNames = useMemo(() => {
    const known = Object.keys(METRIC_META)
    const extra = Object.keys(data?.trend ?? {}).filter((k) => !known.includes(k))
    return [...known.filter((k) => data?.trend[k]?.length), ...extra]
  }, [data])

  const columns: TableColumnsType<{ name: string; stat: EvaluationMetricStat }> = [
    {
      title: '指标',
      dataIndex: 'name',
      render: (name: string) => (
        <div>
          <strong>{METRIC_META[name]?.label ?? name}</strong>
          <div className="sp-mono sp-muted" style={{ fontSize: 12 }}>{name}</div>
        </div>
      ),
    },
    {
      title: '均值',
      key: 'avg',
      width: 140,
      align: 'right',
      render: (_, r) => <strong className="sp-num">{formatMetric(r.name, r.stat.avg)}</strong>,
    },
    {
      title: '样本数',
      key: 'count',
      width: 100,
      align: 'right',
      render: (_, r) => <span className="sp-num">{r.stat.count}</span>,
    },
    {
      title: '说明',
      key: 'hint',
      render: (_, r) => <span className="sp-muted" style={{ fontSize: 12 }}>{METRIC_META[r.name]?.hint ?? '后端自定义指标'}</span>,
    },
  ]

  const stats = metricNames.flatMap((name) => {
    const stat = data?.metrics[name]
    return stat ? [{ name, stat }] : []
  })

  return (
    <>
      <PageHeader
        title="评估指标"
        subtitle="跨会话聚合助手的任务完成率、满意度、成本、耗时与工具成功率"
        extra={
          <Space wrap>
            <Select
              aria-label="按短剧过滤"
              value={play}
              onChange={(v) => setPlay(v)}
              style={{ minWidth: 200 }}
              options={[{ value: 'all', label: '全部可访问短剧' }, ...(plays.data ?? []).map((p) => ({ value: p.id, label: p.title }))]}
            />
            <Segmented options={PERIOD_OPTIONS} value={period} onChange={(v) => setPeriod(String(v))} />
            <Button icon={<ReloadOutlined />} onClick={() => void evaluation.refresh(true)}>
              刷新
            </Button>
          </Space>
        }
      />

      {evaluation.error !== undefined && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          title="评估指标加载失败"
          description={(evaluation.error as { message?: string })?.message ?? '请稍后重试'}
          action={<Button size="small" onClick={() => void evaluation.refresh(true)}>重试</Button>}
        />
      )}

      {evaluation.loading && !data ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : !data || metricNames.length === 0 ? (
        <Card variant="outlined">
          <Empty
            description="所选范围内还没有评估数据"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          >
            <p className="sp-muted" style={{ maxWidth: 460, margin: '0 auto' }}>
              评估指标由后端 eval 钩子在每轮助手任务结束时写入；需要开启 ENABLE_EVALUATION，并在所选短剧内使用过助手。
            </p>
          </Empty>
        </Card>
      ) : (
        <>
          <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
            {stats.map(({ name, stat }) => {
              const meta = METRIC_META[name]
              const value =
                meta?.kind === 'ratio'
                  ? stat.avg * 100
                  : meta?.kind === 'cost'
                    ? stat.avg
                    : stat.avg
              return (
                <Col key={name} xs={12} md={8} xl={4}>
                  <Card variant="outlined" size="small" className="sp-learning-stat">
                    <Statistic
                      title={meta?.label ?? name}
                      value={value}
                      precision={meta?.kind === 'ratio' ? 2 : meta?.kind === 'cost' ? 6 : meta?.kind === 'latency' ? 2 : 4}
                      prefix={meta?.kind === 'cost' ? '¥' : undefined}
                      suffix={meta?.kind === 'ratio' ? '%' : meta?.kind === 'latency' ? 's' : undefined}
                    />
                    <div className="sp-muted" style={{ fontSize: 12, marginTop: 4 }}>
                      样本 {stat.count.toLocaleString('zh-CN')}
                    </div>
                  </Card>
                </Col>
              )
            })}
          </Row>

          <Card variant="outlined" title={`指标均值（${data.period_days} 天）`} style={{ marginBottom: 16 }}>
            <Table
              rowKey="name"
              size="small"
              columns={columns}
              dataSource={stats}
              pagination={false}
            />
          </Card>

          <Card
            variant="outlined"
            title="按日趋势"
            extra={
              data.trend && Object.keys(data.trend).length > 0 ? (
                <Tag>自 {dayjs(data.since).format('YYYY-MM-DD HH:mm')} 起</Tag>
              ) : (
                <Tag icon={<WarningOutlined />} color="default">无趋势数据</Tag>
              )
            }
          >
            {trendNames.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="所选范围内没有可绘制的趋势数据" />
            ) : (
              <Row gutter={[16, 16]}>
                {trendNames.map((name) => {
                  const points = data.trend[name]
                  if (!points) return null
                  return (
                    <Col key={name} xs={24} md={12} xl={8}>
                      <MetricTrend name={name} points={points} />
                    </Col>
                  )
                })}
              </Row>
            )}
          </Card>
        </>
      )}
    </>
  )
}
