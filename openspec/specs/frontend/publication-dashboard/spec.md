# frontend/publication-dashboard Specification

## Purpose
定义前端发布汇总看板——发布状态汇总、按渠道分组统计。

## Requirements

### Requirement: 发布状态汇总

系统 SHALL 实现发布看板（/dashboard/publication），调用 GET /api/analytics/publications/summary/ 获取数据，展示 StatCard 总览（已发布数/审核中数/被拒数）和按渠道分组的统计表格。

#### Scenario: 查看发布汇总

- **WHEN** admin 访问 /dashboard/publication
- **THEN** 展示 [已发布250/审核中20/被拒30] StatCard + 按渠道分组表格（抖音150/快手100/...）
