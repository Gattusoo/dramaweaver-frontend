import { useMemo, useState } from 'react'
import { diffStats, foldUnchanged, inlineDiff, lineDiff, pairChangedLines, type DiffChunk, type DiffLine, type InlineSeg } from './lineDiff'

export interface TextDiffProps {
  before: string
  after: string
  /** 无障碍名称，如「第 3 集剧本修改对比」 */
  label: string
  /** 工作区里展示完整 diff，不限高度、默认展开全部未改动行 */
  full?: boolean
}

const PREFIX = { eq: ' ', add: '+', del: '-' } as const
const SR_PREFIX = { eq: '', add: '新增：', del: '删除：' } as const

/** 行级 diff + 行内字级高亮：+/- 前缀与颜色同时表达增删，连续未改动行可折叠展开 */
export function TextDiff({ before, after, label, full }: TextDiffProps) {
  const lines = useMemo(() => lineDiff(before, after), [before, after])
  const chunks = useMemo(() => (full ? lines : foldUnchanged(lines)), [lines, full])
  const pairs = useMemo(() => pairChangedLines(lines), [lines])
  const stats = useMemo(() => diffStats(lines), [lines])
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set())

  // 行内字级高亮按「行 → 片段」预计算：工作区常驻挂载，助手每来一条事件都会重渲染，避免逐行重复扫字符
  const segments = useMemo(() => {
    const map = new Map<DiffLine, InlineSeg[]>()
    for (const l of lines) {
      const other = pairs.get(l)
      if (other === undefined || l.op === 'eq') continue
      const segs = l.op === 'del' ? inlineDiff(l.text, other)?.del : inlineDiff(other, l.text)?.add
      if (segs) map.set(l, segs)
    }
    return map
  }, [lines, pairs])

  const renderText = (l: DiffLine) => {
    const segs = segments.get(l)
    if (!segs) return l.text || ' '
    return segs.map((s, i) =>
      s.changed ? (
        <mark key={i} className={`sp-diff__mark sp-diff__mark--${l.op}`}>
          {s.text}
        </mark>
      ) : (
        <span key={i}>{s.text}</span>
      ),
    )
  }

  const renderLine = (l: DiffLine, key: string) => (
    <div key={key} className={`sp-diff__line sp-diff__line--${l.op}`}>
      <span className="sp-diff__gutter" aria-hidden="true">
        {PREFIX[l.op]}
      </span>
      <span className="sp-diff__text">
        {SR_PREFIX[l.op] && <span className="sp-visually-hidden">{SR_PREFIX[l.op]}</span>}
        {renderText(l)}
      </span>
    </div>
  )

  const renderChunk = (c: DiffChunk, i: number) => {
    if (c.op !== 'fold') return renderLine(c, String(i))
    if (expanded.has(i)) return c.lines.map((l, j) => renderLine(l, `${i}-${j}`))
    return (
      <button key={i} type="button" className="sp-diff__fold" onClick={() => setExpanded((s) => new Set(s).add(i))}>
        … {c.count} 行未改动（展开）
      </button>
    )
  }

  return (
    <figure className={`sp-diff${full ? ' sp-diff--full' : ''}`} aria-label={label}>
      <figcaption className="sp-diff__stats">
        <span className="sp-diff__stat--add">+{stats.added}</span>
        <span className="sp-diff__stat--del">-{stats.removed}</span>
        <span className="sp-visually-hidden">
          新增 {stats.added} 行，删除 {stats.removed} 行
        </span>
      </figcaption>
      <div className="sp-diff__body sp-mono">{chunks.map(renderChunk)}</div>
    </figure>
  )
}
