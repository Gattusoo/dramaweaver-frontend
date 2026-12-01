# Proposal

## Why

后端变更 `2026-11-14-backend-error-envelope-extra`（后端仓库，已归档）把统一错误信封的附加业务字段透传到顶层：`{code, msg, data: null, status?, reason?, content?, revision?}`。该变更在 tasks 第 3 节、以及 `2026-11-12-assistant-aux-loop-fixes` 的 D.3 中，留下了**前端跟进任务**。按两 agent 分工（后端提出前端规划 → 落前端仓库 openspec，不得留在后端仓库），这些任务迁到前端根，由前端实现。

迁移时发现一个前置缺口：`src/api/client.ts` 的 `normalizeEnvelopeError()` 目前只展开 `body.data`，不保留信封**顶层**附加字段。后端已透传到顶层的 `status` / `reason` / `content` / `revision` 仍会被前端丢弃，因此 MemoryPanel / ProposalCard 目前只能走「回查资源」兜底，useAssistantSession 只能按文案正则判断预算耗尽。

## What Changes

- **错误规整（前置）**：`src/api/client.ts` `normalizeEnvelopeError()` 合并信封顶层除 `code` / `msg` / `data` 外的附加键；`data` 为对象时继续展开（保留 `data.errors` 字段校验行为），`data` 为 `null` 时不贡献字段；与 `detail` 冲突时以 `detail` 为准。
- **记忆面板**：`MemoryPanel` 409 优先读响应体 `content` / `revision`，缺失才回查最新记忆（回查保留为旧后端/mock 兜底）。
- **提案卡片**：`ProposalCard` 409 优先读响应体 `status`，缺失才回查提案列表（回查保留为兜底）。
- **预算分流**：`useAssistantSession.send` 按 `reason === "budget_exceeded"` 分流，缺失时回落现有 `/费用|预算/` 文案正则。
- **plan_progress 事件**：后端 `2026-11-12-assistant-aux-loop-fixes` D.3 的前端消费已由 `frontend-assistant-p0-consumption` 实现，本变更不重复承接，仅保留指向。

## Capabilities

### New Capabilities

（无——纯前端对接完善，`skip_specs: true`；行为以 `frontend/api-client` 与 assistant 相关既有能力为准）

## Impact

- **代码**：`src/api/client.ts`（`normalizeEnvelopeError`，约 38–42 行）、`src/components/assistant/MemoryPanel.tsx`（现状已优先读响应体）、`src/components/assistant/ProposalCard.tsx`（现状已优先读响应体）、`src/hooks/useAssistantSession.ts`（409 分流）
- **依赖**：后端错误信封附加字段透传（已随 `2026-11-14-backend-error-envelope-extra` 落地并归档）
- **兼容**：旧后端/mock 不含附加字段时全部走既有回查/正则兜底，行为不变
- **迁移来源**：后端归档变更 `2026-11-14-backend-error-envelope-extra/tasks.md` §3（3.1–3.3）与 `2026-11-12-assistant-aux-loop-fixes/tasks.md` D.3；后端侧已改为指向本变更
