import { CheckCircleOutlined, ControlOutlined, EditOutlined, EyeOutlined, ImportOutlined, RightOutlined, SyncOutlined } from '@ant-design/icons'
import { Button, Progress, Segmented, Skeleton, Table } from 'antd'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { playsApi } from '@/api/plays'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatCard } from '@/components/ui/StatCard'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { useRequest } from '@/hooks/useRequest'
import { ImportPlayModal } from '@/pages/admin/plays/ImportPlayModal'
import { CoverGlyph } from '@/pages/public/CoverGlyph'
import { coverStyle } from '@/pages/public/publicTheme'
import type { Play } from '@/types/models'
import { completedEpisodes, episodeProgress, timeAgo } from '@/utils/labels'
import { getPipelineProgress, getStatusMeta, isPausedStatus, isRunningStatus, PIPELINE_STEPS, REVIEW_POINT_LABEL, REVIEW_POINT_OF } from '@/utils/statusMap'
import './console.css'

type Group = 'all' | 'review' | 'running' | 'draft' | 'done'

/** 排序：待审核 > 运行中 > 草稿 > 已完成/已发布，便于优先处理 */
function rank(p: Play) {
  if (isPausedStatus(p.status)) return 0
  if (isRunningStatus(p.status)) return 1
  if (p.status === 'DRAFT') return 2
  return 3
}
const groupOf = (p: Play): Exclude<Group, 'all'> => (['review', 'running', 'draft', 'done'] as const)[rank(p)]

/** 7 步流水线迷你进度条：已完成 / 当前（运行或暂停）/ 未开始 */
function MiniPipeline({ play }: { play: Play }) {
  const { current, state } = getPipelineProgress(play.status)
  return (
    <ol className="sp-mini-pipe" aria-label={`流水线进度：${getStatusMeta(play.status).label}`}>
      {PIPELINE_STEPS.map((s, i) => {
        const st = i < current || state === 'finish' ? 'done' : i === current ? (state === 'paused' ? 'paused' : 'active') : 'todo'
        return (
          <li key={s.key} className={`sp-mini-pipe__step is-${st}`}>
            <span className="sp-mini-pipe__bar" aria-hidden="true" />
            <span className="sp-mini-pipe__label">{s.label}</span>
          </li>
        )
      })}
    </ol>
  )
}

/** 看板卡片：封面 + 状态 + 流水线 + 分集进度 + 主操作 */
function BoardCard({ play, onOpen }: { play: Play; onOpen: () => void }) {
  const done = completedEpisodes(play)
  const point = REVIEW_POINT_OF[play.status]
  return (
    <article className={`sp-board-card${point ? ' is-review' : ''}`}>
      <div className="sp-board-card__cover" style={coverStyle(play.thumbnail_url, play.genre)} aria-hidden="true">
        <CoverGlyph coverUrl={play.thumbnail_url} genre={play.genre} className="sp-board-card__glyph" />
        <span className="sp-board-card__status">
          <StatusBadge status={play.status} size="small" />
        </span>
      </div>
      <div className="sp-board-card__body">
        <header className="sp-board-card__head">
          <h3>{play.title}</h3>
        </header>
        <MiniPipeline play={play} />
        <div className="sp-board-card__meta">
          <span className="sp-num">
            {done}/{play.total_episodes} 集完成
          </span>
          <span>{timeAgo(play.updated_at)}更新</span>
        </div>
        <Button type={point ? 'primary' : 'default'} icon={point ? <EyeOutlined /> : <ControlOutlined />} onClick={onOpen} block>
          {point ? `审核${REVIEW_POINT_LABEL[point]}` : '查看进度'}
        </Button>
      </div>
    </article>
  )
}

/**
 * 生成控制台入口：借鉴 Vercel / GitHub Actions 的部署看板——先给数量，再把需要人处理的（待审核）放在最前，
 * 运行中的以卡片展示流水线位置，最后是全部短剧的明细表。
 */
