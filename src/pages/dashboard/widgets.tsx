import { Skeleton } from 'antd'
import { Fragment } from 'react'

/**
 * 数据看板通用部件（借鉴 Vercel Analytics / Linear Insights / Grafana Stat 面板）：
 * - KpiStrip：一条横带，指标之间用细分隔线，不再一格一卡片
 * - Panel：统一的面板外壳（标题 + 右侧元信息）
 * - RankBars：横向排名条，数值、占比文字常显，不只靠颜色
 * - StageFlow：阶段流，节点间用箭头标出流向
 */

export interface Kpi {
  label: string
  value: React.ReactNode
  unit?: string | undefined
  /** 小圆点颜色，表示该指标的语义 */
  tone?: string
  note?: React.ReactNode
  /** 主指标：更宽、字号更大 */
  hero?: boolean
}

export function KpiStrip({ items, loading }: { items: Kpi[]; loading?: boolean }) {
  return (
    <dl className="dw-kpis">
      {items.map((k) => (
        <div key={k.label} className={k.hero ? 'is-hero' : undefined}>
          <dt>
            {k.tone && <i style={{ background: k.tone }} aria-hidden="true" />}
            {k.label}
          </dt>
          <dd>
            {loading ? (
              <Skeleton.Input active size="small" style={{ width: 96, minWidth: 0 }} />
            ) : (
              <>
                <span className="dw-kpis__value sp-num">{k.value}</span>
                {k.unit && <span className="dw-kpis__unit">{k.unit}</span>}
              </>
            )}
          </dd>
          {k.note && !loading && <div className="dw-kpis__note">{k.note}</div>}
        </div>
      ))}
    </dl>
  )
}

export function Panel({ title, extra, children, className, flush }: { title: React.ReactNode; extra?: React.ReactNode; children: React.ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={`dw-panel${flush ? ' is-flush' : ''}${className ? ` ${className}` : ''}`}>
      <header className="dw-panel__head">
        <h2>{title}</h2>
        {extra && <div className="dw-panel__extra">{extra}</div>}
      </header>
      <div className="dw-panel__body">{children}</div>
    </section>
  )
}

export interface RankItem {
  key: string
  label: React.ReactNode
  value: number
  display: string
  sub?: React.ReactNode
  color?: string | undefined
}

export function RankBars({ items, empty = '暂无数据' }: { items: RankItem[]; empty?: string }) {
  if (!items.length) return <p className="dw-empty">{empty}</p>
  const max = Math.max(...items.map((i) => i.value), 0)
  const total = items.reduce((s, i) => s + i.value, 0)
  return (
    <ol className="dw-rank">
      {items.map((it, i) => {
        const share = total ? (it.value / total) * 100 : 0
        return (
          <li key={it.key}>
            <span className="dw-rank__no sp-num" aria-hidden="true">
              {String(i + 1).padStart(2, '0')}
            </span>
            <div className="dw-rank__main">
              <div className="dw-rank__row">
                <span className="dw-rank__label">{it.label}</span>
                <span className="dw-rank__value sp-num">{it.display}</span>
              </div>
              <div className="dw-rank__track" aria-hidden="true">
                <span style={{ width: `${max ? (it.value / max) * 100 : 0}%`, background: it.color ?? 'var(--sp-color-primary)' }} />
              </div>
              <div className="dw-rank__sub">
                {it.sub}
                <span className="sp-num">占 {share.toFixed(1)}%</span>
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export interface Stage {
  key: string
  label: string
  value: number
  color: string
  hint?: string
}

/** 阶段流：每个阶段一个节点（大数字 + 占比），节点间箭头；branch 为终点分叉（如 发布 / 被拒） */
export function StageFlow({ stages, total, unit }: { stages: Stage[]; total: number; unit: string }) {
  return (
    <ol className="dw-flow">
      {stages.map((s, i) => (
        <Fragment key={s.key}>
          {i > 0 && <li className="dw-flow__arrow" aria-hidden="true" />}
          <li className="dw-flow__stage" style={{ '--dw-c': s.color } as React.CSSProperties}>
            <span className="dw-flow__label">{s.label}</span>
            <span className="dw-flow__value sp-num">
              {s.value}
              <small>{unit}</small>
            </span>
            <span className="dw-flow__bar" aria-hidden="true">
              <i style={{ width: `${total ? (s.value / total) * 100 : 0}%` }} />
            </span>
            <span className="dw-flow__pct sp-num">{total ? ((s.value / total) * 100).toFixed(1) : '0.0'}%</span>
            {s.hint && <span className="dw-flow__hint">{s.hint}</span>}
          </li>
        </Fragment>
      ))}
    </ol>
  )
}

/** 粗占比条 + 图例（图例常显数值与占比，满足不只靠颜色区分） */
export function ShareBar({ parts, unit = '', format }: { parts: { key: string; label: string; value: number; color: string }[]; unit?: string; format?: (v: number) => string }) {
  const total = parts.reduce((s, p) => s + p.value, 0)
  const fmt = format ?? ((v: number) => `${v}${unit}`)
  return (
    <div className="dw-share">
      <div className="dw-share__bar" role="img" aria-label={parts.map((p) => `${p.label} ${fmt(p.value)}，${total ? ((p.value / total) * 100).toFixed(1) : 0}%`).join('；')}>
        {parts.map((p) => (p.value > 0 ? <span key={p.key} style={{ flexGrow: p.value, background: p.color }} /> : null))}
      </div>
      <ul className="dw-share__legend">
        {parts.map((p) => (
          <li key={p.key}>
            <i style={{ background: p.color }} aria-hidden="true" />
            <span>{p.label}</span>
            <span className="sp-num dw-share__abs">{fmt(p.value)}</span>
            <b className="sp-num">占 {total ? ((p.value / total) * 100).toFixed(1) : '0.0'}%</b>
          </li>
        ))}
      </ul>
    </div>
  )
}
