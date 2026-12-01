# Tasks

## 1. 类型与 API

- [x] 1.1 `src/types/assistant.ts`：新增 `ProposalPreview` 类型（id/kind/summary/status/before/after/diff/cost_estimate/stale_reason/impacted_count）、`ProposalDiff`（field/old/new/change）、`CostEstimate`（assets/estimated_cost/breakdown/requires_confirm）、`CostBreakdownItem`（asset_type/count/unit_cost/subtotal/seconds?）；扩展 `AssistantEvent` 联合新增 `plan_created`/`plan_progress`/`plan_finished`/`tot_explored`/`compaction`/`reflection`/`span`/`tool_error`/`eval` 成员；验证：`npx tsc -b` 通过
  - 2026-11-14 完成。附带按后端 `planning.py`/`runner.py` 真实 payload 补了任务清单未列的事件成员：`plan_abandoned`（`plan_cancel` 端点会 emit）、`budget_exceeded.limit`（标明触发的上限）；计划/ToT/反思/压缩的事件 data 结构全部对照后端 to_dict 定义（`PlanStep`/`PlanCreated`/`PlanProgress`/`PlanFinished`/`TotCandidate`/`TotExplored`/`ReflectionData`/`CompactionData`）。
- [x] 1.2 `src/api/assistant.ts`：新增 `getProposalPreview(id)` 调 `GET /assistant/proposals/${id}/preview/`；验证：`npx tsc -b` 通过
  - 2026-11-14 完成。

## 2. 事件消费

- [x] 2.1 `src/hooks/useAssistantSession.ts`：`applyEvent` switch 新增 `plan_created`（设 planState={goal,steps,status}）、`plan_progress`（更新步骤状态与百分比）、`plan_finished`（置完成态）、`tot_explored`（设 totState）、`compaction`/`reflection`（记录摘要，可选展示）、`span`/`tool_error`/`eval`（忽略）；未知事件默认忽略不抛错；验证：`npx tsc -b` + oxlint 通过
  - 2026-11-14 完成。新增状态 `planState`（planId/goal/steps/progress/status，多轮计划按 planId 区分、新 plan_created 覆盖上一轮）、`totState`、`lastReflection`/`lastCompaction`（记录待展示）；`resetView`（切换/新建会话）一并清空。`plan_abandoned` 也接了（置 ABANDONED）。done 事件合并到终态分支。
  - 2026-11-15 全量清理后现码：`lastReflection`/`lastCompaction` 已随无消费方删除，`compaction`/`reflection` 事件改为忽略但继续消费事件流。这两类摘要的消费转由 `frontend-assistant-harness-consumption` 2.1 / 3.5 承接；本条完成范围以计划 / ToT / 事件容错为准。
- [x] 2.2 新增 `PlanProgressIndicator.tsx`：antd Progress（百分比）+ Steps（步骤状态 PENDING/IN_PROGRESS/COMPLETED/FAILED），`plan_finished` 转完成态；验证：`npx tsc -b` 通过
  - 2026-11-14 完成。COMPLETED → Progress status=success；FAILED → exception + 中文状态文案（执行中/已完成/部分步骤失败/已放弃）。
- [x] 2.3 新增 `TotExploredBadge.tsx`：antd Tag 显示候选方案数 + 选中方案摘要；验证：`npx tsc -b` 通过
  - 2026-11-14 完成。用 Tooltip（非 Tag）：悬浮列全部候选方案（描述 + 评分 + ✓ 已选标记）与 decision 摘要。
- [x] 2.4 ~~`AssistantDrawer.tsx`~~ **已适配为 `StudioWorkspace.tsx`**（2026-11-12 工作台重构，AssistantDrawer 已不存在）：消息列表上方挂 `PlanProgressIndicator`（planState 非空时）与 `TotExploredBadge`（totState 非空时）；验证：`npx tsc -b` + oxlint 通过
  - 2026-11-14 完成。挂在 `sp-studio__scroll` 顶部 `sp-studio__planstrip` 区（消息流上方独立条），planState/totState 任一非空时渲染。

## 3. 提案预览

- [x] 3.1 新增 `ProposalPreviewModal.tsx`：antd Modal，props {proposal, onClose, onRegenerate}；打开时调 `getProposalPreview`，展示 before/after diff（复用 `TextDiff`）、`cost_estimate` breakdown（antd Table/Descriptions：asset_type/count/unit_cost/subtotal/seconds）、`stale_reason` Alert；加载失败显示可重试错误、不阻塞应用；`requires_confirm` 时突出费用；验证：`npx tsc -b` 通过
  - 2026-11-14 完成。diff 用后端字段级结构（change=added/removed/modified 三态渲染：新增 +、移除 -、修改删除线→新值），未复用 TextDiff——preview 端点给的是结构化字段 diff 而非纯文本，lineDiff 不适用；成本表区分按秒/按个单价并带合计行；`stale_reason` 告警内嵌「基于最新版本重新生成」直达。
- [x] 3.2 `ProposalCard.tsx`：新增「预览」按钮（PENDING 时可用），点击打开 `ProposalPreviewModal`，`onRegenerate` 透传现有逻辑；验证：`npx tsc -b` + oxlint 通过
  - 2026-11-14 完成。compact 卡（对话内）与 full 卡（工作区）都加了「预览」按钮，PENDING 时可用。
- [x] 3.3 `src/mock/assistant.ts`：补 preview 路由（返回固定 before/after/cost_estimate）+ 事件序列补 `plan_created`/`plan_progress`/`plan_finished`/`tot_explored`；验证：mock 模式下预览弹窗与进度指示可见
  - 2026-11-14 完成。preview 路由按真实 mock 数据动态算 before/after/diff/stale/成本（非固定值）；runTurn 对复杂指令（含"同时/并且/全部/每一集/结构/节奏/重写/整体"）触发完整 plan 序列 + tot_explored，验证路径：`npm run dev`（mock）→ 工作台发"每一集的节奏同时整体收紧"。

## 4. 验证

- [x] 4.1 `npx tsc -b` 与 `npx oxlint src` 全通过
  - 2026-11-14 完成。`tsc -b` + `vite build` ✓；oxlint 0 error（新文件仅 1 条 set-state-in-effect warning，为 Modal 按需加载的常规模式）。
- [ ] 4.2 对接真实后端：提案卡片点「预览」显示成本 breakdown 与 diff；助手对话触发规划时显示进度条与 ToT 徽标（后端 ENABLE_PLANNING + ENABLE_PLANNING_TOT 开启时）
  - 前端就绪。待后端开启 ENABLE_PLANNING / ENABLE_PLANNING_TOT 后联调（触发条件：复杂度 > 0.5 走计划、> 0.7 且开关开走 ToT）。2026-11-24 复查：两开关已在后端 `application/settings.py:463-464` 就绪（默认 false），联调只需后端侧改 env，无代码阻塞。
