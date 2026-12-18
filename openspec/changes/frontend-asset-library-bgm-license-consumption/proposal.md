# Proposal: 素材库 BGM 授权字段前端消费（frontend-asset-library-bgm-license-consumption）

> 对应后端变更：`ShortPlayGenerating/openspec/changes/2026-12-18-backend-bgm-library-authorization`（BGM 素材库授权元数据与匹配）。本变更只登记前端消费契约，不改后端代码。

## Why

后端 `AssetLibrary` 新增 `license`（授权协议）、`source`（来源）、`attribution`（署名文案）三个字段，并对 `asset_type=BGM` 且 `is_public=true` 的公开 BGM 强制三者非空：

- 写入 API（POST/PATCH `/api/asset-library/`）缺失任一字段返回 400 字段级错误且不落库；创建时请求体省略 `is_public` 按模型默认 `true` 判定，不能靠省略绕过。
- 私有 BGM（`is_public=false`）与非 BGM 素材不要求授权字段。
- 列表/详情只向非 owner 暴露已授权公开 BGM；私有条目仅 owner 可见（平台管理员无豁免）。

当前前端 `src/api/resources.ts` 的 `assetLibraryApi` 与 `src/pages/admin/assets/AssetLibraryPage.tsx` 新建默认 `asset_type=BGM, is_public=true`，提交 payload 只有 `{name, asset_type, file_url, thumbnail_url, metadata, is_public}`，没有授权字段；后端变更上线后，管理员在现有页面保存公开 BGM 会收到 400。`src/types/models.ts` 的 `LibraryAsset` 也缺三字段，无法展示或编辑授权信息。

## What Changes

- **类型与 API**：`LibraryAsset`、创建/更新 payload 增加 `license: string`、`source: string`、`attribution: string`；保持 `/asset-library/` 路径与统一信封。
- **素材库表单**：新增/编辑表单增加授权协议、来源、署名文案输入；选择 BGM 且 `is_public=true` 时三字段必填并在提交前校验；切换私有 BGM 或非 BGM 时不强制；私有 BGM 补全授权后可直接改为公开。
- **列表/详情展示**：素材库列表/抽屉展示三字段（空值显示占位，不伪造）；BGM 行可看出是否具备公开授权。
- **错误处理**：后端 400 字段错误按 `data.errors` 逐字段展示（缺失字段文案），不清空用户输入；403/404（非 owner 公开条目写拒绝、私有/未授权公开条目不可见）按统一错误提示展示。
- **mock 与验证**：mock 补三字段与公开 BGM 校验、未授权公开 BGM 隐藏/仅 owner 可见语义；补表单校验、错误展示、私有改公开与真实后端验收任务。

## Non-goals

- 不改后端 `AssetLibrary` 字段、校验、权限、BGM 选择与合成逻辑。
- 不实现发布页/视频简介的署名自动渲染（后续发布侧消费后端 `Asset.metadata.attribution`）。
- 不实现 BGM 上传文件托管、音频播放器改造或批量导入 manifest。
- 不改非 BGM 素材的既有表单与行为（仅共享三字段可选输入）。

## Impact

- **前端（已实施）**：`src/types/models.ts`（`LibraryAsset`）、`src/api/resources.ts`（`LibraryAssetPayload`）、`src/api/client.ts`（`getFieldErrors`）、`src/utils/library.ts`、`src/pages/admin/assets/AssetLibraryPage.tsx`、`LibraryCard.tsx`、`LibraryList.tsx`、`LibraryDrawer.tsx`、`assets.css`、`src/mock/seed.ts`、`src/mock/assetLibrary.ts`、`src/mock/routes.ts`，以及 mock / 真实后端 smoke 与视觉截图。
- **后端参考**：`ShortPlayGenerating/openspec/changes/2026-12-18-backend-bgm-library-authorization/`；契约与错误形态以 `ShortPlayGenerating/docs/API.md` 素材库章节为准。
- **兼容性**：后端上线而本变更未完成前，现有页面公开 BGM 保存会 400（fail-closed）；私有 BGM 与非 BGM 创建不受影响。
