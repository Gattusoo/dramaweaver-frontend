# Tasks

> **状态：superseded（2026-12-18 归档）**：所依赖的后端 `2026-11-29-backend-harness-observability` 已由后端 D-036（2026-12-16）废弃并删除（恢复点 `532f839`），`/replay` 与 metrics API 不存在。本 change 未实施且不再计划实施；`[-]` = 不适用（保留原文供追溯）。运行摘要如需展示，另立消费 `2026-11-29-backend-harness-event-journal` 的 `GET /api/assistant/runs/{run_id}/`、`/events/?after_seq=` 的 change。
> 迁移来源：后端 `2026-11-29-backend-harness-observability` 原任务 7.4（2026-12-02 迁入）。

## 1. 契约与类型

- [-] 1.1 逐项登记回放载荷与指标字段：回放时间线（事件、工具调用、审批、计划步骤、压缩）、`after_seq`、类型过滤、`step_id`；指标维度白名单、时间/工具/模型分组、400 维度错误
- [-] 1.2 新增 `src/types/observability.ts`：`RunReplay`、`ReplayItem`、`MetricSummary`、`MetricQuery`；字段与后端序列化器逐键对齐
- [-] 1.3 新增 `src/api/observability.ts`：回放、指标汇总；统一错误信封与 400 维度错误
- [-] 1.4 mock：回放时间线（含审批/压缩/计划步骤）、`after_seq` 增量、类型过滤、step 聚焦、指标空数据与维度 400

## 2. 回放页

- [-] 2.1 回放页按 run 渲染统一时间线；事件类型有稳定标签，审批显示决策与 hash，不显示参数正文
- [-] 2.2 类型过滤与 `step_id` 聚焦；切换过滤时取消旧请求，不把旧响应写入新视图
- [-] 2.3 `after_seq` 增量加载与刷新重建；回放只读，不提供重跑/编辑/派发入口
- [-] 2.4 空时间线、run 不存在/非成员、后端未落地分别展示空态/404/「能力未上线」，不伪造数据

## 3. 指标看板

- [-] 3.1 展示工具调用量/成功率、p95 延迟、token、费用、审批等待时长、恢复成功率；空数据显示无数据态
- [-] 3.2 时间/工具/模型筛选；维度白名单外请求按 400 展示原因，不做前端高基数兜底聚合
- [-] 3.3 不展示 prompt、模型输出或参数正文；无权限/未登录按统一错误信封处理

## 4. 验证与门禁

- [-] 4.1 mock smoke：回放只读、过滤、step 聚焦、`after_seq` 增量、指标空态、维度 400、404/403
- [-] 4.2 真实后端 smoke：后端 observability API 落地后执行；未落地前标记「未验证」，不以 mock 代替
- [-] 4.3 `npm run build`、`npm run lint`、`npx openspec validate --all`；新增 warning 逐条说明
- [-] 4.4 更新 tasks 头计数与依赖状态；视觉审计补回放时间线/过滤/指标看板三张图
