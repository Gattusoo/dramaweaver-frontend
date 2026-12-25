import type { ReactNode } from 'react'
import './hub.css'

export interface HubTabItem {
  key: string
  label: ReactNode
}

export interface HubTabsProps {
  items: HubTabItem[]
  activeKey: string
  ariaLabel: string
  variant?: 'main' | 'sub'
  onChange: (key: string) => void
}

/** hub 页签条：只负责呈现与切换，选中态由 URL（tab/sub/view）唯一驱动 */
export function HubTabs({ items, activeKey, ariaLabel, variant = 'main', onChange }: HubTabsProps) {
  return (
    <nav className={`sp-hub-tabs sp-hub-tabs--${variant}`} aria-label={ariaLabel}>
      <div className="sp-hub-tabs__list" role="tablist" aria-label={ariaLabel}>
        {items.map((item) => {
          const active = item.key === activeKey
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              className={`sp-hub-tabs__tab${active ? ' is-active' : ''}`}
              onClick={() => onChange(item.key)}
            >
              {item.label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}

export default HubTabs
