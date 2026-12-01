# Proposal

## Why

前端项目当前仅有 Vite + React 19 脚手架，无路由、无鉴权、无 API 对接。需要搭建完整的前端基础设施：路由系统、JWT 鉴权流程、API Client、全局状态管理，为后续业务页面提供地基。

## What Changes

- 安装核心依赖：react-router-dom、axios、zustand、antd（UI 组件库）
- 配置路由系统（公开路由 + 受保护路由）
- 实现 JWT 鉴权流程：登录页、注册页、token 存储、路由守卫
- 实现 API Client：axios 实例、请求拦截器（附带 token）、响应拦截器（错误处理、token 刷新）
- 实现 Zustand 全局 store：authStore（用户信息 + token）、全局错误处理
- 搭建项目目录结构：pages / components / stores / api / hooks / types
- 实现基础 Layout：侧边栏导航 + 顶栏 + 内容区

## Capabilities

### New Capabilities

- `frontend/app-infrastructure`: 应用基础设施——Vite 配置优化、项目目录结构、路由系统（公开路由 + 受保护路由 + 路由守卫）、基础 Layout（侧边栏 + 顶栏 + 内容区）
- `frontend/auth-integration`: 鉴权集成——登录页、注册页、JWT token 存储（localStorage）、authStore（Zustand）、路由守卫（未登录跳转登录页）、登出
- `frontend/api-client`: API Client——axios 实例配置、请求拦截器（附带 Bearer token）、响应拦截器（统一错误处理、401 跳登录、token 刷新）

### Modified Capabilities

无（全新前端项目）

## Impact

- **依赖**: react-router-dom, axios, zustand, antd, @ant-design/icons
- **代码**: src/router/, src/stores/, src/api/, src/layouts/, src/pages/auth/
- **配置**: vite.config.ts（proxy 代理后端 API）、tsconfig.json（路径别名 @/）
- **对接**: 后端 backend-auth-permissions 的 /api/auth/ 端点
