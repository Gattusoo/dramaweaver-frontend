# Proposal: 灵感库前端消费（frontend-inspiration-library-consumption）

> 状态：2026-12-25 由 `frontend-assistant-feedback-inspiration-consumption` 拆分，可开工。
> 后端来源：`2026-11-21-backend-agent-feedback-inspiration`（16/16 已归档）灵感库部分；`/api/inspirations/` REST 不受 `ENABLE_INSPIRATION_LIBRARY` 限制（该开关只隐藏 `inspiration_save/search/recommend` 三个 agent 工具，D-037 默认 false）。

## Why

后端已提供灵感库 REST：`GET/POST /api/inspirations/`、`GET/PUT/PATCH/DELETE /api/inspirations/{id}/`（`InspirationViewSet`，`views.py:2533-2603`），支持 `play`/`category`/`q` 过滤与 `-rating,-created_at` 排序，GLOBAL（`play=null`）全员可读、PLAY 级本剧成员可读。前端目前零封装零页面（`src/api` 无 `inspirations`），灵感无处沉淀与管理。原 change 把灵感库与协作/审查反馈绑在一起，后者被 D-037 默认开关关闭而 blocked；本 change 只做无开关阻塞的灵感库，使这部分可独立验收。

## What Changes

- **类型与 API**：`src/types/inspiration.ts`（`Inspiration`/`InspirationCategory`/`InspirationSource`/`InspirationPayload`）；`src/api/inspiration.ts`（`list` 走 `fetchAll` 拉全量分页、`create`、`update` PATCH、`remove` DELETE）。
- **页面与导航**：独立路由 `/inspirations?play=<id>&scope=all|play|global`（ADDED-only，不改 `frontend/project-shell` 主 spec 与 RAIL 一级导航）；入口放 `CreateHomePage` 灵感区与 `StudioNavigator` 项目工作区左栏，支持直接 URL。
- **列表与筛选**：scope（全部/本剧/全局）、play、category 五类、关键词 `q`；展示 `content`/`category`/`source`/`rating`/`used_count`（只读）/`created_at`/`updated_at`；排序 `-rating,-created_at`。
- **增删改**：新建/编辑（content strip 后非空 ≤2000、rating 1-5 整数、category 五类）；删除经 `AsyncPopconfirm`；错误走 `getErrorMessage`。
- **权限**：GLOBAL 新建仅管理员；PLAY 级新建需 `canWritePlay`；条目维护按创建者本人 / GLOBAL 管理员 / PLAY 级 `canWritePlay`（管理员对他人 PLAY 级无绕过）；全局视图客户端过滤 `play === null`；非成员 `?play=` 空态。
- **Mock 与验证**：`src/mock/inspiration.ts` + `routes.ts` 注册；mock 冒烟 `tests/inspiration_smoke.mjs`（登记 `ALL_MOCK_TESTS`）；隔离真实后端 seeder + `tests/inspiration_backend_smoke.mjs`（登记 `SUITES`）；视觉审计路由与基线；静态门与归档门禁。

## Non-goals

- 不做协作轮反馈、审查报告反馈与趋势（留在 `frontend-assistant-feedback-inspiration-consumption`，blocked 于 D-037）。
- 不做 `inspiration_save/search/recommend` 三个 agent 工具的启用或 UI（`ENABLE_INSPIRATION_LIBRARY` 默认 false，属后端工具面）。
- 不新增后端端点、不改后端代码/配置；不伪造后端不存在的 `play=null` 过滤或服务端搜索参数。
- 不改 `frontend/project-shell` 主 spec（不把灵感库塞进设置/素材 hub）。

## Capabilities

### New Capabilities

- `frontend/inspiration-library`：灵感库列表、筛选、增删改、权限与全局视图。

## Impact

- **前端**：`src/types/inspiration.ts`、`src/api/inspiration.ts`、`src/mock/inspiration.ts`、`src/mock/routes.ts`、`src/pages/inspirations/*`、`src/router/index.tsx`、`src/pages/create/CreateHomePage.tsx`、`src/pages/studio/StudioNavigator.tsx`、`tests/inspiration_smoke.mjs`、`tests/smoke_inspiration.py`、`tests/inspiration_backend_smoke.mjs`、`scripts/smoke_mock.mjs`、`scripts/smoke_backend_runner.mjs`、`tests/visual_audit.mjs`、`tests/visual-baseline.json`。
- **后端参考（只读）**：`apps/creation/assistant/models.py:1068-1109`（`Inspiration`）、`serializers.py:458-490`（`InspirationSerializer`）、`views.py:2533-2603`（`InspirationViewSet`）、`application/urls.py:185`、`apps/creation/tests/test_agent_feedback_inspiration.py:341-425`。
- **依赖**：无（不依赖 `frontend-assistant-p1-p2-consumption` 1.1 或 D-037 开关）。

## 验收

- spec `frontend/inspiration-library` 的 Requirement/Scenario 全部有对应实现与测试。
- mock 验证：`inspiration_smoke.mjs` 全绿；真实后端验证：`inspiration_backend_smoke.mjs` 全绿并落日志；视觉：`visual` + `visual:diff` 通过。
- 归档前 `gate --change ... --require-complete`、`gate:full`、独立 review 通过，`evidence.md` 记录三态证据。
