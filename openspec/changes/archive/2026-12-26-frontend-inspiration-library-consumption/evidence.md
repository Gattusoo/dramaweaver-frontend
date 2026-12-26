# Gate 报告：frontend-inspiration-library-consumption

**范围**：消费后端 `/api/inspirations/` 灵感库 REST——类型 / API / mock / 独立 `/inspirations` 页面（筛选、增删改、权限、全局视图）/ `/create` 与剧内左栏入口；不改 RAIL 一级导航与 `frontend/project-shell` 主 spec（ADDED-only 新能力 `frontend/inspiration-library`）。
**验证状态**：mock 通过 / 真实后端通过 / 视觉通过（2026-12-26 复跑，均在 review 修复后）
**review**：独立只读 `code-reviewer` 首轮 `VERDICT: CHANGES_REQUIRED`（1 blocker + 1 important + 5 minor + 1 nit）→ 全部修复/处置 → 窄范围复核 `VERDICT: PASS`；findings 去重文件 `test-results/review-frontend-inspiration-library-consumption.md`
**变更文件**：
- 源码（新增）：`src/types/inspiration.ts`、`src/api/inspiration.ts`、`src/mock/inspiration.ts`、`src/pages/inspirations/{meta.ts, inspirations.css, InspirationFormModal.tsx, InspirationsPage.tsx}`
- 源码（修改）：`src/mock/routes.ts`、`src/router/index.tsx`、`src/pages/create/{CreateHomePage.tsx, create.css}`、`src/pages/studio/{StudioNavigator.tsx, studio.css}`、`src/utils/text.ts`（`countChars`）、`src/api/client.ts`（min/max 本地化正则非贪婪）
- 测试/脚本：`tests/inspiration_smoke.mjs`、`tests/smoke_inspiration.py`、`tests/inspiration_backend_smoke.mjs`、`scripts/smoke_mock.mjs`、`scripts/smoke_backend_runner.mjs`、`tests/index_smoke.mjs`（`ALL_MOCK_TESTS` 24→25 套件断言同步 + 灵感库套件/`smoke_inspiration.py` 断言）、`tests/visual_audit.mjs`、`tests/visual-baseline.json`
- 文档/规划：`openspec/changes/frontend-inspiration-library-consumption/{tasks.md, evidence.md, specs/frontend/inspiration-library/spec.md}`、`docs/engineering/codebase-index.json`、`docs/engineering/codebase-index.md`、`.claude/rules/frontend-contracts.md`、`docs/engineering/reference/backend-frontend-alignment.md`、`openspec/PROGRESS.md`
**契约**：
- 端点：`GET/POST /api/inspirations/`、`GET/PUT/PATCH/DELETE /api/inspirations/{id}/`（`InspirationViewSet`，`views.py:2533-2603`，`urls.py:185`）；`permission_classes=[IsAuthenticated]`（匿名 401 code 4010）。
- 字段：`id, play, user, category, content, source, rating, used_count, created_at, updated_at`；只读 `user/source/used_count/created_at/updated_at`；`category ∈ plot_twist|dialogue|scene|character|other`（默认 other），`source ∈ manual|agent`（新建强制 manual、`used_count=0`）；排序 `-rating,-created_at`。
- 过滤：`?play=`（非数字→空集，无 `play=null`）/`?category=` 精确 /`?q=` 匹配 content 或 category 原始值；分页信封 `{code:2000,msg:'ok',page,limit:20,total,data}`（204 无 body）。
- 校验 400：`{code:4000,msg:'参数校验失败',data:{errors}}`；实测文案：缺 content `This field is required.`、空白 `This field may not be blank.`、超长 `Ensure this field has no more than 2000 characters.`、rating 0/6/32768 `评分须为 1-5 的整数`、rating -1 `Ensure this value is greater than or equal to 0.`、3.5 `A valid integer is required.`、非法 category `"nope" is not a valid choice.`、非法 play `Invalid pk "999999" - object does not exist.`；校验先于权限（可见对象），不可见对象 404 先于校验。
- 权限：读 GLOBAL 全员 + PLAY 级本剧成员（管理员全量）；新建 GLOBAL 仅管理员（403 `仅平台管理员可创建全局灵感`）；新建 PLAY 级需 `can_write_play`（owner/editor）或管理员（否则 403 `对该短剧只有只读权限，不能创建灵感`）；维护按创建者本人 / GLOBAL 管理员 / PLAY 级 `can_write_play`（管理员对他人 PLAY 级**无绕过**，403 `对该短剧只有只读权限，不能维护灵感` / GLOBAL 403 `仅平台管理员可维护全局灵感`）；不可见 404 `No Inspiration matches the given query.`（code 4040，mock 同文案）。
- 真实后端实测确认（`tests/inspiration_backend_smoke.mjs` 72 项 + 日志 `test-results/inspiration-backend-smoke.log`）。
**测试**（2026-12-26，review 修复后复跑）：
- `npm run gate`：PASS（raw colors/rgba 0 bypass、popconfirm 0 direct / 7 via AsyncPopconfirm、import layering 0 violations、doc links 44/0、token 同步 0 差异、index 一致）
- `npm run gate:full`：PASS（tsc -b + lint + build + 索引回归 + openspec validate --all）
- mock smoke：`tests/inspiration_smoke.mjs` → PASS 1/1，内部 **68/68 passed**（42.8s；日志 `test-results/inspiration-mock-smoke.log`）；`error_message_smoke.mjs` 1/1（client.ts 正则改动回归，日志 `test-results/inspiration-error-message-smoke.log`）
- 真实后端：`tests/inspiration_backend_smoke.mjs`（seeder `tests/smoke_inspiration.py`，隔离临时 sqlite / stub Celery / 不触发付费生成）→ PASS 1/1，内部 **72/72 passed**（0.4min；日志 `test-results/inspiration-backend-smoke.log`；runner 信号 `test-results/observability/smoke-backend.jsonl` 2026-12-26T08:34:44.663Z `passed=72 total=72 ok=true backendPort=8011`）
- 视觉：`npm run visual:full` → PASS 66/66 张截图；manifest `test-results/visual-full/manifest.json`（total 66 / failed 0 / blank 0 / pageErrors 0）；新增 4 张 `desktop__inspirations.png`、`desktop__inspirations_scope_global.png`、`mobile__inspirations.png`、`mobile__inspirations_scope_global.png`（均 `ok=true blank=false pageErrors=[] consoleErrors=[]`）；`npm run visual:diff` → PASS 与基线一致（`tests/visual-baseline.json` 66 条）；日志 `test-results/visual-full-run.log`、`test-results/visual-diff.log`
- 静态：`npx tsc -b --force` exit 0、`npm run lint` exit 0、`npm run build` exit 0（`test-results/inspiration-build.log`）、`npx openspec validate --all` 38 passed / 0 failed（`test-results/inspiration-openspec-validate.log`）
- 索引/契约：`npm run index`（源码 228 可达 225 / 路由 39 页面 16 / 端点 181 / 孤立 3 / 未解析 0）、`npm run index:check` 一致、`tests/index_smoke.mjs` PASS（`gate:full` 索引回归；首跑失败于 `allMockSuites.length 25 !== 24` → 同 change 同步 `tests/index_smoke.mjs` 套件计数并补灵感库断言后 PASS）、`npm run contract:check` PASS 7 模型（不覆盖 Inspiration）
- 归档门禁：`npm run gate -- --change frontend-inspiration-library-consumption --require-complete --require-evidence` PASS；`npm run gate:full` PASS

