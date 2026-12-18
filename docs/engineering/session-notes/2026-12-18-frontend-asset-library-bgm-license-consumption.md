# 会话交接：frontend-asset-library-bgm-license-consumption

**日期**：2026-12-18
**Change**：`openspec/changes/frontend-asset-library-bgm-license-consumption/`
**目标**：消费后端 `2026-12-18-backend-bgm-library-authorization`：素材库 `AssetLibrary` 新增 `license/source/attribution`，公开 BGM 三字段必填；前端补类型/API/mock、表单校验与 400 字段错误映射、列表/详情展示与占位、非 owner 只读、可见性同构，并补 mock/隔离真实后端验收与视觉证据。

## 已完成

- **类型/API**：`src/types/models.ts`（`LibraryAsset` 增 `license/source/attribution`）；`src/api/resources.ts`（`LibraryAssetPayload` 含三字段）；`src/api/client.ts`（新增 `getFieldErrors(err)`：仅读 `AxiosError.response.data.errors` 对象，数组/标量归一为 `string[]` 并本地化，空消息跳过）。
- **共享校验**：`src/utils/library.ts`（`BGM_LICENSE_FIELDS`、`isPublicBgm(assetType, isPublic)` 以 `assetType === 'BGM' && isPublic !== false` 与后端默认 `is_public=True` 语义一致、`missingBgmLicenseFields` 逐字段 trim 判空）；页面表单、mock 校验、卡片/抽屉缺授权标记共用，避免三处口径漂移。
- **页面/组件**：`AssetLibraryPage.tsx`（表单三字段 + 新建默认空/编辑回填；`licenseRule` 依赖 `asset_type/is_public` 动态校验；`focusField` 兼容数组字段名并滚动聚焦；保存前 trim；400 `data.errors` 已知键 `form.setFields` 映射到字段并聚焦，未知键/无字段错误走顶部 Alert + toast，不清空输入、不弹成功；`canEdit` 仅 `owner === 当前用户 id`，owner 为 null 只读）；`LibraryCard.tsx`（`LicenseTag`：公开 BGM 缺字段「缺授权」/有值展示协议/空值「未填写」；BGM 卡 meta 行展示；菜单按 `editable` 隐藏编辑/删除）；`LibraryList.tsx`（新增「授权」列；操作列非 owner 显示「只读」）；`LibraryDrawer.tsx`（授权状态 已授权/缺授权/私有（不要求授权）+ 三字段占位 + 公开 BGM 缺授权 warning Alert；非 owner 隐藏编辑/删除并显示「只读（仅属主可编辑）」）；`assets.css`（`.sp-lib-lic`/`.is-warn`/`.sp-lib-form__error`/`.sp-lib-drawer__text`/`.sp-lib-drawer__readonly`，全部 token）。
- **mock**：`src/mock/seed.ts`（7 条种子公开 BGM 补 `CC-BY-4.0` / `内置素材库（Mock 示例）` / `<名称> · 示例署名`，非 BGM 保持空串；不写伪造协议）；`src/mock/assetLibrary.ts`（新：列表/详情/创建/PUT/PATCH/DELETE 与后端序列化器、权限、可见性同构：必填三字段、字段格式校验（空白名称/非法 asset_type/坏 URL/name ≤200，PATCH 仅校验已提供字段）、公开 BGM 缺字段 400 `data.errors` 三键、`is_public` 省略默认 true、PATCH 缺省沿用旧值、私有改公开缺字段 400、对象权限先于写入校验（非可见 404、非 owner 403）、未授权公开 BGM 与私有仅 owner 可见、平台管理员无豁免、匿名 401；`window.__spAssetLibraryMock` 提供 `setAnonymous/inject/list` 供验收注入 ORM 绕过校验的历史条目）；`src/mock/routes.ts`（用 `assetLibraryRoutes` 替换 `S.crud`）。
- **测试**：`tests/asset_library_smoke.mjs`（新 mock 套件 38 checks：展示/占位/缺授权/长协议省略/列表非 BGM「—」、表单校验与名称空白/动态依赖、真实 mock API 400 与字段格式 400 形状、可见性与只读/网格只读提示/`getFieldErrors` 映射/匿名 401）；`tests/smoke_bgm_library.py` + `tests/bgm_library_backend_smoke.mjs`（新隔离真实后端套件 33 checks：临时 sqlite、ORM 预置 owner/other/admin 三角色与 7 条素材、真实 HTTP/序列化/权限/信封；含 API 字段格式 400、列表授权列非 BGM「—」、网格只读提示、通过 `page.route` 改写请求触发真实后端 400 `data.errors` 并验证 UI 字段映射且保留输入）；`scripts/smoke_mock.mjs`（注册第 22 个 mock 套件）；`scripts/smoke_backend_runner.mjs`（注册 `bgm_library_backend_smoke`）；`tests/index_smoke.mjs`（8/22 计数 + 素材库端点/共享工具索引可达断言）。
- **review 修复**：独立 `code-reviewer` 首轮 verdict 可修后通过；已修复并补回归：任务/证据/PROGRESS 落盘、列表视图截图与基线复核、列表非 BGM「—」与网格只读提示、`.sp-lib-lic` 省略 + `tableLayout="fixed"`、mock 字段格式校验 + 表单名称 `whitespace`、`design.md` 分页信封纠正、antd `Tag variant="filled"` 消除告警。findings 与修复表见 `test-results/review-frontend-asset-library-bgm-license-consumption.md`（`test-results/` 不入库）。
- **验证**：`node tests/asset_library_smoke.mjs` 38/38；`npm run smoke:backend -- --test bgm_library_backend_smoke` 33/33；`npm run contract:check` PASS（LibraryAsset 12/12，修复此前存量 drift）；`npm run gate` WARN-only（2 条存量颜色告警，hex/rgba 统计未回升）；`npm run gate:full` PASS；`node tests/index_smoke.mjs` 9/9；视觉默认/抽屉/表单/列表 4 场景 × 2 视口 PASS（manifest 0 consoleErrors）+ `visual:full` 52/52 + `visual:diff` PASS。详见 `evidence.md`。
- **review**：首轮 `code-reviewer` 可修后通过，修复后第二轮独立只读 `code-reviewer` **通过**（无阻断/重要 findings；2 条非阻断 nit 见 `evidence.md` 风险与下方「下一步」）。记录在 `test-results/review-frontend-asset-library-bgm-license-consumption.md`（gitignore，不入库）。

