# 回溯验收附录：2026-12-17-frontend-assistant-p0-consumption

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `3ea1ed7`（tag `frontend-assistant-p0-consumption-archived`，feat commit `d0ea676`，spec delta `frontend`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：11/11（`[x]`）。归档时 `tasks.md` 以 `- 验证：` / `- 证据：` 行记录为主，未统一写 `验收：` 行。
- 本次实际重跑：`assistant_smoke`（mock，40.8s）、`harness_smoke`（mock，37.4s）、`correctness_smoke`（mock，22.3s）、`assistant_backend_smoke`（真实后端 24/24）、`smoke:all` 24 套件、`smoke:backend` 23 套件、`gate:full`、`contract:check`、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：会话态桌面/移动专项截图重拍、review 原文复核、`stale_reason` 真实后端分支构造（归档时亦未构造）。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | `src/types/assistant.ts` 新增 `ProposalPreview`（id/kind/summary/status/before/after/diff/cost_estimate/stale_reason/impacted_count）、`ProposalDiff`（field/old/new/change）、`CostEstimate`（assets/estimated_cost/breakdown/requires_confirm 等） | 类型改动、tsc 通过 | `gate:full` PASS（tsc）；`assistant_smoke` PASS（40.8s）；`assistant_backend_smoke` 24/24 PASS | 复跑✓ |
| 1.2 | `src/api/assistant.ts` 新增 `getProposalPreview(id)` 调 `GET /assistant/proposals/${id}/preview/`；`npx tsc -b` 通过 | API 改动、tsc 通过 | `gate:full` tsc PASS；`assistant_backend_smoke` 24/24（真实后端契约） | 复跑✓ |
| 2.1 | `useAssistantSession.ts` `applyEvent` 新增 `plan_created` / `plan_progress`（0–1→0–100 换算）/ `plan_finished` / `tot_explored` / compact 等事件处理 | 事件处理改动 | `assistant_smoke` PASS；`assistant_backend_smoke` 24/24 | 复跑✓ |
| 2.2 | 新增 `PlanProgressIndicator.tsx`：antd Progress（百分比）+ Steps（PENDING/IN_PROGRESS/COMPLETED/FAILED），`plan_finished` 转完成态 | 新组件、tsc 通过 | 只读核对组件在源码（`assistant_smoke` 覆盖）；`assistant_smoke` PASS | 复跑✓ |
| 2.3 | 新增 `TotExploredBadge.tsx`：antd Tag 显示候选方案数 + 选中方案摘要 | 新组件、tsc 通过 | `assistant_smoke` PASS（mock 事件 `tot_explored` 覆盖） | 复跑✓ |
| 2.4 | `StudioWorkspace.tsx`（原 `AssistantDrawer.tsx`）消息列表上方挂 `PlanProgressIndicator`（planState 非空时）与 `TotExploredBadge`（totState 非空时） | 工作台挂载改动 | `assistant_smoke` PASS；`harness_smoke` PASS（37.4s） | 复跑✓ |
| 3.1 | 新增 `ProposalPreviewModal.tsx`：antd Modal，打开时调 `getProposalPreview`，展示 before/after diff（复用 `TextDiff`）、`cost_estimate` breakdown（资产类型/数量/单价）、`requires_confirm` 提示、`stale_reason` 告警 | 新组件 + mock 断言 | `assistant_smoke` PASS；`assistant_backend_smoke` 24/24（真实后端 preview） | 复跑✓ |
| 3.2 | `ProposalCard.tsx` 新增「预览」按钮（PENDING 时可用），点击打开 `ProposalPreviewModal`，`onRegenerate` 透传现有逻辑；`tsc` + oxlint 通过 | 组件改动 | `assistant_smoke` PASS；`npm run lint` 0 error / 0 warning | 复跑✓ |
| 3.3 | `src/mock/assistant.ts` 补 preview 路由（固定 before/after/cost_estimate）+ 事件序列补 `plan_created`/`plan_progress`/`plan_finished`/`tot_explored`；mock 模式下预览弹窗与进度指示可见 | mock 改动 | `assistant_smoke` PASS（mock 模式全流程） | 复跑✓ |
| 4.1 | `npx tsc -b` 与 `npx oxlint src` 全通过 | 静态门通过 | `gate:full` PASS（tsc/lint）；`npm run lint` 0/0 | 复跑✓ |
| 4.2 | 对接真实后端：提案卡片点「预览」显示成本 breakdown 与 diff；助手对话触发规划时显示进度条与 ToT 徽标（后端 `ENABLE_PLANNING` + `ENABLE_PLANNING_TOT` 开启时） | 归档 evidence：真实后端通过（隔离 Django + 临时 sqlite + 非 mock Vite） | 2026-12-25 `smoke:backend` 全量中 `assistant_backend_smoke` PASS 24/24（`retro-smoke-backend-all.log`）；真实后端 `stale_reason` 分支与 `plan_finished` 真实事件未单独断言（归档时亦未覆盖，见 §4） | 复跑✓（主路径）/历史（边缘分支） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke:all` | `assistant_smoke` PASS（40.8s）、`harness_smoke` PASS（37.4s）、`correctness_smoke` PASS（22.3s）；24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `npm run smoke:backend`（全量 23 套件） | `assistant_backend_smoke` 24/24 PASS、`harness_backend_smoke` 26/26 PASS（`approval_backend_smoke` 首跑失败、修 seeder 后单跑 79/79，见 §4） | `test-results/retro-smoke-backend-all.log`、`test-results/observability/smoke-backend.jsonl` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + `visual:diff` PASS | `test-results/retro-ia-visual-full.log`、`retro-ia-visual-diff.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **归档时未覆盖的真实后端分支**：归档 evidence 明确——真实后端 `stale_reason` 预览分支未构造用例（仅 mock `stale-preview-alert` 覆盖 UI）；`plan_finished` 真实事件未单独断言（真实脚本化回合在 50% 进度后结束）；非 GENERATION「应用并重做」高成本路径以 mock 注入 `impacted_asset_ids` 回归。本次未补这些分支。
2. **测试夹具不进产品逻辑**：`/__smoke__/play-status`、`sp-mock-impacted-ids`、`sp-mock-preview-down` 仅隔离测试使用；本次全量套件通过未复核其清理状态。
3. **review 链路**：归档 evidence 记载 4 轮 review（前两轮可修后通过、第 3/4 轮仍需修复后收敛）；本次未复核 review 原文。
4. **路由/入口现状**：本 change 适配的 `StudioWorkspace.tsx` 位于 `/studio/:playId`；`frontend-ia-project-shell-phase1` 后的新 IA 未移除该路由（当前 `src/router/index.tsx:94` 保留 `studio/:playId`），助手入口相关导航断言由 `ia_shell_smoke` 本次 PASS 覆盖。
