# Proposal

## Why

后端 P0 能力已就绪，但前端助手面板尚未消费两项：① 提案**预览**（`GET /api/assistant/proposals/{id}/preview/` 返回 before/after/diff/cost_estimate/stale_reason，成本按秒/资产实测时长计价——当前 `ProposalCard` 只用提案本地 `payload` 拼 diff，**不调预览端点、不展示成本估算**，无法在应用前看到完整影响与费用）；② **plan_progress / tot_explored 等事件**（后端 `_planning_bootstrap` 已 emit `plan_created`/`tot_explored`，`advance_plan_for_tool` 已 emit `plan_progress`/`plan_finished`，但前端 `AssistantEvent` 联合类型缺这些事件、`useAssistantSession.applyEvent` 的 switch 缺对应分支、无任何 UI 消费——用户看不到计划进度与多路径探索结果）。

## What Changes

- **提案预览面板**：`src/api/assistant.ts` 新增 `getProposalPreview(id)`（调 `GET /proposals/{id}/preview/`）；`src/types/assistant.ts` 新增 `ProposalPreview` 类型（before/after/diff/cost_estimate/stale_reason/impacted_count）；`ProposalCard` 或新增 `ProposalPreviewModal` 展示成本估算 breakdown（按资产类型×单价、AUDIO/VIDEO 按秒）、过期原因（stale_reason）与完整 diff——应用前可查看影响与费用
- **Plan/Tot 事件消费**：`AssistantEvent` 联合类型新增 `plan_created`/`plan_progress`/`plan_finished`/`tot_explored`/`compaction`/`reflection`/`span`/`tool_error`/`eval`；`applyEvent` switch 新增对应分支；新增 `PlanProgressIndicator`（进度条+步骤列表）与 `TotExploredBadge`（候选方案数）组件，挂到助手面板消息流；`plan_finished` 时清除进度指示
- **不做的**：不做 token 级流式渲染；不改后端（端点与事件均已就绪）；不改 `frontend-play-assistant` 变更（它有 6.2/6.3 真实环境验证未完成、且其 agent-config MODIFIED 被未归档链阻塞，独立生命周期）；不 MODIFIED `frontend/play-assistant` 主 spec（尚不存在，由 play-assistant 变更归档时创建）

## Capabilities

### New Capabilities

- `frontend/assistant-p0-consumption`: 提案预览面板（调后端 preview 端点展示成本与 diff）与计划/多路径探索事件消费（plan_progress、tot_explored 等 UI）

### Modified Capabilities

（无——`frontend/play-assistant` 主 spec 尚不存在，本变更以独立新能力增量承接，归档时与 play-assistant 变更顺序合并）

## Impact

- **代码**：`src/api/assistant.ts`（getProposalPreview）、`src/types/assistant.ts`（ProposalPreview、AssistantEvent 扩展）、`src/components/assistant/ProposalCard.tsx`（接预览端点/成本）、`src/components/assistant/PlanProgressIndicator.tsx`（新）、`src/components/assistant/TotExploredBadge.tsx`（新）、`src/hooks/useAssistantSession.ts`（applyEvent 新分支）、~~`src/components/assistant/AssistantDrawer.tsx`~~ **`src/pages/studio/StudioWorkspace.tsx`**（挂进度/探索 UI；AssistantDrawer 已在 2026-11-12 工作台重构中移除）、`src/components/assistant/ProposalPreviewModal.tsx`（新）、`src/mock/assistant.ts`（mock 事件序列补 plan/tot + preview 路由）
- **依赖**：无新增（复用 antd Progress/Steps/Tooltip/Table、现有 IMPACT_TYPE_LABEL）
- **前置**：后端 `backend-play-assistant` 已提供 preview 端点与 plan/tot 事件（已验证）；前端 `frontend-play-assistant` 已提供面板骨架与事件轮询基础设施（未归档，但代码已就绪）

## 状态（2026-12-17）

前端实现与真实后端联调全部完成（tasks 1.1–4.2，见 tasks.md 逐条完成注记与 evidence.md Gate 报告）。build ✓ / oxlint 0 error。4.2 已在隔离 Django（`ENABLE_PLANNING` + `ENABLE_PLANNING_TOT=true`）下通过真实后端验收；review 修复了 plan_progress 单位（后端 0–1）、preview_episode 成本 breakdown 形状归一化与高成本 requires_confirm 提示。