## 三态验证

### mock 验证（通过）

`tests/inspiration_smoke.mjs`（mock + Edge headless，双身份 ADMIN/CREATOR2/OUTSIDER7）覆盖 A 入口/游客（`guest-login-prompt`、`create-entry-href`、`create-entry-navigates`、`studio-entry-deeplink`）→ B 列表字段/排序/筛选/空态（`list-order-and-fields`、`scope-global`、`scope-play`、`clear-play-resets-scope`、`scope-all-merged-order`、`empty-select-play`、`filter-category`、`search-content-and-raw-category`、`empty-filter-and-clear`）→ C 管理员 CRUD/校验/错误（`create-global`、`edit-global-readonly-fields`、`create-play-default-from-url`、`delete-confirm-and-refresh`、`form-validation`、`server-error-detail-in-modal`、`global-scope-with-play-defaults-global`、`play-scope-create-defaults-current-play`、`no-page-errors-admin`）→ D 普通用户权限（`outsider-global-only-and-disabled-create`、`outsider-play-empty-state`、`nonadmin-form-hides-global`、`nonadmin-maintain-matrix`、`nonadmin-global-scope-create-disabled`、`nonadmin-unwritable-play-create-disabled`、`no-page-errors-creators`）→ E API 级矩阵 33 项（owner/editor/viewer/非成员/管理员、403/404/400 文案、`-rating,-created_at` 排序、q 原始值、`countChars` 1001 emoji 通过/2001 拒绝、rating -1 min 文案）→ **68/68 passed**。

