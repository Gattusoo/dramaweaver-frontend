import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

const STORAGE_KEY = 'sp-studio-canvas-width'
export const CANVAS_MIN = 360
export const CANVAS_MAX = 1200
export const CANVAS_DEFAULT = 560
/** 对话栏至少保留的宽度，拖动时不能把它挤没 */
const CHAT_MIN = 360
const KEY_STEP = 24

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

function readStored() {
  const n = Number(localStorage.getItem(STORAGE_KEY))
  return n >= CANVAS_MIN && n <= CANVAS_MAX ? n : CANVAS_DEFAULT
}

/**
 * 工作区宽度拖拽：按住工作区左边框左右拖动；键盘 ←/→ 微调、Home/End 到极值、双击恢复默认。
 * 上限按当前容器动态计算（总宽 - 左栏 - 对话最小宽），宽度写入 localStorage。
 * 窗口变窄时由 CSS min() 兜底，不需要监听 resize。
 */
export function useSplitter(gridRef: React.RefObject<HTMLDivElement | null>) {
  const [width, setWidth] = useState(readStored)
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ startX: number; startW: number; max: number; last: number } | null>(null)

  /** 当前布局下工作区允许的最大宽度 */
  const maxWidth = useCallback(() => {
    const grid = gridRef.current
    if (!grid) return CANVAS_MAX
    const nav = grid.firstElementChild instanceof HTMLElement ? grid.firstElementChild.offsetWidth : 0
    return clamp(grid.clientWidth - nav - CHAT_MIN, CANVAS_MIN, CANVAS_MAX)
  }, [gridRef])

  const commit = useCallback((w: number) => {
    setWidth(w)
    localStorage.setItem(STORAGE_KEY, String(Math.round(w)))
  }, [])

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    // 指针捕获：拖出把手范围、经过 iframe/文本时也不会丢失 move 事件
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { startX: e.clientX, startW: width, max: maxWidth(), last: width }
    setDragging(true)
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    // 把手在工作区左侧：向左拖 = 工作区变宽
    d.last = clamp(d.startW + (d.startX - e.clientX), CANVAS_MIN, d.max)
    setWidth(d.last)
  }

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    drag.current = null
    setDragging(false)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    // 只在松手时持久化，拖动过程中不反复写 localStorage
    commit(d.last)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const max = maxWidth()
    const next =
      e.key === 'ArrowLeft' ? width + KEY_STEP
      : e.key === 'ArrowRight' ? width - KEY_STEP
      : e.key === 'Home' ? max
      : e.key === 'End' ? CANVAS_MIN
      : null
    if (next == null) return
    e.preventDefault()
    commit(clamp(next, CANVAS_MIN, max))
  }

  const handleProps = {
    role: 'separator',
    tabIndex: 0,
    'aria-orientation': 'vertical' as const,
    'aria-label': '调整工作区宽度',
    'aria-valuemin': CANVAS_MIN,
    'aria-valuemax': CANVAS_MAX,
    'aria-valuenow': Math.round(width),
    'aria-valuetext': `工作区宽度 ${Math.round(width)} 像素`,
    title: '拖动调整宽度，双击恢复默认',
    onPointerDown,
    onPointerMove,
    onPointerUp: endDrag,
    onPointerCancel: endDrag,
    onKeyDown,
    onDoubleClick: () => commit(clamp(CANVAS_DEFAULT, CANVAS_MIN, maxWidth())),
  }

  return { width, dragging, handleProps }
}
