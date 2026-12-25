import { CloudServerOutlined, CloudUploadOutlined, LineChartOutlined, WalletOutlined } from '@ant-design/icons'
import { Link, useSearchParams } from 'react-router-dom'
import './dashboard.css'

const TABS = [
  { view: 'provider', label: '供应商健康', icon: <CloudServerOutlined /> },
  { view: 'cost', label: '费用分析', icon: <WalletOutlined /> },
  { view: 'production', label: '生产统计', icon: <LineChartOutlined /> },
  { view: 'publication', label: '发布汇总', icon: <CloudUploadOutlined /> },
] as const

const isView = (value: string | null): value is (typeof TABS)[number]['view'] =>
  TABS.some((t) => t.view === value)

/** 4 个数据看板之间的切换导航：管理 hub 内 `?tab=dashboard&view=` 的视图切换（保留未知 query） */
export function DashboardTabs() {
  const [searchParams] = useSearchParams()
  const rawView = searchParams.get('view')
  const activeView = isView(rawView) ? rawView : 'provider'
  const linkOf = (view: (typeof TABS)[number]['view']) => {
    const params = new URLSearchParams(searchParams)
    params.set('tab', 'dashboard')
    params.set('view', view)
    return `/admin?${params.toString()}`
  }
  return (
    <nav aria-label="看板切换" className="dw-tabs">
      {TABS.map((t) => {
        const active = activeView === t.view
        return (
          <Link
            key={t.view}
            to={linkOf(t.view)}
            className={active ? 'is-active' : undefined}
            aria-current={active ? 'page' : undefined}
          >
            <span aria-hidden="true">{t.icon}</span>
            {t.label}
          </Link>
        )
      })}
    </nav>
  )
}

/** 小型计量条：数值文字 + 条形（越接近上限越偏警示色） */
export function MeterBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  const fill = pct >= 90 ? 'var(--sp-color-error)' : pct >= 70 ? 'var(--sp-color-warning)' : 'var(--sp-color-primary)'
  return (
    <div className="sp-meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      <span className="sp-meter__track" aria-hidden="true">
        <span className="sp-meter__fill" style={{ width: `${pct}%`, background: fill }} />
      </span>
      <span className="sp-meter__text">{`${value}/${max}`}</span>
    </div>
  )
}

export default DashboardTabs
