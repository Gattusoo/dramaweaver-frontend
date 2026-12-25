import { CheckOutlined, MessageOutlined, RightOutlined } from '@ant-design/icons'
import { Link, useNavigate } from 'react-router-dom'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { coverStyle } from '@/pages/public/publicTheme'
import { CoverGlyph } from '@/pages/public/CoverGlyph'
import type { Play } from '@/types/models'
import { completedEpisodes, episodeProgress, timeAgo } from '@/utils/labels'
import { getStatusMeta, isPausedStatus } from '@/utils/statusMap'
import './work.css'

export interface WorkCardProps {
  play: Play
  /** 卡片/「打开」的默认目标；作品墙默认详情概览，队列视图传 `?stage=runs` */
  openTo?: string | undefined
  /** 待拍板时 hover 操作区追加「去审核」入口；仅 /plays 传入，默认不渲染 */
  reviewTo?: string | undefined
}

/**
 * 作品卡片（shadcn 结构对齐）：
 * - 3:4 封面 + 底部渐变信息条（题材 · X/Y 集 · 时间 / 状态文字）
 * - 卡片下方固定 5px 进度条 + 标题（默认可见，不依赖 hover）
 * - 无封面时退回 muted 平色卡 + 题材徽章 + 标题 + 简介片段
 * - hover 浮层提供快捷操作：打开详情 / 创作助手（与详情页头部入口同名同址）；传入 reviewTo 且待拍板时追加「去审核」
 */
export function WorkCard({ play, openTo, reviewTo }: WorkCardProps) {
  const navigate = useNavigate()
  const done = completedEpisodes(play)
  const pct = episodeProgress(play)
  const paused = isPausedStatus(play.status)
  const meta = getStatusMeta(play.status)
  const hasCover = Boolean(play.thumbnail_url && /^https?:\/\//.test(play.thumbnail_url))
  const target = openTo ?? `/plays/${play.id}`

  const openStudio = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    void navigate(`/studio/${play.id}`)
  }

  return (
    <div className={`sp-work${paused ? ' is-paused' : ''}${hasCover ? '' : ' no-cover'}`}>
      <Link
        to={target}
        className="sp-work__cover-link"
        aria-label={`${play.title}，${play.genre}，${meta.label}，已完成 ${done}/${play.total_episodes} 集`}
      >
        {hasCover ? (
          <div className="sp-work__cover" style={coverStyle(play.thumbnail_url, play.genre)} aria-hidden="true">
            <CoverGlyph coverUrl={play.thumbnail_url} genre={play.genre} className="sp-work__glyph" />
            {/* 状态角标 */}
            <span className="sp-work__status">
              <StatusBadge status={play.status} size="small" />
            </span>
            {/* 封面底部渐变信息条：标题 + 题材 · X/Y 集 · 时间 + 状态 */}
            <div className="sp-work__info">
              <strong className="sp-work__title">{play.title}</strong>
              <div className="sp-work__meta-row">
                <span className="sp-work__meta">
                  {play.genre} · <span className="sp-num">{done}/{play.total_episodes}</span> 集 · {timeAgo(play.updated_at)}
                </span>
                {paused && <span className="sp-work__state">待处理</span>}
              </div>
            </div>
          </div>
        ) : (
          /* 无封面：诚实退回 muted 平色卡 + 题材徽章 + 标题 + 简介 */
          <div className="sp-work__paper" aria-hidden="true">
            <span className="sp-work__badge">{play.genre}</span>
            <strong className="sp-work__paper-title">{play.title}</strong>
            {play.synopsis && <p className="sp-work__paper-desc">{play.synopsis}</p>}
            <div className="sp-work__meta-row">
              <span className="sp-work__meta">
                <span className="sp-num">{done}/{play.total_episodes}</span> 集 · {timeAgo(play.updated_at)}
              </span>
              {paused && <span className="sp-work__state">待处理</span>}
            </div>
          </div>
        )}
      </Link>

      {/* 卡片下方固定进度条 + 快捷操作（hover 出现） */}
      <div className="sp-work__foot">
        <div className="sp-work__bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`完成进度 ${pct}%`}>
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="sp-work__actions">
          {reviewTo && paused && (
            <Link to={reviewTo} className="sp-work__action" aria-label="去审核">
              <CheckOutlined /> 去审核
            </Link>
          )}
          <Link to={target} className="sp-work__action" aria-label="打开详情">
            <RightOutlined /> 打开
          </Link>
          <button type="button" className="sp-work__action" onClick={openStudio} aria-label="进入创作助手">
            <MessageOutlined /> 助手
          </button>
        </div>
      </div>
    </div>
  )
}

/** 骨架：保持 3:4 比例 + 进度条占位 */
export function WorkCardSkeleton() {
  return (
    <div className="sp-work is-skeleton" aria-hidden="true">
      <div className="sp-work__cover" />
      <div className="sp-work__foot">
        <div className="sp-work__bar" />
      </div>
    </div>
  )
}
