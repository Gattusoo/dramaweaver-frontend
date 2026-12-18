# Proposal

## Why

后端主升级计划（`ShortPlayGenerating/openspec/changes/2026-11-11-agent-maturity-upgrade`）的 Phase 2/3 规划了三项需要前端消费的能力：多Agent协作过程可视化、多方案对比面板、实时协作UI。这些前端任务原写在后端 openspec 的 tasks.md 中（2.1.10 / 2.4.1.5 / 3.2.9），不符合「后端 openspec 只放后端规划、前端规划落前端仓库」的分工。本变更把它们迁到前端 openspec 根独立跟踪（后端条目已删除，仅保留后端 API/模型任务）。

## What Changes

- **多Agent协作可视化**（承接后端 Phase 2.1.10）：在助手工作台展示多 Agent 执行过程与通信记录（当前执行的 Agent、任务分配、TASK/RESULT/FEEDBACK 消息）
- **多方案对比面板**（承接后端 Phase 2.4.1.5）：并排展示同一提案树/对比组下多个方案的内容与 diff，支持选定一个应用
- **实时协作UI**（承接后端 Phase 3.2.9）：实时展示 Agent 状态，并提供人工介入按钮
- **不做的**：不实现任何后端能力；不猜测未定的后端接口形状
- **2026-11-24 更新**：实时协作的后端前置已满足——`2026-11-20-backend-realtime-events` 已归档（WS 通道/中断/指令队列/降级判据端点）。实时 UI 的消费细化已迁移至独立变更 `frontend-assistant-realtime-trust-consumption`（WS 连接管理、中断按钮、运行中指令队列、降级回退），本变更 3.1 保留「人工介入入口」的角色并指向该变更；不再保持占位

## Capabilities

### New Capabilities

- `frontend/assistant-p1-p2-consumption`: 助手 P1/P2 能力的前端消费（多Agent可视化、多方案对比、实时协作介入）

### Modified Capabilities

（无）

## Impact

- **前端代码**：`src/hooks/useAssistantSession.ts`（新事件与状态）、`src/components/assistant/*`（可视化组件）、`src/api/assistant.ts`（新端点封装）
- **依赖**（2026-11-16 对齐后端进度）：
  - 多 Agent 协作 API（`POST /api/assistant/sessions/{id}/collaborate/` + `AgentCommunication` + `agent_communication` 事件）——**后端已交付**（`2026-11-14-backend-multi-agent` 已归档；默认开关 `ENABLE_MULTI_AGENT`/`ENABLE_AGENT_COLLABORATION` 关闭，联调需后端开启）。`2026-11-15-phase2-multi-agent-budget-remediation` 已归档（15/15），协作预算三层缺陷（含 `max_collab_cost` 序列化）已修复；但 D-036（2026-12-16）已将多 Agent 后置，消费前需重新裁决（见 `docs/engineering/reference/backend-frontend-alignment.md`）
  - 提案树/对比/选择 API（`tree`/`compare`/`select`）——**后端已交付**（`2026-11-14-backend-proposal-tree-versions` 已归档）；剧本版本 UI 已由 `frontend-assistant-learning-evaluation-consumption` 实现，多方案并排对比（任务 2.1）待产品裁决，重新裁决前不开工
  - WebSocket 实时协作——**后端已交付**（`2026-11-20-backend-realtime-events` 已归档，开关 `ENABLE_REALTIME_EVENTS` 默认关闭）；消费细化见 `frontend-assistant-realtime-trust-consumption`
- **联动**：后端 `2026-11-11-agent-maturity-upgrade/tasks.md` 已删除 2.1.10 / 2.4.1.5 / 3.2.9 三条前端条目并加迁移注记；`proposal.md` 的「前端影响」改为指向本变更
- **harness 可观测性**：协作轮次的 span/trace/工具摘要消费由 `frontend-assistant-harness-consumption` 统一承接（不重复实现），本变更只做角色与通信的可视化
