# Gate 报告：frontend-asset-library-mock-preview-followup

**范围**：处理已归档 change `frontend-asset-library-bgm-license-consumption` 第二轮 review 的两条非阻断 follow-up：① mock `assetLibrary.ts` 补后端合法枚举 `SFX`、`license`≤100 / `source`≤500、显式 `null` 拒绝；② `LibraryDrawer.tsx` 预览按图片（`BG_IMAGE`/`IMAGE`）/音频（`BGM`/`SFX`/`AUDIO`）/其他视频分派，与 `LibraryCover` 共用判定。
**验证状态**：mock 通过 / 真实后端通过 / 视觉通过（未验证：真实模型供应商；本 change 无模型调用，隔离后端不触发付费生成）
**review**：独立只读 `code-reviewer` **通过**（无阻断/重要 findings；3 条 nit 已顺手修复：交接/PROGRESS 数字、补齐既有 `BG_IMAGE`/`TRANSITION` 预览与封面回归、`LibraryCover` 封面复用 `isImageAssetType`）；记录见 `test-results/review-frontend-asset-library-mock-preview-followup.md`（gitignore，不入库）

**变更文件**：
- 源码：`src/utils/library.ts`（`isAudioAssetType` / `isImageAssetType`）、`src/pages/admin/assets/LibraryCard.tsx`（`LibraryCover` 复用 `isAudioAssetType` / `isImageAssetType`，`IMAGE` 仅有 `file_url` 时封面用真实图片）、`src/pages/admin/assets/LibraryDrawer.tsx`（预览类型分派）、`src/mock/assetLibrary.ts`（`SFX` 枚举、长度与 null 校验、`NON_NULL_FIELDS`）
- 测试：`tests/asset_library_smoke.mjs`（新增 `api-sfx-length-null-validation`、`grid-cover-image-type-uses-file-url`、`drawer-preview-sfx-audio-image` 覆盖 SFX/AUDIO/IMAGE/BG_IMAGE/TRANSITION）、`tests/bgm_library_backend_smoke.mjs`（新增 `api-sfx-length-null-400`）
- 文档/索引：`openspec/changes/frontend-asset-library-mock-preview-followup/*`、`openspec/PROGRESS.md`、`docs/engineering/codebase-index.json`、`docs/engineering/session-notes/2026-12-18-frontend-asset-library-mock-preview-followup.md`

**契约**（2026-12-18 只读核对后端 `apps/creation/models/asset.py` / `serializers/asset.py`）：
- `AssetType` 共 16 项，含 `SFX`；`AssetLibrary.name` max 200、`license` max 100（blank）、`source` max 500（blank）、`attribution` TextField（blank）、`thumbnail_url` URLField（blank）、`metadata` JSONField default dict、`is_public` Boolean default True。
- `AssetLibrarySerializer` 为 ModelSerializer，所有字段 `allow_null=False`；字段级校验（null/blank/max_length/URL/choice）先于对象级 `validate()`；`trim_whitespace` 默认开启，max_length 按 trim 后长度。
- mock 同构：`NON_NULL_FIELDS` 显式 `null` → `{field:['该字段不能为 null。']}`；`license` trim 后 >100 / `source` trim 后 >500 → 400；`ASSET_TYPES` 含 `SFX`；错误先于 `licenseErrors` 抛出。
- 抽屉预览：`isImageAssetType`（`BG_IMAGE`/`IMAGE`）+ 有地址 → `ImageViewer`；`isAudioAssetType`（`BGM`/`SFX`/`AUDIO`）→ `LibraryCover` + `AudioWaveform`；其余有 `file_url` → `<video>`；无地址 → `LibraryCover`。网格/列表封面 `LibraryCover` 同为 `isImageAssetType`（`thumbnail_url || 图片类 file_url`）与 `isAudioAssetType`。未改授权/可见性/权限逻辑。

