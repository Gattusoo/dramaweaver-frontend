# Proposal: Phase 3 — 右侧 Agent 面板

## Why

`frontend-ia-project-shell` 的 Phase 3，把原 `/studio/:playId` 的助手能力迁入项目壳层右侧 Agent 面板与 `script` 阶段。详细背景、参考与根因见母变更 `frontend-ia-project-shell/proposal.md` 与 `design.md`。

## What Changes

- 项目壳层右侧新增可折叠 Agent 面板；桌面默认约 360px，窄屏变为标签页或抽屉。
- 面板与 `script` 阶段共用壳层级单一 `useAssistantSession` 实例。
- `script` 阶段承载大纲 / 剧本文本、版本、提案 diff、记忆、影响范围、划选引用。
- 保留运行诊断（HarnessDrawer）、会话费用/预算、取消计划、结构树入口。
- 审批槽位复用已交付的 `frontend-policy-approvals-consumption`（2026-12-18 归档，按需挂载）；预留变更集、运行摘要槽位，未实现前隐藏假按钮。
- 面板与脚本阶段可用后，启用 `/studio/:playId` → `/plays/:id?stage=script&assistant=1` 重定向，保留 session/episode/mention。

## Non-goals

- 不实现变更集、运行摘要的前端 UI；只预留槽位，由对应 change 落地（审批不在本变更实现范围，复用已交付的 `frontend-policy-approvals-consumption`）。
- 不实现小说、画布、导演台、剪辑台。
- 不修改后端权限模型。

## Capabilities

### New Capabilities

- `frontend/project-shell`：右侧 Agent 面板、script 阶段、会话深链、旧路由兼容。

### Modified Capabilities（归档时同步主 spec）

- `frontend/play-assistant`：工作台从独立页迁入项目右侧 Agent
- `frontend/app-infrastructure`：`/studio/:playId` 重定向到项目壳层

## Impact

- 前端：改造 `src/pages/project/ProjectShellPage.tsx`、新增右侧 Agent 面板与 `script` 阶段组件；迁移 `StudioWorkspace`、`StudioCanvas`、`HarnessDrawer`、`MemoryPanel`、`SelectionQuote`、`StudioNavigator` 等组件。
- 不涉及：后端 `.py`、API 字段、serializer、权限端点。
- mock：只补助手会话测试需要的现有数据形状，不新增自创字段。
- 验证：mock smoke + 全路由视觉审计 + `gate:full`；权限改动追加隔离真实后端 smoke。

## 验证

- 规划：`openspec validate --all` 通过。
- 实现：Phase 3 完成后跑 `npm run smoke`、相关 route/permission smoke、`node tests/visual_audit.mjs`；归档前跑 `npm run gate -- --change frontend-ia-project-shell-phase3 --require-complete` 与 `npm run gate:full`。
- 真实后端：纯前端 IA 变更，不新增消费端点；权限相关重定向必须用隔离真实后端验证，不能用 mock 代替。
