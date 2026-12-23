import { ArrowLeftOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useNavigate } from 'react-router-dom'

export interface PageHeaderProps {
  title: React.ReactNode
  subtitle?: React.ReactNode
  /** 返回目标路由；传入则显示返回按钮 */
  backTo?: string
  extra?: React.ReactNode
  children?: React.ReactNode
  /** 标题左侧的可选媒体（如作品封面缩略图） */
  media?: React.ReactNode
}

/** 页面标题区：每页唯一 h1，主操作放在 extra 右侧 */
export function PageHeader({ title, subtitle, backTo, extra, children, media }: PageHeaderProps) {
  const navigate = useNavigate()
  return (
    <header className="sp-page-header">
      <div className="sp-page-header__row">
        <div className="sp-page-header__title">
          {backTo && (
            <Button type="text" icon={<ArrowLeftOutlined />} aria-label="返回" onClick={() => { void navigate(backTo) }} />
          )}
          {media}
          <div>
            <h1>{title}</h1>
            {subtitle && <div className="sp-page-header__subtitle">{subtitle}</div>}
          </div>
        </div>
        {extra && <div className="sp-page-header__extra">{extra}</div>}
      </div>
      {children}
    </header>
  )
}

export default PageHeader
