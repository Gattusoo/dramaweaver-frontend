# 会话交接：frontend-policy-approvals-consumption

**日期**：2026-12-18
**Change**：`openspec/changes/frontend-policy-approvals-consumption/`
**目标**：消费后端执行审批（`AssistantApproval`）：审批弹层、Studio 工作区「审批」页签待办/历史、批准/拒绝/取消本轮、刷新重放、等待态 409、过期/失效/权限反馈；补 mock 状态机、mock/真实后端 smoke 与视觉场景。

## 已完成

- **类型/API/工具**：`src/types/assistant.ts`（`ApprovalStatus`/`AssistantApproval`/`RunApprovalsResponse`/`ApprovalResume`/`ApprovalDecisionResponse`/`CancelSessionResponse`；`AssistantSession.waiting_task_id/pending_approval`；事件 `approval_required/approval_decided/approval_expired`、`done.outcome:'failed'`）；`src/api/assistant.ts`（`listApprovals` fetchAll、`getApproval`、`listRunApprovals`、`approveApproval`、`rejectApproval`、`cancel` silentErrorToast）；`src/api/client.ts`（`silentErrorToast` 配置：401 处理之后、403/5xx toast 之前直接 reject）；`src/utils/approval.ts`（状态/风险/作用/阶段/错误文案映射、`RESUME_FAILURE_TEXT`、`statusFromDecision`、`canDecideApproval`、`approvalArgsPreview`、`formatApprovalTime`、`formatRemaining`、排序）。
- **hooks**：`src/hooks/useAssistantSession.ts`（审批全量状态/方法、`loadApprovals` lostPending、`reloadApprovals`、`surfaceApproval`、`applyEvent` 审批事件、`finalizeTurn`、`send` 409 approval_pending、`cancel`/`cancelWaiting`/`decideApproval`/`openApproval`/`closeApproval`/`refreshApprovals`、派生 `pendingApproval`/`dialogApproval`/`waitingTaskId`/`waiting`）；`src/hooks/useAssistantRealtime.ts`（`approval_required` 不发 done，订阅按事件返回 true 终止并 finalizeTurn）。
- **UI**：`src/components/assistant/ApprovalDialog.tsx`（新：自动弹出、工具/风险标签/参数摘要/hash/倒计时/处理说明/关闭/拒绝/批准/取消本轮、只读与过期态、失效 Alert）；`src/components/assistant/ApprovalInbox.tsx`（新：按 run 分组，PENDING 置顶、历史可展开、行内可决定/查看）；`StudioCanvas.tsx`（工作区「审批」页签 + 待审批计数）；`StudioWorkspace.tsx`（等待条 `.sp-approval-wait`、ApprovalDialog 挂载、取消本轮）；`ToolCallChip.tsx`/`MessageList.tsx`（`'awaiting'` 步骤态「待审批」，摘要「等待审批 · n/n」不再计失败；拒绝步骤不显失败）；`Composer.tsx`/`QuestionCard.tsx`（409 保留输入）；`studio.css`（审批样式 token-only）。
- **mock**：`src/mock/assistant.ts`（审批状态机/权限/错误文案与后端正向同构；`__spApprovalMock` 验收辅助；`__spApprovalScenario` 视觉场景种子 dialog/inbox/expired）。
- **测试/工具**：`tests/approval_smoke.mjs`（mock，66 checks）、`tests/smoke_approvals.py` + `tests/approval_backend_smoke.mjs`（隔离真实后端，79/79）、`tests/visual_audit.mjs`（`--mock-approval-scenario` + `--click` 可选 `?` 前缀/严格未命中失败 + `--fail-on-console` + 确定性 mock `--serve`）、`scripts/smoke_mock.mjs`（注册 21 套件）、`scripts/smoke_backend_runner.mjs`（注册 approval_backend_smoke，args `[fe, be]`）、`tests/index_smoke.mjs`（计数 21 + 审批端点/组件索引可达）、`src/mock/adapter.ts`（`inflight` 计数供验收等待收尾刷新静默）。
- **review 修复（6 findings + 复核 2 条残留 nit 全部处理）**：① 等待中 409 后 `loadApprovals` 合并即清已终态/无匹配 PENDING 的 `approvalPending`，`send`/`cancel` 成功也清；② 等待到期定时器 effect 自动 `reloadApprovals`（关弹层后过期反映到等待条与「审批」页签），`ApprovalInbox` 本地过期 PENDING 移入历史；③ `ApprovalDialog` `maskClosable`→`mask={{ closable: false }}`，存量 `QuickModelConfigModal.tsx`/`SubtitleEditor.tsx` 同步迁移；④ `resume.ok=false` → `resumeFailed: true` → 弹层顶部 warning「已批准/已拒绝，但未能恢复执行」，hook 以 `resumeFailures[approvalId]` 记忆（关闭→历史重开仍为失败告警），通用 APPROVED/REJECTED 文案改中性不承诺“正在恢复/已继续”，`reason='running'` 不视为失败；⑤ mock `validate_context` 补 `approval_budget_exceeded`（`setSessionCost` 钩子）；⑥ 视觉 click selector 可选 `?` 前缀 + 非可选未命中失败 + `clickSkipped` 记录，移动端重截真实进入审批页签/过期弹层。隔离后端夹具：`tests/smoke_approvals.py` 加 `/__smoke__/clear-run-spec` 与进程内 `assistant_views.MESSAGE_RPM=10_000`（避免 >10 条消息触发真实限流）。验收加固：`__spApprovalMock.inflight()` 等待收尾刷新静默后再回拨过期时间；`approvalDialog` 标题定位改 `.ant-modal-title` 精确匹配（防「未能恢复执行审批已记录…」拼接误命中）。
- **验证**：`tests/approval_smoke.mjs` 66/66；`npm run smoke` 8/8（168.7s；早前一次 `mock_409_smoke` 超时 flake，单独 10/10、整套两次复跑 8/8 通过）；`npm run smoke:backend -- --test approval_backend_smoke` 79/79；`npm run gate` WARN-only（存量）；`npm run gate:full` PASS；`npm run visual:full` 52/52 + `visual:diff` PASS；审批专项 3 场景 × 2 视口 `--fail-on-console` PASS 2/2 consoleErrors 0，截图 `test-results/visual-frontend-policy-approvals-consumption/{approval-dialog,approval-inbox,approval-expired}/`（各 desktop/mobile + manifest.json，mobile 已亲看确认）。详见 `evidence.md`。
- **文档/证据**：`proposal.md`（需求澄清 2026-12-18、契约差异与后端现状、Impact）、`tasks.md`（17/17 `[x]` + 证据）；`openspec/changes/frontend-policy-approvals-consumption/evidence.md`；`docs/engineering/codebase-index.json` 重建；`test-results/review-frontend-policy-approvals-consumption.md` 记录独立 review 与修复复核。

