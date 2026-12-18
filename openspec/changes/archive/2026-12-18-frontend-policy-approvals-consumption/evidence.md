# Gate 报告：frontend-policy-approvals-consumption

**范围**：消费后端执行审批（`AssistantApproval`）：审批弹层、Studio 工作区「审批」页签待办/历史、批准/拒绝/取消本轮、刷新重放、`approval_pending` 409、过期/失效/权限反馈；同步 mock 状态机、mock/真实后端 smoke 与视觉场景。
**验证状态**：mock 通过 / 真实后端通过 / 真实模型供应商未验证（seeder 用脚本化 `fake_chat`，不调用真实/付费模型）
**review**：独立只读 code-reviewer 首轮「可修后通过」（2 重要 + 4 nit，无阻断）→ 全部修复 → 复核「通过」；复核提出的 2 条非阻断残留 nit（恢复失败告警不持久、`reason='running'` 误报）已同会话修复并补回归。findings/修复/复核落盘：`test-results/review-frontend-policy-approvals-consumption.md`

**变更文件**：
- 契约/类型：`src/types/assistant.ts`、`src/api/assistant.ts`、`src/api/client.ts`（`silentErrorToast`）、`src/utils/approval.ts`（新）
- UI/交互：`src/components/assistant/ApprovalDialog.tsx`（新）、`src/components/assistant/ApprovalInbox.tsx`（新）、`src/components/assistant/ToolCallChip.tsx`（已拒绝/待审批步骤态）、`src/components/assistant/MessageList.tsx`、`src/components/assistant/Composer.tsx`、`src/components/assistant/QuestionCard.tsx`、`src/hooks/useAssistantSession.ts`、`src/hooks/useAssistantRealtime.ts`、`src/pages/studio/StudioWorkspace.tsx`、`src/pages/studio/StudioCanvas.tsx`、`src/pages/studio/studio.css`
- 存量同根因清理（review nit）：`src/components/creator-flow/QuickModelConfigModal.tsx`、`src/pages/distribution/SubtitleEditor.tsx`（antd 6 废弃 `maskClosable` → `mask={{ closable: !saving }}`）
- mock：`src/mock/assistant.ts`（审批状态机 + 验收辅助 `__spApprovalMock` + 视觉场景种子 `__spApprovalScenario`；含 `over_budget` 上下文失效同构、`resumeFailures` 持久化夹具 `failNextResume`、`inflight()` 静默探测）；`src/mock/adapter.ts`（mock 请求 in-flight 计数，供验收用例等待收尾刷新静默）
- 测试/工具：`tests/approval_smoke.mjs`（新）、`tests/smoke_approvals.py`（新）、`tests/approval_backend_smoke.mjs`（新）、`tests/visual_audit.mjs`（`--mock-approval-scenario`、`?` 可选 click 前缀 + 严格 click selector、`--fail-on-console`）、`tests/index_smoke.mjs`、`scripts/smoke_mock.mjs`、`scripts/smoke_backend_runner.mjs`
- 文档/索引：`openspec/changes/frontend-policy-approvals-consumption/{proposal.md,tasks.md,evidence.md}`、`docs/engineering/session-notes/2026-12-18-frontend-policy-approvals-consumption.md`、`docs/engineering/codebase-index.json`

**契约**（2026-12-18 核对后端 `apps/creation/assistant/{models,serializers,views,approvals,run_journal,runner}.py`）：

