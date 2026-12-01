import { Link } from 'react-router-dom'
import type { Play } from '@/types/models'
import type { InspireExample } from '@/utils/ideaSuggestions'
import { timeAgo } from '@/utils/labels'
import { getStatusMeta, isPausedStatus } from '@/utils/statusMap'
import { isSafeImageSrc } from '@/pages/public/publicTheme'

/** 作品作为资料库条目：真实封面优先，缺图时只展示文字，不伪造生成图片。 */
export function WorkArchiveItem({ play }: { play: Play }) {
  const status = getStatusMeta(play.status)
  return (
    <Link to={`/plays/${play.id}`} className="cr-block cr-work-block" aria-label={`${play.title}，${status.label}`}>
      <div className={`cr-block__media${isSafeImageSrc(play.thumbnail_url) ? ' has-image' : ' is-empty'}`}>
        {isSafeImageSrc(play.thumbnail_url) ? (
          <img src={play.thumbnail_url} alt="" loading="lazy" />
        ) : (
          <div className="cr-work-block__placeholder">
            <span>{play.genre}</span>
            <strong>{play.title}</strong>
            <small>{play.total_episodes} 集短剧</small>
          </div>
        )}
        {isPausedStatus(play.status) && <span className="cr-block__flag">待处理</span>}
      </div>
      <div className="cr-block__caption">
        <strong>{play.title}</strong>
        <p>{play.genre} · {status.label} · {timeAgo(play.updated_at)}更新</p>
      </div>
    </Link>
  )
}

/** 文字灵感以笔记呈现，不用假封面把每种内容都变成同一种卡片。 */
export function IdeaArchiveItem({ example, onUse }: { example: InspireExample; onUse: (example: InspireExample) => void }) {
  return (
    <button type="button" className="cr-block cr-idea-block" onClick={() => onUse(example)}>
      <span className="cr-block__kind">故事摘录</span>
      <blockquote>{example.prompt}</blockquote>
      <span className="cr-idea-block__foot">
        <span>{example.title} / {example.genre}</span>
        <span>用于创作</span>
      </span>
    </button>
  )
}
