# Proposal: Phase 1 — 一级导航与 hub

## Why

`frontend-ia-project-shell` 的 Phase 1，解决一级导航混杂、创作者工具与平台运维不分的问题。详细背景、参考与根因见母变更 `frontend-ia-project-shell/proposal.md` 与 `design.md`。

## What Changes

- `MainLayout` 一级导航按角色分层：普通创作者「创作 / 作品 / 素材」，平台管理员额外「管理」。
- 新增设置 hub `/settings?tab=account|wallet|providers|assistant|tools`。
- 新增管理 hub `/admin?tab=review|wallets|channels|ai-providers|tool-reviews|dashboard`。
- `/plays` 增加 `view=all|queue`；`/console` 重定向到队列。
- 新增素材页 `/assets?tab=public|voices`；`/asset-library`、`/voice-profiles` 重定向。
- 一级导航相关旧路由重定向。
- Phase 1 测试与视觉迁移。

## Non-goals

- 不实现项目壳层、右侧 Agent 面板、分集编辑迁移；这些属于 Phase 2 / Phase 3。
- 不修改后端权限模型。
- 不删除任何业务能力。

## Capabilities

### New Capabilities

- `frontend/project-shell`：角色分层的一级导航、作品队列、设置与管理 hub、素材 tabs、旧路由兼容。

### Modified Capabilities（归档时同步主 spec）

- `frontend/app-infrastructure`：导航与路由分层
- `frontend/play-management`：作品列表 / 队列入口
- `frontend/agent-config`：智能体配置进入设置 hub
- `frontend/asset-voice-mgmt`：公共素材与声线合并为 `/assets`
- `frontend/cost-dashboard` / `frontend/provider-dashboard` / `frontend/publication-dashboard`：看板进入管理 hub

## Impact

- 前端：`src/layouts/MainLayout.tsx`、`src/router/index.tsx`、新增设置/管理 hub、作品队列、素材 tabs。
- 不涉及：后端 `.py`、API 字段、serializer、权限端点。
- mock：只补导航/重定向测试需要的现有数据形状，不新增自创字段。
- 验证：mock smoke + 全路由视觉审计 + `gate:full`；权限改动追加隔离真实后端 smoke。

## 验证

- 规划：`openspec validate --all` 通过。
- 实现：Phase 1 完成后跑 `npm run smoke`、相关 route/permission smoke、`node tests/visual_audit.mjs`；归档前跑 `npm run gate -- --change frontend-ia-project-shell-phase1 --require-complete` 与 `npm run gate:full`。
- 真实后端：纯前端 IA 变更，不新增消费端点；权限相关重定向必须用隔离真实后端验证，不能用 mock 代替。