## 关键决策

- **校验规则单一定义**：`src/utils/library.ts` 同时供表单、mock 校验、卡片/抽屉缺授权标记使用；`isPublicBgm` 对 `is_public` 为 `undefined/null` 按公开（`!== false`）处理，对齐后端 `AssetLibrary.is_public default=True` 与 `POST` 省略 `is_public` 的校验语义（依据 `apps/creation/serializers/asset.py:AssetLibrarySerializer.validate`）。
- **非 owner 只读在 UI 层收敛**：`canEdit = currentUserId != null && a.owner === currentUserId`；网格菜单/列表操作列/抽屉 extra 三处一致隐藏编辑删除，`owner: null` 视为不可编辑；平台管理员不豁免（依据 `apps/creation/permissions.py:AssetLibraryPermission` 仅 owner 可写）。
- **未授权公开 BGM 只对 owner 可见**：mock `visibleTo` 与 `apps/creation/bgm.py:visible_library_queryset` 同构；非 owner 列表不含、详情/写 404（不可见先于权限），可见但非 owner 写 403（对象权限先于序列化校验）。平台管理员不豁免。
- **真实后端 400 映射验证方式**：客户端表单校验会在请求前拦截缺字段，mock 无法产生服务端 400；真实后端 smoke 用 `page.route` 仅改写 POST 请求体去掉三字段（客户端校验已通过），让真实后端返回 400 `data.errors`，断言 UI 映射到三个字段、保留输入、不落库、不误报成功，再放开拦截重试成功。
- **mock 注入钩子**：ORM 绕过校验产生的历史未授权公开 BGM 无法经 mock API 创建，`__spAssetLibraryMock.inject` 仅测试用；mock 正常 POST/PATCH 始终执行与后端一致的校验。
- **不伪造授权值**：种子公开 BGM 用明确的 Mock 示例来源/署名；非 BGM 与私有 BGM 保持空串展示「未填写」，不显示「已授权」。
- **未改后端仓库**：`D:\pythonproject\ShortPlayGenerating` 只读；未改 BGM 匹配/合成/发布署名渲染（proposal 非目标）。

## 验证记录

