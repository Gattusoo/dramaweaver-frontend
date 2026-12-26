# Tasks: 灵感库前端消费（frontend-inspiration-library-consumption）

> 验收口径（2026-12-25 补）：每条顶层任务至少一条可判定的 `验收：`（命令/断言/截图/真实后端记录）；三态口径为 mock 验证 / 真实后端验证 / 未验证；blocked 写明原因 + owner + 下次验收条件；`[x]` 必须有仓库内证据。
> 来源：后端 `2026-11-21-backend-agent-feedback-inspiration`（16/16 已归档）灵感库部分；REST `/api/inspirations/` 不受 `ENABLE_INSPIRATION_LIBRARY` 限制（该开关只控 `inspiration_save/search/recommend` 三个 agent 工具，D-037 默认 false）。
> 拆分自 `frontend-assistant-feedback-inspiration-consumption`（2026-12-25）：协作轮反馈与审查反馈仍 blocked 于 D-037，见该 change。
> 契约核实（2026-12-25 只读）：后端 `apps/creation/assistant/models.py:1068-1109`、`serializers.py:458-490`、`views.py:2533-2603`、`application/urls.py:185`、`apps/creation/tests/test_agent_feedback_inspiration.py:341-425`。

## 1. 类型与 API

- [x] 1.1 `src/types/inspiration.ts`：新增 `Inspiration`、`InspirationCategory`（`plot_twist|dialogue|scene|character|other`）、`InspirationSource`（`manual|agent`）、`InspirationPayload`（play/category/content/rating）；字段与 `InspirationSerializer` 对齐（id/play/user/category/content/source/rating/used_count/created_at/updated_at），不增自创字段。
  - 验收：`npx tsc -b` 通过；类型字段与后端 serializer 逐项对应
  - 证据：`src/types/inspiration.ts` 字段/枚举同 serializer；`npx tsc -b --force` exit 0；真实后端 `envelope-and-fields` 字段集合一致
- [x] 1.2 `src/api/inspiration.ts`：`inspirationApi.list(params?)`（`GET /inspirations/`，经 `fetchAll` 拉全量分页）、`create`（POST）、`update`（PATCH）、`remove`（DELETE）；`list` 支持 `play`/`category`/`q`，不发送后端不存在的 `play=null` 过滤参数。
  - 验收：`npx tsc -b` 通过；端点与方法同 `InspirationViewSet`（`views.py:2533-2603`）；分页由 `fetchAll` 处理
  - 证据：`src/api/inspiration.ts`（list→fetchAll/create/update/remove，无 `play=null`）；真实后端 `fetchall-all-pages-real-backend` 28/28 unique、`filter-non-digit-play-empty`
- [x] 1.3 `src/mock/inspiration.ts` 并在 `src/mock/routes.ts` 展开注册：种子数据与 CRUD/过滤/排序（`-rating,-created_at`）/校验（content strip 非空 ≤2000、rating 1-5 整数）/权限（GLOBAL 读全员、PLAY 级本剧成员可读、非成员 `?play=` 返回空数组、GLOBAL 新建仅管理员、PLAY 级新建需 owner/editor、条目维护按创建者本人 / GLOBAL 管理员 / PLAY 级可写成员、viewer 403）；只返回真实 serializer 字段。
  - 验收：mock 响应字段与真实 serializer 同形；权限与错误码/文案同后端；`q` 匹配 `content`/`category` 原始值
  - 证据：`src/mock/inspiration.ts` + `routes.ts` 注册；mock `api-*` 33 项矩阵（`test-results/inspiration-mock-smoke.log` 68/68）；真实后端对应矩阵 `test-results/inspiration-backend-smoke.log` 72/72

## 2. 页面与导航

