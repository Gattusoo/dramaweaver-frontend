# Tasks

> 迁移来源：后端 `2026-11-29-backend-harness-policy-approvals` 原任务 8.2（2026-12-02 迁入）。
> 进度：17/17 完成（2026-12-18）；mock smoke 66/66；隔离真实后端 smoke 79/79；真实模型供应商未验证（fake_chat 脚本化模型，不调用付费供应商）。独立 review 2 重要 + 4 nit findings 已修复并复核「通过」，复核残留 2 条非阻断 nit 已同会话修复（`test-results/review-frontend-policy-approvals-consumption.md`）。
> 依赖状态：后端审批 API 已实施（serializer/views/run_journal 逐项核对，2026-12-18）；真实审批链用隔离 Django `ASSISTANT_APPROVAL_MODE=interactive` + stub Celery 验收；mock 不算真实验证。

## 1. 契约与类型

- [x] 1.1 逐项登记审批字段、状态、错误码：`id / run / session / play / tool_use_id / tool_name / args_hash / args_summary / policy_fingerprint / payer / requested_by / status / expires_at / can_decide`；状态 PENDING/APPROVED/REJECTED/EXPIRED/CONSUMED/CANCELLED；reason `approval_expired / approval_consumed / approval_not_pending / approval_policy_changed / approval_invalidated / approval_payer_mismatch / approval_pending`（证据：`proposal.md` 契约差异 + `src/types/assistant.ts` + 真实后端 `approval-contract-fields` / `viewer-readonly-and-403-payer-mismatch` / `approve-after-expiry-409-expired` / `duplicate-approve-consumed-409`）
- [x] 1.2 新增审批类型到 `src/types/assistant.ts`；会话补 `pending_approval` / `waiting_task_id`；事件补 `approval_required / approval_decided / approval_expired`（证据：`src/types/assistant.ts`；`npx tsc -b --pretty false` exit 0）
- [x] 1.3 新增 API 封装：`GET /api/assistant/approvals/?session=`、`GET /api/assistant/approvals/{id}/`、`GET /api/assistant/runs/{run_id}/approvals/?status=`、`POST /api/assistant/approvals/{id}/approve|reject/`、`POST /api/assistant/sessions/{id}/cancel/`；统一错误信封 + `silentErrorToast`（证据：`src/api/assistant.ts`、`src/api/client.ts`；真实后端 `list-approvals-filters` / `run-approvals-shape` / `api-approval-pending-409-fields`）
- [x] 1.4 mock 状态机：PENDING→APPROVED/REJECTED/EXPIRED/CANCELLED→CONSUMED；覆盖 `approval_pending` 409、`approval_invalidated` 409、payer 不匹配 403、过期不可批准含 `validate_context` 的 `approval_budget_exceeded`（超预算）与 `resume.ok=false` 恢复失败路径（含关闭→历史重开仍失败告警、`reason='running'` 不误报）（证据：`src/mock/assistant.ts`；`npm run smoke:all -- --test approval_smoke.mjs --verbose` 66/66）

## 2. 审批弹层与待办列表

- [x] 2.1 审批弹层：工具名、类别/风险摘要、参数 hash、`expires_at` 倒计时、批准/拒绝与理由输入；`can_decide=false` 或 payer 不匹配时只读展示（证据：`src/components/assistant/ApprovalDialog.tsx`；mock `dialog-payer-actions-enabled` / `non-payer-dialog-readonly` / `expired-readonly-dialog`；真实后端 `dialog-auto-open-and-fields` / `pending-step-shows-awaiting-not-failure`；截图 `test-results/visual-frontend-policy-approvals-consumption/approval-dialog/`）
- [x] 2.2 待办列表：按 run 展示审批，PENDING 置顶；APPROVED/REJECTED/EXPIRED/CONSUMED/CANCELLED 可展开查看；过期/已消费禁用操作（证据：`ApprovalInbox.tsx` + StudioCanvas「审批」页签；真实后端 `inbox-history-collapsed` / `inbox-history-expanded` / `expired-history-readonly` / `cancelled-item-non-actionable`；截图 `approval-inbox/` 与 `approval-expired/` 各含 manifest）
- [x] 2.3 批准：提交可选 `expected_args_hash` 与理由；成功后按响应 `approval` / `resume` 更新轮次与列表，不重复提交（证据：`useAssistantSession.decideApproval`；真实后端 `approve-consumed-with-reason` / `approve-writes-memory` / `model-saw-saved-result` / `approve-resume-task-and-journal` / `duplicate-approve-consumed-409` / `hash-mismatch-keeps-pending` / `approve-after-hash-reject-recovers`）
- [x] 2.4 拒绝：理由回传；轮次恢复但模型收到 `approval_rejected`，UI 不把拒绝显示为失败（证据：`ToolCallChip` rejected 态；真实后端 `reject-state-reason` / `reject-reason-forwarded-to-model` / `reject-tool-result-is-error` / `reject-no-failure-ui` / `reject-readonly-dialog`；mock 拒绝流程用例）
- [x] 2.5 403 `approval_payer_mismatch`、409 `approval_invalidated` / `approval_expired` / `approval_consumed` / `approval_policy_changed` 分别展示稳定文案，不静默重试（证据：`src/utils/approval.ts` APPROVAL_ACTION_ERROR_TEXT；mock `policy-changed-error-copy` / `context-revoked-invalidated` / `payer-mismatch-403` / `approve-past-expiry-409-expired`；真实后端 `context-invalidated-409-cancelled` / `approve-cancelled-not-pending-409` / `approve-expired-not-pending-409`）

