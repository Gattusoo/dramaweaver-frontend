import { lazy } from 'react'
import { createBrowserRouter, Navigate, RouterProvider, useParams } from 'react-router-dom'
import MainLayout from '@/layouts/MainLayout'
import ProtectedRoute from './ProtectedRoute'

/** 根路径：无论登录与否都进创作工作台（未登录可浏览，受限操作按需弹登录）。 */
function RootRedirect() {
  return <Navigate to="/create" replace />
}

/** 旧独立编辑页已并入详情页设置抽屉，重定向回详情 */
function PlayEditRedirect() {
  const { id } = useParams()
  return <Navigate to={`/plays/${id}`} replace />
}

// 按路由拆分代码
const NotFound = lazy(() => import('@/pages/NotFoundPage'))

const CreateHome = lazy(() => import('@/pages/create/CreateHomePage'))
const PlayList = lazy(() => import('@/pages/admin/plays/PlayListPage'))
const PlayDetail = lazy(() => import('@/pages/admin/plays/PlayDetailPage'))
const EpisodeEditor = lazy(() => import('@/pages/admin/episodes/EpisodeEditorPage'))
const AssetLibrary = lazy(() => import('@/pages/admin/assets/AssetLibraryPage'))
const VoiceProfiles = lazy(() => import('@/pages/admin/assets/VoiceProfilePage'))
const PlayAccess = lazy(() => import('@/pages/admin/plays/PlayAccessPage'))
const AdminReview = lazy(() => import('@/pages/admin/plays/AdminReviewPage'))
const AdminWallets = lazy(() => import('@/pages/admin/wallets/AdminWalletsPage'))
const Wallet = lazy(() => import('@/pages/wallet/WalletPage'))
const Subtitles = lazy(() => import('@/pages/distribution/SubtitlePage'))
const EpisodeOutputs = lazy(() => import('@/pages/distribution/EpisodeOutputsPage'))
const Publications = lazy(() => import('@/pages/distribution/PublicationPage'))
const DistributionChannels = lazy(() => import('@/pages/distribution/ChannelPage'))

const AgentConfigList = lazy(() => import('@/pages/console/agent-configs/AgentConfigListPage'))
const AgentConfigEditor = lazy(() => import('@/pages/console/agent-configs/AgentConfigEditorPage'))
const Skills = lazy(() => import('@/pages/console/assistant/SkillsPage'))
const Experiments = lazy(() => import('@/pages/console/assistant/ExperimentsPage'))
const Evaluation = lazy(() => import('@/pages/console/assistant/EvaluationPage'))
const Tools = lazy(() => import('@/pages/console/assistant/ToolsPage'))
const ToolMarketplace = lazy(() => import('@/pages/console/assistant/ToolMarketplacePage'))
const ToolReview = lazy(() => import('@/pages/console/assistant/ToolReviewPage'))
const AIProviders = lazy(() => import('@/pages/console/ai-providers/AIProviderPage'))
const ConsoleIndex = lazy(() => import('@/pages/console/generation/ConsoleIndexPage'))
const GenerationConsole = lazy(() => import('@/pages/console/generation/GenerationConsolePage'))
const Studio = lazy(() => import('@/pages/studio/StudioPage'))

const ProviderDashboard = lazy(() => import('@/pages/dashboard/provider/ProviderDashboardPage'))
const CostDashboard = lazy(() => import('@/pages/dashboard/cost/CostDashboardPage'))
const ProductionDashboard = lazy(() => import('@/pages/dashboard/production/ProductionDashboardPage'))
const PublicationDashboard = lazy(() => import('@/pages/dashboard/publication/PublicationDashboardPage'))

const Settings = lazy(() => import('@/pages/settings/SettingsPage'))
const Credentials = lazy(() => import('@/pages/settings/CredentialsPage'))
const ComponentsPreview = lazy(() => import('@/pages/dev/ComponentsPreviewPage'))

const router = createBrowserRouter([
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: '/',
        element: <MainLayout />,
        children: [
          { index: true, element: <RootRedirect /> },
          { path: 'create', element: <CreateHome /> },
          { path: 'plays', element: <PlayList /> },
          // 新建已合并到 /create（高级设置折叠面板），/plays/new 重定向兼容旧链接
          { path: 'plays/new', element: <Navigate to="/create" replace /> },
          { path: 'plays/:id', element: <PlayDetail /> },
          // 编辑已并入详情页的设置抽屉，旧编辑路由重定向回详情
          { path: 'plays/:id/edit', element: <PlayEditRedirect /> },
          { path: 'plays/:id/episodes/:episodeId', element: <EpisodeEditor /> },
          { path: 'plays/:id/access', element: <PlayAccess /> },
          { path: 'plays/:id/episodes/:episodeId/subtitles', element: <Subtitles /> },
          { path: 'plays/:id/episodes/:episodeId/outputs', element: <EpisodeOutputs /> },
          { path: 'publications', element: <Publications /> },
          { path: 'distribution-channels', element: <DistributionChannels /> },
          { path: 'asset-library', element: <AssetLibrary /> },
          { path: 'voice-profiles', element: <VoiceProfiles /> },

          { path: 'agent-configs', element: <AgentConfigList /> },
          { path: 'agent-configs/:id', element: <AgentConfigEditor /> },
          { path: 'assistant/skills', element: <Skills /> },
          { path: 'assistant/experiments', element: <Experiments /> },
          { path: 'assistant/evaluation', element: <Evaluation /> },
          { path: 'assistant/tools', element: <Tools /> },
          { path: 'assistant/tools/marketplace', element: <ToolMarketplace /> },
          { path: 'assistant/tools/reviews', element: <ToolReview /> },
          { path: 'ai-providers', element: <AIProviders /> },
          { path: 'admin/review', element: <AdminReview /> },
          { path: 'admin/wallets', element: <AdminWallets /> },
          { path: 'wallet', element: <Wallet /> },
          { path: 'console', element: <ConsoleIndex /> },
          { path: 'console/:playId', element: <GenerationConsole /> },
          { path: 'studio/:playId', element: <Studio /> },

          { path: 'dashboard', element: <Navigate to="/dashboard/provider" replace /> },
          { path: 'dashboard/provider', element: <ProviderDashboard /> },
          { path: 'dashboard/cost', element: <CostDashboard /> },
          { path: 'dashboard/production', element: <ProductionDashboard /> },
          { path: 'dashboard/publication', element: <PublicationDashboard /> },

          { path: 'settings', element: <Settings /> },
          { path: 'settings/credentials', element: <Credentials /> },
          { path: 'dev/components', element: <ComponentsPreview /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
])

/** 路由入口：仅导出组件以满足 Fast Refresh；路由表本身保持模块私有。 */
export function AppRouter() {
  return <RouterProvider router={router} />
}
