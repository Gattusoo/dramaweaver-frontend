# Tasks — 素材库 BGM 授权字段前端消费（frontend-asset-library-bgm-license-consumption）

> 后端变更：`ShortPlayGenerating/openspec/changes/2026-12-18-backend-bgm-library-authorization`。前端消费已实施并通过 mock / 隔离真实后端 / 视觉验证；证据见同目录 `evidence.md` 与 `test-results/review-frontend-asset-library-bgm-license-consumption.md`。
> 约束：不写伪造授权信息；不绕过公开 BGM 必填校验；不修改后端仓库。

## 1. 类型与 API

- [x] 1.1 `LibraryAsset` 增加 `license: string`、`source: string`、`attribution: string`；创建/更新 payload 类型同步包含三字段
  - 证据：`src/types/models.ts`、`src/api/resources.ts`；`npm run contract:check` PASS（`LibraryAsset 12 backend / 12 frontend`）
- [x] 1.2 `assetLibraryApi` 创建/更新 payload 带三字段；确认响应字段透传，不丢未知字段
  - 证据：mock `create-public-bgm-success-trimmed`（响应含 trim 后三字段）；真实后端 `api-post-public-bgm-trimmed-201`

## 2. 素材库表单

- [x] 2.1 新增/编辑表单增加 `license`、`source`、`attribution` 输入控件与初始值（编辑回填；新建默认空）
  - 证据：`AssetLibraryPage.tsx`；mock `edit-backfill-license-fields`；真实后端 `ui-edit-backfill-and-update`；表单截图 `test-results/visual-frontend-asset-library-bgm-license-consumption-form/`
- [x] 2.2 前端校验与后端一致：`asset_type === 'BGM' && is_public === true` 时三字段 trim 后均必填；缺字段阻止提交并定位到字段；`is_public` 缺省按 true 语义处理（新建默认公开的 BGM 也校验）
  - 证据：`src/utils/library.ts`；mock `create-public-bgm-missing-blocked`、`create-whitespace-blocked-and-focused`、`ui-name-whitespace-blocked`、`api-public-bgm-missing-400-default-public`；真实后端 `ui-form-public-bgm-validation`、`ui-whitespace-blocked-and-focused`
- [x] 2.3 私有 BGM 与非 BGM 不强制三字段；私有 BGM 补全三字段后可切换 `is_public=true` 提交成功
  - 证据：mock `create-private-bgm-without-license`、`create-public-non-bgm-without-license`、`private-to-public-requires-license`、`private-to-public-with-license-succeeds`；真实后端 `api-private-and-non-bgm-201`、`api-private-to-public-requires-license`、`ui-owner-demotes-unauthorized-public`
- [x] 2.4 保存失败（400）把 `data.errors` 字段级文案展示在对应字段或表单顶部，不清空输入；不把失败显示为成功
  - 证据：`src/api/client.ts:getFieldErrors`；mock `getFieldErrors-maps-backend-errors`、`edit-clear-license-blocked`；真实后端 `ui-backend-400-maps-fields-keeps-input`（`page.route` 触发真实 400，输入保留）

## 3. 展示与可见性

- [x] 3.1 列表/详情抽屉展示 `license/source/attribution`；空值显示「未填写」等占位，不伪造协议/署名
  - 证据：mock `seed-grid-bgm-shows-license`、`seed-drawer-shows-license-fields`、`seed-drawer-non-bgm-placeholders`、`list-view-license-column`、`list-long-license-ellipsis`；真实后端 `ui-owner-seed-display-and-visibility`、`ui-drawer-authorized-fields`、`ui-drawer-unauthorized-warning`、`ui-list-license-column`；截图 `...-drawer/`、`...-list/`
- [x] 3.2 非 owner 公开已授权 BGM 只读（403 提示）；他人私有/未授权公开 BGM 不出现（404/列表不含）按统一错误处理，不依赖平台管理员豁免
  - 证据：mock `admin-non-owner-404-and-403`、`admin-ui-non-owner-readonly`、`grid-card-readonly-hint`、`owner-ui-readonly-on-others-item`；真实后端 `api-other-visibility-and-permissions`、`api-admin-visibility-and-permissions`、`ui-other-readonly-on-others-item`、`ui-list-readonly-vs-editable`、`ui-admin-no-exemption`

## 4. Mock 与自动验证

- [x] 4.1 mock 素材库补三字段与公开 BGM 校验（缺字段 400 字段错误；私有 BGM 与非 BGM 放行；省略 is_public 默认公开校验）
  - 证据：`src/mock/assetLibrary.ts`；mock `api-public-bgm-missing-400-default-public`、`api-private-and-non-bgm-allowed`、`api-patch-clear-license-400`、`api-field-format-validation`
- [x] 4.2 mock 可见性：私有与未授权公开 BGM 对非 owner 隐藏（含平台管理员）；owner 可见自己条目
  - 证据：mock `admin-list-excludes-other-private-and-unauthorized`、`admin-ui-hides-unauthorized-and-private`、`owner-list-includes-own-private-and-unauthorized`、`owner-ui-shows-own-private-and-unauthorized`、`demoted-item-hidden-from-admin`
- [x] 4.3 回归：公开 BGM 缺授权保存 400 并展示字段错误；补全后保存成功；私有 BGM 无授权保存成功；非 BGM 公开无授权保存成功；私有补全后改公开成功
  - 证据：`node scripts/smoke_mock.mjs --test asset_library_smoke.mjs` → **38/38 checks PASS**

## 5. 真实后端验收

- [x] 5.1 真实后端：管理员页创建公开 BGM 缺字段得到 400 字段错误；填全三字段创建/编辑成功并在列表/详情回显
  - 证据：`npm run smoke:backend -- --test bgm_library_backend_smoke` → **33/33 checks PASS**（隔离 Django :8011 + 临时 sqlite + 真实 HTTP）；`api-post-public-bgm-missing-400`、`api-post-whitespace-400`、`api-field-format-400`、`ui-backend-400-maps-fields-keeps-input`、`ui-create-success-persists-backend`、`ui-created-card-shows-license`、`ui-edit-backfill-and-update`
- [x] 5.2 真实后端：私有 BGM 无授权创建成功且仅本人可见；普通用户与平台管理员列表不含他人私有条目
  - 证据：真实后端 `api-private-and-non-bgm-201`、`api-other-visibility-and-permissions`、`api-admin-visibility-and-permissions`、`ui-other-visibility`、`ui-other-owns-private-editable`、`ui-admin-no-exemption`、`api-demoted-hidden-from-others`
- [x] 5.3 更新 `openspec/PROGRESS.md` 并记录验收证据；`skip_specs` 在实现稳定后按需提升主 spec
  - 证据：`openspec/PROGRESS.md` 更新为 2026-12-18 快照；`openspec/changes/frontend-asset-library-bgm-license-consumption/evidence.md` 落盘；`.openspec.yaml` `skip_specs: true`（纯消费，无主 spec delta）；独立 review 见 `test-results/review-frontend-asset-library-bgm-license-consumption.md`
