import { useSearchParams } from 'react-router-dom'
import { HubTabs, type HubTabItem } from '@/components/ui/HubTabs'
import AdminRequired from '@/components/ui/AdminRequired'
import LoginPrompt from '@/components/ui/LoginPrompt'
import { useAuthStore } from '@/stores/authStore'
import AdminReviewPage from '@/pages/admin/plays/AdminReviewPage'
import AdminWalletsPage from '@/pages/admin/wallets/AdminWalletsPage'
import AIProviderPage from '@/pages/console/ai-providers/AIProviderPage'
import ToolReviewPage from '@/pages/console/assistant/ToolReviewPage'
import { DashboardTabs } from '@/pages/dashboard/DashboardTabs'
import CostDashboardPage from '@/pages/dashboard/cost/CostDashboardPage'
import ProductionDashboardPage from '@/pages/dashboard/production/ProductionDashboardPage'
import ProviderDashboardPage from '@/pages/dashboard/provider/ProviderDashboardPage'
import PublicationDashboardPage from '@/pages/dashboard/publication/PublicationDashboardPage'
import ChannelPage from '@/pages/distribution/ChannelPage'

type AdminTab = 'review' | 'wallets' | 'channels' | 'ai-providers' | 'tool-reviews' | 'dashboard'
type DashboardView = 'provider' | 'cost' | 'production' | 'publication'

const TABS: HubTabItem[] = [
  { key: 'review', label: '管理员审核' },
  { key: 'wallets', label: '钱包管理' },
  { key: 'channels', label: '发布渠道' },
  { key: 'ai-providers', label: '平台供应商' },
  { key: 'tool-reviews', label: '工具审核' },
  { key: 'dashboard', label: '数据看板' },
]

const isAdminTab = (value: string | null): value is AdminTab =>
  value === 'review' ||
  value === 'wallets' ||
  value === 'channels' ||
  value === 'ai-providers' ||
  value === 'tool-reviews' ||
  value === 'dashboard'

const isDashboardView = (value: string | null): value is DashboardView =>
  value === 'provider' || value === 'cost' || value === 'production' || value === 'publication'

/** 管理 hub（仅平台管理员）：只渲染 tab 栏，子页面保留自己的 PageHeader；看板嵌入后由 hub 提供切换条 */
export default function AdminHubPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const token = useAuthStore((s) => s.token)
  const user = useAuthStore((s) => s.user)
  const rawTab = searchParams.get('tab')
  const tab: AdminTab = isAdminTab(rawTab) ? rawTab : 'review'
  const rawView = searchParams.get('view')
  const view: DashboardView = isDashboardView(rawView) ? rawView : 'provider'

  const writeQuery = (nextTab: AdminTab, nextView?: DashboardView) => {
    const params = new URLSearchParams(searchParams)
    params.set('tab', nextTab)
    if (nextView) params.set('view', nextView)
    else params.delete('view')
    setSearchParams(params, { replace: true })
  }

  const changeTab = (key: string) => {
    if (!isAdminTab(key)) return
    writeQuery(key, key === 'dashboard' ? view : undefined)
  }

  if (!token) {
    return <LoginPrompt title="管理" description="登录平台管理员账号后使用审核、钱包、渠道与数据看板。" />
  }
  if (!user?.is_platform_admin) {
    return <AdminRequired />
  }

  return (
    <>
      <HubTabs items={TABS} activeKey={tab} ariaLabel="管理分区" onChange={changeTab} />
      {tab === 'review' && <AdminReviewPage />}
      {tab === 'wallets' && <AdminWalletsPage />}
      {tab === 'channels' && <ChannelPage />}
      {tab === 'ai-providers' && <AIProviderPage mode="platform" />}
      {tab === 'tool-reviews' && <ToolReviewPage />}
      {tab === 'dashboard' && (
        <>
          <DashboardTabs />
          {view === 'provider' && <ProviderDashboardPage embedded />}
          {view === 'cost' && <CostDashboardPage embedded />}
          {view === 'production' && <ProductionDashboardPage embedded />}
          {view === 'publication' && <PublicationDashboardPage embedded />}
        </>
      )}
    </>
  )
}
