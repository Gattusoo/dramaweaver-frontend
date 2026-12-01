import { ArrowRightOutlined, ClockCircleOutlined, MessageOutlined, SearchOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { Button, Empty, Input, Segmented, Select, Skeleton } from 'antd'
import { useMemo, useState, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { playsApi } from '@/api/plays'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { useRequest } from '@/hooks/useRequest'
import { CoverGlyph } from '@/pages/public/CoverGlyph'
import { coverStyle } from '@/pages/public/publicTheme'
import type { Play, PlayStatus, ReviewPoint } from '@/types/models'
import { timeAgo } from '@/utils/labels'
import { isPausedStatus, isRunningStatus, REVIEW_POINT_OF } from '@/utils/statusMap'
import { readLastVisited, type LastVisited } from './lastVisited'
import './studio.css'

type FilterMode = 'all' | 'pending' | 'active' | 'done'
type SortMode = 'todo' | 'updated'

/** 卡片上的短标签；REVIEW_POINT_LABEL 用于完整名称（分集剧本） */
const SHORT_REVIEW_LABEL: Record<ReviewPoint, string> = {
  OUTLINE: '大纲',
  EPISODE_SCRIPT: '剧本',
  CHARACTER_REF: '定妆',
  ASSETS: '素材',
  COMPLETED: '成片',
}

const isDoneStatus = (s: PlayStatus) => s === 'COMPLETED' || s === 'PUBLISHED'

function reviewStage(status: PlayStatus): string | null {
  const point = REVIEW_POINT_OF[status]
  return point ? SHORT_REVIEW_LABEL[point] : null
}

const completedEpisodes = (p: Play) => p.episodes.filter((e) => e.status === 'COMPLETED').length

function progressOf(p: Play) {
  const done = completedEpisodes(p)
  return { done, percent: p.total_episodes > 0 ? Math.round((done / p.total_episodes) * 100) : 0 }
}

/** 待办优先：待拍板 → 制作中 → 已完成 → 草稿；组内按最近更新 */
function rank(status: PlayStatus) {
  if (isPausedStatus(status)) return 0
  if (isRunningStatus(status)) return 1
  if (status === 'DRAFT') return 3
  return 2
}

/**
 * /studio —— 创作助手首页：继续创作 / 待你拍板 / 全部项目。
 * 与 /works 的分工：作品页负责浏览与新建，这里只负责「现在做什么」。
 */
export default function StudioIndexPage() {
  const { data = [], loading } = useRequest(() => playsApi.list())
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<FilterMode>('all')
  const [sort, setSort] = useState<SortMode>('todo')

  // 最近进入的剧/集（本机记录，工作台写入）；找不到时退回最近更新的非草稿
  const lastVisited = useMemo(() => readLastVisited(), [])
  const continuePlay = useMemo(() => {
    if (data.length === 0) return undefined
    const last = lastVisited ? data.find((p) => p.id === lastVisited.id) : undefined
    if (last && last.status !== 'DRAFT') return last
    const byUpdated = [...data].sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    return byUpdated.find((p) => p.status !== 'DRAFT') ?? byUpdated[0]
  }, [data, lastVisited])

  const kw = q.trim().toLowerCase()
  const matched = useMemo(
    () => (kw ? data.filter((p) => p.title.toLowerCase().includes(kw) || p.genre.toLowerCase().includes(kw)) : data),
    [data, kw],
  )

  const pendingCount = data.filter((p) => isPausedStatus(p.status)).length
  const activeCount = data.filter((p) => isRunningStatus(p.status)).length
  const doneCount = data.filter((p) => isDoneStatus(p.status)).length

  const projects = useMemo(() => {
    let list = matched
    if (filter === 'pending') list = list.filter((p) => isPausedStatus(p.status))
    else if (filter === 'active') list = list.filter((p) => isRunningStatus(p.status))
    else if (filter === 'done') list = list.filter((p) => isDoneStatus(p.status))
    return [...list].sort((a, b) => {
      if (sort === 'updated') return b.updated_at.localeCompare(a.updated_at)
      return rank(a.status) - rank(b.status) || b.updated_at.localeCompare(a.updated_at)
    })
  }, [matched, filter, sort])

  // 首屏已经用大卡展示的待办不重复出现在待办行；搜索/筛选时收起待办行，避免和结果打架
  const pendingOthers = matched.filter((p) => isPausedStatus(p.status) && p.id !== continuePlay?.id)
  const continuePending = continuePlay ? isPausedStatus(continuePlay.status) : false
  const showPending = filter === 'all' && !kw && pendingOthers.length > 0

  const filterOptions: { value: FilterMode; label: string }[] = [
    { value: 'all', label: `全部 ${data.length}` },
    { value: 'pending', label: `待拍板 ${pendingCount}` },
    { value: 'active', label: `制作中 ${activeCount}` },
    { value: 'done', label: `已完成 ${doneCount}` },
  ]

  return (
    <>
      <PageHeader
        title="创作助手"
        subtitle="先处理待拍板，再继续手头的剧"
        extra={
          <Input
            allowClear
            prefix={<SearchOutlined aria-hidden="true" />}
            placeholder="搜索短剧名或题材"
            aria-label="搜索短剧"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            style={{ width: 240 }}
          />
        }
      />
      {loading ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : data.length === 0 ? (
        <Empty description="还没有短剧。先去创作首页生成一部，再用助手改大纲、调剧本。">
          <Link to="/create">
            <Button type="primary">去创作首页</Button>
          </Link>
        </Empty>
      ) : (
        <div className="sp-studio-home">
          {continuePlay && <ContinueHero play={continuePlay} lastVisited={lastVisited} />}

          {showPending && (
            <section className="sp-studio-home__section" aria-labelledby="studio-pending-heading">
              <div className="sp-studio-home__head">
                <ClockCircleOutlined className="sp-studio-home__head-icon" aria-hidden="true" />
                <h2 id="studio-pending-heading">{continuePending ? '其他待你拍板' : '需要你拍板'}</h2>
                <span className="sp-num">{pendingOthers.length}</span>
                <span className="sp-muted sp-studio-home__head-note">通过审核后流水线才会继续</span>
              </div>
              <ul className="sp-studio-home__pending">
                {pendingOthers.map((p) => (
                  <PendingCard key={p.id} play={p} />
                ))}
              </ul>
            </section>
          )}

          <section className="sp-studio-home__section" aria-labelledby="studio-projects-heading">
            <div className="sp-studio-home__head sp-studio-home__head--projects">
              <h2 id="studio-projects-heading">全部项目</h2>
              <span className="sp-num">{projects.length}</span>
              <div className="sp-studio-home__tools">
                <Segmented<FilterMode>
                  size="small"
                  value={filter}
                  onChange={setFilter}
                  options={filterOptions}
                  aria-label="按状态筛选"
                />
                <Select<SortMode>
                  size="small"
                  value={sort}
                  onChange={setSort}
                  style={{ width: 108 }}
                  aria-label="排序方式"
                  options={[
                    { value: 'todo', label: '待办优先' },
                    { value: 'updated', label: '最近更新' },
                  ]}
                />
              </div>
            </div>
            {projects.length === 0 ? (
              <Empty description="没有符合条件的短剧">
                <Button
                  onClick={() => {
                    setQ('')
                    setFilter('all')
                  }}
                >
                  清除筛选
                </Button>
              </Empty>
            ) : (
              <ul className="sp-studio-home__grid">
                {projects.map((p) => (
                  <ProjectCard key={p.id} play={p} />
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  )
}

/** 首屏大卡：最近进入的剧，按状态给下一步（审核 / 看进度 / 继续创作） */
function ContinueHero({ play, lastVisited }: { play: Play; lastVisited: LastVisited | null }) {
  const paused = isPausedStatus(play.status)
  const running = isRunningStatus(play.status)
  const draft = play.status === 'DRAFT'
  const stage = reviewStage(play.status)
  const { done, percent } = progressOf(play)
  const lastEp = lastVisited?.id === play.id && lastVisited.episodeId
    ? play.episodes.find((e) => e.id === lastVisited.episodeId)
    : undefined
  const lastAt = lastVisited?.id === play.id ? lastVisited.at : null
  const studioTo = lastEp ? `/studio/${play.id}?episode=${lastEp.id}` : `/studio/${play.id}`
  const reviewTo = `/console/${play.id}?action=review`
  const consoleTo = `/console/${play.id}`

  return (
    <section className="sp-studio-home__hero" aria-label="继续创作">
      <div className="sp-studio-home__hero-cover" style={coverStyle(play.thumbnail_url, play.genre)} aria-hidden="true">
        <CoverGlyph coverUrl={play.thumbnail_url} genre={play.genre} className="sp-studio-home__hero-glyph" />
      </div>
      <div className="sp-studio-home__hero-body">
        <div className="sp-studio-home__eyebrow">
          <ThunderboltOutlined aria-hidden="true" /> 继续创作
        </div>
        <div className="sp-studio-home__hero-title-row">
          <h2>{play.title}</h2>
          <StatusBadge status={play.status} />
        </div>
        <p className="sp-studio-home__hero-meta">
          <span>{play.genre || '未分类'}</span>
          <span className="sp-num">{play.total_episodes} 集</span>
          <span className="sp-muted">
            {lastEp
              ? `上次看到第 ${lastEp.episode_number} 集`
              : lastAt
                ? `上次进入 ${timeAgo(new Date(lastAt).toISOString())}`
                : `${timeAgo(play.updated_at)}更新`}
          </span>
        </p>
        {!draft && play.total_episodes > 0 && (
          <div className="sp-studio-home__progress" aria-label={`已产出 ${done} / ${play.total_episodes} 集`}>
            <div className="sp-studio-home__progress-bar" aria-hidden="true">
              <span style={{ width: `${percent}%` }} />
            </div>
            <span className="sp-num">
              {done}/{play.total_episodes} 集
            </span>
          </div>
        )}
        {paused && stage && <p className="sp-studio-home__hero-note">流水线停在「{stage}」审核，通过后继续。</p>}
        {draft && <p className="sp-studio-home__hero-note">尚未启动流水线，先到生成控制台开始制作。</p>}
        <div className="sp-studio-home__hero-actions">
          {paused ? (
            <>
              <Link to={reviewTo}>
                <Button type="primary">去审{stage}</Button>
              </Link>
              <Link to={studioTo}>
                <Button>进入助手</Button>
              </Link>
            </>
          ) : running ? (
            <>
              <Link to={consoleTo}>
                <Button type="primary">看进度</Button>
              </Link>
              <Link to={studioTo}>
                <Button>进入助手</Button>
              </Link>
            </>
          ) : draft ? (
            <Link to={consoleTo}>
              <Button type="primary">去生成控制台</Button>
            </Link>
          ) : (
            <>
              <Link to={studioTo}>
                <Button type="primary">继续创作</Button>
              </Link>
              <Link to={consoleTo}>
                <Button>生成控制台</Button>
              </Link>
            </>
          )}
        </div>
      </div>
    </section>
  )
}

/** 待拍板卡：直接给审核与讨论两个动作，不再让用户进去才知道要审什么 */
function PendingCard({ play }: { play: Play }) {
  const stage = reviewStage(play.status) ?? '内容'
  const { done } = progressOf(play)
  const reviewTo = `/console/${play.id}?action=review`
  const discussTo = play.status === 'PAUSED_AT_OUTLINE' ? `/studio/${play.id}?mention=outline` : `/studio/${play.id}`

  return (
    <li className="sp-studio-home__pending-card">
      <div className="sp-studio-home__pending-thumb" style={coverStyle(play.thumbnail_url, play.genre)} aria-hidden="true">
        <CoverGlyph coverUrl={play.thumbnail_url} genre={play.genre} className="sp-studio-home__pending-glyph" />
      </div>
      <div className="sp-studio-home__pending-body">
        <div className="sp-studio-home__pending-title-row">
          <Link to={reviewTo} className="sp-studio-home__pending-title" aria-label={`去审${stage}：${play.title}`}>
            {play.title}
          </Link>
          <StatusBadge status={play.status} size="small" />
        </div>
        <p className="sp-studio-home__pending-meta">
          共 <span className="sp-num">{play.total_episodes}</span> 集
          {done > 0 && <> · 已产出 <span className="sp-num">{done}</span> 集</>}
          <span className="sp-muted"> · {timeAgo(play.updated_at)}更新</span>
        </p>
        <div className="sp-studio-home__pending-actions">
          <Link to={reviewTo}>
            <Button type="primary" size="small">
              去审{stage}
            </Button>
          </Link>
          <Link to={discussTo}>
            <Button size="small" icon={<MessageOutlined />}>
              和助手讨论
            </Button>
          </Link>
        </div>
      </div>
    </li>
  )
}

/** 项目卡：整卡进助手；待拍板/制作中的项目额外给控制台直达（覆盖在整卡链接之上） */
function ProjectCard({ play }: { play: Play }) {
  const paused = isPausedStatus(play.status)
  const running = isRunningStatus(play.status)
  const draft = play.status === 'DRAFT'
  const { done, percent } = progressOf(play)
  const studioTo = `/studio/${play.id}`
  const consoleTo = paused ? `/console/${play.id}?action=review` : `/console/${play.id}`
  const consoleLabel = paused ? '去审核' : running ? '看进度' : '去启动'
  const navigate = useNavigate()
  const openStudio = useCallback(() => navigate(studioTo), [navigate, studioTo])

  return (
    <li className={`sp-studio-home__card${paused ? ' is-pending' : ''}`} onClick={openStudio}>
      <div className="sp-studio-home__thumb" style={coverStyle(play.thumbnail_url, play.genre)} aria-hidden="true">
        <CoverGlyph coverUrl={play.thumbnail_url} genre={play.genre} className="sp-studio-home__glyph" />
      </div>
      <div className="sp-studio-home__card-body">
        <div className="sp-studio-home__card-title-row">
          <span className="sp-studio-home__card-title">{play.title}</span>
          <StatusBadge status={play.status} size="small" />
        </div>
        <div className="sp-studio-home__card-meta">
          <span>{play.genre || '未分类'}</span>
          <span className="sp-num">{play.total_episodes} 集</span>
          <span className="sp-muted">{timeAgo(play.updated_at)}更新</span>
        </div>
        {draft ? (
          <p className="sp-studio-home__card-note">尚未启动，去生成控制台开始制作</p>
        ) : (
          <div className="sp-studio-home__card-progress">
            <div className="sp-studio-home__progress-bar" aria-hidden="true">
              <span style={{ width: `${percent}%` }} />
            </div>
            <span className="sp-num">
              {done}/{play.total_episodes}
            </span>
          </div>
        )}
        <div className="sp-studio-home__card-foot">
          <span className="sp-studio-home__card-cta">
            进入助手 <ArrowRightOutlined aria-hidden="true" />
          </span>
          {(paused || running || draft) && (
            <Link to={consoleTo} className="sp-studio-home__card-console" onClick={(e) => e.stopPropagation()}>
              {consoleLabel}
            </Link>
          )}
        </div>
      </div>
    </li>
  )
}
