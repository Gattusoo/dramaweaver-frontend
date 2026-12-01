# Tasks

## 1. 安装依赖

- [x] 1.1 npm install react-router-dom axios zustand antd @ant-design/icons
- [x] 1.2 配置 tsconfig.json 路径别名（@/ -> src/）
- [x] 1.3 配置 vite.config.ts proxy（/api -> localhost:8000）

## 2. API Client

- [x] 2.1 创建 src/api/client.ts（axios 实例，baseURL=/api）
- [x] 2.2 实现请求拦截器（附加 Bearer token）
- [x] 2.3 实现响应拦截器（错误处理、401 跳登录）
- [x] 2.4 创建 src/api/auth.ts（login/register/refresh/logout/me）

## 3. 状态管理

- [x] 3.1 创建 src/stores/authStore.ts（token, user, login, logout）
- [x] 3.2 token 持久化到 localStorage
- [x] 3.3 应用启动时从 localStorage 恢复 token

## 4. 路由系统

- [x] 4.1 创建 src/router/index.tsx
- [x] 4.2 定义公开路由（/login, /register）
- [x] 4.3 定义受保护路由（/, /plays, /console 等）
- [x] 4.4 实现路由守卫（ProtectedRoute 组件）
- [x] 4.5 更新 src/main.tsx 引入 RouterProvider

## 5. 鉴权页面

- [x] 5.1 实现登录页（表单 + 调用 login API + 存 token）
- [x] 5.2 实现注册页（表单 + 调用 register API）
- [x] 5.3 登录成功后跳转回原路由或首页

## 6. 基础 Layout

- [x] 6.1 实现 MainLayout（antd Layout: Sider + Header + Content）
- [x] 6.2 侧边栏导航菜单（作品管理/智能体配置/AI供应商/控制台/看板/设置）
- [x] 6.3 顶栏（用户信息 + 登出按钮）
- [x] 6.4 内容区（Outlet 渲染子路由）

## 7. 类型定义

- [x] 7.1 创建 src/types/api.ts（后端 API 响应类型）
- [x] 7.2 创建 src/types/models.ts（Play/Episode/Asset 等实体类型）

## 8. 验证

- [x] 8.1 npm run dev 启动验证页面渲染
- [x] 8.2 测试登录流程（对接后端 /api/auth/login/）
- [x] 8.3 测试路由守卫（未登录访问受保护路由跳转登录）
- [x] 8.4 测试 token 持久化（刷新页面保持登录）

## 依赖关系

- 无前端前置依赖（前端第一个 change）
- 后端依赖: backend-auth-permissions 的 API

> 2026-11-14 任务状态回填：本变更全部任务此前已随代码完成（client/组件/页面均已存在且 build 通过），tasks.md 勾选未同步，今日逐条核对现存代码后全量勾选。手测项（登录流、组件预览页、列表筛选）经 mock 模式与 tests/browser_smoke.mjs 验证；对接真实后端的项在 2026-11-03/2026-11-11 联调中验证（见 shortplayweb 前端记忆：信封解封、start 链路 6/6）。
