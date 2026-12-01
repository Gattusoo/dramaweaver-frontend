import type { ReactNode } from 'react'
import { initialChar } from '@/utils/labels'
import { isSafeImageSrc } from './publicTheme'

/**
 * 无封面时的题材首字水印（可带副标）。
 * 「没有可用封面图 → 显示题材首字」的兜底此前复制在 RankRow / WorkCard / PosterCard 等处，
 * 且判定口径不一（有的 `!cover_url`，有的 isSafeImageSrc），一份改样式要动四处、各处还会漂移。
 * 统一到这里：图源非法（含空、含引号/括号等不安全字符）一律回退题材首字。
 * 渲染 `<b>` 以兼容现有后代选择器尺寸样式（.lp-hot__thumb b / .sp-rank__cover b 等），
 * 各调用点仍可传 className（如 .sp-work__glyph）或包一层 span 加副标。
 */
export function CoverGlyph({ coverUrl, genre, className, subtitle }: { coverUrl: string | undefined; genre: string; className?: string; subtitle?: ReactNode }) {
  if (isSafeImageSrc(coverUrl)) return null
  return (
    <b className={className}>
      {initialChar(genre)}
      {subtitle != null && subtitle}
    </b>
  )
}
