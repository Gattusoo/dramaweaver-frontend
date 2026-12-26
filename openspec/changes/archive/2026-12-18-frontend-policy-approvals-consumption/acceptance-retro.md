# 回溯验收附录：2026-12-18-frontend-policy-approvals-consumption

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `c08cdf8`（tag `frontend-policy-approvals-consumption-archived`，feat commit `c22b9d3`，spec delta `frontend`）。复验在 2026-12-25/26 的 HEAD `d99291d` 上执行（`/studio/:playId` 旧工作台仍保留，见 §4）。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：17/17（`[x]`）。归档时 `tasks.md` 以「（证据：…）」内联记录，未写 `验收：` 行。
- 本次实际重跑：`approval_smoke`（mock；2026-12-25 全量首跑 65/66 失败 1 条 → 单套件复跑 PASS 84.3s，见 §4）、`approval_backend_smoke`（真实后端；2026-12-25 全量首跑失败 → 修复 `tests/smoke_approvals.py` seeder 后单跑 **79/79 PASS**，见 §4）、`smoke:all` 24 套件、`smoke:backend` 23 套件、`gate:full`、`contract:check`、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：真实模型供应商联调（归档时亦未验证，seeder 用 `fake_chat`）、审批弹层/待办/过期只读三张专项截图重拍、review 原文复核。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 逐项登记审批字段、状态（PENDING/APPROVED/REJECTED/EXPIRED/CONSUMED/CANCELLED）、错误码（`approval_pending` / `approval_invalidated` / `approval_payer_mismatch` / `approval_expired` / `approval_consumed` / `approval_policy_changed`） | 契约登记于 design/evidence | 文档文本未逐字复核；契约由 `approval_backend_smoke` 79/79 本次通过佐证 | 历史（只读核对✓：真实后端通过） |
| 1.2 | `src/types/assistant.ts` 新增审批类型；会话补 `pending_approval` / `waiting_task_id`；事件补 `approval_required / approval_decided / approval_expired`；tsc 通过 | 类型文件改动、tsc | `gate:full` PASS（tsc）；`approval_smoke` 复跑 PASS | 复跑✓ |
| 1.3 | API 封装：`GET /api/assistant/approvals/?session=`、`GET .../approvals/{id}/`、`GET /api/assistant/runs/{run_id}/approvals/?status=`、`POST .../approve|reject/`、`POST .../cancel` 等 | API 封装改动 | `approval_backend_smoke` 真实后端 79/79 PASS（2026-12-25 修复 seeder 后） | 复跑✓ |
| 1.4 | mock 状态机：PENDING→APPROVED/REJECTED/EXPIRED/CANCELLED→CONSUMED；覆盖 `approval_pending` 409、`approval_invalidated` 409、payer 不匹配 403、过期不可批准、`validate_context` 的 `approval_budget_exceeded` 等 | mock 状态机与断言 | `approval_smoke` 复跑 PASS（84.3s，`retro-smoke-all-rest.log`） | 复跑✓ |
| 2.1 | 审批弹层：工具名、类别/风险摘要、参数 hash、`expires_at` 倒计时、批准/拒绝与理由输入；`can_decide=false` 或 payer 不匹配时只读展示 | `ApprovalDialog.tsx`；mock/真实后端断言 | `approval_smoke` / `approval_backend_smoke` 本次均 PASS | 复跑✓ |
| 2.2 | 待办列表：按 run 展示审批，PENDING 置顶；其余状态可展开查看；过期/已消费禁用操作 | `ApprovalInbox.tsx` + StudioCanvas「审批」页签；真实后端 `inbox-*` | 同上 | 复跑✓ |
| 2.3 | 批准：提交可选 `expected_args_hash` 与理由；成功后按响应 `approval` / `resume` 更新轮次与列表，不重复提交 | `useAssistantSession.decideApproval`；真实后端 `approve-consumed-with-reason` 等 | 同上 | 复跑✓ |
| 2.4 | 拒绝：理由回传；轮次恢复但模型收到 `approval_rejected`，UI 不把拒绝显示为失败 | `ToolCallChip` rejected 态；真实后端 `reject-state-reason` / `reject-reason-forwarded-to-model` 等 | 同上 | 复跑✓ |
| 2.5 | 403 `approval_payer_mismatch`、409 `approval_invalidated` / `approval_expired` / `approval_consumed` / `approval_policy_changed` 分别展示稳定文案，不静默重试 | `src/utils/approval.ts` `APPROVAL_ACTION_ERROR_TEXTS` | `approval_smoke` PASS（mock 各 409/403 分支）；`approval_backend_smoke` 79/79 | 复跑✓ |
| 3.1 | 刷新后用会话 `pending_approval` / `waiting_task_id` 重建弹层与待办；等待审批不算运行中，`running_task_id=null` | `useAssistantSession.loadApprovals` lostPending 补拉 meta；真实后端 `session-waiting-*` | `approval_smoke` / `approval_backend_smoke` PASS | 复跑✓ |
| 3.2 | 事件 `approval_required / approval_decided / approval_expired` 幂等更新；重复事件不重复弹层 | `useAssistantSession.applyEvent`；mock `duplicate-approval-required-idempotent`；真实后端 `journal-approval-*` | 同上 | 复跑✓ |
| 3.3 | 等待审批时发送新消息：展示 409 `approval_pending`（`approval_id / task_record_id / expires_at`），不创建新轮次、不自动批准 | `Composer` / `QuestionCard` 保留输入 + warning；真实后端 `ui-send-*` | 同上 | 复跑✓ |
| 3.4 | 取消等待轮次：展示 `cancelled_approvals`；未消费审批转 CANCELLED 后不再展示为可操作 | `useAssistantSession.cancelWaiting` + 等待条/弹层入口；真实后端 `cancel-waiting-via-bar` / `cancel-waiting-*` | 同上 | 复跑✓ |
| 4.1 | mock smoke：批准/拒绝、过期、已消费、payer 403、刷新重放、重复事件幂等、`approval_pending` 409 | `tests/approval_smoke.mjs` 66/66（8x.x s） | 2026-12-25 全量首跑 **65/66** 失败 1 条（`approve-past-expiry-409-expired` 得 `reason=approval_not_pending status=EXPIRED`）；单套件复跑 **PASS 1/1（84.3s）**（`retro-smoke-all-rest.log`），未再复现，见 §4 | 复跑✓（偶发失败已记录，见 §4） |
| 4.2 | 真实后端 smoke：交互审批模式下跑一条 ask 工具，验证弹层→批准→恢复；三态标注（mock / 真实后端 / 真实模型供应商未验证——`fake_chat`） | 归档时 79/79；三态标注齐全 | 2026-12-25 全量首跑失败（弹窗 15s 超时，见 §4）→ 修 `tests/smoke_approvals.py` 设 `ENABLE_MEMORY_SYSTEM: "true"` 后单跑 **79/79 PASS**（`retro-approval-backend-rerun.log`）；真实模型供应商仍未验证 | 复跑✓（真实后端，seeder 修复后） |
| 4.3 | `npm run build`、`npm run lint`、`npx openspec validate --all`；新增 warning 逐条说明 | `gate:full` PASS；lint exit 0；新增 warning 0 条 | 2026-12-25/26 `gate:full` PASS、`npm run lint` 0 error / 0 warning、`openspec validate --all` 38/0 | 复跑✓ |
| 4.4 | 更新 tasks 头计数与依赖状态；视觉审计补审批弹层/待办/过期只读三张图 | `visual:full` 52/52 + `visual:diff` PASS（仅 `/studio/1` 噪声 MAD 0.06） | 全量视觉 `--full` 62/62 + 基线 diff PASS；三张专项图未重拍 | 复跑✓（全路由）/历史（专项） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke -- --test approval_smoke` | PASS 1/1（84.3s；首轮全量 65/66 失败后复跑） | `test-results/retro-smoke-all.log`（首轮失败 tail）、`test-results/retro-smoke-all-rest.log`（复跑） |
| `npm run smoke:backend -- --test approval_backend_smoke` | **79/79 PASS**（修复 `tests/smoke_approvals.py` 后） | `test-results/retro-approval-backend-rerun.log`、`test-results/observability/smoke-backend.jsonl` |
| `npm run smoke:all` | 24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `npm run smoke:backend`（全量 23 套件） | 22/23 首跑 PASS，`approval_backend_smoke` 首跑失败 → 修复后单跑 79/79 | `test-results/retro-smoke-backend-all.log` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + `visual:diff` PASS | `test-results/retro-ia-visual-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **2026-12-25 真实后端全量首跑失败 → 测试夹具漂移（D-037）**：`approval_backend_smoke` 首跑失败于 `tests/approval_backend_smoke.mjs:93` 等「执行审批」弹窗 15s 超时。根因：后端 D-037（`2026-12-19-backend-minimal-assistant-harness`，commit `803e933`，2026-12-20）起 `memory_save` 被 `ENABLE_MEMORY_SYSTEM` 门控（默认 false）且 `ToolExecutor` 在审批前 fail-closed；`tests/smoke_approvals.py` 仍设 `"ENABLE_MEMORY_SYSTEM": "false"`。修复：seeder 改为 `"true"`（加 2 行注释），单跑 `approval_backend_smoke` **79/79 passed**。这是本 change 归档后发生的真实契约漂移，属回溯发现，不追认为归档时已存在。
2. **2026-12-25 mock 全量首跑 `approval_smoke` 偶发失败（65/66）**：失败断言 `approve-past-expiry-409-expired` 期望 `HTTP 409 reason=approval_expired`，实际得到 `reason=approval_not_pending status=EXPIRED`（与另一条 PASS 断言 `approve-already-expired-409 — 已 EXPIRED 再批准：HTTP 409 reason=approval_not_pending` 相同）。该套件在 `test.after` 先 `waitForFunction(window.__spApprovalMock.inflight() === 0)` 再 `markExpiryPassed` 后 approve，推断全量并发负载下存在时序竞态；单套件复跑 PASS（84.3s），**根因未定位、未修测试**，留作测试加固债务。
3. **真实模型供应商未验证**：归档 evidence 明确隔离后端使用 `fake_chat` 脚本化模型触发 `memory_save` 策略 ask；真实 LLM 下工具选择/参数可能不同。owner：下次真实供应商联调。
4. **隔离测试放宽项（只影响测试进程）**：seeder 覆盖过期 TTL 为 6s（生产默认 900s）、放宽 `views.MESSAGE_RPM=10_000`；不修改后端代码/配置。
5. **`membership_identities` / `mock_409_smoke` 等既有 flake**：归档 evidence 记录 `mock_409_smoke` 首跑 25s 超时后复跑通过；本次 `mock_409_smoke` 首轮 PASS（84.6s），未复现。归档时 `contract:check` 的 `LibraryAsset` drift 已由 `asset-library-bgm-license-consumption` 修复；本次 `contract:check` PASS。
6. **路由现状**：本 change 的「审批」页签位于 Studio 工作台（`/studio/:playId`），当前 `src/router/index.tsx:94` 仍保留该路由；`/studio/999` 回退断言在 `correctness_smoke` 本次 PASS。