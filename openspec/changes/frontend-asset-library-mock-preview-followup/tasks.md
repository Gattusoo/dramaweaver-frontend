# Tasks — 素材库 mock 校验与抽屉预览补齐（frontend-asset-library-mock-preview-followup）

> 来源：`frontend-asset-library-bgm-license-consumption` 第二轮 review 的两条非阻断 follow-up。约束：后端仓库只读；不改授权/可见性语义。证据见同目录 `evidence.md` 与 `test-results/review-frontend-asset-library-mock-preview-followup.md`（gitignore）。

## 1. mock 契约补齐

- [x] 1.1 `ASSET_TYPES` 补后端合法枚举 `SFX`
  - 证据：`src/mock/assetLibrary.ts`（16 项，与后端 `AssetType` 逐项一致）；mock `api-sfx-length-null-validation` SFX 创建成功
- [x] 1.2 `license`≤100 / `source`≤500（trim 后）字段校验；显式 `null` 拒绝（`allow_null=False` 同构）
  - 证据：`src/mock/assetLibrary.ts` `fieldErrors` / `NON_NULL_FIELDS`；mock `api-sfx-length-null-validation`；真实后端 `api-sfx-length-null-400`
- [x] 1.3 回归：SFX 创建成功、超长 license/source 400（POST/PATCH）、null 字段 400
  - 证据：mock `api-sfx-length-null-validation`（`sfx=true len=400/400/400 null=400`）；真实后端 `api-sfx-length-null-400`（`sfx=201 len=400/400 null=400 keys=attribution,license,source,thumbnail_url`）

## 2. 抽屉预览分派

- [x] 2.1 `isAudioAssetType` / `isImageAssetType` 共享判定，`LibraryCover` 与 `LibraryDrawer` 共用
  - 证据：`src/utils/library.ts`；`LibraryCard.tsx` `LibraryCover`（封面 `img` 用 `isImageAssetType`，review nit 顺手修复）；`LibraryDrawer.tsx`
- [x] 2.2 抽屉预览：`SFX`/`AUDIO` 走试听波形；`IMAGE` 走图片预览；非 `<video>`
  - 证据：`LibraryDrawer.tsx` 预览分派；`BG_IMAGE`/`TRANSITION` 既有分支行为不变
- [x] 2.3 回归：mock smoke 断言 SFX/AUDIO/IMAGE 抽屉预览 DOM
  - 证据：mock `drawer-preview-sfx-audio-image`（含 BG_IMAGE/TRANSITION 回归）、`grid-cover-image-type-uses-file-url`；`tests/asset_library_smoke.mjs` **41/41 checks PASS**

## 3. 验收与证据

- [x] 3.1 真实后端 smoke 扩展断言 `api-sfx-length-null-400` 通过
  - 证据：`npm run smoke:backend -- --test bgm_library_backend_smoke` → **34/34 checks PASS**（隔离 Django :8011 临时 sqlite；记录 `test-results/observability/smoke-backend.jsonl`）
- [x] 3.2 mock smoke、`npm run gate` / `gate:full`、`npm run index` + `tests/index_smoke.mjs`、视觉截图与 `visual:full`/`visual:diff` 通过
  - 证据：mock 专项 41/41；`npm run smoke` 核心 8/8（174.6s）；`npm run gate:full` PASS；`npm run contract:check` PASS；`npm run index`（207/39/177/0）+ index_smoke 9/9；视觉默认/抽屉各 2/2（manifest 0 consoleErrors）、`visual:full` 52/52、`visual:diff` PASS（仅既有 `desktop|/studio/1` MAD 0.06，未改基线）
- [x] 3.3 独立 review 通过；更新 `openspec/PROGRESS.md` 与证据；提交并归档（`skip_specs: true`）
  - 证据：`test-results/review-frontend-asset-library-mock-preview-followup.md` 独立 `code-reviewer` **通过**（3 条 nit 已修复）；`evidence.md` 落盘；`openspec/PROGRESS.md` 更新为 2026-12-18 快照
