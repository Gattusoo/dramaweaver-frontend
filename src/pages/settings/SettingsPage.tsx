import { ApiOutlined, AppstoreOutlined, KeyOutlined, LogoutOutlined, RightOutlined, UserOutlined } from '@ant-design/icons'
import { Avatar, Button, Card, Tag } from 'antd'
import { Link } from 'react-router-dom'
import { USE_MOCK } from '@/api/client'
import { PageHeader } from '@/components/ui/PageHeader'
import { useLogout } from '@/hooks/useLogout'
import { useAuthStore } from '@/stores/authStore'
import './settings.css'

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user)
  const logout = useLogout()

  return (
    <>
      <PageHeader title="设置" subtitle="账号与开发联调配置" />
      <div className="sp-settings">
        {/* 左侧：账号身份主卡 */}
        <section className="sp-settings__identity">
          <div className="sp-settings__identity-head">
            <Avatar size={64} icon={<UserOutlined />} style={{ background: 'var(--sp-color-primary)', color: 'var(--sp-color-on-primary)' }} />
            <div className="sp-settings__identity-name">{user?.username ?? '-'}</div>
            <div className="sp-settings__identity-email sp-muted">{user?.email || '未绑定邮箱'}</div>
            {user && (
              <Tag {...(user.is_platform_admin ? { color: 'gold' } : {})} style={{ marginTop: 8 }}>
                {user.is_platform_admin ? '平台管理员' : '普通用户'}
              </Tag>
            )}
          </div>
          <div className="sp-settings__identity-meta">
            <div className="sp-settings__identity-row">
              <span className="sp-muted">用户 ID</span>
              <span className="sp-num">{user?.id ?? '-'}</span>
            </div>
          </div>
          <Button danger icon={<LogoutOutlined />} onClick={() => { void logout() }} block>
            退出登录
          </Button>
        </section>

        {/* 右侧：配置区 */}
        <div className="sp-settings__main">
          <Card
            variant="outlined"
            title={
              <span>
                <ApiOutlined aria-hidden="true" /> 接口模式
              </span>
            }
          >
            <div className="sp-settings__config-list">
              <div className="sp-settings__config-row">
                <span className="sp-muted">当前模式</span>
                {USE_MOCK ? <Tag color="warning">Mock 数据</Tag> : <Tag color="success">真实后端</Tag>}
              </div>
              <div className="sp-settings__config-row">
                <span className="sp-muted">API 前缀</span>
                <code className="sp-mono">/api</code>
              </div>
              <div className="sp-settings__config-row">
                <span className="sp-muted">开发代理</span>
                <code className="sp-mono">http://localhost:8000</code>
              </div>
            </div>
            <div className="sp-settings__hint">
              编辑 <code className="sp-mono">.env.development</code>，设置{' '}
              <code className="sp-mono">VITE_USE_MOCK={USE_MOCK ? 'false' : 'true'}</code> 后重启 dev server。
            </div>
          </Card>

          <Card
            variant="outlined"
            title={
              <span>
                <KeyOutlined aria-hidden="true" /> 我的凭证
              </span>
            }
          >
            <p className="sp-muted" style={{ margin: '0 0 12px', fontSize: 13 }}>
              用户自建供应商的 API Key 只写不读，仅本人可见；平台供应商使用平台 Key，无需在此配置。
            </p>
            <Link to="/settings?tab=providers&sub=credentials" className="sp-settings__link-row">
              管理凭证 <RightOutlined aria-hidden="true" />
            </Link>
          </Card>

          <Card
            variant="outlined"
            title={
              <span>
                <AppstoreOutlined aria-hidden="true" /> 开发工具
              </span>
            }
          >
            <Link to="/dev/components" className="sp-settings__link-row">
              组件预览页（/dev/components） <RightOutlined aria-hidden="true" />
            </Link>
          </Card>
        </div>
      </div>
    </>
  )
}