### 真实后端验证（通过）

`npm run smoke:backend -- --test inspiration_backend_smoke`（Vite 非 mock + 隔离 Django，backendPort 8011）→ **72/72 passed**。覆盖：匿名 401 code 4010；信封字段集合/排序/可见性（admin 8 条、owner/viewer 6 条、stranger 5 条）；`?play=` 成员过滤/非成员空 total 0/`abc` 空；`?category`、`?q=雨夜`、`?q=plot_twist`；权限矩阵（owner/editor 建 play1 201、owner 建 play2/global 403、viewer/stranger 建 403、admin 建 global/为他人剧代建 201、admin 读他人 PLAY 级 200 但 PATCH/DELETE 403 无绕过、GLOBAL 创建者/管理员/他人、editor PATCH 忽略只读字段 source/used_count、viewer PATCH/DELETE 403、stranger detail/PATCH/DELETE 404 文案、删除 204/保留/清理）；校验 400 全套（缺失/空白/2001/emoji 2001、rating 0/6/32768/-1/3.5、category/play 非法、PATCH 空白/rating 0、viewer 非法 POST 400 先于 403、stranger 非法 PATCH 404 先于 400、最小字段默认值、emoji 1001 code points 201）；分页（play2 22 条 page1 20/page2 2、admin total 28 page1 20）；真实 UI（owner `/create` 入口 evaluate `inspirationApi.list()` 6 条、列表字段、新建/编辑/删除、`/api/plays/**` 延迟 1.5s 时编辑输入不丢失 `ui-delayed-plays-keeps-edit-input`；viewer 只读禁用 + tooltip；admin `fetchall-all-pages-real-backend` 28/28 unique、`ui-admin-global-scope-with-play-defaults-global` 默认全局灵感、`ui-admin-global-and-all-28`、`ui-admin-unlisted-play-fallback-label` 所属列回落 `短剧 #id`；无 pageerror）。

### 视觉（通过）

`npm run visual:full` 66/66 张截图（桌面 1440×900 + 移动 390×844）；`/inspirations`、`/inspirations?scope=global` 4 张截图已目视检查（桌面时间列完整不被 fixed 操作列遮挡；移动工具栏换行正常、表格横向滚动；`/create` 入口与 `/studio/1` 左栏入口可见）；`npm run visual:diff` PASS。

### 未验证 / 已知边界