## 关键决策

- **待办容器 = 工作区审批页签**（用户 AskUserQuestion 确认）：Studio 右侧工作区新增「审批」页签，按 run 分组；不新增路由（符合 `jimeng-short-drama-ia.md` 「审批/变更集进 Agent 不进新页面」）；弹层仍在收到 `approval_required` 或刷新发现 `pending_approval` 时自动弹出。
- **待办范围 = 当前会话全部审批按 run 分组**（用户确认）：`GET /assistant/approvals/?session=` 拉本会话全部状态（PENDING 置顶、历史可展开）；当前等待 run 另用 `GET /assistant/runs/{run_id}/approvals/` 刷新（后端该端点先触发 `expire_stale`）。
- **取消入口 = 弹层 + 等待条都有「取消本轮」**（用户确认），走 HTTP cancel 并展示 `cancelled_approvals`。
- **`can_decide` 无 context 恒 false**：`AssistantSessionSerializer.get_pending_approval` 无 request context → 前端 `canDecideApproval(a, currentUserId)` 用 `payer === currentUserId` 兜底；列表/详情/run approvals 的 `can_decide` 准确（用于只读判断）。
- **惰性过期走倒计时归零 → `refreshApprovals` → `reloadApprovals` → `listApprovals` + `listRunApprovals`**（后者触发 `expire_stale`）；全局未加 `visibilitychange` 定时轮询。
- **409 `approval_pending` 的 `expires_at` 为 Python isoformat（`+00:00`）**，与 serializer DRF ISO_8601（`...Z`）同刻不同串，前端按时间戳解析；测试按 `getTime()` 比较。
- **后端真实错误语义**（`apps/creation/assistant/approvals.py:decide`）：① 过期 → EXPIRED + 任务 FAILED → 409 `approval_expired`；② 非 payer → 403 `approval_payer_mismatch`（状态不变）；③ 非 PENDING → 409 `approval_consumed`(CONSUMED) / `approval_not_pending`；④ hash 不匹配 → 409 `approval_invalidated`（保持 PENDING）；⑤ `validate_context` 失败（payer/play 变、写权限失效、超预算）→ CANCELLED + 任务 FAILED → 409 `approval_invalidated`；⑥ 成功 → decided + `resume_run`。后端无 `approval_policy_changed` 错误码（mock 保留故障注入并注记）。
- **无 PENDING 的等待任务**：发消息 409 `{reason:'approval_pending', run_id, task_record_id, can_resume:false, can_resume_reason:'approval_expired'|'approval_cancelled'|'approval_missing'}`，detail 提示用 task_record_id 取消；前端 warning 保留输入、等待条提供取消。
- **隔离真实后端 TTL 覆盖**：`tests/smoke_approvals.py` 新增 `/__smoke__/set-approval-ttl` monkeypatch `approval_ttl_seconds`（仅隔离进程；后端下限 `max(30, ...)` 被测试覆盖）；Flow5 用 6s 验证真实倒计时归零 → 惰性过期。
- 后端仓库 `D:\pythonproject\ShortPlayGenerating` 只读，未修改；真实后端 smoke 使用临时 sqlite / stub Celery / 脚本化 `fake_chat`，不触发付费生成。

