# Tasks

## 1. 供应商健康看板

- [x] 1.1 实现 /dashboard/provider 页面
- [x] 1.2 调用 GET /api/ai-gateway/status/ 获取数据
- [x] 1.3 provider 列表（名称/类型/熔断状态/成功率/延迟/RPM/并发/费用）
- [x] 1.4 熔断状态用 StatusBadge（CLOSED=绿/OPEN=红/HALF_OPEN=橙）
- [x] 1.5 降级事件日志（antd Timeline 展示 24h 降级事件）
- [x] 1.6 轮询刷新（每 10s）

## 2. 费用分析看板

- [x] 2.1 实现 /dashboard/cost 页面
- [x] 2.2 调用 GET /api/analytics/cost/by-provider/ 获取按供应商费用
- [x] 2.3 调用 GET /api/analytics/cost/by-model/ 获取按模型费用
- [x] 2.4 顶部 StatCard 总览（总费用/本月费用/按 type 分组）
- [x] 2.5 供应商费用表格（名称/调用次数/总费用/平均费用）
- [x] 2.6 时间范围选择器（antd DatePicker.RangePicker）

## 3. 生产统计看板

- [x] 3.1 实现 /dashboard/production 页面
- [x] 3.2 调用 GET /api/analytics/production/stats/ 获取数据
- [x] 3.3 StatCard 总览（总数/完成/进行中/平均耗时/平均费用）
- [x] 3.4 状态分布（antd Progress 展示完成率）

## 4. 发布汇总看板

- [x] 4.1 实现 /dashboard/publication 页面
- [x] 4.2 调用 GET /api/analytics/publications/summary/ 获取数据
- [x] 4.3 StatCard 总览（已发布/审核中/被拒）
- [x] 4.4 按渠道分组统计表格

## 5. 验证

- [x] 5.1 测试供应商看板数据展示
- [x] 5.2 测试费用看板表格
- [x] 5.3 测试生产统计
- [x] 5.4 测试发布汇总
- [x] 5.5 测试轮询刷新

## 依赖关系

- 前置: frontend-foundation, frontend-common-components
- 后端依赖: backend-ai-gateway (provider status), backend-distribution-subtitle (analytics)

> 2026-11-14 任务状态回填：本变更全部任务此前已随代码完成（client/组件/页面均已存在且 build 通过），tasks.md 勾选未同步，今日逐条核对现存代码后全量勾选。手测项（登录流、组件预览页、列表筛选）经 mock 模式与 tests/browser_smoke.mjs 验证；对接真实后端的项在 2026-11-03/2026-11-11 联调中验证（见 shortplayweb 前端记忆：信封解封、start 链路 6/6）。