- **未验证（后端限制，非本 change）**：仅 `is_superuser=True` 且 `is_platform_admin=False` 的账号——后端 `_is_admin = is_platform_admin or is_superuser`（`views.py:199-201`），但登录响应不返回 `is_superuser`（`apps/core/system/views/auth.py:24-32`），前端按普通用户处理（隐藏全局选项/全局维护）；owner：后端；下次验收条件：后端暴露 `is_superuser` 或把 superuser 归一为 `is_platform_admin` 后同步 `User`/mock 并补真实后端账号矩阵。
- **未模拟（API 边角）**：DRF 对字符串 rating `"3.0"` 的 Decimal 解析（前端只发 number）；rating `>32767` 的上限随数据库变化（隔离 SQLite 为 64 位 → 实测落 `评分须为 1-5 的整数`，PostgreSQL 会走 max_value 文案；mock 注释已注明）。
- **存量偏差（pre-existing，未在本 change 修）**：mock `GET /plays/` 未按成员过滤且 admin 为全部剧 owner（`src/mock/routes.ts:486`、`src/mock/seed.ts:318`），与真实后端 admin 非成员时 `/plays/` 为空不一致；真实后端 UI 已断言所属列回落 `短剧 #id`。
- **未加自动化回归**：保存/删除成功后的刷新失败提示（`refreshList` warning）——无稳定注入点，仅代码路径；403 双 toast 属既有全局拦截器约定；`InspirationsPage.tsx` 约 403 行超「尽量 ≤300 行」指引（软指引）。

## 任务证据（tasks.md 逐条）

| 任务 | 证据 |
|---|---|
| 1.1 | `src/types/inspiration.ts` 字段/枚举同 serializer；`tsc -b --force` exit 0；真实后端 `envelope-and-fields` 断言字段集合一致 |
| 1.2 | `src/api/inspiration.ts`（list→fetchAll / create POST / update PATCH / remove DELETE，仅转发显式 play/category/q，无 `play=null`）；真实后端 `fetchall-all-pages-real-backend` 28/28 unique、`filter-non-digit-play-empty` |
| 1.3 | `src/mock/inspiration.ts` + `src/mock/routes.ts` 注册；mock `api-*` 33 项矩阵（68/68 套件内）与真实后端 72/72 同语义；排序 `-rating,-created_at`；`q` 匹配 content/category 原始值 |
| 2.1 | `src/router/index.tsx` 独立路由（懒加载，`MainLayout`/`ProtectedRoute` 内）；`CreateHomePage.tsx` `.cr-insp-link` 入口、`StudioNavigator.tsx` 左栏入口；mock `guest-login-prompt`/`create-entry-*`/`studio-entry-deeplink`；URL 驱动 `?play&scope` |
| 2.2 | mock `list-order-and-fields`、`scope-global`、`scope-play`、`scope-all-merged-order`、`empty-select-play`、`filter-category`、`search-content-and-raw-category`、`empty-filter-and-clear`；真实后端 `ui-owner-list-scope-and-fields`、`filter-*`；空态区分无数据/筛选无结果/请选择短剧/非成员 |
| 2.3 | mock `create-global`、`edit-global-readonly-fields`、`create-play-default-from-url`、`global-scope-with-play-defaults-global`、`play-scope-create-defaults-current-play`、`form-validation`、`server-error-detail-in-modal`；真实后端 `ui-owner-create-real-backend`、`ui-owner-edit-real-backend`、`ui-delayed-plays-keeps-edit-input` |
| 2.4 | `AsyncPopconfirm`（gate：0 direct / 7 files via AsyncPopconfirm）；mock `delete-confirm-and-refresh`、`api-viewer-delete-403`；真实后端 `viewer-delete-others-403`、`viewer-delete-created-403-kept`、`ui-owner-delete-real-backend` |
| 2.5 | mock `outsider-global-only-and-disabled-create`、`nonadmin-form-hides-global`、`nonadmin-maintain-matrix`、`nonadmin-global-scope-create-disabled`、`nonadmin-unwritable-play-create-disabled`；真实后端 `ui-viewer-readonly`、`admin-no-bypass-patch/delete-play-403`、`admin-read-invisible-play-item-200`、`ui-admin-global-scope-with-play-defaults-global`；review 修复后复核 PASS |
| 2.6 | mock `scope-global`（play 选择器禁用；页面 `inspirationApi.list()` 无参数）、`scope-all-merged-order`、`outsider-play-empty-state`；真实后端 `filter-q-raw-category`、`ui-admin-global-and-all-28`、`ui-admin-unlisted-play-fallback-label`；spec Scenario「全局视图下的新建入口」 |
| 3.1 | `node scripts/smoke_mock.mjs --test inspiration_smoke.mjs --verbose` → PASS 1/1，68/68 passed（`test-results/inspiration-mock-smoke.log`）；`--list` 可见；登记 `scripts/smoke_mock.mjs` `ALL_MOCK_TESTS` |
| 3.2 | `npm run smoke:backend -- --test inspiration_backend_smoke` → PASS 1/1，72/72 passed（`test-results/inspiration-backend-smoke.log`；`smoke-backend.jsonl` 2026-12-26T08:34:44.663Z passed=72 total=72）；seeder `tests/smoke_inspiration.py` 登记 `scripts/smoke_backend_runner.mjs` `SUITES`（`needsFrontend: true`，`args: (be, fe) => [be, fe]`） |
| 3.3 | `npm run visual:full` 66/66 PASS（`test-results/visual-full/manifest.json`，4 张灵感库截图）；`npm run visual:diff` PASS（`tests/visual-baseline.json` 66 条） |
| 3.4 | `tsc -b --force` 0、`npm run lint` 0 error（既有 warning 无新增）、`npm run build` 0、`openspec validate --all` 38 passed/0 failed、`npm run gate` PASS |
| 3.5 | `npm run index` 重建（228/39/181）；`npm run index:check` 一致；`tests/index_smoke.mjs` PASS（`gate:full`，套件计数同步 25）；`npm run contract:check` PASS 7 模型 |
| 3.6 | `gate --change ... --require-complete --require-evidence` PASS；`gate:full` PASS；独立 review 首轮 CHANGES_REQUIRED → 修复 → 复核 PASS（`test-results/review-frontend-inspiration-library-consumption.md`）；本文件三态齐全 |

