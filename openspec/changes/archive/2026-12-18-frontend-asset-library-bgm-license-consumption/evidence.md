# Gate 报告：frontend-asset-library-bgm-license-consumption

**范围**：消费后端 `2026-12-18-backend-bgm-library-authorization`：`LibraryAsset` 增加 `license/source/attribution`，公开 BGM 三字段必填；前端补类型/API/mock、表单校验与真实后端 400 `data.errors` 字段映射、列表/详情展示与占位、非 owner 只读、未授权公开/私有可见性同构；补 mock 与隔离真实后端 smoke、视觉截图。
**验证状态**：mock 通过 / 真实后端通过 / 视觉通过（真实模型供应商未验证：本 change 无模型调用，隔离后端不触发付费生成）
**review**：首轮 `code-reviewer` 可修后通过（2 重要 + 5 nit/既有项，全部修复）→ 第二轮独立只读 `code-reviewer` **通过**（无阻断/重要 findings；2 条非阻断 nit/pre-existing 记入下方风险）；记录见 `test-results/review-frontend-asset-library-bgm-license-consumption.md`（gitignore，不入库）

**变更文件**：
- 契约/类型：`src/types/models.ts`（`LibraryAsset` + 三字段）、`src/api/resources.ts`（`LibraryAssetPayload`）、`src/api/client.ts`（`getFieldErrors`）、`src/utils/library.ts`（新，公开 BGM 判定与缺字段共用逻辑）
- UI/交互：`src/pages/admin/assets/AssetLibraryPage.tsx`、`src/pages/admin/assets/LibraryCard.tsx`、`src/pages/admin/assets/LibraryList.tsx`、`src/pages/admin/assets/LibraryDrawer.tsx`、`src/pages/admin/assets/assets.css`
- mock：`src/mock/seed.ts`（公开 BGM 种子补示例授权，非 BGM 保持空串）、`src/mock/assetLibrary.ts`（新，校验/权限/可见性同构 + `__spAssetLibraryMock`）、`src/mock/routes.ts`
- 测试/工具：`tests/asset_library_smoke.mjs`（新 mock 38 checks）、`tests/smoke_bgm_library.py` + `tests/bgm_library_backend_smoke.mjs`（新隔离真实后端 33 checks）、`scripts/smoke_mock.mjs`、`scripts/smoke_backend_runner.mjs`、`tests/index_smoke.mjs`
- 文档/索引：`openspec/changes/frontend-asset-library-bgm-license-consumption/{proposal.md,design.md,tasks.md,evidence.md}`、`docs/engineering/session-notes/2026-12-18-frontend-asset-library-bgm-license-consumption.md`、`docs/engineering/codebase-index.json`

**契约**（2026-12-18 核对后端只读：`apps/creation/models/asset.py` `AssetLibrary`、`apps/creation/serializers/asset.py` `AssetLibrarySerializer`、`apps/creation/permissions.py` `AssetLibraryPermission`、`apps/creation/bgm.py` `visible_library_queryset`、`apps/creation/views/asset.py` `AssetLibraryViewSet`、`apps/creation/tests/test_bgm_library.py`）：

| 端点 | 请求/响应 | 权限/可见性 | 错误 |
|---|---|---|---|
| `GET /api/asset-library/` | 分页信封 `{page,limit,total,data}` → 前端 `fetchAll`；条目字段 `id, name, asset_type, file_url, thumbnail_url, metadata, license, source, attribution, is_public, owner, created_at` | 必须登录；可见 = `is_public=true` 且（非公开 BGM 或已授权）或 `owner=当前用户`；未授权公开 BGM 与私有条目仅 owner 可见（平台管理员无豁免） | 匿名 401 |
| `GET /api/asset-library/{id}/` | 同上单条 | 不可见（他人私有/未授权公开）→ 404 | 匿名 401；不可见 404 |
| `POST /api/asset-library/` | body `{name, asset_type, file_url, thumbnail_url?, metadata?, license?, source?, attribution?, is_public?}`；三字段去首尾空白；`is_public` 省略按模型默认 `true`；`owner=request.user` | 必须登录；创建者成为 owner | 公开 BGM（`asset_type='BGM'` 且有效 `is_public=true`）缺任一 trim 后非空字段 → 400 `{code:4000,msg:'参数校验失败',data:{errors:{field:['公开 BGM 素材必须填写授权信息。']}}}` 不落库；匿名 401 |
| `PUT/PATCH /api/asset-library/{id}/` | PUT 全量、PATCH 局部；未传字段沿用实例值后再判定有效公开 BGM | 对象权限先于写入校验：不可见 404；可见但非 owner 403（`detail:'无权操作该素材库条目。'`） | 400 `data.errors`（清空必填字段 / 私有改公开缺字段）；403；404 |
| `DELETE /api/asset-library/{id}/` | — | 不可见 404；非 owner 403 | 同上 |
| 私有 BGM / 公开非 BGM | 三字段可为空串 | — | 不触发公开 BGM 必填 |

