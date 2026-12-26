import { BulbOutlined, FileTextOutlined, MessageOutlined, PlusOutlined, TeamOutlined, UnorderedListOutlined } from '@ant-design/icons'
import { Button, Tag, Tooltip } from 'antd'
import { Link } from 'react-router-dom'
import type { AssistantSession, TrustLevelInfo } from '@/types/assistant'
import type { Play } from '@/types/models'
import { getStatusMeta } from '@/utils/statusMap'

/** 工作区焦点：大纲或某一集 */
export type CanvasFocus = { type: 'outline' } | { type: 'episode'; id: number }

export interface StudioNavigatorProps {
  play: Play
  focus: CanvasFocus
  onFocus: (f: CanvasFocus) => void
  onMention: (key: string) => void
  sessions: AssistantSession[]
  sessionId: number | null
  running: boolean
  /** 信任分级（GET /assistant/trust/）；读取失败为 null，静默隐藏 */
  trust?: TrustLevelInfo | null
  onSelectSession: (id: number) => void
  onNewSession: () => void
}

const TRUST_META: Record<TrustLevelInfo['level'], { label: string; color: string }> = {
  cautious: { label: '谨慎', color: 'default' },
  standard: { label: '标准', color: 'blue' },
  trusted: { label: '可信', color: 'green' },
}

const fmtTime = (iso: string) => {
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 左栏：短剧结构（点击在工作区打开，@ 按钮插入引用）+ 会话历史 */
export function StudioNavigator(props: StudioNavigatorProps) {
  const { play, focus, onFocus, onMention, sessions, sessionId, running, trust, onSelectSession, onNewSession } = props
  const episodes = [...play.episodes].sort((a, b) => a.episode_number - b.episode_number)

  const row = (key: string, active: boolean, icon: React.ReactNode, label: string, meta: React.ReactNode, open: () => void, mention: string) => (
    <li key={key} className={`sp-nav__row${active ? ' is-active' : ''}`}>
      <button type="button" className="sp-nav__main" aria-current={active ? 'true' : undefined} onClick={open}>
        <span className="sp-nav__icon" aria-hidden="true">
          {icon}
        </span>
        <span className="sp-nav__label">{label}</span>
        {meta}
      </button>
      <Tooltip title="在对话中引用">
        <button type="button" className="sp-nav__at" aria-label={`引用 ${label}`} onClick={() => onMention(mention)}>
          @
        </button>
      </Tooltip>
    </li>
  )

  return (
    <nav className="sp-nav" aria-label="短剧结构与会话">
      <section className="sp-nav__section">
        <h2 className="sp-nav__heading">结构</h2>
        <ul className="sp-nav__list">
          {row('outline', focus.type === 'outline', <UnorderedListOutlined />, '分集大纲', null, () => onFocus({ type: 'outline' }), 'outline')}
          {episodes.map((ep) => {
            const st = getStatusMeta(ep.status)
            return row(
              `ep-${ep.id}`,
              focus.type === 'episode' && focus.id === ep.id,
              <FileTextOutlined />,
              `第 ${ep.episode_number} 集${ep.title && ep.title !== `第${ep.episode_number}集` ? ` · ${ep.title}` : ''}`,
              <span className={`sp-nav__status sp-tone--${st.tone}`}>{st.label}</span>,
              () => onFocus({ type: 'episode', id: ep.id }),
              `ep:${ep.episode_number}`,
            )
          })}
        </ul>
      </section>

      {play.characters.length > 0 && (
        <section className="sp-nav__section">
          <h2 className="sp-nav__heading">角色</h2>
          <ul className="sp-nav__chips">
            {play.characters.map((c) => (
              <li key={c.id}>
                <button type="button" className="sp-nav__chip" aria-label={`引用角色 ${c.name}`} onClick={() => onMention(`char:${c.id}`)}>
                  <TeamOutlined aria-hidden="true" /> {c.name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="sp-nav__section">
        <h2 className="sp-nav__heading">灵感</h2>
        <ul className="sp-nav__list">
          <li className="sp-nav__row">
            {/* 带 play 深链：灵感库「全部」范围下并入本剧灵感 */}
            <Link to={`/inspirations?play=${play.id}&scope=all`} className="sp-nav__main sp-nav__link" aria-label="灵感库">
              <span className="sp-nav__icon" aria-hidden="true">
                <BulbOutlined />
              </span>
              <span className="sp-nav__label">灵感库</span>
            </Link>
          </li>
        </ul>
      </section>

      <section className="sp-nav__section sp-nav__section--grow">
        <div className="sp-nav__heading-row">
          <h2 className="sp-nav__heading">会话</h2>
          <Tooltip title={running ? '本轮结束后可新建' : '新会话'}>
            <Button size="small" type="text" icon={<PlusOutlined />} aria-label="新会话" disabled={running} onClick={onNewSession} />
          </Tooltip>
        </div>
        {sessions.length === 0 ? (
          <p className="sp-nav__empty">还没有会话，发送第一条消息即可开始。</p>
        ) : (
          <ul className="sp-nav__list">
            {sessions.map((s) => (
              <li key={s.id} className={`sp-nav__row${s.id === sessionId ? ' is-active' : ''}`}>
                <button type="button" className="sp-nav__main" aria-current={s.id === sessionId ? 'true' : undefined} onClick={() => onSelectSession(s.id)}>
                  <span className="sp-nav__icon" aria-hidden="true">
                    <MessageOutlined />
                  </span>
                  <span className="sp-nav__label">{s.title || '未命名会话'}</span>
                  <span className="sp-nav__time sp-num">{fmtTime(s.updated_at)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {trust && (
        <section className="sp-nav__section">
          <h2 className="sp-nav__heading">信任分级</h2>
          <div className="sp-nav__trust">
            <Tag color={TRUST_META[trust.level].color}>{TRUST_META[trust.level].label}</Tag>
            <span className="sp-num">{Math.round(trust.trust_score * 100)}%</span>
          </div>
          <p className="sp-nav__empty">
            信任分由提案采纳自动累积；达到阈值后，高置信度提案可能自动应用。
          </p>
        </section>
      )}
    </nav>
  )
}
