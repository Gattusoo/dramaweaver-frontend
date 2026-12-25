import { useLocation } from 'react-router-dom'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { useAuthModalStore } from '@/stores/authModalStore'

export interface LoginPromptProps {
  title: string
  description: string
}

/** 访客访问需要登录的 hub / 页面时的提示：不挂载会发 token 请求的子页 */
export function LoginPrompt({ title, description }: LoginPromptProps) {
  const openAuth = useAuthModalStore((s) => s.openModal)
  const location = useLocation()
  return (
    <>
      <PageHeader title={title} />
      <EmptyState
        title="请先登录"
        description={description}
        actionText="登录"
        onAction={() => openAuth('scan', `${location.pathname}${location.search}`)}
      />
    </>
  )
}

export default LoginPrompt
