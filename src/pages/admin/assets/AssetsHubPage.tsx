import { useSearchParams } from 'react-router-dom'
import { HubTabs, type HubTabItem } from '@/components/ui/HubTabs'
import LoginPrompt from '@/components/ui/LoginPrompt'
import { useAuthStore } from '@/stores/authStore'
import AssetLibraryPage from '@/pages/admin/assets/AssetLibraryPage'
import VoiceProfilePage from '@/pages/admin/assets/VoiceProfilePage'

type AssetsTab = 'public' | 'voices'

const TABS: HubTabItem[] = [
  { key: 'public', label: '公共素材' },
  { key: 'voices', label: '声线' },
]

const isAssetsTab = (value: string | null): value is AssetsTab => value === 'public' || value === 'voices'

/** 素材 hub：公共素材与声线两 tab；项目资产留在项目 assets 阶段 */
export default function AssetsHubPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const token = useAuthStore((s) => s.token)
  const rawTab = searchParams.get('tab')
  const tab: AssetsTab = isAssetsTab(rawTab) ? rawTab : 'public'

  const changeTab = (key: string) => {
    if (!isAssetsTab(key)) return
    const params = new URLSearchParams(searchParams)
    params.set('tab', key)
    setSearchParams(params, { replace: true })
  }

  if (!token) {
    return <LoginPrompt title="素材" description="登录后查看公共素材库与声线目录。" />
  }

  return (
    <>
      <HubTabs items={TABS} activeKey={tab} ariaLabel="素材分区" onChange={changeTab} />
      {tab === 'public' ? <AssetLibraryPage /> : <VoiceProfilePage />}
    </>
  )
}
