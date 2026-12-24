import { MessageOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useNavigate } from 'react-router-dom'
import type { Play } from '@/types/models'

export interface AssistantEntryProps {
  play: Play
  /** 预置引用（如审核某一集时传 ep:3），进入工作台后自动出现在输入框上方 */
  mention?: string | undefined
}

/** 页头「创作助手」按钮：进入该短剧的创作工作台 /studio/:playId */
export function AssistantEntry({ play, mention }: AssistantEntryProps) {
  const navigate = useNavigate()
  const to = `/studio/${play.id}${mention ? `?mention=${encodeURIComponent(mention)}` : ''}`
  return (
    <Button icon={<MessageOutlined />} onClick={() => { void navigate(to) }}>
      创作助手
    </Button>
  )
}
