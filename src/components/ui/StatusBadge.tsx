import {
  CheckCircleFilled,
  ClockCircleOutlined,
  CloseCircleFilled,
  EyeOutlined,
  LoadingOutlined,
  MinusCircleOutlined,
  SyncOutlined,
} from '@ant-design/icons'
import { Tag } from 'antd'
import { getStatusMeta, type StatusTone } from '@/utils/statusMap'

export interface StatusBadgeProps {
  status: string
  size?: 'small' | 'default'
}

const TONE_STYLE: Record<StatusTone, { color: string; icon: React.ReactNode }> = {
  default: { color: 'default', icon: <MinusCircleOutlined /> },
  processing: { color: 'processing', icon: <SyncOutlined spin /> },
  warning: { color: 'warning', icon: <LoadingOutlined /> },
  success: { color: 'success', icon: <CheckCircleFilled /> },
  error: { color: 'error', icon: <CloseCircleFilled /> },
  review: { color: 'cyan', icon: <EyeOutlined /> },
}

/** 状态徽章：颜色 + 图标 + 文字三重表达，不单靠颜色传递含义 */
export function StatusBadge({ status, size = 'default' }: StatusBadgeProps) {
  const meta = getStatusMeta(status)
  const tone = TONE_STYLE[meta.tone]
  const icon = status === 'PENDING' || status === 'QUEUED' ? <ClockCircleOutlined /> : tone.icon
  return (
    <Tag
      color={tone.color}
      icon={<span aria-hidden="true">{icon}</span>}
      className={size === 'small' ? 'sp-badge sp-badge--sm' : 'sp-badge'}
    >
      {meta.label}
    </Tag>
  )
}

export default StatusBadge
