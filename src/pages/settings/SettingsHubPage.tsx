import { useSearchParams } from 'react-router-dom'
import { HubTabs, type HubTabItem } from '@/components/ui/HubTabs'
import LoginPrompt from '@/components/ui/LoginPrompt'
import { useAuthStore } from '@/stores/authStore'
import AgentConfigListPage from '@/pages/console/agent-configs/AgentConfigListPage'
import AIProviderPage from '@/pages/console/ai-providers/AIProviderPage'
import EvaluationPage from '@/pages/console/assistant/EvaluationPage'
import ExperimentsPage from '@/pages/console/assistant/ExperimentsPage'
import SkillsPage from '@/pages/console/assistant/SkillsPage'
import ToolMarketplacePage from '@/pages/console/assistant/ToolMarketplacePage'
import ToolsPage from '@/pages/console/assistant/ToolsPage'
import CredentialsPage from '@/pages/settings/CredentialsPage'
import SettingsPage from '@/pages/settings/SettingsPage'
import WalletPage from '@/pages/wallet/WalletPage'

type SettingsTab = 'account' | 'wallet' | 'providers' | 'assistant' | 'tools'

const TABS: HubTabItem[] = [
  { key: 'account', label: '账号' },
  { key: 'wallet', label: '钱包' },
  { key: 'providers', label: '供应商与凭证' },
  { key: 'assistant', label: '智能体' },
  { key: 'tools', label: '工具' },
]

const SUB_TABS: Partial<Record<SettingsTab, HubTabItem[]>> = {
  providers: [
    { key: 'custom', label: '自定义供应商' },
    { key: 'credentials', label: '我的凭证' },
  ],
  assistant: [
    { key: 'agent-configs', label: '智能体配置' },
    { key: 'skills', label: '技能库' },
    { key: 'experiments', label: '策略实验' },
    { key: 'evaluation', label: '评估指标' },
  ],
  tools: [
    { key: 'mine', label: '我的工具' },
    { key: 'marketplace', label: '工具市场' },
  ],
}

const isSettingsTab = (value: string | null): value is SettingsTab =>
  value === 'account' || value === 'wallet' || value === 'providers' || value === 'assistant' || value === 'tools'

/** 设置 hub：只渲染 tab 栏，子页面保留自己的 PageHeader；tab/sub 由 URL 唯一驱动 */
export default function SettingsHubPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const token = useAuthStore((s) => s.token)
  const rawTab = searchParams.get('tab')
  const tab: SettingsTab = isSettingsTab(rawTab) ? rawTab : 'account'
  const subItems = SUB_TABS[tab]
  const rawSub = searchParams.get('sub')
  const sub = subItems
    ? rawSub !== null && subItems.some((item) => item.key === rawSub)
      ? rawSub
      : subItems[0]?.key ?? ''
    : ''

  const writeQuery = (nextTab: SettingsTab, nextSub?: string) => {
    const params = new URLSearchParams(searchParams)
    params.set('tab', nextTab)
    if (nextSub) params.set('sub', nextSub)
    else params.delete('sub')
    setSearchParams(params, { replace: true })
  }

  const changeTab = (key: string) => {
    if (!isSettingsTab(key)) return
    writeQuery(key, SUB_TABS[key]?.[0]?.key)
  }

  if (!token) {
    return <LoginPrompt title="设置" description="登录后管理账号、钱包、供应商凭证、智能体配置与工具。" />
  }

  return (
    <>
      <HubTabs items={TABS} activeKey={tab} ariaLabel="设置分区" onChange={changeTab} />
      {subItems && (
        <HubTabs
          items={subItems}
          activeKey={sub}
          ariaLabel={tab === 'providers' ? '供应商与凭证子分区' : tab === 'assistant' ? '智能体子分区' : '工具子分区'}
          variant="sub"
          onChange={(key) => writeQuery(tab, key)}
        />
      )}
      {tab === 'account' && <SettingsPage />}
      {tab === 'wallet' && <WalletPage />}
      {tab === 'providers' && (sub === 'credentials' ? <CredentialsPage /> : <AIProviderPage mode="custom" />)}
      {tab === 'assistant' && sub === 'skills' && <SkillsPage />}
      {tab === 'assistant' && sub === 'experiments' && <ExperimentsPage />}
      {tab === 'assistant' && sub === 'evaluation' && <EvaluationPage />}
      {tab === 'assistant' && sub !== 'skills' && sub !== 'experiments' && sub !== 'evaluation' && <AgentConfigListPage />}
      {tab === 'tools' && (sub === 'marketplace' ? <ToolMarketplacePage /> : <ToolsPage />)}
    </>
  )
}
