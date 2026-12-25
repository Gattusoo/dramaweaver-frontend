# frontend/publication-dashboard Specification

## Purpose
定义前端发布汇总看板——发布状态汇总、按渠道分组统计；作为管理 hub 的数据看板视图渲染。

## Requirements

### Requirement: 发布状态汇总

系统 SHALL 在管理 hub 的 `/admin?tab=dashboard&view=publication` 渲染发布看板（仅平台管理员；嵌入时不渲染独立 PageHeader），调用 GET /api/analytics/publications/summary/ 获取数据，展示 StatCard 总览（已发布数/审核中数/被拒数）和按渠道分组的统计表格。旧 `/dashboard/publication` SHALL 重定向到该地址。

#### Scenario: 查看发布汇总

- **WHEN** admin 访问 `/admin?tab=dashboard&view=publication`
- **THEN** 展示 [已发布250/审核中20/被拒30] StatCard + 按渠道分组表格（抖音150/快手100/...）

#### Scenario: 旧发布看板路由

- **WHEN** admin 访问 `/dashboard/publication`
- **THEN** 重定向到 `/admin?tab=dashboard&view=publication`
