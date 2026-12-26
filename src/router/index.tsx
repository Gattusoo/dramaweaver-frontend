import { lazy } from 'react'
import { createBrowserRouter, Navigate, RouterProvider, useParams } from 'react-router-dom'
import MainLayout from '@/layouts/MainLayout'
import { useAuthStore } from '@/stores/authStore'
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

/** /ai-providers 角色分流：管理员进管理 hub，普通用户/访客进设置 hub（访客由 hub 给登录提示，不发供应商请求） */
function AIProvidersRedirect() {
  const user = useAuthStore((s) => s.user)
  const token = useAuthStore((s) => s.token)
  if (token && user?.is_platform_admin) return <Navigate to="/admin?tab=ai-providers" replace />
  return <Navigate to="/settings?tab=providers" replace />
}

/** /dashboard/:view 旧链接 → 管理 hub 看板视图 */
function DashboardRedirect() {
  const { view } = useParams()
  return <Navigate to={`/admin?tab=dashboard&view=${view ?? 'provider'}`} replace />
}

// 按路由拆分代码
const NotFound = lazy(() => import('@/pages/NotFoundPage'))

const CreateHome = lazy(() => import('@/pages/create/CreateHomePage'))
const PlayList = lazy(() => import('@/pages/admin/plays/PlayListPage'))
const PlayDetail = lazy(() => import('@/pages/admin/plays/PlayDetailPage'))
const EpisodeEditor = lazy(() => import('@/pages/admin/episodes/EpisodeEditorPage'))
const PlayAccess = lazy(() => import('@/pages/admin/plays/PlayAccessPage'))
const Subtitles = lazy(() => import('@/pages/distribution/SubtitlePage'))
const EpisodeOutputs = lazy(() => import('@/pages/distribution/EpisodeOutputsPage'))
const Publications = lazy(() => import('@/pages/distribution/PublicationPage'))
const AgentConfigEditor = lazy(() => import('@/pages/console/agent-configs/AgentConfigEditorPage'))
const GenerationConsole = lazy(() => import('@/pages/console/generation/GenerationConsolePage'))
const Studio = lazy(() => import('@/pages/studio/StudioPage'))
const Inspirations = lazy(() => import('@/pages/inspirations/InspirationsPage'))
const SettingsHub = lazy(() => import('@/pages/settings/SettingsHubPage'))
const AdminHub = lazy(() => import('@/pages/admin/AdminHubPage'))
const AssetsHub = lazy(() => import('@/pages/admin/assets/AssetsHubPage'))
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
          { path: 'distribution-channels', element: <Navigate to="/admin?tab=channels" replace /> },
          { path: 'assets', element: <AssetsHub /> },
          { path: 'asset-library', element: <Navigate to="/assets?tab=public" replace /> },
          { path: 'voice-profiles', element: <Navigate to="/assets?tab=voices" replace /> },

          { path: 'settings', element: <SettingsHub /> },
          { path: 'settings/credentials', element: <Navigate to="/settings?tab=providers&sub=credentials" replace /> },
          { path: 'wallet', element: <Navigate to="/settings?tab=wallet" replace /> },
          { path: 'agent-configs', element: <Navigate to="/settings?tab=assistant&sub=agent-configs" replace /> },
          { path: 'agent-configs/:id', element: <AgentConfigEditor /> },
          { path: 'assistant/skills', element: <Navigate to="/settings?tab=assistant&sub=skills" replace /> },
          { path: 'assistant/experiments', element: <Navigate to="/settings?tab=assistant&sub=experiments" replace /> },
          { path: 'assistant/evaluation', element: <Navigate to="/settings?tab=assistant&sub=evaluation" replace /> },
          { path: 'assistant/tools', element: <Navigate to="/settings?tab=tools&sub=mine" replace /> },
          { path: 'assistant/tools/marketplace', element: <Navigate to="/settings?tab=tools&sub=marketplace" replace /> },
          { path: 'assistant/tools/reviews', element: <Navigate to="/admin?tab=tool-reviews" replace /> },
          { path: 'ai-providers', element: <AIProvidersRedirect /> },
          { path: 'admin', element: <AdminHub /> },
          { path: 'admin/review', element: <Navigate to="/admin?tab=review" replace /> },
          { path: 'admin/wallets', element: <Navigate to="/admin?tab=wallets" replace /> },
          { path: 'console', element: <Navigate to="/plays?view=queue" replace /> },
          { path: 'console/:playId', element: <GenerationConsole /> },
          { path: 'studio/:playId', element: <Studio /> },
          { path: 'inspirations', element: <Inspirations /> },

          { path: 'dashboard', element: <Navigate to="/admin?tab=dashboard&view=provider" replace /> },
          { path: 'dashboard/:view', element: <DashboardRedirect /> },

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