- 前端类型 `LibraryAsset` 12 字段与 serializer 12 字段一致（`npm run contract:check` LibraryAsset 12/12）。
- mock：`src/mock/assetLibrary.ts` 与上述校验/trim/默认值/权限/可见性/错误信封同构；`isPublicBgm` 以 `assetType === 'BGM' && isPublic !== false` 处理省略 `is_public`；非 owner 写可见公开条目 403、不可见条目 404；平台管理员无豁免；匿名 401。

**测试**：
- `npm run gate`：WARN-only（2 条存量原始色值 WARN：149 hex / 98 rgba 与开工基线一致；token mismatch 0；import layering 157 文件 0 违规；代码索引一致；CLAUDE.md 70/100、PROGRESS 29/60）
- `npm run gate:full`：PASS（`tsc -b --force` / lint / build / `tests/index_smoke.mjs` 9/9 / `openspec validate --all` 通过，仅既有 overview WARNING）
- `npm run contract:check`：PASS（7 项全过；`LibraryAsset` 12 backend / 12 frontend，修复此前存量 drift）
- mock smoke 专项：`node scripts/smoke_mock.mjs --test asset_library_smoke.mjs` → `tests/asset_library_smoke.mjs` **38/38 checks**（展示/占位/缺授权、公开 BGM 缺字段与纯空白拦截+聚焦、名称纯空白拦截、补全保存+trim、编辑回填/清空拦截、私有 BGM 与公开非 BGM 放行、私有补全后改公开、mock API 400 `data.errors` 形状/省略 `is_public` 默认公开/PATCH 清空 400/字段格式 400（空白名称、非法类型、坏 URL、PATCH 空白名/坏 URL）/匿名 401、`getFieldErrors` 映射、非 owner 可见性与 403/404、UI 只读、网格只读提示、列表非 BGM「—」与长协议省略、owner 降级私有）
- mock 核心：`npm run smoke` **8/8 套件 PASS**（171.8s）
- mock 全量：`npm run smoke:all` **21/22 套件通过**（review 修复后复跑 2026-12-18，691.0s，`tests/asset_library_smoke.mjs` ✓ 42.7s；首次复跑因与 `gate:full`（tsc/build）并发争用导致既有 `asset_optimization_smoke.mjs` 8s 等待超时，单独重跑 1/1 通过 56.7s，无并发复跑通过）；唯一失败 `tests/membership_identities.mjs`（editor12 调 `POST /plays/1/invite/` 返回 Mock 403）为**既有问题**：`openspec/changes/archive/2026-12-09-frontend-shot-status-derivation/evidence.md` 已披露（提交 `587b1a3` 后邀请要求 owner，测试仍以 editor 邀请），与本 change 无关、未在本 change 修复；本 change 新增 `asset_library_smoke.mjs` 通过
- 真实后端：`tests/smoke_bgm_library.py` + `tests/bgm_library_backend_smoke.mjs` → `npm run smoke:backend -- --test bgm_library_backend_smoke` **33/33 checks PASS**（0.5min，隔离 Django :8011，临时 sqlite，真实 HTTP/序列化/权限/信封，ORM 预置 3 角色 7 条素材含未授权公开/私有条目；不触发付费生成）；记录见 `test-results/observability/smoke-backend.jsonl`（suite ok=true 33/33）
  - 覆盖：三角色登录；owner 列表可见性/字段透传；POST 公开 BGM 缺字段/纯空白 400 `data.errors` 三键；合法 POST trim 201；私有 BGM/公开非 BGM 201；PATCH 清空 400 且值不变；私有改公开 400→补全 200；API 字段格式 400（空白 name、坏 asset_type、坏 file_url、PATCH 空白 name/坏 URL）；other 与平台管理员列表隐藏他人私有/未授权公开、详情/写 404、写已授权公开 403；匿名 GET/POST 401；owner UI 展示/抽屉字段/缺授权警告/列表授权列（非 BGM 显示「—」）；表单公开 BGM 缺字段拦截不落库、纯空白聚焦；`page.route` 改写请求触发真实后端 400 `data.errors` → UI 三字段映射、输入保留、不落库；补全保存真实落库（trim）；编辑回填与更新回显；owner UI 将未授权公开改私有（先拦截后成功）；other UI 可见自己私有/未授权公开、对他人条目只读无编辑/删除入口、网格卡只读提示、列表操作列只读 vs 编辑删除；平台管理员 UI 无豁免且只读；改私有后 other/admin GET 404；三页面无 pageerror
