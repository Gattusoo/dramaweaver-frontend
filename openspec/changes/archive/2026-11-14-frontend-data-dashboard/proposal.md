# Proposal

## Why

B 端平台需要数据看板来监控 AI 供应商健康状态、统计费用支出、追踪生产进度和发布状态。数据看板帮助管理员及时发现供应商故障、控制成本、了解生产效率。

## What Changes

- 实现供应商健康看板（熔断器状态、成功率、延迟、降级事件日志）
- 实现费用分析看板（按 Play/供应商/模型 聚合费用，费用趋势图）
- 实现生产统计看板（短剧数量、成功率、平均耗时）
- 实现发布状态汇总（已发布/审核中/被拒，按渠道分组）

## Capabilities

### New Capabilities

- `frontend/provider-dashboard`: 供应商看板——provider 健康状态列表（熔断器三态、成功率、平均延迟、当前限流）、降级事件日志时间线
- `frontend/cost-dashboard`: 费用看板——按 Play 聚合总费用、按供应商/模型分组统计、费用趋势、生产统计（数量/成功率/平均耗时）
- `frontend/publication-dashboard`: 发布看板——发布状态汇总（已发布/审核中/被拒数量）、按渠道分组统计

### Modified Capabilities

无

## Impact

- **代码**: src/pages/dashboard/provider/, src/pages/dashboard/cost/, src/pages/dashboard/publication/
- **对接**: 后端 GET /api/ai-gateway/status/、GET /api/analytics/* 端点
- **前置**: frontend-foundation, frontend-common-components
