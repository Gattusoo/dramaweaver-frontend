import { InboxOutlined } from '@ant-design/icons'
import { Button } from 'antd'

export interface EmptyStateProps {
  title: string
  description?: string
  icon?: React.ReactNode
  actionText?: string | undefined
  onAction?: (() => void) | undefined
}

export function EmptyState({ title, description, icon, actionText, onAction }: EmptyStateProps) {
  return (
    <div className="sp-empty" role="status">
      <div className="sp-empty__icon" aria-hidden="true">
        {icon ?? <InboxOutlined />}
      </div>
      <p className="sp-empty__title">{title}</p>
      {description && <p className="sp-empty__desc">{description}</p>}
      {actionText && onAction && (
        <Button type="primary" onClick={onAction}>
          {actionText}
        </Button>
      )}
    </div>
  )
}

export default EmptyState