## 验证记录

| 类型 | 命令/文件 | 结果 | 备注 |
|---|---|---|---|
| mock 审批专项 | `npm run smoke:all -- --test approval_smoke.mjs --verbose` | 66/66 通过（1/1 套件，83.1s） | review 修复后新增 over_budget / resume.ok=false（含历史重开仍失败告警）/ `reason='running'` 不误报 / 等待中 409 过期等用例；「首次提交即过期」用 `inflight()===0` 避免收尾刷新竞态 |
| mock 核心 | `npm run smoke` | 8/8 套件 PASS（168.7s） | 共享组件/hook/mock/adapter 改动回归；早前一次 `mock_409_smoke` 等按钮 25s 超时，单独 10/10、整套两次复跑 8/8（既有套件时序 flake，未触及审批路径） |
| 真实后端 | `npm run smoke:backend -- --test approval_backend_smoke` | 79/79 PASS（0.8min，隔离 Django :8011 临时 sqlite） | 记录见 `test-results/observability/smoke-backend.jsonl`；含 Flow 5b 过期自动刷新、5c `missing_run_spec` 恢复失败及关闭→历史重开仍失败告警 |
| 视觉（全量） | `npm run visual:full` + `npm run visual:diff` | 52/52 PASS；diff PASS | `test-results/visual-full/manifest.json`；仅 `desktop\|/studio/1` 渲染噪声 MAD 0.06 未改基线 |
| 视觉（专项） | `node tests/visual_audit.mjs --base http://127.0.0.1:5999 --serve --routes studio/1 --mock-approval-scenario '{"mode":"dialog"\|"inbox"\|"expired"}' --click ... --fail-on-console --out test-results/visual-frontend-policy-approvals-consumption/<dir>` | 3 场景 × 2 视口 PASS，consoleErrors 0 | 各目录 `manifest.json`；mobile clickSkipped []、body 635/1003，已亲看 desktop/mobile PNG 确认审批页签与过期弹层 |
| 索引 | `npm run index` + `node tests/index_smoke.mjs` | 8/8 PASS | 源码 205 / 入口可达 202 / 路由 39 / 端点 177 / 未解析 0 |
| 静态门 | `npm run gate` / `npm run gate:full` / `npx openspec validate --all` | gate WARN-only（2 条存量原始色值）；gate:full PASS；validate 43 passed / 0 failed | `npm run lint` 审批文件 0 warning |
| 契约静态 | `npm run contract:check` | **存量失败**：`LibraryAsset` 缺 `license, source, attribution` | 非本 change（属 `frontend-asset-library-bgm-license-consumption`）；本 change `AssistantMessage` 7/7 通过 |

## 下一步

1. 归档：`npx openspec archive frontend-policy-approvals-consumption --yes`（**不要 `--skip-specs`**，有 spec delta `specs/frontend/policy-approvals-consumption/spec.md`），归档 commit + 轻量 tag `frontend-policy-approvals-consumption-archived`。
2. 真实模型供应商联调（可选，真实后端 smoke 用 `fake_chat`）：需 `ASSISTANT_APPROVAL_MODE=interactive` + 可用 LLM provider（付费，需用户明确授权）。
3. 下一个待消费 change：`frontend-asset-library-bgm-license-consumption`（untracked 目录已存在，他项）或其他按用户优先级。

## 阻塞

- 真实模型供应商未验证（owner：下次真实供应商联调；条件：可用 LLM provider，脚本化 `fake_chat` 只验证前端消费与后端审批状态机）。无其他阻塞。
- `npm run contract:check` 的 `LibraryAsset` drift 不属于本 change（owner `frontend-asset-library-bgm-license-consumption`）。

## 不要做

- 不要用 `AssistantSession.pending_approval.can_decide` 直接当权限判断（该路径恒 false）；用 `canDecideApproval`。
- 不要给审批新增独立路由/页面：已定 IA 是工作区页签 + 自动弹层。
- 不要在 mock 里加真实 serializer 没有的字段；`approval_policy_changed` 仅是 mock 故障注入。
- 不要把 `tests/smoke_approvals.py` 的 TTL monkeypatch 当成后端行为修改（仅隔离进程）。
- 不要修改后端仓库；真实后端验收保持隔离 sqlite / stub Celery / fake_chat。
- 不要用 `--skip-specs` 归档本 change（有 spec delta）。
- 不要再使用 antd 6 废弃的 `maskClosable`（统一 `mask={{ closable: ... }}`）。
- 不要在 `tests/visual_audit.mjs` 的 click selector 里静默吞超时（可选步骤用 `?` 前缀，非可选未命中应失败）。
- 不要在等待审批 409 后靠手动刷新清 `approvalPending`：`loadApprovals` 已按终态/无 PENDING 自动清理；等待到期由定时器 effect 触发刷新。
