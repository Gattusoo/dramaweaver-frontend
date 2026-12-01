# frontend/api-client Specification

## Purpose
定义前端 API Client——axios 实例配置、请求拦截器、响应拦截器、统一错误处理。

## Requirements

### Requirement: axios 实例与请求拦截器

系统 SHALL 创建 axios 实例（baseURL=/api），请求拦截器从 authStore 读取 access_token 并附加到请求头 Authorization: Bearer <token>。

#### Scenario: 请求附带 token

- **WHEN** 已登录用户发起 GET /api/plays/
- **THEN** 请求拦截器在 header 中附加 Authorization: Bearer <access_token>

### Requirement: 响应拦截器与错误处理

系统 SHALL 实现响应拦截器，统一处理错误：401 清除 token 并跳转 /login，403 提示无权限，500 提示服务器错误，网络错误提示网络异常。成功响应直接返回 response.data。

后端在 HTTP 2xx 下仍可能返回业务错误（统一信封 `code` 非成功值）。系统 SHALL 在此类响应上按与 HTTP 错误响应相同的规则规整响应体——`detail` 取信封 `msg`，信封 `data` 的字段与顶层附加字段（如 `status`、`reason`、`errors`）一并展开——再以错误形式拒绝请求，使调用方的错误处理与消息提取不依赖响应到达的是哪条分支。规整逻辑 SHALL 只有一处，不因响应来自成功分支还是失败分支而不同。

#### Scenario: 401 自动登出

- **WHEN** API 返回 401 Unauthorized（token 过期）
- **THEN** 响应拦截器清除 authStore token，跳转 /login

#### Scenario: 403 权限提示

- **WHEN** API 返回 403 Forbidden
- **THEN** 显示"无权限执行此操作"提示

#### Scenario: 2xx 业务错误

- **WHEN** API 返回 HTTP 200，但信封 `code` 非成功值且 `msg` 为「提案已处理」
- **THEN** 请求以错误形式拒绝，错误响应体中 `detail` 为「提案已处理」
- **AND** 信封 `data` 中的字段与顶层附加字段（如 `status`）可在同一响应体上直接读到，无需调用方解包

#### Scenario: 2xx 业务错误携带字段校验

- **WHEN** API 返回 HTTP 200，信封 `code` 非成功值且 `data.errors` 含字段错误
- **THEN** 调用方按既有规则从错误响应体提取首条字段错误文案
