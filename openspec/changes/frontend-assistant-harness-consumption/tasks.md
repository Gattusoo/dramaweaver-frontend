# Tasks

> 验收口径（2026-12-25 补）：每条顶层任务至少一条可判定的 `验收：`（命令/断言/截图/真实后端记录）；三态口径为 mock 验证 / 真实后端验证 / 未验证；blocked 写明原因 + owner + 下次验收条件；`[x]` 必须有仓库内证据。

## 1. 契约、类型与 API

- [x] 1.1 为 `span`、`tool_error`、`compaction`、`reflection`、`eval` 替换 `Record<string, unknown>` 占位类型；保留开放事件流的容错与现有 `done` 终止语义。
  - 验收：`npx tsc -b` 通过；`src/types/assistant.ts` 中事件联合类型含 `tool_error`/`compaction`/`reflection`/`eval` 等明确结构（无 `Record<string, unknown>` 占位），未知事件仍被容错忽略且 `done` 终止语义不变。
- [x] 1.2 定义 TurnTrace/Span/Eval、SessionTree/Entry、PlanResponse 类型；实现 trace、tree、tree/navigate、tree/fork、compact、plan、plan/cancel API 封装，路径与后端 views.py 一致。
  - 验收：`npx tsc -b` 通过；`src/api/assistant.ts` 的 trace/tree/navigate/fork/compact/plan/cancel 路径与后端 views.py 一致；`tests/harness_smoke.mjs` 23/23 与 `tests/harness_backend_smoke.mjs` 26/26 覆盖对应端点。
- [x] 1.3 保存本轮发送响应中的 task_record_id，并在切换会话、续接运行中轮次时正确关联；不以 tool_use_id 代替 TaskRecord id。
  - 验收：`tests/harness_smoke.mjs` 的 `historical-trace-after-switch` 通过（按 task_record 查询 trace，不依赖事件流）；`tests/harness_backend_smoke.mjs` 的 `trace-task-record-title` 断言 trace 标题为 `轮次 #<task_record_id>`。

## 2. 执行摘要与轮次 trace

- [x] 2.1 在 useAssistantSession 中按 trace_id/span_id 归并 span，记录终止型 tool_error、压缩、反思和 eval；切换会话清空，避免跨剧泄漏。
  - 验收：`tests/harness_smoke.mjs` 的 `span-idempotent`、`retry-summary`、`eval-summary`、`session-isolation` 通过；切换会话后不显示上一会话诊断。
- [x] 2.2 在消息流/活动工具摘要中展示已完成的重试、修复、fallback 和工具终止原因；不宣称收到实时“重试中”事件，不把单个工具终止误报为整轮失败。
  - 验收：`tests/harness_smoke.mjs` 的 `retry-summary`、`tool-termination-degraded` 通过（终止型 tool_error 展示原因且整轮仍按 done 降级完成）；`tests/harness_backend_smoke.mjs` 的 `harness-summary`、`tool-error-not-turn-failure` 通过。
- [x] 2.3 在对应用户轮次提供 trace 入口，展示调用时序、耗时、token/费用归因和 eval 摘要；空 trace 显示轮次状态，失败可重试。
  - 验收：`tests/harness_smoke.mjs` 的 `trace-loaded`、`trace-eval-diagnostic`、`trace-pending-while-running`、`trace-retry` 通过（含耗时/token/费用与 eval 仅作诊断）。
- [x] 2.4 长轮询结束或刷新后可加载对应轮次完整 trace，避免只依赖易失的事件流。
  - 验收：`tests/harness_smoke.mjs` 的 `historical-trace-after-switch` 与 `tests/harness_backend_smoke.mjs` 的 `trace-after-reload`、`trace-loaded`、`trace-terminated-span` 通过（刷新/重载后从服务端加载完整 trace）。

## 3. 会话树、压缩与计划操作

- [x] 3.1 工作台提供只读历史树，标注活动条目及 compaction/reflection/branch_summary，复用现有树组件并保证键盘可浏览。
  - 验收：`tests/harness_smoke.mjs` 的 `tree-loaded`、`tree-keyboard` 通过（antd Tree 可键盘浏览）；`tests/harness_backend_smoke.mjs` 的 `tree-loaded` 通过（真实后端历史树 ≥4 条目）。
- [x] 3.2 提供导航与 fork；明确导航会改变后续模型上下文，运行中禁用，403/409/失败时不错误更新本地分支。fork 不冒充已创建新会话。
  - 验收：`tests/harness_smoke.mjs` 的 `fork-preview`、`navigate-failure-keeps-branch`、`navigate-success` 通过；`tests/harness_backend_smoke.mjs` 的 `fork-preview`、`navigate-success`、`navigate-viewer-403`、`navigate-running-409` 通过。
