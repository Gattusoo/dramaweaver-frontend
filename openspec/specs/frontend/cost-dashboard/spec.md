# frontend/cost-dashboard Specification

## Purpose
定义前端费用分析看板——按 Play 聚合费用、按供应商/模型分组统计、时间范围筛选、生产统计；作为管理 hub 的数据看板视图渲染。

## Requirements

### Requirement: 费用总览

系统 SHALL 在管理 hub 的 `/admin?tab=dashboard&view=cost` 渲染费用看板（仅平台管理员；嵌入时不渲染独立 PageHeader），顶部展示总费用、本月费用，以及按 provider_type（LLM/TTS/IMAGE/VIDEO）分组的费用 StatCard。旧 `/dashboard/cost` SHALL 重定向到该地址。

#### Scenario: 查看费用总览

- **WHEN** admin 访问 `/admin?tab=dashboard&view=cost`
- **THEN** 展示总费用 StatCard + 按 type 分组的费用卡片
- **AND** 页面不出现独立 PageHeader 或第二套看板页签

#### Scenario: 旧费用看板路由

- **WHEN** admin 访问 `/dashboard/cost`
- **THEN** 重定向到 `/admin?tab=dashboard&view=cost`

### Requirement: 按供应商和模型分组

系统 SHALL 在费用看板展示两个表格：按供应商分组（名称/调用次数/总费用/平均费用）和按模型分组。数据来自 GET /api/analytics/cost/by-provider/ 和 GET /api/analytics/cost/by-model/。支持时间范围筛选（antd RangePicker）。

#### Scenario: 按供应商查看

- **WHEN** admin 查看按供应商表格
- **THEN** 表格展示 [{provider: DeepSeek, call_count: 500, total_cost: 15.00, avg_cost: 0.03}, ...]

### Requirement: 生产统计

系统 SHALL 在管理 hub 的 `/admin?tab=dashboard&view=production` 渲染生产统计看板（仅平台管理员；嵌入时不渲染独立 PageHeader），展示 StatCard：总 Play 数、已完成数、进行中数、平均生成时长、平均每 Play 费用。数据来自 GET /api/analytics/production/stats/。旧 `/dashboard/production` SHALL 重定向到该地址。

#### Scenario: 查看生产统计

- **WHEN** admin 访问 `/admin?tab=dashboard&view=production`
- **THEN** 展示 [总数50/完成30/进行中15/平均2.5h/平均125.50 CNY] 的 StatCard 网格
