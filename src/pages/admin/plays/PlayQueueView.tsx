import { CheckCircleOutlined, EditOutlined, EyeOutlined, SyncOutlined } from '@ant-design/icons'
import { Skeleton } from 'antd'
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { EmptyState } from '@/components/ui/EmptyState'
import { StatCard } from '@/components/ui/StatCard'
import { WorkCard } from '@/components/work/WorkCard'
import { useAuthStore } from '@/stores/authStore'
import type { Play } from '@/types/models'
import { canWritePlay } from '@/utils/permissions'
import { isPausedStatus, isRunningStatus } from '@/utils/statusMap'
import './playQueue.css'

type QueueGroup = 'review' | 'running' | 'draft' | 'done'

/** 排序：待审核 > 运行中 > 草稿 > 已完成/已发布，便于优先处理 */
function rank(p: Play) {
  if (isPausedStatus(p.status)) return 0
  if (isRunningStatus(p.status)) return 1
  if (p.status === 'DRAFT') return 2
  return 3
}

const GROUP_META: { key: QueueGroup; label: string }[] = [
  { key: 'review', label: '待我审核' },
  { key: 'running', label: '生成中' },
  { key: 'draft', label: '草稿' },
  { key: 'done', label: '已完成' },
]

export interface PlayQueueViewProps {
  plays: Play[]
  loading: boolean
  filtering: boolean
}

/** 队列视图：复用生成控制台的统计卡与分组逻辑；卡片承担状态与分集进度，流水线明细进 runs */
export function PlayQueueView({ plays, loading, filtering }: PlayQueueViewProps) {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const first = loading && plays.length === 0
  const groups = useMemo(() => {
    const list = [...plays].sort((a, b) => rank(a) - rank(b) || b.updated_at.localeCompare(a.updated_at))
    const bucket: Record<QueueGroup, Play[]> = { review: [], running: [], draft: [], done: [] }
    const keyOf = (p: Play): QueueGroup => (rank(p) === 0 ? 'review' : rank(p) === 1 ? 'running' : rank(p) === 2 ? 'draft' : 'done')
    for (const p of list) bucket[keyOf(p)].push(p)
    return bucket
  }, [plays])

  const empty = !loading && plays.length === 0

  return (
    <>
      <div className="sp-stat-grid" style={{ marginBottom: 'var(--sp-space-4)' }}>
        <StatCard title="待审核" value={groups.review.length} suffix="部" icon={<EyeOutlined />} color="var(--sp-color-primary)" hint="流水线已暂停，等待人工通过" loading={first} />
        <StatCard title="生成中" value={groups.running.length} suffix="部" icon={<SyncOutlined />} color="var(--sp-color-info)" loading={first} />
        <StatCard title="草稿" value={groups.draft.length} suffix="部" icon={<EditOutlined />} color="var(--sp-color-muted-fg)" hint="尚未启动流水线" loading={first} />
        <StatCard title="已完成" value={groups.done.length} suffix="部" icon={<CheckCircleOutlined />} color="var(--sp-color-success)" loading={first} />
      </div>

      {first ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : empty ? (
        filtering ? (
          <EmptyState title="没有符合条件的短剧" description="试试调整搜索词或类型筛选" />
        ) : (
          <EmptyState
            title="暂无短剧"
            description="创建第一部短剧，交给智能体完成大纲、剧本到成片的全流程"
            actionText="去创建短剧"
            onAction={() => { void navigate('/create') }}
          />
        )
      ) : (
        <div className="sp-queue-groups">
          {GROUP_META.map(({ key, label }) => {
            const list = groups[key]
            if (list.length === 0) return null
            return (
              <section key={key} className="sp-queue-group" aria-labelledby={`sp-queue-${key}`}>
                <h2 id={`sp-queue-${key}`} className="sp-queue-group__title">
                  {label} <span className="sp-num">{list.length}</span>
                </h2>
                <ul className="sp-work-grid">
                  {list.map((p) => (
                    <li key={p.id}>
                      <WorkCard
                        play={p}
                        openTo={`/plays/${p.id}?stage=runs`}
                        reviewTo={isPausedStatus(p.status) && canWritePlay(user, p) ? `/plays/${p.id}?stage=runs&action=review` : undefined}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}
    </>
  )
}

export default PlayQueueView
