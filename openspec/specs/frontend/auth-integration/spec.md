# frontend/auth-integration Specification

## Purpose
定义前端鉴权集成——登录页、注册页、JWT token 存储、authStore、路由守卫、登出。

## Requirements

### Requirement: 登录页

系统 SHALL 实现登录页面，包含 username 和 password 输入表单，提交后调用后端 POST /api/auth/login/，成功后将 access_token 和 refresh_token 存入 authStore 和 localStorage，跳转回来源路由或首页。

#### Scenario: 登录成功

- **WHEN** 用户输入正确的 username 和 password 并提交
- **THEN** 调用 /api/auth/login/，存储 token，跳转到首页或来源路由

#### Scenario: 登录失败

- **WHEN** 用户输入错误的 password
- **THEN** 表单显示"用户名或密码错误"

### Requirement: 注册页

系统 SHALL 实现注册页面，包含 username、password、email 输入表单，提交后调用 POST /api/auth/register/，成功后自动登录并跳转首页。

#### Scenario: 注册成功

- **WHEN** 用户填写注册表单并提交
- **THEN** 调用 /api/auth/register/，获得 token，自动登录跳转首页

### Requirement: authStore 与 token 持久化

系统 SHALL 使用 Zustand 实现 authStore，存储 token、refreshToken、user 信息。token SHALL 持久化到 localStorage，应用启动时从 localStorage 恢复。登出时清除 localStorage 和 store。

#### Scenario: 刷新页面保持登录

- **WHEN** 用户已登录，刷新页面
- **THEN** authStore 从 localStorage 恢复 token，用户保持登录状态

#### Scenario: 登出

- **WHEN** 用户点击登出按钮
- **THEN** 调用 /api/auth/logout/，清除 localStorage token，authStore 重置，跳转 /login
