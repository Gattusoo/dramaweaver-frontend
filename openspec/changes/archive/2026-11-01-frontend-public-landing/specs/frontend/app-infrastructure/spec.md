# Spec Delta

## Purpose

调整路由：根路径改为公开首页，新增公开区路由，登录后的默认去向改为后台短剧列表。

## ADDED Requirements

<!-- openspec/specs 下尚无 app-infrastructure 主规格（前序 change 未归档），按 ADDED 记录；归档 frontend-foundation 后可改为 MODIFIED -->

### Requirement: 公开区与受保护区路由

系统 SHALL 区分公开路由与受保护路由。公开路由：`/`、`/explore`、`/watch/:playId`、`/login`、`/register`，使用 PublicLayout（登录、注册除外）。受保护路由使用 MainLayout，未登录访问时跳转 `/login?redirect=…`。根路径 `/` SHALL NOT 重定向到后台页面。

#### Scenario: 未登录访问后台

- **WHEN** 未登录用户打开 `/plays`
- **THEN** 跳转 `/login?redirect=%2Fplays`

#### Scenario: 登录后默认去向

- **WHEN** 用户从 `/login`（无 redirect 参数）登录成功
- **THEN** 跳转 `/plays`

#### Scenario: 后台回到首页

- **WHEN** 已登录用户点击后台侧边栏 Logo
- **THEN** 打开公开首页 `/`
