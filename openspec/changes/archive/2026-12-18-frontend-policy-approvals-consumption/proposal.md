# Proposal: 执行审批前端消费

## Why

后端 `2026-11-29-backend-harness-policy-approvals` 已实施执行审批：`AssistantApproval`、`WAITING_APPROVAL` 轮次状态、审批列表与批准/拒绝 API、`approval_pending` 409、过期/取消语义（后端 54/54，原 8.2 前端任务待办）。前端目前没有审批弹层、待办列表或刷新重放，用户遇到执行审批时只能看到轮次停住。

原后端任务 8.2（审批弹层、待办列表、刷新重放、`approval_pending`）写在后端 openspec，违反「前端规划落前端仓库」分工。本变更把它迁到前端 openspec 并细化为可执行任务。

## What Changes

- **审批弹层**：收到 `approval_required` 事件或会话 `pending_approval` 时展示工具名、风险摘要、参数 hash、`expires_at`；提供批准/拒绝与理由输入。
- **待办列表**：`GET /api/assistant/approvals/?session=` 拉当前会话全部审批（含 `GET /api/assistant/runs/{run_id}/approvals/?status=` 刷新等待 run），展示 PENDING/APPROVED/REJECTED/EXPIRED/CONSUMED/CANCELLED；PENDING 置顶，过期/已消费不可操作。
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

## 需求澄清（2026-12-18 用户确认）

1. **待办容器**：工作区审批页签——Studio 右侧工作区新增「审批」页签，按 run 分组展示待办/历史；不新增路由；弹层仍在收到审批事件或刷新发现 `pending_approval` 时自动弹出。
2. **待办范围**：当前会话全部审批按 run 分组——用 `GET /assistant/approvals/?session=` 拉本会话全部状态（分页 `fetchAll`），按 run 分组、PENDING 置顶、历史可展开只读；当前等待 run 另用 `GET /assistant/runs/{run_id}/approvals/` 刷新（同时触发后端惰性过期）。
3. **取消入口**：弹层 + 等待条都放「取消本轮」——走 `POST /assistant/sessions/{id}/cancel/`，展示返回的 `cancelled_approvals` 数量。

## 契约差异与后端现状（2026-12-18 核对后端源码 + 隔离真实后端 smoke）

