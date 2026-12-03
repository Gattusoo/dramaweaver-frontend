# Proposal: 执行审批前端消费

## Why

后端 `2026-11-29-backend-harness-policy-approvals` 已实施执行审批：`AssistantApproval`、`WAITING_APPROVAL` 轮次状态、审批列表与批准/拒绝 API、`approval_pending` 409、过期/取消语义（后端 54/54，原 8.2 前端任务待办）。前端目前没有审批弹层、待办列表或刷新重放，用户遇到执行审批时只能看到轮次停住。

原后端任务 8.2（审批弹层、待办列表、刷新重放、`approval_pending`）写在后端 openspec，违反「前端规划落前端仓库」分工。本变更把它迁到前端 openspec 并细化为可执行任务。

## What Changes

- **审批弹层**：收到 `approval_required` 事件或会话 `pending_approval` 时展示工具名、风险摘要、参数 hash、`expires_at`；提供批准/拒绝与理由输入。
- **待办列表**：`GET /api/assistant/runs/{run_id}/approvals/?status=` 展示 PENDING/APPROVED/REJECTED/EXPIRED/CONSUMED/CANCELLED；PENDING 置顶，过期/已消费不可操作。
- **批准/拒绝**：`POST /api/assistant/approvals/{id}/approve|reject/`；批准可带 `expected_args_hash`，不匹配展示 409 `approval_invalidated`；拒绝理由回传模型。
- **刷新重放**：刷新后用会话 `pending_approval` / `waiting_task_id` 与事件 `approval_required` / `approval_decided` / `approval_expired` 重建；等待审批不算运行中，不显示 `running_task_id`。
- **`approval_pending` 409**：轮次等待审批时发消息/取消按后端语义处理；发消息展示 409 `approval_pending` 与 `approval_id`，不创建新轮次；取消等待轮次展示 `cancelled_approvals`。
- **权限与失败**：仅 `payer_id` 可批准/拒绝；其他成员/管理员 403 `approval_payer_mismatch` 不伪装成功；过期、已消费、策略变化、参数失效分别展示稳定 reason。
- **类型、API、mock、测试**：新增审批类型与 API 封装、mock 状态机（pending→approved/rejected/expired/cancelled/consumed）、刷新重放与权限 smoke。

## Non-goals

- 不实现后端策略引擎、审批模型或恢复逻辑；不改 `once` 授权语义。
- 不做 MCP/扩展审批、计划级审批、session/always 授权、classifier 自动放行。
- 不做角色权限矩阵 UI；不把执行审批自动批准。
- 不把 `approval_pending` 当作普通 409 静默重试；不伪造批准结果。

## Capabilities

### New Capabilities

- `frontend/policy-approvals-consumption`：执行审批弹层、待办列表、刷新重放、`approval_pending` 与权限/过期处理。

## Impact

- **前端（新增/修改）**：`src/types/assistant.ts`（审批类型）、`src/api/assistant.ts`（审批端点）、`src/components/assistant/ApprovalDialog.tsx`、`ApprovalInbox.tsx`、`useAssistantSession`（事件与 pending 状态）、`src/mock/*`、`tests/approval_smoke.mjs`
- **后端参考（只读）**：
  - `ShortPlayGenerating/docs/API.md` 执行审批段（`/api/assistant/approvals/`、run approvals、`approval_pending` 409）
  - `ShortPlayGenerating/openspec/changes/2026-11-29-backend-harness-policy-approvals/specs/assistant/approval/spec.md`
- **依赖状态**：后端审批 API 已实施（54/54）；真实联调需后端 `ASSISTANT_APPROVAL_MODE=interactive` 与实际工具链，mock 通过不等于真实审批链已验证。
- **前端依赖**：会话事件流、`pending_approval` 与助手工作台沿用 `frontend-assistant-harness-consumption`；本变更只补审批弹层/待办，不重写会话轮次流。
- **迁移来源**：后端 policy-approvals 原任务 8.2（2026-12-02 迁入）；后端条目已删除并留下迁移注记。