- [x] 3.3 提供手动压缩与聚焦说明；成功后刷新树和摘要，不伪造消息持久化。
  - 验收：`tests/harness_smoke.mjs` 的 `manual-compact`、`tree-refreshed-after-compact` 通过；`tests/harness_backend_smoke.mjs` 的 `manual-compact`、`tree-compaction-entry`、`compact-viewer-403`、`compact-running-409` 通过。
- [x] 3.4 进入/刷新会话时恢复活跃计划，支持取消；活跃计划、完成计划和放弃计划的状态不得混淆。
  - 验收：`tests/harness_smoke.mjs` 的 `plan-finished`、`plan-active-after-turn`、`plan-restored-on-enter`、`plan-cancel`、`plan-tab-abandoned` 通过；`tests/harness_backend_smoke.mjs` 的 `real-plan-created`、`plan-restored-on-reload`、`plan-progress-from-server`、`plan-cancel`、`plan-cancelled-persisted` 通过。
- [x] 3.5 展示压缩与反思摘要；eval 只作为诊断结果，不包装为业务质量评分。
  - 验收：`tests/harness_smoke.mjs` 的 `eval-summary`、`trace-eval-diagnostic`（「不作为作品质量评分」）与压缩摘要条目断言通过；`tests/harness_backend_smoke.mjs` 的 `tree-compaction-entry`、`tree-compaction-entry-backend` 通过。

## 4. Mock 与自动验证

- [x] 4.1 mock 补齐事件、trace、树、压缩和计划端点，覆盖成功重试、参数修复、fallback、工具终止、空 trace 和活跃计划恢复。
  - 验收：`src/mock` 补齐事件/trace/树/压缩/计划端点；`tests/harness_smoke.mjs` 覆盖成功重试、参数修复、fallback、工具终止、空 trace 与活跃计划恢复（23/23）。
- [x] 4.2 增加 mock 浏览器回归：事件幂等、跨会话/跨轮次隔离、trace 加载重试、分支操作失败、计划取消与压缩刷新。`tests/harness_smoke.mjs` 23/23 通过。
  - 验收：`node scripts/smoke_mock.mjs --test harness_smoke.mjs` → `tests/harness_smoke.mjs` 23/23 passed（事件幂等、跨会话/跨轮次隔离、trace 加载重试、分支失败、计划取消与压缩刷新）。
- [x] 4.3 `npm run build`、`npm run lint` 与 `npx openspec validate --all` 通过；新增 warning 需说明，不隐藏失败。
  - lint 新增 1 处 `TurnTraceModal` 的 `react(set-state-in-effect)` warning，与既有 `ProposalPreviewModal` 同类（effect 内加载后置 loading/error），保留并记录，不隐藏。
  - 验收：`npm run build`、`npm run lint`（0 error；既有 warning 逐条说明）与 `npx openspec validate --all` 通过（2026-12-17 `gate:full` exit 0，日志 `test-results/gate-full-harness.log`）。

## 5. 真实后端验收（不得由 mock 代替）

- [x] 5.1 后端 Phase 1 修复落地后，验证 trace 刷新恢复、计划恢复/取消、手动压缩与历史树；检查 403/409 权限与运行中语义。
  - 验收：`npm run smoke:backend -- --test harness_backend_smoke` 全绿并落日志（2026-12-17 26/26，`test-results/smoke-harness-backend.log`）；覆盖 trace 刷新恢复、计划恢复/取消、手动压缩、tree/fork/navigate、navigate/compact 403 与运行中 409。
  - 2026-11-25 真实验收（`tests/smoke_harness.py` + `tests/harness_backend_smoke.mjs`，隔离 Django）：trace 刷新恢复、计划恢复/取消、手动压缩、tree/fork/navigate、navigate 403/409、compact 409 均通过。
  - **阻塞（已解除）**：`POST /compact/` 曾对已降级为 viewer 的会话归属者返回 200（未校验 `can_write_play`）；后端仓库 change `2026-11-25-backend-assistant-compact-write-permission` 已落地——`apps/creation/assistant/views.py::compact`（484-495 行）先 `can_write_play` 再参数校验/运行中 409。2026-12-16 复测：`tests/harness_backend_smoke.mjs` 将 `compact-viewer-permission`（原接受 403||200）收紧为严格 `compact-viewer-403`（status===403），25/25 passed。
  - 2026-12-17 当前树复验：`npm run smoke:backend -- --test harness_backend_smoke` **26/26 passed**，含 `compact-viewer-403 — status=403` 与新增 `tree-compaction-entry-backend`（UI 前先断言压缩条目落盘）。复验中发现并修复隔离缺陷：`MEDIA_ROOT` 未随临时库隔离，会话树 JSONL 按固定 play/session 主键跨运行累积，超过 `get_tree_structure(max_depth=10)` 后压缩条目从 UI 截断；`smoke_harness.py` / `smoke_assistant.py`（及 `smoke_learning.py`）已把 `MEDIA_ROOT` 指向临时目录，修复后 assistant_backend_smoke 24/24 回归通过。见 `evidence.md`。