## 3. 刷新重放与轮次语义

- [x] 3.1 刷新后用会话 `pending_approval` / `waiting_task_id` 重建弹层与待办；等待审批不算运行中，`running_task_id=null`（证据：`useAssistantSession.loadApprovals` lostPending 补拉 meta；真实后端 `session-waiting-metadata` / `replay-reopens-dialog-from-pending` / `expired-session-metadata-cleared` / `replay-after-expiry-no-dialog-or-waitbar` / `replay-after-expiry-history-shows-expired`）
- [x] 3.2 事件 `approval_required / approval_decided / approval_expired` 幂等更新；重复事件不重复弹层（证据：`useAssistantSession.applyEvent`；mock `duplicate-approval-required-idempotent`；真实后端 `journal-approval-required-event` + 单一审批记录断言）
- [x] 3.3 等待审批时发送新消息：展示 409 `approval_pending`（`approval_id / task_record_id / expires_at`），不创建新轮次、不自动批准（证据：`Composer` / `QuestionCard` 保留输入 + warning；真实后端 `ui-send-while-waiting-409` / `api-approval-pending-409-fields` / `approval-pending-without-pending-approval-409` / `orphan-waitbar-shows-backend-detail`）
- [x] 3.4 取消等待轮次：展示 `cancelled_approvals`；未消费审批转 CANCELLED 后不再展示为可操作（证据：`useAssistantSession.cancelWaiting` + 等待条/弹层入口；真实后端 `cancel-waiting-via-bar` / `cancel-waiting-via-dialog` / `cancel-waiting-without-pending-approval` / `approve-cancelled-not-pending-409`；mock `duplicate-session-cancel-response`）

## 4. 验证与门禁

- [x] 4.1 mock smoke：批准/拒绝、过期、已消费、payer 403、刷新重放、重复事件幂等、`approval_pending` 409（证据：`tests/approval_smoke.mjs`；`npm run smoke:all -- --test approval_smoke.mjs --verbose` → 66/66，83.1s；核心 `npm run smoke` 8/8，168.7s；`node tests/index_smoke.mjs` 8/8）
- [x] 4.2 真实后端 smoke：后端 interactive 审批模式下跑一条 ask 工具，验证弹层→批准→恢复；记录三态（mock 66/66 / 真实后端 79/79 / 真实模型供应商未验证——fake_chat 脚本化模型）（证据：`tests/smoke_approvals.py` + `tests/approval_backend_smoke.mjs`；`npm run smoke:backend -- --test approval_backend_smoke` → 79/79，0.8min，隔离 Django :8011 临时 sqlite + inline dispatcher stub，无付费生成；Flow 5b 覆盖等待中 409 后过期自动隐藏等待条、Flow 5c 覆盖 `resume.ok=false` 的 `missing_run_spec` 恢复失败展示及关闭→历史重开仍为失败告警）
- [x] 4.3 `npm run build`、`npm run lint`、`npx openspec validate --all`；新增 warning 逐条说明（证据：`npm run gate:full` PASS；lint exit 0；本 change 新增 warning 0 条——已消除 `ApprovalDialog.tsx` / `ApprovalInbox.tsx` 的 `set-state-in-effect` 2 条 warning；`npx openspec validate --all` 43 passed / 0 failed；本 change 未新增硬编码色值，gate 仅 2 条存量原始色值 WARN）
- [x] 4.4 更新 tasks 头计数与依赖状态；视觉审计补审批弹层/待办列表/过期只读三张图（证据：本文件头；`npm run visual:full` 52/52 PASS；`npm run visual:diff` PASS（仅 `/studio/1` 噪声 MAD 0.06）；审批专项截图 `test-results/visual-frontend-policy-approvals-consumption/approval-dialog|approval-inbox|approval-expired/{desktop,mobile}__studio_1.png` + 各自 `manifest.json`（`--fail-on-console` consoleErrors 0；移动端经可选 `?` click 前缀进入工作区→审批页签/过期弹层并亲看 PNG 确认）；`tests/visual_audit.mjs` 新增 `--mock-approval-scenario` 与严格 click selector）