| 端点 | 响应/请求 | 权限 | 错误 |
|---|---|---|---|
| `GET /api/assistant/approvals/?status=&session=&run=&play=` | 分页信封 `{page,limit,total,data}` → 前端 `fetchAll` 解为列表；字段 `id, run, session, play, tool_name, tool_use_id, assistant_message, args_hash, args_summary, risk, effect, stage, status, scope, policy_fingerprint, payer, requested_by, reason, requested_at, expires_at, decided_by, decided_at, decision_reason, consumed_at, resume_seq, can_decide` | 有短剧访问权成员（active PlayMember 任意角色）或平台管理员；非成员不可见；`can_decide = PENDING && payer==当前用户` | 过滤非法值返回空；`GET /approvals/{id}/` 非成员/管理员 404；不触发惰性过期 |
| `GET /api/assistant/approvals/{id}/` | 同上单条 | 同上；`can_decide` 准确 | 404 |
| `GET /api/assistant/runs/{run_id}/approvals/?status=` | `{run_id, approvals}`（按 `requested_at` 升序） | 仅会话所有者或管理员 | 404；先对会话 `expire_stale` |
| `POST /api/assistant/approvals/{id}/approve|reject/` | body `{expected_args_hash?: str<=64, reason?: str<=2000}` → `{approval, resume}`；成功状态 APPROVED/REJECTED→CONSUMED（批准执行后）；`resume` `{ok, dispatched, reason?, ...}` | 仅付款方可决定（非付款方 403 不动状态） | 400 校验失败；403 `approval_payer_mismatch`；409 `approval_expired`（PENDING 且已过期 → EXPIRED+任务 FAILED，仅首次）；409 `approval_consumed`（重复批准）；409 `approval_not_pending`（其它非 PENDING，含已 EXPIRED/CANCELLED/REJECTED）；409 `approval_invalidated`（hash 不匹配保持 PENDING；上下文失效 → CANCELLED+任务 FAILED） |
| `POST /api/assistant/sessions/{id}/cancel/` | `{task_record_id, status:'CANCELLED', cancelled_approvals}` | 会话所有者 | 无轮次 409 `没有运行中的轮次`；等待轮次作废 PENDING/APPROVED→CANCELLED |
| `POST /api/assistant/sessions/{id}/messages/`（等待态） | 409 `{reason:'approval_pending', approval_id, task_record_id, tool_name, expires_at}`；无 PENDING 等待任务时 `{reason:'approval_pending', run_id, task_record_id, can_resume:false, can_resume_reason:'approval_expired'|'approval_cancelled'|'approval_missing'}` | 会话所有者 | 不创建新轮次 |

- 会话：`waiting_task_id: number | null`、`pending_approval: AssistantApproval | null`（该序列化路径无 request context → `can_decide` 恒 false；前端用 `payer === currentUserId` 兜底）；等待审批时 `running_task_id=null`。
- 事件：`approval_required {approval_id, tool, tool_use_id, risk, effect, reason, expires_at}`（不发 `done`）；`approval_decided {approval_id, tool_use_id, decision: approved|rejected|expired|cancelled, reason}`；`approval_expired {approval_id, tool_use_id}`（`approval_consumed` 仅 journal）。
- 备注：409 `approval_pending` 的 `expires_at` 为 Python `isoformat()`（`+00:00`），serializer 为 DRF ISO_8601（`...Z`），时间戳等价、字符串不同；前端按时间解析。
- mock：`src/mock/assistant.ts` 与上述字段/状态机/权限/错误文案同构（含 `approval_policy_changed` mock 故障注入与真实后端无该错误路径的注记）。

**测试**：
- `npm run gate`：PASS（仅 2 条存量原始色值 WARN；token mismatch 0；import layering 0；代码索引一致）
- `npm run gate:full`：PASS（tsc -b --force / lint / build / index smoke / openspec validate 全过）
- `npx tsc -b --pretty false`：exit 0
- `npm run lint`：exit 0；本 change 新增/修改的审批文件 0 warning（`ApprovalDialog.tsx` / `ApprovalInbox.tsx` 原有 `set-state-in-effect` 2 条 warning 已通过移除 effect 内同步 `setNow` 消除）；`QuickModelConfigModal.tsx` 存量 exhaustive-deps warning 未变
- `npm run build`：exit 0
- `npx openspec validate --all`：43 passed / 0 failed（仅 3 条存量 overview 警告）
- `node tests/index_smoke.mjs`：8/8 checks passed（更新默认 8 / 扩展 21 套件计数 + 审批端点/组件索引可达断言）
- mock smoke：`tests/approval_smoke.mjs` → `npm run smoke:all -- --test approval_smoke.mjs --verbose` **66/66**（83.1s；review 修复后新增 over_budget、resume.ok=false（含关闭→历史重开仍为失败告警）、`reason='running'` 不误报、等待中 409 过期自动隐藏等待条等用例；「首次提交即过期」等 `__spApprovalMock.inflight()===0` 收尾静默避免竞态）；核心 `npm run smoke` **8/8** 套件（168.7s，回归 `useAssistantSession`/`MessageList`/`ToolCallChip`/mock/adapter 改动；早前一次运行 `mock_409_smoke` 在 25s 等按钮处超时、单独复跑 10/10、整套两次复跑 8/8 通过，判为既有套件时序 flake，非本 change 引入——该套件未触及审批路径）
- 真实后端：`tests/smoke_approvals.py` + `tests/approval_backend_smoke.mjs` → `npm run smoke:backend -- --test approval_backend_smoke` **79/79**（0.8min，隔离 Django :8011，临时 sqlite，`ASSISTANT_APPROVAL_MODE=interactive`，monkeypatch `pipeline.dispatcher.send_task` inline stub Celery，`AIGateway.chat` 脚本化，不触发付费生成；隔离进程内 `assistant_views.MESSAGE_RPM=10_000` 以免套件 >10 条消息触发真实限流，并新增 `/__smoke__/clear-run-spec` 注入恢复失败夹具）；记录见 `test-results/observability/smoke-backend.jsonl`
  - 覆盖：弹层自动打开/字段/等待条；真实 `memory_save` 批准→`resume_run`→CONSUMED→记忆写入→重复批准 409；拒绝对话与 `approval_rejected` reason 回传模型、UI 不显失败；等待元数据与 `can_decide` quirk；等待中发消息 409 保留输入；viewer/admin/stranger 权限矩阵（403 payer_mismatch / 404）；reload 重放；等待条/弹层取消（cancelled_approvals=1/0）；hash 不匹配保持 PENDING 后可成功批准；owner 降 viewer 上下文失效 409 → CANCELLED + 任务 FAILED；TTL 缩至 6s 验证倒计时归零→`listRunApprovals` 惰性过期→EXPIRED 只读；过期后首次提交 409 `approval_expired` + 二次 `approval_not_pending`；无 PENDING 等待任务 409 `can_resume_reason='approval_cancelled'`；列表 status/session/run 过滤与 run approvals 形状；Flow 5b：等待中发消息 409 后关弹层不点任何入口，等待条到期自动隐藏、审批 EXPIRED、无「取消本轮」残留、下一轮成功后等待条不再出现；Flow 5c：`/__smoke__/clear-run-spec` 使 `resume_run` 返回 `missing_run_spec`，批准/拒绝后弹层显示 warning「已批准/已拒绝，但未能恢复执行」而非成功文案，批准后关闭弹层再从「审批」历史重开仍为失败告警（`resume-failed-approve-reopen-history-warning`），审批状态正确、task RECOVERY_REQUIRED、run events 含 `recovery_required`；无 pageerror
