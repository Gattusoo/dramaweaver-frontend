import {
  AppstoreOutlined,
  AudioOutlined,
  AuditOutlined,
  BarChartOutlined,
  BellOutlined,
  BranchesOutlined,
  CloudServerOutlined,
  CloudUploadOutlined,
  ControlOutlined,
  ExperimentOutlined,
  FolderOpenOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  LineChartOutlined,
  LoginOutlined,
  LogoutOutlined,
  MessageOutlined,
  ReadOutlined,
  RightOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  ShopOutlined,
  ThunderboltOutlined,
  ToolOutlined,
  UserOutlined,
  WalletOutlined,
} from '@ant-design/icons'
import { Avatar, Dropdown, Grid, Popover, Tooltip, type MenuProps } from 'antd'
import { Suspense, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { PageLoading } from '@/components/ui/PageLoading'
import { useLogout } from '@/hooks/useLogout'
import { useRequest } from '@/hooks/useRequest'
import { useAuthModalStore } from '@/stores/authModalStore'
import { useAuthStore } from '@/stores/authStore'
import { playsApi } from '@/api/plays'
import { REVIEW_POINT_LABEL, REVIEW_POINT_OF, isPausedStatus } from '@/utils/statusMap'
import type { Play } from '@/types/models'

/** 主导航（即梦式展开侧栏）：创作类入口常驻，管理类收进底部「管理」 */
const RAIL = [
  { to: '/create', icon: <ThunderboltOutlined />, label: '创作' },
  { to: '/plays', icon: <AppstoreOutlined />, label: '作品' },
  { to: '/studio', icon: <MessageOutlined />, label: '助手' },
  { to: '/asset-library', icon: <FolderOpenOutlined />, label: '素材' },
  { to: '/voice-profiles', icon: <AudioOutlined />, label: '声线' },
  { to: '/console', icon: <ControlOutlined />, label: '队列' },
]

const ADMIN = [
  { to: '/publications', icon: <CloudUploadOutlined />, label: '发布记录' },
  { to: '/distribution-channels', icon: <CloudServerOutlined />, label: '发布渠道', adminOnly: true },
  { to: '/admin/review', icon: <SafetyCertificateOutlined />, label: '管理员审核', adminOnly: true },
  { to: '/admin/wallets', icon: <WalletOutlined />, label: '钱包管理', adminOnly: true },
  { to: '/agent-configs', icon: <ExperimentOutlined />, label: '智能体配置' },
  { to: '/assistant/skills', icon: <ReadOutlined />, label: '技能库' },
  { to: '/assistant/experiments', icon: <BranchesOutlined />, label: '策略实验' },
  { to: '/assistant/evaluation', icon: <LineChartOutlined />, label: '评估指标' },
  { to: '/assistant/tools', icon: <ToolOutlined />, label: '我的工具' },
  { to: '/assistant/tools/marketplace', icon: <ShopOutlined />, label: '工具市场' },
  { to: '/assistant/tools/reviews', icon: <AuditOutlined />, label: '工具审核', adminOnly: true },
  { to: '/ai-providers', icon: <CloudServerOutlined />, label: 'AI 供应商' },
  { to: '/dashboard/provider', icon: <BarChartOutlined />, label: '数据看板' },
]

const isUnder = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`)

/** 待办浮层里每项的确认动作文案 */
const REVIEW_ACTION: Record<string, string> = {
  OUTLINE: '审阅大纲',
  EPISODE_SCRIPT: '审阅剧本',
  ASSETS: '审阅素材',
}

/** 待办入口：铃铛 + 角标 + 点击展开浮层（桌面在侧栏底部，手机在顶栏）。
 *  数据只在此拉取一次，浮层复用同一份 pending，避免重复请求。 */
function InboxRailItem({ phone = false }: { phone?: boolean }) {
  const token = useAuthStore((s) => s.token)
  const navigate = useNavigate()
  const { data } = useRequest(() => (token ? playsApi.list() : Promise.resolve([])), [token], { manual: !token })
  const pending = (data ?? []).filter((p) => isPausedStatus(p.status))
  const [open, setOpen] = useState(false)
  const content = (
    <div className="sp-inbox__panel">
      <div className="sp-inbox__head">待你确认{pending.length > 0 ? ` (${pending.length})` : ''}</div>
      {pending.length === 0 ? (
        <p className="sp-inbox__empty">没有待处理的事项。</p>
      ) : (
        <ul className="sp-inbox">
          {pending.map((p: Play) => {
            const rp = REVIEW_POINT_OF[p.status]
            return (
              <li key={p.id} className="sp-inbox__item">
                <div className="sp-inbox__meta">
                  <span className="sp-inbox__title">{p.title}</span>
                  <span className="sp-inbox__stage">{rp ? REVIEW_POINT_LABEL[rp] : '待审核'}</span>
                </div>
                <button
                  type="button"
                  className="sp-inbox__go"
                  onClick={() => { setOpen(false); navigate(`/console/${p.id}`) }}
                >
                  {rp ? REVIEW_ACTION[rp] ?? '去审核' : '去审核'}
                  <RightOutlined aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
  const btn = (
    <button
      type="button"
      className={`sp-rail__item${open ? ' is-active' : ''}${phone ? ' sp-inbox--phone' : ''}`}
      aria-label={pending.length > 0 ? `待办（${pending.length} 条待确认）` : '待办'}
    >
      <span className="sp-rail__icon sp-rail__icon--inbox" aria-hidden="true">
        <BellOutlined />
        {pending.length > 0 && <span className="sp-inbox__badge">{pending.length}</span>}
      </span>
      {!phone && <span className="sp-rail__label">待办</span>}
    </button>
  )
  return (
    <Popover
      trigger="click"
      placement={phone ? 'bottomRight' : 'rightBottom'}
      arrow={false}
      open={open}
      onOpenChange={setOpen}
      content={content}
      rootClassName="sp-inbox-pop"
    >
      {btn}
    </Popover>
  )
}

/** 品牌标识：胶片板造型，与「创作」导航的闪电图标拉开，不再重复 */
function BrandMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 8.5 5.6 3.8 20 5.4 18.4 10.1Z" fill="rgba(255,255,255,0.85)" />
      <path d="m5.6 3.8 3 .5-1.5 4.4-3-.5Zm6 1 3 .5-1.5 4.4-3-.5Zm6 1 2.4.3-1.6 4.5-2.4-.3Z" fill="#121316" />
      <rect x="4" y="10" width="16" height="10" rx="2" fill="#fff" />
      <path d="m10 13 5 2.5-5 2.5Z" fill="#d9a441" />
    </svg>
  )
}

export default function MainLayout() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const screens = Grid.useBreakpoint()
  const isPhone = !screens.md
  const [railCollapsed, setRailCollapsed] = useState(false)
  const user = useAuthStore((s) => s.user)
  const token = useAuthStore((s) => s.token)
  const openAuth = useAuthModalStore((s) => s.openModal)
  const logout = useLogout()

  // 未登录访客可浏览本布局（参照可灵：未登录能进看内容），但点创作/管理/设置等受限入口时弹登录
  const goNav = (to: string) => {
    if (!token) return openAuth('scan', to)
    navigate(to)
  }

  // 平台管理员标记（后端 2026-11-16 退役全局角色）：只解锁管理入口，不赋予剧内业务权限
  const visibleAdmin = ADMIN.filter((item) => !item.adminOnly || user?.is_platform_admin)
  // 取最长匹配：/assistant/tools/marketplace 同时命中 /assistant/tools，菜单只高亮最具体的一项
  const activeAdminItem = [...visibleAdmin]
    .filter((a) => isUnder(pathname, a.to) || (a.to.startsWith('/dashboard') && pathname.startsWith('/dashboard')))
    .sort((a, b) => b.to.length - a.to.length)[0]
  const adminActive = Boolean(activeAdminItem)
  const adminMenu: MenuProps['items'] = visibleAdmin.map((a) => ({ key: a.to, icon: a.icon, label: a.label, onClick: () => goNav(a.to) }))

  const userMenu: MenuProps['items'] = user
    ? [
        { key: 'name', label: <span className="sp-muted">{user.username}</span>, disabled: true },
        { type: 'divider' },
        // 手机上没有侧栏，管理项放进用户菜单
        ...(isPhone ? [...(adminMenu ?? []), { type: 'divider' as const }] : []),
        { key: 'wallet', icon: <WalletOutlined />, label: '钱包', onClick: () => goNav('/wallet') },
        { key: 'settings', icon: <SettingOutlined />, label: '账号设置', onClick: () => goNav('/settings') },
        { key: 'logout', icon: <LogoutOutlined />, label: '退出登录', danger: true, onClick: logout },
      ]
    : [
        // 未登录访客：手机号验证码登录（首次自动注册），单一入口
        { key: 'login', icon: <LoginOutlined />, label: '登录 / 注册', onClick: () => openAuth('scan') },
      ]

  const bleed = /^\/studio\/\d+/.test(pathname)

  return (
    <div className={`sp-shell${isPhone ? ' is-phone' : ''}`}>
      <a className="sp-skip-link" href="#main-content">
        跳到主要内容
      </a>

      {/* 即梦真实结构：桌面端 240px 图标+文字侧栏，品牌与折叠按钮同在侧栏头部；可收成窄轨 */}
      <nav className={`sp-rail${railCollapsed ? ' is-collapsed' : ''}`} aria-label="主导航">
        {!isPhone && (
          <div className="sp-rail__header">
            <Link to="/" className="sp-rail__brand" aria-label="短剧工坊首页">
              <span className="sp-brand__logo" aria-hidden="true">
                <BrandMark />
              </span>
              <span className="sp-rail__brand-name">短剧工坊</span>
            </Link>
            <button
              type="button"
              className="sp-rail__toggle"
              aria-label={railCollapsed ? '展开侧栏' : '收起侧栏'}
              title={railCollapsed ? '展开侧栏' : '收起侧栏'}
              onClick={() => setRailCollapsed((collapsed) => !collapsed)}
            >
              {railCollapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
            </button>
          </div>
        )}
        <ul className="sp-rail__list">
          {RAIL.map((r) => {
            const active = isUnder(pathname, r.to)
            const item = (
              <button
                type="button"
                className={`sp-rail__item${active ? ' is-active' : ''}`}
                aria-label={r.label}
                onClick={() => goNav(r.to)}
              >
                {/* 未登录点这里弹登录（创作/作品/助手等受限入口），已登录正常导航 */}
                <span className="sp-rail__icon" aria-hidden="true">
                  {r.icon}
                </span>
                {(!railCollapsed || isPhone) && <span className="sp-rail__label">{r.label}</span>}
              </button>
            )
            return (
              <li key={r.to}>
                {!isPhone && railCollapsed ? <Tooltip title={r.label} placement="right" mouseEnterDelay={0.25}>{item}</Tooltip> : item}
              </li>
            )
          })}
        </ul>
        {!isPhone && (
          <div className="sp-rail__foot">
            {/* 待办收件箱：铃铛 + 角标，点击展开浮层 */}
            <InboxRailItem />
            <Dropdown menu={{ items: adminMenu, selectedKeys: activeAdminItem ? [activeAdminItem.to] : [] }} trigger={['click']} placement="topLeft">
              {railCollapsed ? (
                <Tooltip title="管理" placement="right" mouseEnterDelay={0.25}>
                  <button type="button" className={`sp-rail__item${adminActive ? ' is-active' : ''}`} aria-label="管理" aria-haspopup="menu">
                    <span className="sp-rail__icon" aria-hidden="true"><ToolOutlined /></span>
                  </button>
                </Tooltip>
              ) : (
                <button type="button" className={`sp-rail__item${adminActive ? ' is-active' : ''}`} aria-label="管理" aria-haspopup="menu">
                  <span className="sp-rail__icon" aria-hidden="true"><ToolOutlined /></span>
                  <span className="sp-rail__label">管理</span>
                </button>
              )}
            </Dropdown>
          </div>
        )}
      </nav>

      <div className="sp-shell__main">
        <header className="sp-topbar">
          {isPhone && (
            <Link to="/" className="sp-topbar__brand">
              <span className="sp-topbar__brand-mark" aria-hidden="true"><BrandMark /></span>
              短剧工坊
            </Link>
          )}
          {!isPhone && <div />}

          <div className="sp-topbar__actions">
            {/* 手机端：底部图标条弹浮层体验差，待办入口放在顶栏头像旁 */}
            {isPhone && token && <InboxRailItem phone />}
            <Dropdown menu={{ items: userMenu }} trigger={['click']} placement="bottomRight">
              <button type="button" className="sp-topbar__user" aria-label={`用户菜单：${user?.username ?? '未登录'}`}>
                <Avatar size={28} icon={<UserOutlined />} style={{ background: 'var(--sp-gradient-brand)' }} />
              </button>
            </Dropdown>
          </div>
        </header>
        {/* 创作工作台占满内容区、各栏独立滚动，去掉页面内边距与最大宽度 */}
        <main id="main-content" tabIndex={-1} className={`sp-content${bleed ? ' sp-content--bleed' : ''}`}>
          <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  )
}