- [x] 2.1 新增 `/inspirations` 路由与页面入口：`src/router/index.tsx` 注册（独立路由，不改 `MainLayout` RAIL 一级导航，不改 `frontend/project-shell` 主 spec）；入口放 `CreateHomePage` 灵感区与 `StudioNavigator` 项目工作区左栏，并支持直接 URL；`?play=<id>&scope=all|play|global` 由 URL 驱动。
  - 验收：`/inspirations` 直达与带 query 深链均可复现状态；未登录挂既有登录浮层不白屏
  - 证据：`router/index.tsx` 独立路由 + `CreateHomePage.tsx`/`StudioNavigator.tsx` 入口；mock `guest-login-prompt`/`create-entry-*`/`studio-entry-deeplink`（68/68）
- [x] 2.2 列表与筛选：scope 切换（全部/本剧/全局）、play 选择器、category 五类筛选、关键词搜索；列表展示 content、category 中文标签、source 标签（手动/助手沉淀）、rating 星标、used_count 只读、created_at/updated_at；空态区分「无数据」与「筛选无结果」。
  - 验收：mock 下筛选/搜索联动正确；空态区分无数据与筛选无结果
  - 证据：mock `list-order-and-fields`、`scope-*`、`filter-category`、`search-content-and-raw-category`、`empty-select-play`、`empty-filter-and-clear`（68/68）；真实后端 `ui-owner-list-scope-and-fields`（72/72）
- [x] 2.3 新建/编辑表单与校验：content（≤2000，strip 后非空）、rating 1-5、category 五类、play 选择（本剧或全局）；编辑只 PATCH `content/category/rating`（`play`/`source`/`used_count` 只读）；失败用 `getErrorMessage` 展示服务端 detail/errors。
  - 验收：mock 新建/编辑成功并刷新；空内容/超长/评分越界显示对应错误；source 不可编辑
  - 证据：mock `create-global`、`edit-global-readonly-fields`、`global-scope-with-play-defaults-global`、`form-validation`、`server-error-detail-in-modal`（68/68）；真实后端 `ui-owner-create/edit-real-backend`、`ui-delayed-plays-keeps-edit-input`（72/72）
- [x] 2.4 删除确认与刷新：使用 `@/components/ui/AsyncPopconfirm`（禁止直接 antd `Popconfirm`）；成功后刷新列表；403/404 错误提示且不移除条目。
  - 验收：`npm run gate` 的 Popconfirm 检查通过；mock 删除后条目消失；viewer 删除他人条目显示 403 错误
  - 证据：`AsyncPopconfirm`（`npm run gate` popconfirm 0 direct / 7 via AsyncPopconfirm）；mock `delete-confirm-and-refresh`、`api-viewer-delete-403`；真实后端 `ui-owner-delete-real-backend`、`viewer-delete-others-403`（72/72）
- [x] 2.5 权限矩阵 UI：普通用户隐藏「全局灵感」新建入口；GLOBAL 条目仅创建者本人或管理员可维护；PLAY 级条目按创建者本人 / `canWritePlay`（owner/editor）/ 管理员仅创建者本人（后端 `_check_write` 对已有 PLAY 级记录无管理员绕过）；无权操作隐藏或禁用并说明原因。
  - 验收：mock 双身份（管理员/普通用户）+ owner/editor/viewer/非成员对照与后端 `perform_create`/`_check_write` 语义一致
  - 证据：mock `outsider-global-only-and-disabled-create`、`nonadmin-form-hides-global`、`nonadmin-maintain-matrix`、`nonadmin-global-scope-create-disabled`、`nonadmin-unwritable-play-create-disabled`；真实后端 `ui-viewer-readonly`、`admin-no-bypass-*`；review 复核 PASS
- [x] 2.6 全局视图与全部视图组合：`scope=global` 拉取无 `play` 参数结果后客户端过滤 `play === null`；`scope=all` 合并本剧与全局并按 `-rating,-created_at` 排序；非成员 `?play=` 空数组显示空态不报错。
  - 验收：mock 下 `scope=all` 合并排序正确；切换 scope 不发送后端不支持的参数
  - 证据：mock `scope-global`（页面 `inspirationApi.list()` 无参数）、`scope-all-merged-order`、`outsider-play-empty-state`；真实后端 `ui-admin-global-and-all-28`、`ui-admin-unlisted-play-fallback-label`；spec Scenario「全局视图下的新建入口」

