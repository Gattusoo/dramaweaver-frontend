# Design: Phase 3 — 右侧 Agent 面板

> 母变更：`frontend-ia-project-shell`。本文件只记录 Phase 3 的决策；D5 右侧 Agent 面板、D9 重定向表、D10 权限矩阵、D11 阶段划分、D12 依赖关系均以母变更 design 为准。

## P3-D1 面板位置与布局

- 位置：项目壳层右栏，可折叠；桌面默认宽度约 360px，窄屏变为标签页/抽屉。
- 面板首次打开才挂载，折叠只隐藏不卸载；playId 变化重置。
- 面板与 `script` 阶段共用壳层级单一 `useAssistantSession` 实例，避免两个实例重复长轮询。

## P3-D2 会话与组件复用

复用：

- `useAssistantSession`、`MessageList`、`Composer`、`ProposalCard`、`QuestionCard`、`gateReason`、`useCanWrite`。

迁移清单：

- `HarnessDrawer`（运行诊断）
- 会话费用/预算进度
- `MemoryPanel`（记忆）
- 影响范围
- `SelectionQuote`（划选引用）
- 取消计划
- `StudioNavigator`（结构树）

这些能力必须在面板或 `script` 阶段保留入口；不能因为拆页静默丢失。

## P3-D3 script 阶段

- 承载大纲 / 剧本文本、版本、提案 diff。
- 保留 StudioCanvas 的 content/proposals/impact/memory 四个能力；MemoryPanel 切走再切回不卸载。
- 提案 diff：点击提案在 `script` 阶段打开对应资产/版本；`script` 使用 `?episode=` 聚焦大纲或某集；面板保留提案列表，不复制第二套 diff 状态。

## P3-D4 会话深链与重定向

- `?assistant=1&session=<id>` 可恢复会话。
- `/studio/:playId?session=` 重定向到 `/plays/:id?stage=script&assistant=1`，保留 `session`、`episode`、`mention`。
- 面板与脚本阶段可用后再启用 `/studio/:playId` 重定向，避免 Phase 2 发布后助手能力空窗。

## P3-D5 权限与槽位

- 只读成员可看会话/提案但不能应用；写入门禁沿用 `gateReason`；应用后刷新壳层 play 与资产。
- 审批已由 `frontend-policy-approvals-consumption` 提供（2026-12-18 归档，按需挂载）；变更集后端开关 `ENABLE_CHANGE_SETS` 默认关闭、前端未消费；运行摘要原规划 `frontend-observability-replay-consumption` 已 superseded（2026-12-18，D-036），如需展示另立消费 `GET /api/assistant/runs/{run_id}/` 与 `/events/?after_seq=` 的 change。未实现前不显示假按钮、不伪造状态。

## P3-D6 旧工作台处理

现有 `StudioWorkspace` 的三栏（结构 / 对话 / 工作区）不再作为独立路由；其组件拆到项目壳层的 `script` 阶段与右侧面板。`StudioNavigator` 的结构树并入项目导航或 `script` 阶段，不重复渲染。

## P3-D7 风险与缓解

| 风险 | 缓解 |
|---|---|
| 两个 `useAssistantSession` 实例重复长轮询 | 壳层级 provider 单例持有；面板与 script 阶段消费同一状态 |
| 面板折叠后状态丢失 | 折叠只隐藏不卸载；playId 变化才重置 |
| 深链参数丢失 | `/studio/:playId` 重定向保留 session/episode/mention |
| 只读成员误应用提案 | `gateReason` 与后端权限双重限制 |
| 未落地槽位显示假按钮 | 依赖 change 未落地前隐藏对应槽位 |
| MemoryPanel 切换卸载 | `script` 阶段保留挂载，不随 tab 切换卸载 |
| 旧 smoke/visual 套件路由过期 | Phase 3 同步迁移 `tests/*smoke.mjs` 与 `tests/visual_audit.mjs` 路由清单 |
