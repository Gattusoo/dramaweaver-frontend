import { LoadingOutlined, PlusOutlined, RightOutlined } from '@ant-design/icons'
import { StatusBadge } from '@/components/ui/StatusBadge'
import type { Episode } from '@/types/models'
import './episode-cards.css'

export interface EpisodeCardsProps {
  episodes: Episode[]
  onOpen: (episodeId: number) => void
  /** 传了才显示「新增一集」占位卡（只读成员不显示） */
  onAdd?: (() => void) | undefined
  adding?: boolean
}

/** 分集卡片网格：EP 号 / 标题 / 剧本摘要 / 场次镜数 / 状态，整卡进入编辑 */
export function EpisodeCards({ episodes, onOpen, onAdd, adding = false }: EpisodeCardsProps) {
  const sorted = [...episodes].sort((a, b) => a.episode_number - b.episode_number)

  if (sorted.length === 0 && !onAdd) {
    return <p className="pd-ep__empty">暂无分集</p>
  }

  return (
    <ul className="pd-ep-grid" aria-label="分集列表">
      {sorted.map((ep) => {
        const sceneCount = ep.scenes?.length ?? 0
        const shotCount = ep.scenes?.reduce((n, s) => n + (s.shots?.length ?? 0), 0) ?? 0
        return (
          <li key={ep.id} className="pd-ep">
            <button
              type="button"
              className="pd-ep__card"
              aria-label={`打开第 ${ep.episode_number} 集：${ep.title || `第${ep.episode_number}集`}`}
              onClick={() => onOpen(ep.id)}
            >
              <span className="pd-ep__top">
                <span className="pd-ep__num">EP{ep.episode_number}</span>
                <StatusBadge status={ep.status} size="small" />
              </span>
              <strong className="pd-ep__title">{ep.title || `第${ep.episode_number}集`}</strong>
              <span className="pd-ep__synopsis">{ep.synopsis || '剧本生成后自动填充'}</span>
              <span className="pd-ep__meta">
                {sceneCount > 0 && (
                  <span>
                    <b className="sp-num">{sceneCount}</b> 场景
                  </span>
                )}
                {shotCount > 0 && (
                  <span>
                    <b className="sp-num">{shotCount}</b> 分镜
                  </span>
                )}
                {sceneCount === 0 && shotCount === 0 && <span>待生成分镜</span>}
              </span>
              <span className="pd-ep__go">
                进入编辑 <RightOutlined aria-hidden="true" />
              </span>
            </button>
          </li>
        )
      })}
      {onAdd && (
        <li className="pd-ep">
          <button
            type="button"
            className="pd-ep__card pd-ep__card--add"
            aria-label="新增一集"
            disabled={adding}
            onClick={onAdd}
          >
            {adding ? <LoadingOutlined spin /> : <PlusOutlined />}
            <span className="pd-ep__add-label">{adding ? '正在新增…' : '新增一集'}</span>
          </button>
        </li>
      )}
    </ul>
  )
}
