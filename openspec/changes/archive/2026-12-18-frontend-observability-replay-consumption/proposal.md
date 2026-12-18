# Proposal: 可观测性回放与指标前端消费

> **状态：superseded（2026-12-18 归档）**：所依赖的后端 `2026-11-29-backend-harness-observability` 已由后端 D-036（2026-12-16）废弃并删除（恢复点 `532f839`）；其规划的 `/replay` 与 metrics API 不存在。现存可用的运行侧 API 是 `2026-11-29-backend-harness-event-journal`（已归档）的 `GET /api/assistant/runs/{run_id}/` 与 `/events/?after_seq=`；如需展示运行摘要/journal，另立基于现存 API 的消费 change。本 change 从未实施，归档使用 `--skip-specs`，不合并本 change 的 spec delta。

## Why

后端 `2026-11-29-backend-harness-observability` 定义了只读回放（事件 + 工具调用 + 审批 + 计划步骤 + 压缩，支持 `after_seq` / 类型过滤 / step 聚焦）与运行指标（工具成功率、p95 延迟、token、费用、审批等待、恢复），但前端回放页/指标看板契约原写在后端 tasks 7.4。该变更当前为规划态，后端 API 尚未实施。

本变更把前端契约迁到前端 openspec，先把页面结构、类型与 mock 定下来；真实数据联调等后端 API 落地。

## What Changes

- **回放页**：按 run 拉取 `GET /api/assistant/runs/{run_id}/replay?after_seq=`，渲染统一时间线（事件、工具调用、审批、计划步骤、压缩）；支持类型过滤与 `step_id` 聚焦；只读，不重新执行工具、不产生费用。
- **指标看板**：展示工具调用量/成功率、p95 延迟、token、费用、审批等待时长、恢复成功率；按时间/工具/模型筛选；维度白名单外的请求展示 400，不做高基数聚合。
- **隐私边界**：指标与回放不展示 prompt、模型输出或参数正文；审计/回放仅展示 hash 与决策。
- **刷新与增量**：`after_seq` 增量加载、刷新从快照重建；不把回放当实时流，不伪造未返回的数据。
- **类型、API、mock、测试**：新增 replay/metrics 类型与 API、mock 时间线与指标、只读/过滤/400 维度 smoke。

## Non-goals

- 不实现后端指标聚合、审计账本、回放存储或告警任务；不改 journal 保留策略。
- 不做实时大屏、跨租户对比、外部 APM/SaaS 集成。
- 不展示对话正文、prompt、参数值或模型输出。
- 不把回放页做成可重跑/可编辑入口；回放只读。
- 告警管理端列表不在本变更范围（后端 `AssistantAlert` 管理入口后续单独消费）。

## Capabilities

### New Capabilities

- `frontend/observability-replay-consumption`：只读回放时间线、过滤与 step 聚焦、指标看板与维度白名单反馈。

## Impact

- **前端（新增/修改）**：`src/types/observability.ts`、`src/api/observability.ts`、`src/pages/admin/assistant/ReplayPage.tsx`、`MetricsDashboard.tsx`、路由与导航、`src/mock/*`、`tests/observability_smoke.mjs`
- **后端参考（只读）**：
  - `ShortPlayGenerating/openspec/changes/2026-11-29-backend-harness-observability/specs/assistant/observability/spec.md`
  - `ShortPlayGenerating/openspec/changes/2026-11-29-backend-harness-observability/proposal.md` §3 回放
- **依赖状态**：后端变更当前为规划态（任务未勾选）；本变更契约/mock 可先行，真实 API 联调待后端落地；未落地前不得声称已验证。
- **前端依赖**：run/trace 详情沿用 `frontend-assistant-harness-consumption` 的会话与 trace 入口；本变更只补回放时间线与指标看板。
- **迁移来源**：后端 observability 原任务 7.4（2026-12-02 迁入）；后端条目已删除并留下迁移注记。