- 视觉：`npm run visual:full` **52/52** PASS（`test-results/visual-full/manifest.json`）；`npm run visual:diff` PASS（与基线一致，仅 `desktop|/studio/1` 渲染噪声 MAD 0.06 / 阈值 1，未改基线）；审批专项 3 场景 × 2 视口（`--mock-approval-scenario '{"mode":"dialog"|"inbox"|"expired"}'` + `--serve` 确定性 mock + `--fail-on-console`，三场景 consoleErrors 0、pageErrors 0）：
  - `test-results/visual-frontend-policy-approvals-consumption/approval-dialog/{desktop,mobile}__studio_1.png` + `manifest.json`（弹层：工具/风险/参数摘要/hash/倒计时/取消本轮 + 等待条；body 1110/594，clickSkipped []）
  - `test-results/visual-frontend-policy-approvals-consumption/approval-inbox/{desktop,mobile}__studio_1.png` + `manifest.json`（审批页签：待审批置顶 + 历史展开，等待条，对话步骤「等待审批」；desktop body 1189、mobile body 635，mobile clickSkipped []——经 `?.sp-studio__switch .ant-segmented-item:has-text("工作区")` 可选前缀进入窄屏工作区→审批页签→历史展开；已亲看 mobile PNG 确认）
  - `test-results/visual-frontend-policy-approvals-consumption/approval-expired/{desktop,mobile}__studio_1.png` + `manifest.json`（历史「查看」→ 过期只读弹层，按钮禁用；desktop body 1458、mobile body 1003，mobile clickSkipped []，已亲看 mobile PNG 确认）
- `npm run contract:check`：**既有失败，非本 change 引入**——`LibraryAsset` 前端缺少后端新增字段 `license, source, attribution`（与 `frontend-asset-library-bgm-license-consumption` 相关，属主为该 change；本 change 未改 `src/types/models.ts` / `LibraryAsset`）。本 change 涉及的 `AssistantMessage` 通过（7/7）。

