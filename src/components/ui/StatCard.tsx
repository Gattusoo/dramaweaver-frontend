import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons'
import { Card, Skeleton } from 'antd'

export interface StatCardProps {
  title: string
  value: number | string
  icon?: React.ReactNode
  /** 图标底色（语义色） */
  color?: string
  suffix?: string
  precision?: number
  /** 环比百分比，正数上升 */
  trend?: number
  /** 上升是否为好事（费用上升为坏事） */
  trendUpIsGood?: boolean
  hint?: string
  loading?: boolean
}

export function StatCard({ title, value, icon, color = 'var(--sp-color-primary)', suffix, precision, trend, trendUpIsGood = true, hint, loading }: StatCardProps) {
  const display =
    typeof value === 'number'
      ? value.toLocaleString('zh-CN', { minimumFractionDigits: precision, maximumFractionDigits: precision ?? 2 })
      : value
  const good = trend !== undefined && (trend >= 0) === trendUpIsGood

  return (
    <Card className="sp-stat" variant="outlined">
      {/* antd Skeleton 在缺少 loading 属性时默认渲染骨架屏（`!('loading' in props)`），必须显式传布尔值 */}
      <Skeleton loading={loading ?? false} active paragraph={{ rows: 1 }} title={false}>
        <div className="sp-stat__body">
          <div>
            <div className="sp-stat__title">{title}</div>
            <div className="sp-stat__value">
              {display}
              {suffix && <span className="sp-stat__suffix">{suffix}</span>}
            </div>
            {(trend !== undefined || hint) && (
              <div className="sp-stat__meta">
                {trend !== undefined && (
                  <span className={good ? 'sp-trend sp-trend--good' : 'sp-trend sp-trend--bad'}>
                    {trend >= 0 ? <ArrowUpOutlined aria-hidden="true" /> : <ArrowDownOutlined aria-hidden="true" />}
                    <span>
                      {trend >= 0 ? '上升' : '下降'} {Math.abs(trend)}%
                    </span>
                  </span>
                )}
                {hint && <span className="sp-stat__hint">{hint}</span>}
              </div>
            )}
          </div>
          {icon && (
            <div className="sp-stat__icon" style={{ color, background: `color-mix(in srgb, ${color} 12%, transparent)` }} aria-hidden="true">
              {icon}
            </div>
          )}
        </div>
      </Skeleton>
    </Card>
  )
}

export default StatCard
