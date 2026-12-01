# Spec Delta

## Purpose

定义前端 API Client——axios 实例配置、请求拦截器、响应拦截器、统一错误处理。

## ADDED Requirements

### Requirement: axios 实例与请求拦截器

系统 SHALL 创建 axios 实例（baseURL=/api），请求拦截器从 authStore 读取 access_token 并附加到请求头 Authorization: Bearer <token>。

#### Scenario: 请求附带 token

- **WHEN** 已登录用户发起 GET /api/plays/
- **THEN** 请求拦截器在 header 中附加 Authorization: Bearer <access_token>

### Requirement: 响应拦截器与错误处理

系统 SHALL 实现响应拦截器，统一处理错误：401 清除 token 并跳转 /login，403 提示无权限，500 提示服务器错误，网络错误提示网络异常。成功响应直接返回 response.data。

#### Scenario: 401 自动登出

- **WHEN** API 返回 401 Unauthorized（token 过期）
- **THEN** 响应拦截器清除 authStore token，跳转 /login

#### Scenario: 403 权限提示

- **WHEN** API 返回 403 Forbidden
- **THEN** 显示"无权限执行此操作"提示
