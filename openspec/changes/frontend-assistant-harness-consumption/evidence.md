# Gate 报告：frontend-assistant-harness-consumption

**范围**：解除任务 5.1 的后端 compact 写权限阻塞并收紧真实后端断言；修复隔离后端 `MEDIA_ROOT` 未隔离导致会话树跨运行累积、压缩条目从 UI 截断的问题；任务 5.4 记录 blocked（前端 P1 多 Agent 消费未开始）。无产品代码改动。
**验证状态**：真实后端通过（5.1：隔离 Django + 临时 sqlite + 临时 MEDIA_ROOT + 非 mock Vite，26/26）；mock smoke 通过（核心 8/8 回归）；5.4 未验证（blocked，见下）；视觉 N/A（无 UI 结构改动）
**review**：第 1 轮「可修后通过」（1 important：当前树未复跑/5.1 证据早于 p0 改动 + 2 nit：review 文件悬空、旧日志数字不可复核）→ 修复后**第 2 轮「通过」**（H4 仅 non-blocking：长树截断列为 pre-existing 风险、smoke_learning 归属 learning change、失败次数措辞更正）；findings 见 `test-results/review-frontend-assistant-harness-consumption.md`
**变更文件**：`tests/harness_backend_smoke.mjs`（compact viewer 断言收紧为严格 403；新增 `tree-compaction-entry-backend` 先断言落盘再断言 UI）、`tests/smoke_harness.py` / `tests/smoke_assistant.py`（`settings.MEDIA_ROOT` 指向临时目录）、`openspec/changes/frontend-assistant-harness-consumption/tasks.md`、本文件
**契约**：
- `POST /api/assistant/sessions/{id}/compact/`：viewer 403（后端 `apps/creation/assistant/views.py::compact` 先 `can_write_play` 再参数校验与运行中 409）；运行中 409；owner 200 返回压缩结果。原后端缺口 `2026-11-25-backend-assistant-compact-write-permission` 已落地。
- 会话树存储：`SessionStorage.get_session_file` 为 `MEDIA_ROOT/sessions/{play_id}/{session_id}.jsonl`；隔离库每次重建后 play/session 主键都是 1，若不隔离 `MEDIA_ROOT`，条目会跨 smoke 运行（甚至跨 seeder）累积。`get_tree_structure(max_depth=10)` 在深树时截断尾部，压缩条目因此从 UI 消失（本轮真实复现）。隔离后单次 harness 会话树为 10 条（user/assistant/tool_result + compaction）。
- 协作轮（未验证）：后端 `_maybe_collaborate` 自动路径需 `ENABLE_MULTI_AGENT && ENABLE_AGENT_COLLABORATION`，协作轮通过 TraceRecorder 发 `model_call` span（`agent:{role}`）与 `collaboration` / `agent_communication` 事件；前端 `useAssistantSession` 尚未消费这两个事件，`HarnessSummary` 的 `notable` 不包含纯协作轮特征。
**测试**：
- `npm run gate -- --change frontend-assistant-harness-consumption`（2026-12-17）：exit 0，WARN（任务 5.4 未完成，change 保持 open；非阻塞）
- `npm run gate:full`（2026-12-17）：exit 0；tsc / lint / build / 索引回归 / `openspec validate --all` 全通过（日志 `test-results/gate-full-harness.log`）
- mock smoke：`npm run smoke` PASS **8/8**（2026-12-17，160.2s，日志 `test-results/smoke-core.log`）
- 真实后端：`npm run smoke:backend -- --test harness_backend_smoke` → **26/26 passed**（2026-12-17，`tests/smoke_harness.py` + `tests/harness_backend_smoke.mjs`；隔离 Django、临时 sqlite、临时 MEDIA_ROOT；日志 `test-results/smoke-harness-backend.log`）
  - 覆盖：trace 刷新恢复、计划恢复/取消、手动压缩、tree/fork/navigate、navigate 403/409、compact 运行中 409、`compact-viewer-403 — status=403`（原 `compact-viewer-permission` 接受 403||200 的宽松断言已收紧）、`tree-compaction-entry-backend`（UI 之前先断言压缩条目已落盘 JSONL）、工具终止但轮次 done 与完整 trace、AgentConfig 三字段读回。
  - **首次失败与根因（2026-12-17）**：同一套件今日三次失败（04:49、04:51、05:02，第三次已加落盘断言，第四次修复后 26/26），均卡在「压缩后历史树出现压缩摘要」。`/__smoke__/db` 显示树已累积 37 条（含 assistant smoke 的 9 条 tot + 3 次 compaction），超过后端 `get_tree_structure(max_depth=10)` 的截断深度，压缩条目在 UI 不可见。根因是 `MEDIA_ROOT` 未随隔离库隔离：树文件固定写 `media/sessions/{play}/{session}.jsonl`，而每轮隔离库主键都是 1，跨运行/跨 seeder 累积。修复：`smoke_harness.py` / `smoke_assistant.py` 把 `settings.MEDIA_ROOT` 指向各自临时目录（未登记的 `smoke_learning.py` 已预置同类隔离，随 learning change 提交）；修复后单次树 10 条、26/26 通过。
  - 回归：`npm run smoke:backend -- --test assistant_backend_smoke` → 24/24 passed（MEDIA_ROOT 隔离未影响 p0 套件，日志 `test-results/smoke-assistant-backend.log`）。