- 视觉：
  - 默认路由：`node tests/visual_audit.mjs --routes asset-library --serve --out test-results/visual-frontend-asset-library-bgm-license-consumption` → **2/2 PASS**（desktop 1440×900 + mobile 390×844；manifest 记录 0 pageErrors / 0 consoleErrors）
  - 专项（BGM 筛选 + 详情抽屉）：`test-results/visual-frontend-asset-library-bgm-license-consumption-drawer/{desktop,mobile}__asset-library.png` + `manifest.json`（2/2 PASS，0 pageErrors / 0 consoleErrors）；已亲看 desktop：卡片 meta 行展示 `CC-BY-4.0`，抽屉展示 授权状态「已授权」/授权协议/来源/署名文案 且布局不溢出
  - 专项（BGM 筛选 + 新增表单）：`test-results/visual-frontend-asset-library-bgm-license-consumption-form/{desktop,mobile}__asset-library.png` + `manifest.json`（2/2 PASS，0 pageErrors / 0 consoleErrors）；已亲看 mobile：公开 BGM 默认下 授权协议/来源/署名文案 带必填星号与说明文案，移动端弹层可滚动
  - 专项（BGM 筛选 + 列表视图）：`test-results/visual-frontend-asset-library-bgm-license-consumption-list/{desktop,mobile}__asset-library.png` + `manifest.json`（2/2 PASS，0 pageErrors / 0 consoleErrors）；已亲看 desktop：表格固定布局，「授权」列展示 `CC-BY-4.0` 不溢出
  - 全量回归：`npm run visual:full` **52/52 PASS**（`test-results/visual-full/manifest.json`，0 failed / 0 blank / 0 pageErrors / 6 consoleErrors 既有，`/asset-library` 0 错误）；`npm run visual:diff` PASS（52 张与基线一致，仅 `desktop|/studio/1` 渲染噪声 MAD 0.06 / 阈值 1；`/asset-library` 默认截图哈希与基线一致，未改基线）
- 索引：`npm run index`（源码 207 / 路由 39 / 端点 177 / 未解析 0）+ `node tests/index_smoke.mjs` **9/9 PASS**（更新默认 8 / 扩展 22 套件计数 + 素材库端点/共享工具索引可达断言）