export default function ConsoleIndexPage() {
  const navigate = useNavigate()
  const [group, setGroup] = useState<Group>('all')
  const [importOpen, setImportOpen] = useState(false)
  const { data = [], loading } = useRequest(() => playsApi.list(), [], { pollInterval: 15_000 })
  // 15s 轮询每次都会换 data 引用：排序与分组各做一次，避免对全集反复 filter
  const { sorted, groups } = useMemo(() => {
    const list = [...data].sort((a, b) => rank(a) - rank(b) || b.updated_at.localeCompare(a.updated_at))
    const bucket: Record<Exclude<Group, 'all'>, Play[]> = { review: [], running: [], draft: [], done: [] }
    for (const p of list) bucket[groupOf(p)].push(p)
    return { sorted: list, groups: bucket }
  }, [data])
  const review = groups.review
  const running = groups.running
  const tableRows = group === 'all' ? sorted : groups[group]
  const go = (p: Play) => { void navigate(`/console/${p.id}`) }
  const first = loading && data.length === 0

  if (!first && data.length === 0) {
    return (
      <>
        <PageHeader
          title="生成控制台"
          subtitle="选择一部短剧进入控制台"
          extra={<Button icon={<ImportOutlined />} onClick={() => setImportOpen(true)}>导入项目</Button>}
        />
        <section className="sp-panel">
          <EmptyState icon={<ControlOutlined />} title="暂无短剧" description="创建短剧并启动流水线后，可以在这里跟踪生成进度、处理审核" actionText="去创建短剧" onAction={() => { void navigate('/create') }} />
        </section>
        <ImportPlayModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onImported={(res) => {
            setImportOpen(false)
            void navigate(`/plays/${res.play_id}`, { state: { imported: true, importedRemote: res.assets_remote } })
          }}
        />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="生成控制台"
        subtitle="跟踪每部短剧的流水线进度，处理暂停中的审核检查点"
        extra={<Button icon={<ImportOutlined />} onClick={() => setImportOpen(true)}>导入项目</Button>}
      />

      <div className="sp-stat-grid" style={{ marginBottom: 'var(--sp-space-4)' }}>
        <StatCard title="待审核" value={review.length} suffix="部" icon={<EyeOutlined />} color="var(--sp-color-primary)" hint="流水线已暂停，等待人工通过" loading={first} />
        <StatCard title="生成中" value={running.length} suffix="部" icon={<SyncOutlined />} color="var(--sp-color-info)" loading={first} />
        <StatCard title="草稿" value={groups.draft.length} suffix="部" icon={<EditOutlined />} color="var(--sp-color-muted-fg)" hint="尚未启动流水线" loading={first} />
        <StatCard title="已完成" value={groups.done.length} suffix="部" icon={<CheckCircleOutlined />} color="var(--sp-color-success)" loading={first} />
      </div>

      {first ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : (
        <>
          {(review.length > 0 || running.length > 0) && (
            <div className="sp-board">
              {review.length > 0 && (
                <section className="sp-board__col" aria-labelledby="sp-board-review">
                  <h2 id="sp-board-review" className="sp-board__title">
                    待我审核 <span className="sp-num">{review.length}</span>
                  </h2>
                  <ul className="sp-board__list">
                    {review.map((p) => (
                      <li key={p.id}>
                        <BoardCard play={p} onOpen={() => go(p)} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {running.length > 0 && (
                <section className="sp-board__col" aria-labelledby="sp-board-running">
                  <h2 id="sp-board-running" className="sp-board__title">
                    生成中 <span className="sp-num">{running.length}</span>
                  </h2>
                  <ul className="sp-board__list">
                    {running.map((p) => (
                      <li key={p.id}>
                        <BoardCard play={p} onOpen={() => go(p)} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}

          <section className="sp-panel" aria-labelledby="sp-console-all">
            <div className="sp-filterbar">
              <h2 id="sp-console-all" className="sp-board__title" style={{ margin: 0 }}>
                全部短剧
              </h2>
              <div className="sp-filterbar__spacer" />
              <Segmented<Group>
                aria-label="按状态筛选"
                value={group}
                onChange={setGroup}
                options={[
                  { value: 'all', label: `全部 ${data.length}` },
                  { value: 'review', label: `待审核 ${review.length}` },
                  { value: 'running', label: `生成中 ${running.length}` },
                  { value: 'draft', label: `草稿 ${groups.draft.length}` },
                  { value: 'done', label: `已完成 ${groups.done.length}` },
                ]}
              />
            </div>
            <Table<Play>
              style={{ marginTop: 'var(--sp-space-3)' }}
              rowKey="id"
              dataSource={tableRows}
              pagination={{ pageSize: 15, hideOnSinglePage: true }}
              scroll={{ x: 900 }}
              locale={{ emptyText: <EmptyState title="这个分组下没有短剧" /> }}
              onRow={(r) => ({
                onClick: () => go(r),
                onKeyDown: (e) => {
                  if (e.key === 'Enter') go(r)
                },
                tabIndex: 0,
                className: 'sp-clickable',
                'aria-label': `${r.title}，${getStatusMeta(r.status).label}，进入控制台`,
              })}
              columns={[
                { title: '短剧', dataIndex: 'title', render: (v: string, r) => <span style={{ fontWeight: 500 }}>{v} <span className="sp-muted" style={{ fontWeight: 400 }}>· {r.genre}</span></span> },
                { title: '状态', dataIndex: 'status', width: 140, render: (v: string) => <StatusBadge status={v} /> },
                { title: '流水线', key: 'pipe', width: 300, render: (_, r) => <MiniPipeline play={r} /> },
                {
                  title: '分集',
                  key: 'progress',
                  width: 160,
                  render: (_, r) => {
                    const done = completedEpisodes(r)
                    return <Progress percent={episodeProgress(r)} size="small" format={() => `${done}/${r.total_episodes}`} />
                  },
                },
                { title: '更新', dataIndex: 'updated_at', width: 110, render: (v: string) => timeAgo(v) },
                { title: '', key: 'go', width: 40, render: () => <RightOutlined className="sp-muted" aria-hidden="true" /> },
              ]}
            />
          </section>
        </>
      )}

      <ImportPlayModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(res) => {
          setImportOpen(false)
          void navigate(`/plays/${res.play_id}`, { state: { imported: true, importedRemote: res.assets_remote } })
        }}
      />
    </>
  )
}
