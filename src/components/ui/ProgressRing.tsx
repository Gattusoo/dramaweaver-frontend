import { Progress } from 'antd'

export interface ProgressRingProps {
  percent: number
  size?: number
  color?: string
  /** 圆环中心文字，默认显示百分比 */
  label?: React.ReactNode
  /** 屏幕阅读器描述 */
  ariaLabel?: string
}

export function ProgressRing({ percent, size = 88, color = 'var(--sp-color-primary)', label, ariaLabel }: ProgressRingProps) {
  const value = Math.max(0, Math.min(100, Math.round(percent)))
  return (
    <div role="img" aria-label={ariaLabel ?? `进度 ${value}%`} style={{ display: 'inline-flex' }}>
      <Progress
        type="circle"
        percent={value}
        size={size}
        strokeColor={color}
        railColor="var(--sp-color-muted)"
        format={() => <span className="sp-num">{label ?? `${value}%`}</span>}
      />
    </div>
  )
}

export default ProgressRing
