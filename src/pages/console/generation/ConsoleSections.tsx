import { ClockCircleOutlined, RedoOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import { App, Button, Space, Steps, Table, Tag, Tooltip, Typography } from 'antd'
import { useMemo, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { taskActionApi } from '@/api/workbench'
import { BillingFailureTag } from '@/components/billing/BillingFailureTag'
import { AsyncPopconfirm } from '@/components/ui/AsyncPopconfirm'
import { StatusBadge } from '@/components/ui/StatusBadge'
import type { AIProvider, Episode, PlayStatus, TaskRecord } from '@/types/models'
import { formatTarget, TASK_TYPE_LABEL, timeAgo } from '@/utils/labels'
import { getPipelineProgress, getStatusMeta, PARALLEL_STEP, PIPELINE_STEPS } from '@/utils/statusMap'

type StepStatus = 'wait' | 'process' | 'finish' | 'error'

/** Pipeline 7 步：完成=绿，进行中=蓝，待审核=进行中+“待审核”说明，未开始=灰；定妆与分镜并行 */
export function PipelineSteps({ status }: { status: PlayStatus }) {
  const { current, state } = getPipelineProgress(status)
  return (
    <Steps
      size="small"
      responsive
      current={Math.max(0, Math.min(current, PIPELINE_STEPS.length - 1))}
      items={PIPELINE_STEPS.map((s, i) => {
        const finishedAll = state === 'finish'
        const parallelRunning = i === PARALLEL_STEP.step && current === PARALLEL_STEP.with && state === 'process'
        const done = finishedAll || (i < current && !parallelRunning)
        const isCurrent = !finishedAll && (i === current || parallelRunning)
        let content = done ? '已完成' : '未开始'
        let stepStatus: StepStatus = done ? 'finish' : 'wait'
        if (isCurrent) {
          stepStatus = state === 'wait' ? 'wait' : 'process'
          content = state === 'paused' ? '待审核' : state === 'wait' ? '待发布' : parallelRunning ? '与分镜并行' : '进行中'
        }
        return { title: s.label, content, status: stepStatus }
      })}
    />
  )
}

/** Episode 进度网格：点击进入该集编辑 */
export function EpisodeGrid({ episodes, onOpen }: { episodes: Episode[]; onOpen: (id: number) => void }) {
  if (episodes.length === 0) return <p className="sp-muted" style={{ margin: 0 }}>该短剧还没有分集</p>
  return (
    <ul className="sp-ep-grid" aria-label="分集进度">
      {episodes.map((ep) => {
        const meta = getStatusMeta(ep.status)
        return (
          <li key={ep.id}>
            <Tooltip title={ep.title}>
              <button type="button" className={`sp-ep-tile sp-ep-tile--${meta.tone}`} onClick={() => onOpen(ep.id)} aria-label={`第 ${ep.episode_number} 集，${meta.label}，点击编辑`}>
                <span className="sp-ep-tile__no sp-num">EP{ep.episode_number}</span>
                <StatusBadge status={ep.status} size="small" />
              </button>
            </Tooltip>
          </li>
        )
      })}
    </ul>
  )
}

export interface TaskTableProps {
  tasks: TaskRecord[]
  providers: AIProvider[]
  episodes: Episode[]
  loading?: boolean
  /** edit 权限：取消 / 重试 / 恢复入口 */
  canWrite?: boolean
  /** 健康检查 worker.alive（仅 local 模式传入）；false 时 PENDING 显示「排队中」 */
  workerAlive?: boolean | undefined
  /** 恢复令牌是 local 后端能力；shared 任务无本地执行行，隐藏「恢复」入口 */
  localRecoveryEnabled?: boolean
  /** 动作成功后的静默刷新 */
  onChanged?: () => void
  /** 打开恢复令牌确认弹窗 */
  onRecover?: (task: TaskRecord) => void
  /** 外部高亮任务（恢复确认后新任务） */
  highlightId?: number | undefined
  emptyText?: string | undefined
}

const ACTIVE_STATUS = ['PENDING', 'RUNNING', 'RETRYING']

function durationOf(t: TaskRecord) {
  if (!t.started_at || !t.completed_at) return '—'
  const ms = new Date(t.completed_at).getTime() - new Date(t.started_at).getTime()
  return ms > 0 ? `${(ms / 1000).toFixed(1)}s` : '—'
}

export function TaskTable({ tasks, providers, episodes, loading, canWrite = false, workerAlive, localRecoveryEnabled = false, onChanged, onRecover, highlightId, emptyText }: TaskTableProps) {
  const { message } = App.useApp()
  const [acting, setActing] = useState<number>()
  const [localHighlightId, setLocalHighlightId] = useState<number>()
  const highlighted = highlightId ?? localHighlightId
  // 5s 轮询每次都会重渲染：供应商名与目标定位串按「任务 → 文本」预先算好，行渲染时只查表
  const { providerNames, targets, recoveredTo } = useMemo(() => {
    const providerNames = new Map(providers.map((p) => [p.id, p.name]))
    const eps = new Map(episodes.map((e) => [e.id, e]))
    // 主键全局唯一，按 id 建索引即可还原「集 → 场 → 镜」的逐级查找
    const scenes = new Map(episodes.flatMap((e) => e.scenes.map((s) => [s.id, s] as const)))
    const shots = new Map(episodes.flatMap((e) => e.scenes.flatMap((s) => s.shots.map((x) => [x.id, x] as const))))
    const targets = new Map(
      tasks.map((t) => {
        const ep = t.episode != null ? eps.get(t.episode) : undefined
        // 查表后校验归属，等价于原来的「集 → 场 → 镜」逐级 find（脏数据里场/镜挂在别处时不会误显示）
        const sc0 = ep && t.scene != null ? scenes.get(t.scene) : undefined
        const sc = sc0 && sc0.episode === ep?.id ? sc0 : undefined
        const sh0 = sc && t.shot != null ? shots.get(t.shot) : undefined
        const sh = sh0 && sh0.scene === sc?.id ? sh0 : undefined
        return [t.id, ep ? formatTarget(ep.episode_number, sc?.scene_number, sh?.shot_number) : '全剧'] as const
      }),
    )
    // 恢复确认后原记录回 FAILED，但已有 input_summary.recovery_of 指向它的新任务；
    // 原行不能再显示「重试」，否则会绕过恢复知情确认再建一条付费执行。
    const recoveredTo = new Map<number, number>()
    for (const t of tasks) {
      const originalId = t.input_summary?.recovery_of
      if (typeof originalId === 'number') recoveredTo.set(originalId, t.id)
    }
    return { providerNames, targets, recoveredTo }
  }, [providers, episodes, tasks])
  const providerName = (id: number | null) => (id ? (providerNames.get(id) ?? `#${id}`) : '—')
  const target = (t: TaskRecord) => targets.get(t.id) ?? '全剧'

  const cancel = async (t: TaskRecord) => {
    // mock 后端会原地改写同一对象；先记录状态再发请求，避免成功文案被响应后的对象状态带偏
    const wasRunning = t.status === 'RUNNING'
    setActing(t.id)
    try {
      await taskActionApi.cancel(t.id)
      message.success(wasRunning ? '已标记取消，渲染进程将在检查点退出' : '任务已取消')
      onChanged?.()
    } catch (e) {
      message.error(getErrorMessage(e, '取消失败'))
    } finally {
      setActing(undefined)
    }
  }

  const retry = async (t: TaskRecord) => {
    setActing(t.id)
    try {
      const res = await taskActionApi.retryFailed(t.id)
      setLocalHighlightId(res.new_task_id)
      message.success(`已创建重试任务 #${res.new_task_id}（原任务 #${t.id} 保留审计）`)
      onChanged?.()
    } catch (e) {
      message.error(getErrorMessage(e, '重试失败'))
    } finally {
      setActing(undefined)
    }
  }

  return (
    <Table<TaskRecord>
      rowKey="id"
      size="small"
      loading={loading ?? false}
      dataSource={tasks}
      pagination={false}
      scroll={{ x: 860 }}
      rowClassName={(t) => (t.id === highlighted ? 'sp-row-highlight' : '')}
      locale={{ emptyText: emptyText ?? '流水线启动后，这里会显示最近的生成任务' }}
      columns={[
        {
          title: '任务',
          dataIndex: 'task_type',
          render: (v: string, t) => {
            const retryOf = t.input_summary?.retry_of
            const recoveryOf = t.input_summary?.recovery_of
            return (
              <span>
                {TASK_TYPE_LABEL[v] ?? v} <span className="sp-mono sp-muted">{v}</span>
                {typeof retryOf === 'number' && (
                  <Tag color="purple" style={{ marginLeft: 6 }}>重试 #{retryOf}</Tag>
                )}
                {typeof recoveryOf === 'number' && (
                  <Tag color="geekblue" style={{ marginLeft: 6 }}>恢复 #{recoveryOf}</Tag>
                )}
                {recoveredTo.has(t.id) && (
                  <Tag color="geekblue" style={{ marginLeft: 6 }}>已恢复 #{recoveredTo.get(t.id)}</Tag>
                )}
              </span>
            )
          },
        },
        { title: '目标', key: 'target', render: (_, t) => <span className="sp-mono">{target(t)}</span> },
        { title: '供应商', dataIndex: 'ai_provider', render: (v: number | null) => providerName(v) },
        {
          title: '状态',
          dataIndex: 'status',
          width: 110,
          render: (v: string, t) => (
            <span>
              {v === 'PENDING' && workerAlive === false ? (
                <Tooltip title="后台工作进程未运行，任务在队列中等待">
                  <Tag icon={<ClockCircleOutlined />} color="default">排队中</Tag>
                </Tooltip>
              ) : (
                <StatusBadge status={v} size="small" />
              )}
              {t.retry_count > 0 && <span className="sp-muted sp-num" style={{ fontSize: 12, marginLeft: 4 }}>×{t.retry_count}</span>}
            </span>
          ),
        },
        {
          title: '错误',
          dataIndex: 'error_message',
          width: 190,
          render: (v: string) =>
            v ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <BillingFailureTag text={v} />
                <Typography.Text
                  type="danger"
                  ellipsis={{ tooltip: v }}
                  style={{ maxWidth: 180, fontSize: 12 }}
                >
                  {v}
                </Typography.Text>
              </div>
            ) : (
              <span className="sp-muted">—</span>
            ),
        },
        { title: '耗时', key: 'dur', width: 64, align: 'right', render: (_, t) => <span className="sp-num">{durationOf(t)}</span> },
        { title: '时间', dataIndex: 'created_at', width: 88, render: (v: string) => timeAgo(v) },
        {
          title: '操作',
          key: 'actions',
          width: 132,
          render: (_, t) => {
            if (!canWrite) return <span className="sp-muted">—</span>
            if (t.status === 'RECOVERY_REQUIRED') {
              return (
                <Space size={0} wrap>
                  {localRecoveryEnabled && (
                    <Button
                      type="link"
                      size="small"
                      icon={<SafetyCertificateOutlined />}
                      onClick={() => onRecover?.(t)}
                    >
                      恢复
                    </Button>
                  )}
                  <AsyncPopconfirm
                    title="取消该待恢复任务？"
                    description="取消后原任务进入终态，不会自动恢复；如需重新生成请走重做链路。"
                    okText="取消任务"
                    cancelText="保留"
                    onConfirm={() => cancel(t)}
                  >
                    <Button type="link" size="small" danger loading={acting === t.id}>取消</Button>
                  </AsyncPopconfirm>
                </Space>
              )
            }
            if (t.status === 'FAILED') {
              // 已确认恢复的原任务不再提供重试：恢复向导已创建关联新执行，
              // 这里再重试会绕开「可能重复计费」的知情确认。
              if (recoveredTo.has(t.id)) return <span className="sp-muted">—</span>
              return (
                <Button
                  type="link"
                  size="small"
                  icon={<RedoOutlined />}
                  loading={acting === t.id}
                  onClick={() => void retry(t)}
                >
                  重试
                </Button>
              )
            }
            if (ACTIVE_STATUS.includes(t.status)) {
              return (
                <AsyncPopconfirm
                  title="取消该任务？"
                  description={t.status === 'RUNNING' ? '运行中任务将被标记取消，已产生的费用不退。' : '任务将从队列移除。'}
                  okText="取消任务"
                  cancelText="保留"
                  onConfirm={() => cancel(t)}
                >
                  <Button type="link" size="small" danger loading={acting === t.id}>取消</Button>
                </AsyncPopconfirm>
              )
            }
            return <span className="sp-muted">—</span>
          },
        },
      ]}
    />
  )
}