**同类扫描**：
- 契约字段：`LibraryAsset` 逐字段对照后端 serializer；mock 不出现后端不存在字段；`LibraryAssetPayload` 与创建/更新请求同步三字段；`getFieldErrors` 仅读 `AxiosError.response.data.errors`，兼容数组/标量并本地化；未知字段错误/无字段错误回落 `getErrorMessage` + 顶部 Alert，不清空输入、不显示成功。
- 权限/可见性：owner / 非 owner / 平台管理员 / 匿名四类在 mock 与真实后端双路径断言；对象权限先于写入校验（不可见 404 先于 403、403 先于 400）；`owner: null` 在 UI 视为不可编辑；非 owner 只读在网格菜单/列表操作列/抽屉 extra 三处一致；平台管理员无豁免。
- 表单/生命周期：`openEditor` 先 `resetFields` 再 `setFieldsValue`，新建默认 `license/source/attribution=''`、`is_public=true`；编辑回填 `?? ''` 兼容旧数据；`licenseRule` 通过 `form.getFieldValue` 读取最新 `asset_type/is_public`，`Form.useWatch` 驱动必填星号与 `dependencies` 触发重校验；`focusField` 兼容数组字段名（`scrollToField` + `getFieldInstance.focus`）；`save()` 失败路径不关闭弹层、不刷新成功、不弹「已保存」；成功后 `refresh(true)` 刷新列表；重复提交由 `saving` 防重。
- 展示一致性：网格卡片 `LicenseTag`（仅 BGM 显示：公开缺字段「缺授权」/有值协议/空值「未填写」；`title` 悬停全文）、列表「授权」列（BGM 同组件；非 BGM 显示「—」；`tableLayout="fixed"` + `.sp-lib-lic` `display:inline-block; vertical-align:bottom` 保证长协议省略不撑列）、抽屉授权状态（已授权/缺授权/私有（不要求授权））与三字段占位一致；公开 BGM 缺授权在抽屉有 warning Alert；非 BGM 不渲染授权状态；网格/列表/抽屉三处非 owner 均显示只读提示；antd Tag 统一 `variant="filled"` 消除弃用告警。
- 校验同类：mock `fieldErrors(body, partial)` 覆盖 POST/PUT 必填（name/asset_type/file_url）、name ≤200、asset_type 枚举、file_url/thumbnail_url URL 格式、PATCH 仅校验已提供字段；表单名称规则 `whitespace: true`；真实后端 smoke 以 `api-field-format-400` 对齐 DRF 字段级校验（先于对象级公开 BGM 授权校验）。
- 硬编码颜色：新增样式仅使用 `--sp-*` token；`npm run gate` hex/rgba 统计与开工基线一致（149/98）未回升。
- 种子/其他套件：7 条种子公开 BGM 补齐三字段（明确标注 Mock 示例来源/署名），非 BGM 保持空串；`npm run smoke` 8/8、`smoke:all` 除既有 `membership_identities` 外全部通过。
- 知识时效：grep `CLAUDE.md` / `README.md` / `.claude/rules|skills|agents` / `docs/engineering` 中「素材库 / asset-library / AssetLibrary / BGM」断言，仅 `docs/engineering/codebase-index.md` 页面映射命中（仍准确），无被本 change 推翻的活知识断言；`docs/engineering/codebase-index.json` 已重建。
- 生命周期类级扫描：路由参数（本页无动态路由参数）；effect（本页无新增 effect，派生页码渲染期计算）；`useRequest(manual:true)`（未使用）；空态（无变化）；403 静默降级（本页为管理页非可选端点，403 统一错误提示，未绕过全局拦截器）；信封（真实后端 400 信封经 `normalizeEnvelopeError` 展开后 `data.errors` 可达，已真实后端验证）。

**未完成 / 风险**：
- 无阻塞项。
- 既有测试债（非本 change 引入，未修）：`tests/membership_identities.mjs` 在 `smoke:all` 失败（editor 调邀请端点 403），已由归档证据 `2026-12-09-frontend-shot-status-derivation/evidence.md` 披露；owner 可另立测试加固。
- 第二轮 review 非阻断 nit（reviewer 判定不阻塞归档，未在本 change 修，留作后续小项）：① `src/mock/assetLibrary.ts` `ASSET_TYPES` 漏后端合法枚举 `SFX`，且 mock 未校验 `license`≤100 / `source`≤500 / `null` 拒绝（DRF `allow_null=False`）；② `LibraryDrawer.tsx` 预览仅特判 `BGM`/`BG_IMAGE`，`SFX`/`IMAGE` 落入 `<video>`（本 change 前既有分支）。
- 其它 change 的真实后端 smoke 记录偏旧（上次全量早于后端 12-17/12-18 提交）；本 change 只验收 `bgm_library_backend_smoke`，未代跑其余套件。
- 发布页/视频简介的署名自动渲染不在本 change 范围（proposal 非目标）。
- 后端仓库 `D:\pythonproject\ShortPlayGenerating` 只读，未修改。

**下一步**：`npm run gate -- --change frontend-asset-library-bgm-license-consumption --require-complete --require-evidence` → commit → `npx openspec archive frontend-asset-library-bgm-license-consumption --yes`（`skip_specs: true`）并打轻量 tag。
