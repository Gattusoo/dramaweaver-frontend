# Tasks

> 验收口径（2026-12-25 补）：每条顶层任务至少一条可判定的 `验收：`（命令/断言/截图/真实后端记录）；三态口径为 mock 验证 / 真实后端验证 / 未验证；blocked 写明原因 + owner + 下次验收条件；`[x]` 必须有仓库内证据。

> 迁移自后端 `2026-11-11-agent-maturity-upgrade/tasks.md`（2.1.10 / 2.4.1.5 / 3.2.9），原文验证要求保留。2026-11-16 对齐后端进度：任务 1.1 / 2.1 的后端前置**已满足**（对应后端变更已归档），可开工。**2026-11-24 更新**：3.1 的后端前置也已满足（`2026-11-20-backend-realtime-events` 已归档）；实时通道的连接管理、中断、指令队列、降级等消费实现已拆至 `frontend-assistant-realtime-trust-consumption`，本任务保留「实时展示 Agent 状态 + 人工介入入口」的验收并以该变更为实现载体，不重复实现传输层。**2026-12-18 更新**：D-036（2026-12-16）已将多 Agent 后置，1.1 在重新裁决前不开工；2.1 多方案对比待产品裁决；对齐背景见 `docs/engineering/reference/backend-frontend-alignment.md`。

## 1. 多Agent协作可视化（承接后端 Phase 2.1.10）

- [ ] 1.1 助手工作台展示多 Agent 执行过程与通信记录（当前执行的 Agent、任务分配、TASK/RESULT/FEEDBACK 消息）
  - 前置 ✅：后端 `POST /api/assistant/sessions/{id}/collaborate/` 与 `AgentCommunication` 已交付（`2026-11-14-backend-multi-agent` 归档）
  - 门控：联调需后端开启 `ENABLE_MULTI_AGENT` / `ENABLE_AGENT_COLLABORATION`（竞争另需 `ENABLE_AGENT_COMPETITION`）
  - 注意：协作预算缺陷（`max_collab_cost` 配不了 / 默认不限制 / 量纲错配）已由后端 `2026-11-15-phase2-multi-agent-budget-remediation` 修复并归档（15/15），不再阻塞；但 D-036（2026-12-16）已将多 Agent 后置，本任务重新裁决前不开工，也不宣称协作费用上限已在 UI 生效
  - 验收：实时显示当前执行的 Agent 和任务；harness 层 span/trace 摘要由 `frontend-assistant-harness-consumption` 提供，本任务不重复实现
  - blocked（2026-12-25 复核）：原因——D-036（2026-12-16）将多 Agent 后置，前端多 Agent 消费 1.1 未开工；owner：产品重新裁决（见 `docs/engineering/reference/backend-frontend-alignment.md` §7）；下次验收条件：D-036 重新裁决开工后，后端开启 `ENABLE_MULTI_AGENT` / `ENABLE_AGENT_COLLABORATION`，mock 与隔离真实后端协作轮均断言当前 Agent/任务分配/TASK·RESULT·FEEDBACK 消息渲染并落日志。

## 2. 多方案对比面板（承接后端 Phase 2.4.1.5）

- [ ] 2.1 并排展示同一对比组内多个方案的内容与 diff，支持选定一个应用（其余标记 STALE）
  - 前置 ✅：后端提案树 `parent`/`alternative_group`、`POST /api/assistant/proposals/compare/` 与 `apply_selected` 已交付（`2026-11-14-backend-proposal-tree-versions` 归档）；剧本版本 UI 已在 `frontend-assistant-learning-evaluation-consumption` 实现，本任务仅剩同组多方案并排对比，待产品裁决，重新裁决前不开工（见 `docs/engineering/reference/backend-frontend-alignment.md`）
  - 验收：并排展示同对比组多方案内容与 diff，选定应用后其余方案标记 STALE；mock 与隔离真实后端（`compare/` + `apply_selected`）断言通过并落日志
  - blocked（2026-12-25 复核）：原因——产品未裁决多方案对比，D-036 后多 Agent 后置；owner：产品；下次验收条件：产品裁决开工后补同组并排对比 UI 与真实后端断言。

## 3. 实时协作UI（承接后端 Phase 3.2.9）

- [x] 3.1 实时展示 Agent 状态（WebSocket/事件流）并提供人工介入按钮；前置 ✅：后端 `2026-11-20-backend-realtime-events` 已归档（WS 通道 + interrupt + 指令队列 + `GET /api/assistant/realtime/config/` 降级判据；开关 `ENABLE_REALTIME_EVENTS` 默认关闭，联调需后端开启并以 ASGI 启动）；实现载体为 `frontend-assistant-realtime-trust-consumption`（传输层/中断按钮/排队提示），本任务验收「用户可实时看到 Agent 状态并介入」。2026-12-18 收口：载体 2.1–2.3、3.1–3.4 全部完成，真实后端 `realtime_backend_smoke` **49/49 passed**（含 3.4 路径 A 未消费排队指令过滤/不暴露 `queued_on`/DB 审计保留/刷新不渲染，见载体 tasks）。
  - 验收：`realtime_backend_smoke` 49/49（2026-12-18，含 3.4 路径 A 未消费排队指令过滤）通过；用户可实时看到 Agent 状态并点击人工介入；证据见 `frontend-assistant-realtime-trust-consumption` tasks/evidence。