## 3. 验证与收尾

- [x] 3.1 mock 冒烟 `tests/inspiration_smoke.mjs`（mock + Edge headless，双身份）：CRUD、筛选/搜索、GLOBAL 权限、非成员空态、错误分支；登记到 `scripts/smoke_mock.mjs` 的 `ALL_MOCK_TESTS`。
  - 验收：`node scripts/smoke_mock.mjs --test inspiration_smoke.mjs` 全绿；`--list` 可见
  - 证据：`node scripts/smoke_mock.mjs --test inspiration_smoke.mjs --verbose` → PASS 1/1，68/68 passed（`test-results/inspiration-mock-smoke.log`）；`--list` 可见；登记 `scripts/smoke_mock.mjs` `ALL_MOCK_TESTS`
- [x] 3.2 真实后端联调（隔离 Django）：新增 seeder `tests/smoke_inspiration.py` 与 `tests/inspiration_backend_smoke.mjs`，登记 `scripts/smoke_backend_runner.mjs` `SUITES`（`needsFrontend: true`，`args: (be, fe) => [be, fe]`）；覆盖 admin/owner/editor/viewer/非成员权限矩阵、GLOBAL 读/写、非成员 `?play=` 空数组、dvadmin 信封与分页、校验 400、删除 204。
  - 验收：`npm run smoke:backend -- --test inspiration_backend_smoke` 全绿并落日志；真实后端记录写入 `evidence.md`（不得用 mock 代替）
  - 证据：`npm run smoke:backend -- --test inspiration_backend_smoke` → PASS 1/1，72/72 passed（0.4min；`test-results/inspiration-backend-smoke.log`；`test-results/observability/smoke-backend.jsonl` 2026-12-26T08:34:44.663Z passed=72 total=72）；seeder `tests/smoke_inspiration.py` 登记 `SUITES`
- [x] 3.3 视觉审计：`tests/visual_audit.mjs` 注册 `/inspirations`（本剧与全局视图），更新 `tests/visual-baseline.json`；桌面 1440×900 + 移动 390×844 截图无空白/溢出。
  - 验收：`npm run visual` 与 `npm run visual:diff` 通过；截图路径入 `evidence.md`
  - 证据：`npm run visual:full` 66/66 PASS（`test-results/visual-full/manifest.json`；`desktop__inspirations.png`、`desktop__inspirations_scope_global.png`、`mobile__inspirations.png`、`mobile__inspirations_scope_global.png`）；`npm run visual:diff` PASS（`tests/visual-baseline.json` 66 条）
- [x] 3.4 静态门：`npx tsc -b --force`、`npm run lint`、`npm run build`、`openspec validate --all`、`npm run gate`。
  - 验收：全部 0 error（既有 warning 逐条说明）
  - 证据：`tsc -b --force` 0、`npm run lint` 0 error、`npm run build` 0、`openspec validate --all` 38 passed/0 failed、`npm run gate` PASS
- [x] 3.5 代码索引与契约静态检查：`npm run index` 重建索引；`npm run contract:check`（不覆盖 Inspiration，仅确认既有 7 模型无回归）。
  - 验收：`npm run index:check` 通过；`npm run contract:check` 通过
  - 证据：`npm run index` 重建（228/39/181）、`npm run index:check` 一致、`npm run contract:check` PASS 7 模型
- [x] 3.6 归档门禁：`npm run gate -- --change frontend-inspiration-library-consumption --require-complete`、`npm run gate:full`、独立 `code-reviewer` 只读审查、`evidence.md` 记录三态证据。
  - 验收：门禁全绿、review findings 落文件去重后关闭；每个 `[x]` 有证据；`evidence.md` 三态（mock 验证 / 真实后端验证 / 未验证）齐全
  - 证据：`gate --change ... --require-complete --require-evidence` PASS、`gate:full` PASS；独立 review 首轮 CHANGES_REQUIRED→复核 PASS（`test-results/review-frontend-inspiration-library-consumption.md`）；`evidence.md` 三态齐全