**同类扫描**：
- 信封/错误：核验 409 顶层附加字段经 `normalizeEnvelopeError` 透传（`reason / approval_id / task_record_id / tool_name / expires_at / run_id / can_resume / can_resume_reason`），`silentErrorToast` 覆盖审批与 cancel 的 403/409/5xx，不弹全局 toast、不触发 401 流程；业务码/正则未新增。
- 状态机/事件：PENDING→APPROVED/REJECTED/EXPIRED/CANCELLED→CONSUMED 全路径；`approval_required` 幂等（`surfacedApprovals` 按 approval_id 去重）；`approval_decided`/`approval_expired` 幂等更新；过期不自动重试；hash 不匹配保持 PENDING 可重试。
- 生命周期：切换/新建会话 `resetView` 清空 approvals/surfaced/deciding；`loadApprovals` 视图代际校验；PENDING 消失时补拉 `getSession` 清等待指针；`reloadApprovals` 先审批列表后会话 meta；等待到期定时器 effect（`pendingApproval.expires_at` / `approvalPending.expiresAt`，到期后 `reloadApprovals` + 最多 30 次 1s 重试，卸载/依赖变化清理定时器）使关弹层后过期自动反映到等待条与审批页签；`loadApprovals` 合并后清掉已转终态/已无匹配 PENDING 的 `approvalPending`（无 `approvalId` 的 orphan-waiting 保留到取消本轮），`send` 成功与 `cancel` 成功亦清，避免等待条永久卡住；`ApprovalInbox` 将本地过期 PENDING（`Date.parse(expires_at) <= now`）移出待审批分组归入历史；全局未加 `visibilitychange` 定时轮询（按倒计时/事件/用户操作触发）。
- review 修复同类扫描：`maskClosable` 废弃 API 扫描全仓 `src/**` 命中 `ApprovalDialog.tsx`、`QuickModelConfigModal.tsx`、`SubtitleEditor.tsx` 三处并同步迁移为 `mask={{ closable: ... }}`；`resume.ok=false` 统一走 `resumeFailed` → 弹层顶部 warning Alert（「已批准/已拒绝，但未能恢复执行」）不再与成功 Alert 冲突，且 hook 以 `resumeFailures` 按 approvalId 记忆（关闭弹层从历史重开仍显示失败告警），通用 APPROVED/REJECTED 文案改为不承诺“正在恢复/已继续”；`reason='running'` 不视为恢复失败（`resumeFailed = reason !== 'running'`）；mock `validate_context` 与后端同序补 `approval_budget_exceeded`；`tests/visual_audit.mjs` click selector 由静默 `.catch(()=>{})` 改为可选 `?` 前缀 + 非可选命中失败即失败（`clickSkipped` 记录），防止“截图实际停在别的面板仍 ok:true”；`ApprovalDialog` / 空等待条的取消入口仅在等待态显示，过期/终态无「取消本轮」残留；`src/mock/adapter.ts` 的 `inflight` 计数仅用于验收等待请求静默（不改变响应行为）。
- UI 状态：拒绝步骤「已拒绝」、等待审批步骤「待审批」且不再显示「失败」；取消/过期只读弹层无「取消本轮」；过期为 warning Alert + 只读；按钮防重 `decidingIds`；composer 等待 409 保留输入并 warning。
- 权限：owner/editor（付款方）可决定；viewer 成员只读且 403 `approval_payer_mismatch`；平台管理员可读不可决定；非成员 404 且列表不可见（真实后端 smoke 覆盖 + mock 同构）。
- 令牌：审批样式仅使用 `--sp-*` / `color-mix(... var(--sp-*))`，`npm run gate` 硬编码色值统计未回升（149 hex / 98 rgba 与基线一致）；`StudioCanvas` 审批页签不新增路由（`index_smoke` 路由数 33 页面不变）。
- mock 字段：`AssistantApproval` mock 仅含真实 serializer 字段（`approval-contract-fields` 逐字段断言）。

**未完成 / 风险**：
- 真实模型供应商未验证：隔离后端使用 `fake_chat` 脚本化模型触发 `memory_save` 策略 ask；真实 LLM 下工具选择/参数仍可能不同（前置条件同后端：`ASSISTANT_APPROVAL_MODE=interactive`）。owner：下次真实供应商联调；验收条件：配置可用 LLM provider 后在隔离环境跑同流程或手工确认。
- `npm run contract:check` 存量失败（`LibraryAsset` drift）不属于本 change；owner：`frontend-asset-library-bgm-license-consumption`；本 change 的 `AssistantMessage` 对照通过。
- 真实后端 smoke 的过期测试用 seeder 覆盖 TTL 为 6s（生产默认 900s、下限由后端 `max(30, ...)` 约束），并在隔离进程放宽 `views.MESSAGE_RPM=10_000`（生产 10/分钟，套件 1 分钟内 >10 条消息），只影响隔离测试进程，不修改后端代码/配置。
- 核心 `npm run smoke` 中 `tests/mock_409_smoke.mjs` 首跑出现一次 25s 等按钮超时（单独复跑 10/10、整套复跑 8/8 通过），属既有套件时序脆弱点，非本 change 引入；如需根治 owner 可在后续测试加固中放宽该等待/复用就绪信号。
- 后端仓库 `D:\pythonproject\ShortPlayGenerating` 只读，未修改。

**下一步**：`npm run gate -- --change frontend-policy-approvals-consumption --require-complete --require-evidence` → commit → `npx openspec archive frontend-policy-approvals-consumption --yes`（含 spec delta 合并）并打轻量 tag。
