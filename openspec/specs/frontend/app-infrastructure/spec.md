# frontend/app-infrastructure Specification

## Purpose
定义前端路由系统、MainLayout 一级导航与入口分层、Vite 代理。

## Requirements

### Requirement: 路由入口与访客策略

系统 SHALL 使用 react-router-dom 的 `createBrowserRouter` 配置路由，页面按路由懒加载；外层 SHALL 挂载 `ProtectedRoute`。`ProtectedRoute` SHALL NOT 校验 `authStore.token` 或跳转 `/login`，而是渲染子路由并统一挂载全局 `AuthModal`，让受限操作按需弹出登录浮层。根路径 `/` SHALL 重定向 `/create`。旧公开区路由 `/explore`、`/watch/:playId`、`/login`、`/register` 与 `PublicLayout` SHALL NOT 作为可达路由存在；公开区样式 `src/pages/public/public.css` 保留但不进入入口导入图。系统 SHALL 以 `/plays`、`/assets`、`/settings`、`/admin` 作为一级目的地，旧路由按 `project-shell` 重定向表兼容。

#### Scenario: 访客打开根路径

- **WHEN** 未登录访客访问 `/`
- **THEN** 重定向到 `/create`
- **AND** 不强制跳转登录页

#### Scenario: 访客触发受限操作

- **WHEN** 未登录访客在受保护页面触发需要登录的入口或操作
- **THEN** 原地打开全局登录弹层
- **AND** 不整页跳转 `/login`

#### Scenario: 旧公开区链接

- **WHEN** 用户访问 `/explore` 或 `/watch/:playId`
- **THEN** 落入 `NotFound` 兜底页面

### Requirement: 路由系统

系统 SHALL 通过 `createBrowserRouter` 配置 MainLayout 下的页面路由、角色感知重定向与通配兜底。旧路由重定向 SHALL 只做路径/query 映射，不复制页面逻辑；目标页面继续执行自己的权限判断。`/ai-providers` SHALL 按角色分流：已登录平台管理员进入 `/admin?tab=ai-providers`，其他用户与访客进入 `/settings?tab=providers`。Phase 1 SHALL 保留 `/console/:playId` 路由作为队列 `/plays/:id?stage=runs` 的兼容桥接目标：`PlayDetailPage` 将 `?stage=runs` 重定向到 `/console/:id` 并保留 `action` 等其余 query（`action=review` 由控制台打开审核弹窗）；Phase 2 项目壳层落地 `runs` 阶段后移除桥接并将 `/console/:playId` 重定向到 `/plays/:id?stage=runs`。

#### Scenario: 旧路由重定向

- **WHEN** 用户访问 `/wallet` 或 `/console`
- **THEN** 分别重定向到 `/settings?tab=wallet` 与 `/plays?view=queue`

#### Scenario: AI 供应商角色分流

- **WHEN** 平台管理员访问 `/ai-providers`
- **THEN** 重定向到 `/admin?tab=ai-providers`
- **WHEN** 普通用户或未登录访客访问 `/ai-providers`
- **THEN** 重定向到 `/settings?tab=providers`

#### Scenario: 队列 runs 阶段兼容桥接

- **WHEN** 用户访问 `/plays/4?stage=runs&action=review`
- **THEN** Phase 1 兼容桥接重定向到 `/console/4?action=review`
- **AND** 控制台打开审核弹窗

### Requirement: 基础 Layout

系统 SHALL 实现 MainLayout 组件，包含侧栏导航、顶栏用户菜单、待办铃铛与内容区（`Outlet` + `Suspense` 渲染子路由页面）。侧栏一级导航 SHALL 按角色分层：普通创作者只显示「创作 / 作品 / 素材」；`is_platform_admin === true` 额外显示「管理」。账号菜单 SHALL 提供钱包（`/settings?tab=wallet`）、设置（`/settings`）与退出登录；移动端管理员的「管理」入口 SHALL 放在用户菜单。创作者一级导航 SHALL NOT 出现智能体配置、技能库、我的工具、工具市场、AI 供应商、策略实验、评估指标、数据看板、发布渠道、管理员审核、钱包管理等入口。侧栏菜单项 SHALL 高亮当前路由（`/console/*` 高亮「作品」，`/admin/*` 高亮「管理」）；待办铃铛 SHALL 保留。

#### Scenario: 普通创作者导航

- **WHEN** 普通创作者登录并进入受保护页面
- **THEN** 侧栏一级导航只有创作、作品、素材
- **AND** 不显示「管理」
- **AND** 账号菜单可进入钱包与设置

#### Scenario: 平台管理员导航

- **WHEN** `is_platform_admin` 为真的用户进入受保护页面
- **THEN** 侧栏显示创作、作品、素材、管理
- **AND** 点击「管理」进入 `/admin`

#### Scenario: 移动端管理员入口

- **WHEN** 平台管理员在手机视口打开用户菜单
- **THEN** 菜单包含「管理」入口
- **AND** 待办铃铛位于顶栏

### Requirement: Vite Proxy

系统 SHALL 在 vite.config.ts 中配置 proxy，将 /api 请求代理到后端 Django 开发服务器（http://localhost:8000），开发时前后端分离但无跨域问题。

#### Scenario: 开发时代理 API

- **WHEN** 前端发起 GET /api/plays/
- **THEN** Vite proxy 将请求转发到 http://localhost:8000/api/plays/