| 类型 | 命令/文件 | 结果 | 备注 |
|---|---|---|---|
| mock 专项 | `node scripts/smoke_mock.mjs --test asset_library_smoke.mjs` | 38/38 checks（1/1 套件） | 含展示、表单必填/空白/聚焦、名称空白、私有与非 BGM 放行、私有补全转公开、400 与字段格式 400 形状、可见性与只读、网格只读提示、列表非 BGM「—」与长协议省略、`getFieldErrors` |
| mock 核心 | `npm run smoke` | 8/8 套件 PASS（review 修复前） | 共享 mock/seed/client 改动回归；修复后 `smoke:all` 重跑结果见下 |
| mock 全量 | `npm run smoke:all` | 21/22 套件通过（2026-12-18 修复后复跑 691.0s；`asset_library_smoke.mjs` ✓ 42.7s） | 唯一失败 `membership_identities.mjs` 为既有问题（2026-12-09 归档 evidence 已披露：editor 调 invite 403），非本 change 引入；并发 `gate:full` 时 `asset_optimization_smoke.mjs` 曾超时，单独/无并发重跑通过 |
| 真实后端 | `npm run smoke:backend -- --test bgm_library_backend_smoke` | 33/33 PASS（0.5min，隔离 Django :8011 临时 sqlite） | 记录在 `test-results/observability/smoke-backend.jsonl` |
| 契约静态 | `npm run contract:check` | PASS（LibraryAsset 12/12，全部 7 项） | 修复存量 `LibraryAsset` drift |
| 视觉 | `node tests/visual_audit.mjs --routes asset-library --serve --out test-results/visual-frontend-asset-library-bgm-license-consumption`（+ `-drawer` / `-form` / `-list`） | 各 2/2 PASS（manifest 0 consoleErrors） | 桌面 1440×900 + 移动 390×844，各目录 `manifest.json`；已亲看截图确认 BGM 授权标签、抽屉三字段/占位/授权状态、表单必填星号、列表授权列 |
| 视觉全量 | `npm run visual:full` + `npm run visual:diff` | 52/52 PASS；diff PASS（仅 `desktop\|/studio/1` MAD 0.06 噪声） | `test-results/visual-full/manifest.json`，未改基线 |
| 索引 | `npm run index` + `node tests/index_smoke.mjs` | 9/9 PASS | 源码 207 / 路由 39 / 端点 177 / 未解析 0 |
| 静态门 | `npm run gate` / `npm run gate:full` / `npx openspec validate --all` | gate WARN-only（2 条存量颜色）；gate:full PASS；validate PASS（仅既有 overview WARNING） | hex/rgba 统计未回升 |

## 下一步

1. 已归档（2026-12-18）：实现 commit `59ccb9f`，归档目录 `openspec/changes/archive/2026-12-18-frontend-asset-library-bgm-license-consumption/`（`skip_specs: true`），`openspec/PROGRESS.md` 已更新为归档后快照（specs 27 / archived 27 / active 15 tasks 115/238 open 123 / 真实联调 13），tag `frontend-asset-library-bgm-license-consumption-archived`。
2. 其余 15 项活跃 change 的真实联调债按用户优先级推进（本 change 不代做）。
3. 需要时重跑 `npm run smoke:backend` 全量：上次全量早于后端 12-17/12-18 提交，17/19 套件历史记录偏旧（见 `test-results/observability/smoke-backend.jsonl`）。
4. 第二轮 review 非阻断 nit 留作后续小项：mock `ASSET_TYPES` 补 `SFX` 并校验 `license`≤100 / `source`≤500 / null 拒绝；`LibraryDrawer.tsx` 预览对 `SFX`/`IMAGE` 复用 `LibraryCover` 的音波/图片判定。

## 阻塞

- 无。真实模型供应商未验证属其它 change；本 change 验收使用隔离后端 + 真实 HTTP/序列化/权限，不触发付费生成。

## 不要做

- 不要在 mock/种子数据里写伪造授权协议或署名；非 BGM/私有 BGM 保持空值 + 占位。
- 不要为“通过校验”在表单里预填默认协议/来源/署名。
- 不要给非 owner（含平台管理员）开放编辑/删除入口或绕过 `visible_library_queryset`。
- 不要把客户端校验当成服务端 400 的替代：保存失败仍按 `data.errors` 映射字段并保留输入，不显示成功。
- 不要在 `LibraryCard`/`LibraryList`/`LibraryDrawer` 各自重写公开 BGM 判定；统一用 `src/utils/library.ts`。
- 不要修改后端仓库或 BGM 匹配/合成/发布署名渲染（非本 change 范围）。
- 不要用 `--skip-specs` 以外的归档 hack 伪造 spec delta（本 change 本身无 spec delta，按 `.openspec.yaml` 配置即可）。
- 归档时不要改动 `tests/visual-baseline.json`（本次默认路由截图与基线一致，专项抽屉/表单截图不进基线）。
