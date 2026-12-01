import { BarChartOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import {
  Alert,
  App,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  type TableColumnsType,
} from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { experimentApi } from '@/api/learning'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import type {
  ExperimentReport,
  ExperimentReportVariant,
  ExperimentStatus,
  ExperimentVariantInput,
  StrategyExperiment,
} from '@/types/learning'
import { timeAgo } from '@/utils/labels'
import './learning.css'

const STATUS_LABEL: Record<ExperimentStatus, string> = {
  RUNNING: '进行中',
  COMPLETED: '已完成',
  ABORTED: '已终止',
}
const STATUS_COLOR: Record<ExperimentStatus, string> = {
  RUNNING: 'processing',
  COMPLETED: 'success',
  ABORTED: 'default',
}

const SAMPLE_VARIANTS = JSON.stringify(
  [
    { key: 'A', name: '先读后写', weight: 1 },
    { key: 'B', name: '先写后读', weight: 1 },
  ],
  null,
  2,
)

type CreateValues = { name: string; description?: string; variantsText: string }
type OutcomeValues = { variant_key: string; success: boolean }

const pct = (v: number | null) => (v == null ? '样本不足' : `${(v * 100).toFixed(1)}%`)

/** 解析 variants JSON：必须是至少两个对象的数组；不合法时返回可读文案 */
function parseVariants(text: string): { variants?: ExperimentVariantInput[]; error?: string } {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (e) {
    return { error: `JSON 语法错误：${(e as Error).message}` }
  }
  if (!Array.isArray(parsed)) return { error: 'variants 必须是数组' }
  if (parsed.length < 2) return { error: '至少需要两个变体' }
  for (const [i, item] of parsed.entries()) {
    if (typeof item !== 'object' || item == null || Array.isArray(item)) return { error: `第 ${i + 1} 个变体必须是对象` }
  }
  return { variants: parsed as ExperimentVariantInput[] }
}

export default function ExperimentsPage() {
  const { message } = App.useApp()
  const experiments = useRequest(() => experimentApi.list(), [])
  const [createOpen, setCreateOpen] = useState(false)
  const [createForm] = Form.useForm<CreateValues>()
  const [creating, setCreating] = useState(false)
  const [reportFor, setReportFor] = useState<StrategyExperiment | null>(null)
  const [report, setReport] = useState<ExperimentReport | null>(null)
  const [reportError, setReportError] = useState<string>()
  const [reportLoading, setReportLoading] = useState(false)
  const [outcomeFor, setOutcomeFor] = useState<StrategyExperiment | null>(null)
  const [outcomeForm] = Form.useForm<OutcomeValues>()
  const [recording, setRecording] = useState(false)

  const openCreate = () => {
    createForm.setFieldsValue({ name: '', description: '', variantsText: SAMPLE_VARIANTS })
    setCreateOpen(true)
  }

  const create = async () => {
    const values = await createForm.validateFields()
    const parsed = parseVariants(values.variantsText)
    if (!parsed.variants) {
      message.error(parsed.error)
      return
    }
    setCreating(true)
    try {
      await experimentApi.create({ name: values.name.trim(), description: values.description ?? '', variants: parsed.variants })
      message.success('实验已创建')
      setCreateOpen(false)
      await experiments.refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '创建失败'))
    } finally {
      setCreating(false)
    }
  }

  const openReport = async (exp: StrategyExperiment) => {
    setReportFor(exp)
    setReport(null)
    setReportError(undefined)
    setReportLoading(true)
    try {
      setReport(await experimentApi.report(exp.id))
    } catch (e) {
      setReportError(getErrorMessage(e, '加载报告失败'))
    } finally {
      setReportLoading(false)
    }
  }

  const openOutcome = (exp: StrategyExperiment) => {
    setOutcomeFor(exp)
    outcomeForm.setFieldsValue({ variant_key: exp.variants[0]?.key ?? '', success: true })
  }

  const recordOutcome = async () => {
    if (!outcomeFor) return
    const values = await outcomeForm.validateFields()
    setRecording(true)
    try {
      const next = await experimentApi.outcome(outcomeFor.id, values)
      if (reportFor?.id === outcomeFor.id) setReport(next)
      message.success('结果已记录')
      setOutcomeFor(null)
      await experiments.refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '记录失败'))
    } finally {
      setRecording(false)
    }
  }

  const columns: TableColumnsType<StrategyExperiment> = [
    {
      title: '实验',
      dataIndex: 'name',
      render: (v: string, r) => (
        <div>
          <strong>{v}</strong>
          {r.description && (
            <Typography.Paragraph type="secondary" ellipsis={{ rows: 1, tooltip: r.description }} style={{ margin: '2px 0 0', fontSize: 12 }}>
              {r.description}
            </Typography.Paragraph>
          )}
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (v: ExperimentStatus) => <Tag color={STATUS_COLOR[v]}>{STATUS_LABEL[v]}</Tag>,
    },
    {
      title: '变体',
      dataIndex: 'variants',
      width: 220,
      render: (variants: StrategyExperiment['variants']) => (
        <Space size={[4, 4]} wrap>
          {variants.map((v) => <Tag key={v.key}>{v.key} · {v.name}</Tag>)}
        </Space>
      ),
    },
    {
      title: '样本',
      key: 'samples',
      width: 90,
      align: 'right',
      render: (_, r) => <span className="sp-num">{r.variants.reduce((n, v) => n + v.success + v.failure, 0)}</span>,
    },
    { title: '创建时间', dataIndex: 'created_at', width: 100, render: (v: string) => timeAgo(v) },
    {
      title: '操作',
      key: 'op',
      width: 190,
      fixed: 'right',
      render: (_, r) => (
        <Space size={0}>
          <Button type="link" size="small" icon={<BarChartOutlined />} onClick={() => void openReport(r)}>
            报告
          </Button>
          <Tooltip title={r.status === 'COMPLETED' ? '实验已完成，仍可继续记录样本' : undefined}>
            <Button type="link" size="small" onClick={() => openOutcome(r)}>
              记录结果
            </Button>
          </Tooltip>
        </Space>
      ),
    },
  ]

  const costReport = report?.cost_samples_sufficient !== undefined
  const reportColumns: TableColumnsType<ExperimentReportVariant> = [
    { title: '变体', key: 'variant', render: (_, r) => <span><strong>{r.key}</strong> · {r.name}</span> },
    { title: '权重', dataIndex: 'weight', width: 70, align: 'right' },
    { title: '成功', dataIndex: 'success', width: 70, align: 'right' },
    { title: '失败', dataIndex: 'failure', width: 70, align: 'right' },
    { title: '样本', dataIndex: 'samples', width: 70, align: 'right' },
    { title: '成功率', dataIndex: 'success_rate', width: 110, align: 'right', render: (v: number | null) => <span className="sp-num">{pct(v)}</span> },
    { title: '置信度', dataIndex: 'confidence', width: 100, align: 'right', render: (v: number) => <span className="sp-num">{pct(v)}</span> },
    ...(costReport
      ? [
          { title: '费用样本', dataIndex: 'cost_samples', width: 90, align: 'right' as const },
          { title: '总费用', dataIndex: 'cost_total', width: 100, align: 'right' as const, render: (v: number) => <span className="sp-num">¥{v.toFixed(4)}</span> },
          { title: '平均费用 / 次', dataIndex: 'cost_avg', width: 130, align: 'right' as const, render: (v: number | null) => <span className="sp-num">{v == null ? '—' : `¥${v.toFixed(6)}`}</span> },
        ]
      : []),
  ]

  const cheaperName = report?.cost_conclusion
    ? (report.variants.find((v) => v.key === report.cost_conclusion?.cheaper_variant)?.name ?? report.cost_conclusion.cheaper_variant)
    : null

  return (
    <>
      <PageHeader
        title="策略实验"
        subtitle="A/B 对比不同助手策略的成功率；带成本记录 id 的变体自动输出费用对比报告"
        extra={
          <Space>
            <Button icon={<ReloadOutlined />} onClick={() => void experiments.refresh(true)}>
              刷新
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              新建实验
            </Button>
          </Space>
        }
      />

      <Card variant="outlined">
        <Table<StrategyExperiment>
          rowKey="id"
          size="middle"
          loading={experiments.loading && !experiments.data}
          columns={columns}
          dataSource={experiments.data ?? []}
          pagination={{ pageSize: 20, hideOnSinglePage: true }}
          scroll={{ x: 900 }}
          locale={{ emptyText: '还没有实验；新建后把样本结果记录进来' }}
        />
      </Card>

      <Modal
        open={createOpen}
        title="新建策略实验"
        okText="创建"
        cancelText="取消"
        confirmLoading={creating}
        onOk={() => void create()}
        onCancel={() => setCreateOpen(false)}
        destroyOnHidden
        width={720}
      >
        <Form form={createForm} layout="vertical" requiredMark="optional">
          <Form.Item label="实验名" name="name" rules={[{ required: true, whitespace: true, message: '请填写实验名' }]}>
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item label="描述" name="description">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} maxLength={500} showCount />
          </Form.Item>
          <Form.Item
            label="变体（JSON 数组）"
            name="variantsText"
            rules={[{ required: true, message: '请填写变体' }]}
            extra="至少两个对象；key 可省略（后端按 A/B/C 生成），weight 为正整数。成本对比实验可在变体中附 cost_record_ids。"
          >
            <Input.TextArea className="sp-mono" autoSize={{ minRows: 8, maxRows: 16 }} spellCheck={false} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={reportFor != null}
        title={reportFor ? `实验报告：${reportFor.name}` : '实验报告'}
        onCancel={() => {
          setReportFor(null)
          setReport(null)
          setReportError(undefined)
        }}
        footer={<Button onClick={() => setReportFor(null)}>关闭</Button>}
        destroyOnHidden
        width={880}
      >
        {reportLoading ? (
          <p className="sp-muted">加载中…</p>
        ) : reportError ? (
          <Alert type="error" showIcon title={reportError} />
        ) : report ? (
          <>
            <Space wrap style={{ marginBottom: 12 }}>
              <Tag color={STATUS_COLOR[report.status]}>{STATUS_LABEL[report.status]}</Tag>
              {report.best_variant ? (
                <Tag color="gold">推荐变体 {report.best_variant}</Tag>
              ) : (
                <span className="sp-muted" style={{ fontSize: 13 }}>样本量达标后才会给出推荐变体</span>
              )}
            </Space>
            {costReport && (
              <Alert
                style={{ marginBottom: 12 }}
                type={report.cost_samples_sufficient ? 'info' : 'warning'}
                showIcon
                title={
                  report.cost_samples_sufficient && report.cost_conclusion
                    ? `成本对比：${cheaperName} 更便宜（平均每次差 ¥${Math.abs(report.cost_conclusion.avg_diff).toFixed(6)}）`
                    : '成本样本不足，暂不给出费用结论'
                }
              />
            )}
            <Table<ExperimentReportVariant>
              rowKey="key"
              size="small"
              columns={reportColumns}
              dataSource={report.variants}
              pagination={false}
              scroll={{ x: 760 }}
            />
            {costReport && !report.cost_samples_sufficient && (
              <p className="sp-muted" style={{ marginBottom: 0 }}>
                至少两个变体带非空 cost_record_ids 后才会输出费用结论。
              </p>
            )}
          </>
        ) : null}
      </Modal>

      <Modal
        open={outcomeFor != null}
        title={outcomeFor ? `记录结果：${outcomeFor.name}` : '记录结果'}
        okText="记录"
        cancelText="取消"
        confirmLoading={recording}
        onOk={() => void recordOutcome()}
        onCancel={() => setOutcomeFor(null)}
        destroyOnHidden
      >
        <Form form={outcomeForm} layout="vertical">
          <Form.Item label="变体" name="variant_key" rules={[{ required: true, message: '请选择变体' }]}>
            <Select
              options={(outcomeFor?.variants ?? []).map((v) => ({
                value: v.key,
                label: `${v.key} · ${v.name}（${v.success + v.failure} 样本）`,
              }))}
            />
          </Form.Item>
          <Form.Item label="结果" name="success" rules={[{ required: true }]}>
            <Radio.Group
              options={[
                { value: true, label: '成功' },
                { value: false, label: '失败' },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}