- 视觉：N/A（无 UI 结构改动）
**同类扫描**：`tests/harness_backend_smoke.mjs` 中其他权限断言（navigate viewer 403 等）已核对均为严格状态码，无需同类收紧；`tests/smoke_harness.py` 的 MEDIA_ROOT 隔离已同步到 `smoke_assistant.py`（ToT 写树）；`smoke_learning.py` 已预置同类隔离，属于 learning change（未登记 runner，不随本 change 提交）；`smoke_membership.py` / `smoke_error_envelope.py` 未开启规划/ToT/压缩，不写会话树，暂不需要。
**未完成 / 风险**：
- **5.4 blocked（2026-12-18 复核）**：原因——前端 P1 多 Agent 消费（`frontend-assistant-p1-p2-consumption` 1.1）未开始，且 D-036（2026-12-16）已将多 Agent 后置为待证/包袱项：`useAssistantSession` 未消费 `collaboration` / `agent_communication` 事件；`HarnessSummary.tsx:51-53` 的 `notable` 仅由 retries / repaired / fallbacks / terminated / compactions / reflections / evals 触发，纯协作轮不渲染摘要；前端无协作轮入口。owner：产品重新裁决多 Agent 优先级（见 `docs/engineering/reference/backend-frontend-alignment.md` §7）。下次验收条件：多 Agent 重新立项且 P1 落地协作轮入口与事件消费后，开启 `ENABLE_MULTI_AGENT` + `ENABLE_AGENT_COLLABORATION` 跑隔离真实后端协作轮并断言协作事件/摘要渲染。
- **长树截断（pre-existing 产品限制，非本 change 引入）**：后端 `/tree/` 调 `get_tree_structure(max_depth=10)` 且未传 depth；真实会话超过约 12 条后，深度 >10 的条目只返回 id/type 桩，新压缩/反思/分支摘要或 active 条目可能不在结构中，前端只判 `total_entries===0`、无截断提示（`HarnessDrawer.tsx`）。本 change 的 5.1 26/26 只覆盖隔离单轮 10 条树；长会话显示需后端放宽 depth 或前端按 `total_entries` 提示，另立后端 change 处理。
**下一步**：保持 change open（5.4 等产品重新裁决多 Agent 与 P1 联调）；其余任务已完成，待 multi-agent 重新立项并落地 P1 后补齐 5.4 再归档。