- [x] 5.2 真实后端验证“工具终止但轮次降级完成”与完整 trace；未复现的故障场景记录为未验证，不用脚本事件冒充。
  - 验收：`tests/harness_backend_smoke.mjs` 的 `real-tool-terminated-degraded`、`trace-terminated-span`、`harness-summary`、`tool-error-not-turn-failure` 通过（轮次 outcome=done，trace 含 8 spans / tool_retries=1，终止工具可见；未复现场景登记为未验证）。
  - `tests/smoke_harness.py` 注入真实 `ToolError`（`get_play_overview` 永久错误）与 `OperationalError`（`get_episode_script` 首次瞬时错误）：轮次 `outcome=done`，trace 8 spans（4 model / 3 tool），tool_retries=1，终止工具可见；前端摘要、trace 与刷新后查询均通过。
- [x] 5.3 待后端 harness 预算接线变更完成后，再为 AgentConfig 增加 `max_tool_attempts`、`max_total_tool_attempts`、`tool_retry_backoff_ms` 并验证保存/读回；不在此前交付无效表单。
  - 验收：`npx tsc -b` 通过；AgentConfig 类型/表单含 `max_tool_attempts`、`max_total_tool_attempts`、`tool_retry_backoff_ms`；隔离真实后端 PATCH/GET `agent-configs/1/` 读回一致（4 / 21 / 120，2026-12-17 验证记录）。
  - 前端三字段与校验已随本变更实现（类型、表单、默认值）；真实后端 PATCH/GET 读回一致：`max_tool_attempts=4`、`max_total_tool_attempts=21`、`tool_retry_backoff_ms=120`（隔离 Django `agent-configs/1/`）。
- [ ] 5.4 与 P1 多 Agent 消费联调时验证协作轮次的 harness 摘要；D-036（2026-12-16）后多 Agent 后置，P1 1.1 未开始前本项保持 blocked，重新裁决前不开工。
  - 验收：多 Agent 重新立项且 P1 落地协作轮入口与 `collaboration`/`agent_communication` 事件消费后，开启 `ENABLE_MULTI_AGENT` + `ENABLE_AGENT_COLLABORATION` 跑隔离真实后端协作轮，断言协作事件与 harness 摘要渲染并落日志；在此之前保持 `[ ]`。
  - 预算修复前置已解除：后端 `2026-11-15-phase2-multi-agent-budget-remediation` 已归档（15/15）；本变更未开启 `ENABLE_MULTI_AGENT` 联调，故仍不勾选。
  - **blocked（2026-12-18 复核）**：原因——前端 P1 多 Agent 消费（`frontend-assistant-p1-p2-consumption` 1.1）未开始，且 D-036（2026-12-16）已将多 Agent 后置为待证/包袱项：`src/hooks/useAssistantSession.ts` 未消费 `collaboration` / `agent_communication` 事件，`src/components/assistant/HarnessSummary.tsx:51-53` 的 `notable` 仅由 retries / repaired / fallbacks / terminated / compactions / reflections / evals 触发，纯协作轮产生的 `model_call` span 不会渲染本轮执行摘要；前端也没有协作轮入口，无法在真实后端发起并验收协作轮摘要。owner：产品重新裁决多 Agent 优先级（见 `docs/engineering/reference/backend-frontend-alignment.md` §7）。下次验收条件：多 Agent 重新立项且 P1 落地协作轮入口与 `collaboration` / `agent_communication` 事件消费后，开启 `ENABLE_MULTI_AGENT` + `ENABLE_AGENT_COLLABORATION` 跑隔离真实后端协作轮，断言协作事件与 harness 摘要渲染，再勾选本项。

## Dependencies / Boundaries

- 后端已归档 harness 基础、tree/plan/compact API 及相关修复（含 `2026-11-15-phase1-max-review-remediation`、`2026-11-15-phase2-multi-agent-budget-remediation`）；按任务逐项记录阻塞。
- 多 Agent 角色可视化、多方案对比继续由 `frontend-assistant-p1-p2-consumption` 跟踪（D-036 后多 Agent 已后置，重新裁决前不开工）；WebSocket 实时协作不提前开工。
