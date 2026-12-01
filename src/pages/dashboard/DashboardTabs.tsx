import { CloudServerOutlined, CloudUploadOutlined, LineChartOutlined, WalletOutlined } from '@ant-design/icons'
import { NavLink } from 'react-router-dom'
import './dashboard.css'

const TABS = [
  { to: '/dashboard/provider', label: '供应商健康', icon: <CloudServerOutlined /> },
  { to: '/dashboard/cost', label: '费用分析', icon: <WalletOutlined /> },
  { to: '/dashboard/production', label: '生产统计', icon: <LineChartOutlined /> },
  { to: '/dashboard/publication', label: '发布汇总', icon: <CloudUploadOutlined /> },
]

/** 4 个数据看板之间的切换导航：下划线式页签，当前页 aria-current=page */
export function DashboardTabs() {
  return (
    <nav aria-label="看板切换" className="dw-tabs">
      {TABS.map((t) => (
        <NavLink key={t.to} to={t.to} className={({ isActive }) => (isActive ? 'is-active' : undefined)}>
          <span aria-hidden="true">{t.icon}</span>
          {t.label}
        </NavLink>
      ))}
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