- **字段名以 serializer 为准**：`AssistantApprovalSerializer` 实际字段为 `id, run, session, play, tool_name, tool_use_id, assistant_message, args_hash, args_summary, risk, effect, stage, status, scope, policy_fingerprint, payer, requested_by, reason, requested_at, expires_at, decided_by, decided_at, decision_reason, consumed_at, resume_seq, can_decide, created_at, updated_at`（任务 1.1 旧草案里的 `run_id / payer_id` 在响应中是 `run / payer`；`can_decide` 按请求用户准确计算）。
- **`can_decide` 会话序列化 quirk**：列表与详情带 request context 时 `can_decide` 准确；`AssistantSessionSerializer.get_pending_approval` 未传 context → 恒 `false`。前端 `canDecideApproval(a, currentUserId)` 用 `payer === currentUserId` 兜底，同时与 403 `approval_payer_mismatch` 语义一致。
- **`approval_pending` 409 字段**：`{detail, reason:'approval_pending', task_record_id, approval_id, tool_name, expires_at}`；无 PENDING 但仍在等待任务时改为 `{... , run_id, can_resume:false, can_resume_reason:'approval_expired'|'approval_cancelled'|'approval_missing'}` 且 `detail` 提示可用 `task_record_id` 调用取消接口。注意该 `expires_at` 来自 Python `isoformat()`（`+00:00`），serializer 为 DRF ISO_8601（`...Z`）：同一时刻但字符串不同，前端按时间解析比较。
- **等待状态元数据**：等待审批时 `session.running_task_id = null`、`waiting_task_id` 指向等待的 TaskRecord、`pending_approval` 为最近 PENDING；`approval_required` 事件仅 `{approval_id, tool, tool_use_id, risk, effect, reason, expires_at}` 且**不发 `done`**；`approval_decided` 为 `{approval_id, tool_use_id, decision: approved|rejected|expired|cancelled, reason}`；`approval_expired` 为 `{approval_id, tool_use_id}`；`approval_consumed` 只在 run journal。
- **过期语义**：`decide()` 仅当审批仍 PENDING 且 `expires_at <= now` 时置 EXPIRED、任务 FAILED（`error_message='审批已过期，任务未执行'`）并返回 409 `{reason:'approval_expired'}`；其他非 PENDING（含已 EXPIRED/CANCELLED/REJECTED）返回 409 `{reason:'approval_not_pending'}`；已消费返回 409 `{reason:'approval_consumed'}`（重复批准不重放恢复）。`expected_args_hash` 不匹配返回 409 `approval_invalidated` 且保持 PENDING。
- **上下文失效**：payer 变 / play 变 / 写权限失效（如 owner 被降为 viewer；`can_write_play=false`）→ CAS CANCELLED + `decision_reason='审批上下文已变化：<reason>'` + 任务 FAILED + 409 `{detail:'审批上下文已变化，请重新发起', reason:'approval_invalidated'}`；无访问权/非成员在 `get_object` 即 404（移除成员后不会走到失效分支）。
- **取消等待轮次**：`POST /assistant/sessions/{id}/cancel/` 把 PENDING/APPROVED 审批置 CANCELLED（返回 `cancelled_approvals`），任务置 CANCELLED，SSE 发 `cancelled` + `done {outcome:'cancelled'}`；等待任务无 PENDING 时取消返回 `cancelled_approvals=0` 且仍成功。
- **惰性过期入口**：`GET /assistant/approvals/` 列表不触发 `expire_stale`；`GET /assistant/runs/{id}/approvals/`、`GET /assistant/sessions/{id}/`、`POST /messages/`、`POST /cancel/` 触发。前端弹层/待办倒计时归零后调用 `refreshApprovals`（先 `listApprovals` 再对不同 run `listRunApprovals`），由后者触发过期并展示「审批已过期，本轮已结束，未执行该操作」，不自动重试。
- **拒绝与等待的 UI 表达**：拒绝后后端以 `is_error:true` 的 `{"error":"approval_rejected","reason": ...}` tool_result 回传模型；UI 步骤显示「已拒绝」而非「失败」，轮次摘要不含「失败」。等待审批（running=false）时未执行的工具步骤显示「待审批」/摘要「等待审批」而非「失败」。
- **视觉方向**：沿用石墨 + 琥珀与 `--sp-*` token；审批弹层沿用 antd Modal（580px），待办在 Studio 右侧工作区「审批」页签（对齐即梦 IA：审批进 Agent 不新增页面/路由）。
- **测试缝**：`tests/visual_audit.mjs --mock-approval-scenario '{"mode":"dialog"|"inbox"|"expired"}'` 注入 `window.__spApprovalScenario`，`src/mock/assistant.ts` 首次列表请求时种入确定性审批会话（仅视觉审计用，不影响默认 mock/基线）。

## Capabilities

### New Capabilities

- `frontend/policy-approvals-consumption`：执行审批弹层、待办列表、刷新重放、`approval_pending` 与权限/过期处理。

## Impact

- **前端（新增/修改）**：`src/types/assistant.ts`（审批类型/事件）、`src/api/assistant.ts`（审批端点）、`src/api/client.ts`（`silentErrorToast` 扩展选项，审批 403/409 不弹全局 toast）、`src/utils/approval.ts`（状态/风险/错误文案与 canDecideApproval 兜底）、`src/components/assistant/ApprovalDialog.tsx`、`ApprovalInbox.tsx`、`ToolCallChip.tsx` / `MessageList.tsx`（已拒绝/待审批步骤态）、`useAssistantSession.ts`（审批/事件/取消/pending 状态）、`src/pages/studio/StudioWorkspace.tsx` / `StudioCanvas.tsx` / `studio.css`（等待条 + 审批页签）、`src/mock/assistant.ts`（审批状态机 + 视觉场景种子）、`tests/approval_smoke.mjs`、`tests/smoke_approvals.py` + `tests/approval_backend_smoke.mjs`、`tests/visual_audit.mjs`（`--mock-approval-scenario`）、`scripts/smoke_mock.mjs` / `scripts/smoke_backend_runner.mjs` / `tests/index_smoke.mjs`
- **后端参考（只读）**：
  - `ShortPlayGenerating/docs/API.md` 执行审批段（`/api/assistant/approvals/`、run approvals、`approval_pending` 409）
  - `ShortPlayGenerating/openspec/changes/2026-11-29-backend-harness-policy-approvals/specs/assistant/approval/spec.md`
- **依赖状态**：后端审批 API 已实施（54/54）；真实联调需后端 `ASSISTANT_APPROVAL_MODE=interactive` 与实际工具链，mock 通过不等于真实审批链已验证。
- **前端依赖**：会话事件流、`pending_approval` 与助手工作台沿用 `frontend-assistant-harness-consumption`；本变更只补审批弹层/待办，不重写会话轮次流。
- **迁移来源**：后端 policy-approvals 原任务 8.2（2026-12-02 迁入）；后端条目已删除并留下迁移注记。
