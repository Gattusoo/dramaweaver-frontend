# Proposal: 素材库 mock 校验与抽屉预览类型分派补齐（frontend-asset-library-mock-preview-followup）

> 来源：已归档 change `2026-12-18-frontend-asset-library-bgm-license-consumption` 第二轮独立 review 的两条非阻断 follow-up（证据见 `openspec/changes/archive/2026-12-18-frontend-asset-library-bgm-license-consumption/evidence.md` 风险段）。纯前端修补，不改后端。

## Why

1. **mock 契约漂移**：`src/mock/assetLibrary.ts` 的 `ASSET_TYPES` 漏掉后端合法枚举 `SFX`（`apps/creation/models/asset.py` `AssetType.SFX`），mock 模式下创建/编辑 SFX 条目会误报 400；且未校验 `license`≤100 / `source`≤500（`AssetLibrary` 模型 `max_length`）与显式 `null`（`AssetLibrarySerializer` 各字段 `allow_null=False`），越界/`null` 请求 mock 放行而真实后端 400。
2. **抽屉预览分派遗漏**：`LibraryDrawer.tsx` 预览只特判 `BGM` / `BG_IMAGE`，后端可入库的 `SFX` / `AUDIO` 会落入 `<video>` 而非试听波形，`IMAGE` 会落入 `<video>` 而非图片预览；卡片侧 `LibraryCover` 已按音频类型显示波形。

## What Changes

- `src/utils/library.ts` 新增 `isAudioAssetType`（`BGM`/`SFX`/`AUDIO`）与 `isImageAssetType`（`BG_IMAGE`/`IMAGE`），`LibraryCard`/`LibraryDrawer` 共用。
- `LibraryDrawer.tsx` 预览按图片 / 音频 / 其他视频分派：`BG_IMAGE`、`IMAGE` 走 `ImageViewer`；`BGM`、`SFX`、`AUDIO` 走 `LibraryCover` + `AudioWaveform`；其余带地址类型仍走 `<video>`。
- `src/mock/assetLibrary.ts` 补 `SFX` 枚举；补 `license`≤100 / `source`≤500（trim 后）与非空字段 `null` 拒绝；`tests/asset_library_smoke.mjs` 与 `tests/bgm_library_backend_smoke.mjs` 补类级回归（SFX 可创建、超长/`null` 400、抽屉 SFX/AUDIO/IMAGE 预览非 `<video>`）。

## Non-goals

- 不改后端；不改 BGM 授权字段语义、可见性/权限逻辑；不改发布侧署名渲染。
- 不新增素材库类型筛选入口（`LIBRARY_TYPES` 保持现有五种）；不改视觉基线。

## Impact

- 前端：`src/utils/library.ts`、`src/pages/admin/assets/LibraryCard.tsx`、`src/pages/admin/assets/LibraryDrawer.tsx`、`src/mock/assetLibrary.ts`
- 测试：`tests/asset_library_smoke.mjs`、`tests/bgm_library_backend_smoke.mjs`
- 契约/文档：`openspec/changes/frontend-asset-library-mock-preview-followup/*`、`openspec/PROGRESS.md`、`docs/engineering/codebase-index.json`、会话交接
