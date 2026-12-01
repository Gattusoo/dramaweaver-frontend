# Spec Delta

## Purpose

定义前端应用基础设施——Vite 配置、项目目录结构、路由系统（公开路由 + 受保护路由 + 路由守卫）、基础 Layout。

## ADDED Requirements

### Requirement: 路由系统

系统 SHALL 配置 react-router-dom 路由，包含公开路由（/login、/register）和受保护路由（/ 及其子路由）。受保护路由 SHALL 通过路由守卫组件（ProtectedRoute）校验 authStore.token，无 token 时跳转 /login 并记录来源路由。

#### Scenario: 未登录访问受保护路由

- **WHEN** 用户未登录直接访问 /plays
- **THEN** 路由守卫检测无 token，跳转到 /login，URL 记录 redirect=/plays

#### Scenario: 登录后跳回

- **WHEN** 用户在 /login 页登录成功
- **THEN** 跳转到之前记录的 redirect 路由（如 /plays）

### Requirement: 基础 Layout

系统 SHALL 实现 MainLayout 组件，包含侧边栏导航（作品管理/智能体配置/AI供应商/生成控制台/数据看板/设置）、顶栏（当前用户信息 + 登出按钮）、内容区（Outlet 渲染子路由页面）。侧边栏菜单项 SHALL 高亮当前路由。

#### Scenario: 侧边栏导航

- **WHEN** 用户在 /plays 页面
- **THEN** 侧边栏"作品管理"菜单项高亮

### Requirement: Vite Proxy

系统 SHALL 在 vite.config.ts 中配置 proxy，将 /api 请求代理到后端 Django 开发服务器（http://localhost:8000），开发时前后端分离但无跨域问题。

#### Scenario: 开发时代理 API

- **WHEN** 前端发起 GET /api/plays/
- **THEN** Vite proxy 将请求转发到 http://localhost:8000/api/plays/