## 同类扫描 / 知识时效扫描（§4.1）

- 路由/页面结构变化 → `docs/engineering/codebase-index.md` 同步快照（228/225/39/16/181）、新增 `/inspirations` 路由行与「灵感库」领域行、`smoke:all` 25 套件、视觉默认 26 路由/full 33 条、灵感库回归入口；`docs/engineering/codebase-index.json` 由 `npm run index` 重建。
- 负向断言扫描 → `.claude/rules/frontend-contracts.md`「列表端点无 filter backend」补 `/api/inspirations/` 例外（`play`/`category`/`q` 服务端过滤，无 `play=null`，2026-12-26 核实 `views.py:2533-2603`）；对齐台账 `backend-frontend-alignment.md` 旧负向断言（`src/api 暂无 inspirations、无灵感库页`、`0/15`）与 `openspec/PROGRESS.md` 快照在本 change 归档时同步。
- 权限模型：`frontend-lifecycle.md`/`frontend-contracts.md` 的 owner/editor/viewer/平台管理员断言与后端一致（管理员对他人 PLAY 级无绕过），无过时断言。
- 令牌/样式：仅用 `--sp-*` token，无原始 hex/rgba；`inspirations.css` 只引用既有 token。
- 生命周期：hooks 全部在提前返回前；`useRequest(manual)` 由 `token` 驱动；表单一次挂载初始化 + key 重挂载（review important 修复）。
- 硬编码数量断言：`tests/index_smoke.mjs` 的 `allMockSuites.length === 24` 被新增套件打破 → 已同步为 25 并补 `tests/inspiration_smoke.mjs` / `tests/smoke_inspiration.py` 存在性断言（`gate:full` 索引回归复跑 PASS）。
- 信封/错误本地化：`client.ts` min/max 正则改非贪婪后 `error_message_smoke` 1/1 回归通过；`localizeBackendMessage` 覆盖 DRF 默认英文文案。

## 未完成 / 风险

- 15/15 任务完成；无 blocked 项。
- 已知边界见上「未验证 / 已知边界」（`is_superuser` 判定、DRF 字符串 rating / PG 上限、mock `/plays/` pre-existing、刷新失败无自动回归）。
- 后续：暂无后端交接 change（`is_superuser` 仅记录，如产品需要可另立后端交接）。

**下一步**：归档并打 tag `frontend-inspiration-library-consumption-archived`；push 需用户批准。