**测试**：
- `npm run gate:full`：PASS（`tsc -b --force` / lint / build / `tests/index_smoke.mjs` / `openspec validate --all` 通过；仅既有 overview WARNING 与 2 条既有原始色值 WARN 149 hex / 98 rgba）
- `npm run contract:check`：PASS（7 项全过，`LibraryAsset` 12/12）
- mock smoke 专项：`node scripts/smoke_mock.mjs --test asset_library_smoke.mjs` → `tests/asset_library_smoke.mjs` **41/41 checks PASS**（新增：`api-sfx-length-null-validation` — SFX 创建成功，POST license 101 / source 501 / PATCH license 101 → 400 精确键，null 四字段 → 400；`grid-cover-image-type-uses-file-url` — IMAGE 卡片封面使用 `file_url`；`drawer-preview-sfx-audio-image` — SFX 与 AUDIO 抽屉 `.sp-lib-drawer__audio` + `<audio>` 且无 `<video>`，IMAGE 与 BG_IMAGE 抽屉 `img[alt]` 且无 `<video>`，TRANSITION 抽屉 `<video>` 且无试听块）
- mock 核心：`npm run smoke` **8/8 套件 PASS**（174.6s）
- 真实后端：`npm run smoke:backend -- --test bgm_library_backend_smoke` **34/34 checks PASS**（0.5min，隔离 Django :8011 + 临时 sqlite；新增 `api-sfx-length-null-400 — sfx=201 len=400/400 null=400 keys=attribution,license,source,thumbnail_url`，确认 mock 假设与真实后端一致）
- 视觉：
  - `/asset-library` 默认：`test-results/visual-frontend-asset-library-mock-preview-followup/{desktop,mobile}__asset-library.png` + `manifest.json`（2/2 PASS，0 pageErrors / 0 consoleErrors）
  - `/asset-library` BGM 筛选 + 详情抽屉：`test-results/visual-frontend-asset-library-mock-preview-followup-drawer/{desktop,mobile}__asset-library.png` + `manifest.json`（2/2 PASS，0 pageErrors / 0 consoleErrors）
  - 全量回归：`npm run visual:full` **52/52 PASS**（`test-results/visual-full/manifest.json`，0 failed / 0 blank / 0 pageErrors / 6 consoleErrors 既有，`/asset-library` 0 错误）；`npm run visual:diff` PASS（仅 `desktop|/studio/1` MAD 0.06 ≤ 1，未改基线）
- 索引：`npm run index` + `node tests/index_smoke.mjs` **9/9 PASS**（源码 207 / 路由 39 / 端点 177 / 未解析 0）

**同类扫描**：
- 类型枚举：`ASSET_TYPES` 与后端 `AssetType`（16 项）逐项一致；前端 `TYPE_META` 已含 `SFX`/`IMAGE`，`typeLabelOf` 未知类型回落原值。
- 长度/null：`name`/`license`/`source` 长度按 trim 后判定；`NON_NULL_FIELDS` 覆盖 serializer 全部 9 个可写字段；POST/PUT 全量、PATCH 仅已提供字段。
- 预览分派：`LibraryCover` 与 `LibraryDrawer` 共用 `isAudioAssetType`/`isImageAssetType`；`BG_IMAGE`、`TRANSITION` 既有分支由 mock smoke DOM 断言覆盖，防分派改写回归；`SFX`/`AUDIO`/`IMAGE` 新分支同样覆盖。
- 硬编码颜色：无新增样式/色值；gate hex/rgba 统计未回升。
- 知识时效：无活知识断言被本 change 推翻；`docs/engineering/codebase-index.json` 已重建。

**未完成 / 风险**：
- 无阻塞项。
- 本 followup 未重跑 `smoke:all` 全量（改动仅触及 asset-library 模块的 mock/卡片/抽屉）；`npm run smoke` 核心 8/8 与专项 41/41 通过；前次全量已知唯一失败 `tests/membership_identities.mjs` 为既有披露问题。
- 抽屉 `IMAGE`/`SFX` 预览无种子数据，仅在 mock smoke 注入条目断言；未改种子与视觉基线。
- review 中 reviewer 确认的既有差异（未纳入本 change）：`owner` 在 DRF 侧可写（`allow_null`），mock 忽略该字段（无前端调用路径）。

**下一步**：独立 review → `npm run gate -- --change frontend-asset-library-mock-preview-followup --require-complete --require-evidence` → commit → `npx openspec archive frontend-asset-library-mock-preview-followup --yes` 并打轻量 tag。
