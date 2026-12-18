# 会话交接：frontend-asset-library-mock-preview-followup

**日期**：2026-12-18
**Change**：`openspec/changes/frontend-asset-library-mock-preview-followup/`
**目标**：处理已归档 change `frontend-asset-library-bgm-license-consumption` 第二轮 review 的两条非阻断 follow-up。

## 已完成

- **mock 契约补齐**：`src/mock/assetLibrary.ts` `ASSET_TYPES` 补后端合法枚举 `SFX`；`fieldErrors` 新增 `NON_NULL_FIELDS`（9 个可写字段显式 `null` → `该字段不能为 null。`，DRF `allow_null=False` 同构）与 `license`≤100 / `source`≤500（trim 后长度；`attribution` TextField 无上限）；长度/null 校验与既有 `name`/`asset_type`/`file_url`/`thumbnail_url` 校验同函数，错误先于 `licenseErrors` 抛出（字段级先于对象级 `validate()`）。
- **抽屉预览类型分派**：`src/utils/library.ts` 新增 `isAudioAssetType`（`BGM`/`SFX`/`AUDIO`）与 `isImageAssetType`（`BG_IMAGE`/`IMAGE`）；`LibraryCard.tsx` `LibraryCover` 改用 `isAudioAssetType`；`LibraryDrawer.tsx` 预览改为 图片（有 `file_url||thumbnail_url`）→ `ImageViewer`、音频 → `LibraryCover` + `AudioWaveform`、其余有 `file_url` → `<video>`、否则 `LibraryCover`。
- **测试**：`tests/asset_library_smoke.mjs` 新增 `api-sfx-length-null-validation`（SFX 创建成功；POST license 101 / source 501 / PATCH license 101 → 400 精确键；null 四字段 → 400）、`drawer-preview-sfx-audio-image`（SFX/AUDIO 抽屉 `.sp-lib-drawer__audio` + `<audio>` 且无 `<video>`；IMAGE 抽屉 `img[alt]` 且无 `<video>`）；`tests/bgm_library_backend_smoke.mjs` 新增 `api-sfx-length-null-400` 验证真实后端同构行为。
- **review**：独立 `code-reviewer` **通过**（无阻断/重要 findings；3 条 nit 已顺手修复：交接/PROGRESS 数字、补齐既有 `BG_IMAGE`/`TRANSITION` 预览与封面回归、`LibraryCover` 封面复用 `isImageAssetType`）；记录 `test-results/review-frontend-asset-library-mock-preview-followup.md`（gitignore，不入库）。

## 关键决策

- 类型判定收敛到 `src/utils/library.ts`，卡片封面与抽屉预览共用，避免两处分支漂移（评审建议）。
- mock 只做字段级同构：不模拟 DRF 对非字符串类型（如 number 传 CharField）的报错文案，只补本次 review 指出的 `null`、长度与 `SFX` 枚举。
- 不改种子数据与视觉基线：`SFX`/`IMAGE` 预览通过 mock smoke 注入条目断言；未改 `LIBRARY_TYPES` 界面筛选。

## 验证记录

| 类型 | 命令/文件 | 结果 | 备注 |
|---|---|---|---|
| mock 专项 | `node scripts/smoke_mock.mjs --test asset_library_smoke.mjs` | 41/41 checks PASS | 新增 3 条回归（含 BG_IMAGE/TRANSITION 既有分支与 IMAGE 封面） |
| mock 核心 | `npm run smoke` | 8/8 套件 PASS（174.6s） | 共享工具/组件回归 |
| 真实后端 | `npm run smoke:backend -- --test bgm_library_backend_smoke` | 34/34 PASS（隔离 Django :8011 临时 sqlite） | 新增 `api-sfx-length-null-400` |
| 契约静态 | `npm run contract:check` | PASS（7 项，LibraryAsset 12/12） | |
| 视觉 | 默认 `/asset-library` + 抽屉专项 | 各 2/2 PASS（manifest 0 consoleErrors） | `test-results/visual-frontend-asset-library-mock-preview-followup{,-drawer}/` |
| 视觉全量 | `npm run visual:full` + `npm run visual:diff` | 52/52 PASS；diff PASS | 仅既有 `desktop\|/studio/1` MAD 0.06，未改基线 |
| 静态门 | `npm run gate:full` + `npm run index` | PASS；索引 207/39/177/0 | 仅既有 WARN |

## 下一步

1. 已归档（2026-12-18）：实现 commit `bea87a2`，归档目录 `openspec/changes/archive/2026-12-18-frontend-asset-library-mock-preview-followup/`（`skip_specs: true`），`openspec/PROGRESS.md` 已更新为归档后快照（specs 27 / archived 28 / active 15 tasks 115/238 open 123 / 真实联调 13），tag `frontend-asset-library-mock-preview-followup-archived`。

## 阻塞

- 无。

## 不要做

- 不要在 mock 里加入 serializer 不存在的字段；不要把 `attribution` 设长度上限（TextField）。
- 不要把预览判定重新内联回 `LibraryDrawer.tsx`，统一用 `src/utils/library.ts` 的 `isAudioAssetType` / `isImageAssetType`。
