# Design — 素材库 mock 校验与抽屉预览补齐（frontend-asset-library-mock-preview-followup）

## 契约依据（2026-12-18 只读核对后端 `D:\pythonproject\ShortPlayGenerating`）

- `apps/creation/models/asset.py`：`AssetType` 共 16 项（含 `SFX`）；`AssetLibrary.name`(max 200)、`license`(max 100, blank)、`source`(max 500, blank)、`attribution`(TextField, blank)、`thumbnail_url`(URLField, blank)、`metadata`(JSONField default dict)、`is_public`(Boolean default True)。
- `apps/creation/serializers/asset.py`：`AssetLibrarySerializer`（ModelSerializer，全部字段 `allow_null=False`），`validate_license/source/attribution` strip。
- DRF 字段校验顺序：字段级（null/blank/max_length/URL/choice）先于 `validate()`；`trim_whitespace` 默认开启，max_length 按 trim 后长度判定。

## 实现决策

- **类型分派共享**：`src/utils/library.ts` 增加 `isAudioAssetType` / `isImageAssetType`；`LibraryCover` 与 `LibraryDrawer` 引用同一判定，避免卡片与抽屉口径漂移。
- **抽屉预览**：
  - `isImageAssetType && (file_url || thumbnail_url)` → `ImageViewer`（沿用 16/9）；
  - `isAudioAssetType` → `LibraryCover` + `AudioWaveform`（无 `file_url` 时仍展示封面与波形占位）；
  - 其余有 `file_url` → `<video>`；无地址 → `LibraryCover`。
- **mock 校验**：`fieldErrors(body, partial)` 统一处理：
  - 非空字段白名单 `NON_NULL_FIELDS` 显式 `null` → `{field:['该字段不能为 null。']}`（`allow_null=False` 同构）；
  - 必填：POST/PUT 全量、PATCH 仅已提供字段（`name`/`asset_type`/`file_url`）；
  - `name` trim 后 ≤200；`license` trim 后 ≤100；`source` trim 后 ≤500；`attribution` 无上限；
  - `asset_type` 枚举补 `SFX`；`file_url`/`thumbnail_url` URL 格式保持；
  - 错误对象先于 `licenseErrors` 抛出，与 DRF 字段级先于对象级 `validate()` 一致。
- **不改前端筛选枚举**：`LIBRARY_TYPES` 仅界面分类；`typeLabelOf` 对未知类型回落原值，`TYPE_META` 已含 `SFX`/`IMAGE`。

## 测试计划

1. mock smoke：SFX 创建成功；license 101 / source 501（POST 与 PATCH）400 且错误键精确；`null` 字段集合 400；抽屉打开 SFX / AUDIO 断言 `.sp-lib-drawer__audio` + `<audio>` 且无 `<video>`，打开 IMAGE 断言 `img[alt]` 且无 `<video>`。
2. 真实后端 smoke：扩展 `api-sfx-length-null-400` 验证后端接受 SFX、拒绝超长/`null`，确认 mock 假设与真实行为一致。
3. 视觉：`/asset-library` 默认与详情抽屉重新截图（桌面 + 移动），全量 `visual:full` + `visual:diff` 确认无回归。
