import { AimOutlined } from '@ant-design/icons'
import { useEffect, useRef, useState } from 'react'
import './selection-quote.css'

export interface SelectionQuoteProps {
  /** 划选要监听的容器（工作区正文） */
  containerRef: React.RefObject<HTMLElement | null>
  /** 划选确认后的选区原文 */
  onQuote: (text: string) => void
}

/**
 * 划选引用条：在「内容」正文上选中文字后浮出「让 AI 改这段」。
 * 选中即定位：引用条携带选区原文进入输入框，用户只需补一句改法。
 * 点击容器内任意处/选择被清空后自动消失。
 */
export function SelectionQuote({ containerRef, onQuote }: SelectionQuoteProps) {
  const [sel, setSel] = useState<{ text: string; x: number; y: number } | null>(null)
  const barRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onUp = () => {
      // 留一帧让浏览器更新 selection；点击浮条本身不触发引用逻辑
      window.requestAnimationFrame(() => {
        // 容器可能晚于监听挂载（窄屏切换页签），事件发生时再取
        const el = containerRef.current
        const active = document.getSelection()
        const text = active?.toString().trim() ?? ''
        if (!el || !active || active.isCollapsed || !text || text.length > 400) {
          setSel(null)
          return
        }
        // 选区必须在正文容器内（浮条、抽屉里的选择不算）
        if (!el.contains(active.anchorNode) || !el.contains(active.focusNode)) {
          setSel(null)
          return
        }
        const rect = active.getRangeAt(0).getBoundingClientRect()
        setSel({ text, x: Math.max(8, Math.min(rect.left + rect.width / 2, window.innerWidth - 130)), y: Math.max(8, rect.top - 42) })
      })
    }
    const onDown = (e: MouseEvent) => {
      if (barRef.current?.contains(e.target as Node)) return
      setSel(null)
    }
    document.addEventListener('mouseup', onUp)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('mouseup', onUp)
      document.removeEventListener('mousedown', onDown)
    }
  }, [containerRef])

  if (!sel) return null
  return (
    <div
      ref={barRef}
      className="sp-selq"
      style={{ left: sel.x, top: sel.y }}
      role="toolbar"
      aria-label="对选中内容发起修改"
    >
      <span className="sp-selq__preview" aria-hidden="true">{sel.text.slice(0, 24)}{sel.text.length > 24 ? '…' : ''}</span>
      <button
        type="button"
        className="sp-selq__btn"
        onClick={() => {
          onQuote(sel.text)
          setSel(null)
          document.getSelection()?.removeAllRanges()
        }}
      >
        <AimOutlined aria-hidden="true" /> 让 AI 改这段
      </button>
    </div>
  )
}
