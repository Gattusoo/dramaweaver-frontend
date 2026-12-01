import { Link } from 'react-router-dom'
import type { Play } from '@/types/models'
import type { InspireExample } from '@/utils/ideaSuggestions'
import { timeAgo } from '@/utils/labels'
import { getStatusMeta, isPausedStatus } from '@/utils/statusMap'
import { isSafeImageSrc } from '@/pages/public/publicTheme'
import type { VisualReference } from './references'

/** 作品：有封面就把画面放到最大，没有则保持克制的档案条目。 */
export function WorkMediaItem({ play }: { play: Play }) {
  const status = getStatusMeta(play.status)
  const hasCover = isSafeImageSrc(play.thumbnail_url)
  return (
    <Link
      to={`/plays/${play.id}`}
      className={`cr-media${hasCover ? ' has-cover' : ' no-cover'}${isPausedStatus(play.status) ? ' is-todo' : ''}`}
      aria-label={`${play.title}，${status.label}`}
    >
      {hasCover ? (
        <img src={play.thumbnail_url} alt="" loading="lazy" className="cr-media__image" />
      ) : (
        <div className="cr-media__paper">
          <span>{play.genre}</span>
          <strong>{play.title}</strong>
          <small>{play.total_episodes} 集 · {status.label}</small>
        </div>
      )}
      <div className="cr-media__info">
        <strong>{play.title}</strong>
        <span>{play.genre} · {timeAgo(play.updated_at)}更新</span>
      </div>
      {isPausedStatus(play.status) && <span className="cr-media__flag">待处理</span>}
    </Link>
  )
}

/** 视觉参考：图片是主体，标题和题材在悬停时出现。 */
export function ReferenceMediaItem({ item, onUse }: { item: VisualReference; onUse: (item: VisualReference) => void }) {
  return (
    <button type="button" className="cr-media cr-reference" onClick={() => onUse(item)} aria-label={`以${item.title}为参考开始创作`}>
      <img src={item.image} alt="" loading="lazy" className="cr-media__image" style={{ aspectRatio: String(item.ratio) }} />
      <div className="cr-media__info">
        <strong>{item.title}</strong>
        <span>{item.genre} · 视觉参考</span>
      </div>
      <p className="cr-reference__prompt">{item.prompt}</p>
      <span className="cr-reference__use">作为创作灵感</span>
    </button>
  )
}

/** 故事摘录：字幕卡——文字压在暗调电影氛围底图上，和图片卡同源但不伪装成照片。 */
export function StoryMediaItem({ example, onUse }: { example: InspireExample; onUse: (example: InspireExample) => void }) {
  const backdrop = STORY_BACKDROPS[example.title]
  return (
    <button type="button" className="cr-media cr-story" onClick={() => onUse(example)}>
      {backdrop && <img src={backdrop} alt="" loading="lazy" className="cr-story__bg" aria-hidden="true" />}
      <div className="cr-story__overlay" aria-hidden="true" />
      <span className="cr-story__kicker">{example.genre}</span>
      <blockquote>{example.prompt}</blockquote>
      <div className="cr-story__foot">
        <strong>{example.title}</strong>
        <span>作为创作灵感</span>
      </div>
    </button>
  )
}

/** 每条故事配一张暗调电影底图（本地预览素材）。 */
const STORY_BACKDROPS: Record<string, string> = {
  '梦中的面试者': '/inspiration/story-2.jpg',
  '庶女的综艺': '/inspiration/story-6.jpg',
  '重生 1998': '/inspiration/story-1.jpg',
  '退婚三年后': '/inspiration/story-5.jpg',
  '同桌上司': '/inspiration/story-3.jpg',
  '十一点的电话': '/inspiration/story-4.jpg',
}
