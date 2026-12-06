# Proposal: Phase 2 — 项目壳层骨架

## Why

`frontend-ia-project-shell` 的 Phase 2，解决同一部剧被拆成四个工作面的问题。详细背景、参考与根因见母变更 `frontend-ia-project-shell/proposal.md` 与 `design.md`。

## What Changes

- 新增 `/plays/:id?stage=overview|flow|episodes|characters|assets|runs|publish|settings` 项目壳层。
- 壳层包含持久页头（封面、标题、状态、进度、主操作）与阶段导航；阶段切换只改 query，不整页刷新。
- `runs` 阶段迁入原 `GenerationConsolePage` 的流水线、任务表、健康卡、审核、重做、待恢复任务、计费提示。
- `publish` 阶段展示本剧发布记录与发布操作；`settings` 阶段聚合制作规则、授权、危险操作。
- 分集编辑保留全屏阶段 `/plays/:id/episodes/:episodeId` 及字幕/产出子路由。
- 旧路由重定向：`/console/:playId`、`/plays/:id/access`、`/plays/:id/edit`、`?tab=flow|episodes|assets`。
- Phase 2 保留 `/studio/:playId` 旧工作台可用，避免助手能力空窗。

## Non-goals

- 不实现右侧 Agent 面板、`script` 阶段、`/studio/:playId` 重定向；这些属于 Phase 3。
- 不实现小说、画布、导演台、剪辑台；只预留阶段槽位。
- 不修改后端权限模型。

## Capabilities

### New Capabilities

- `frontend/project-shell`：项目壳层阶段模型、runs/publish/settings 阶段收口、分集编辑全屏阶段、旧路由兼容。

### Modified Capabilities（归档时同步主 spec）

- `frontend/play-management`：作品详情迁入项目壳层
- `frontend/generation-console`：运行与审核迁入项目 `runs` 阶段
- `frontend/episode-editor`：分集编辑作为壳层全屏阶段
- `frontend/asset-voice-mgmt`：项目资产在项目 `assets` 阶段
- `frontend/publication-dashboard`：发布记录与项目 `publish` 阶段的关系

## Impact

- 前端：新增 `src/pages/project/ProjectShellPage.tsx`、阶段组件与 `ProjectHeader`；改造 `PlayDetailPage`、`GenerationConsolePage`、`EpisodeEditorPage`、`PlaySettingsDrawer`、`PlayAccessPage`、`PublicationPage`。
- 不涉及：后端 `.py`、API 字段、serializer、权限端点。
- mock：只补壳层/阶段测试需要的现有数据形状，不新增自创字段。
- 验证：mock smoke + 全路由视觉审计 + `gate:full`；权限改动追加隔离真实后端 smoke。

## 验证

- 规划：`openspec validate --all` 通过。
- 实现：Phase 2 完成后跑 `npm run smoke`、相关 route/permission smoke、`node tests/visual_audit.mjs`；归档前跑 `npm run gate -- --change frontend-ia-project-shell-phase2 --require-complete` 与 `npm run gate:full`。
- 真实后端：纯前端 IA 变更，不新增消费端点；权限相关重定向必须用隔离真实后端验证，不能用 mock 代替。
