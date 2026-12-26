# 回溯验收附录：2026-12-18-frontend-asset-library-mock-preview-followup

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `a839d17`（tag `frontend-asset-library-mock-preview-followup-archived`，feat commit `bea87a2`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d` 上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：9/9（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`asset_library_smoke`（mock，补跑 58.3s）、`bgm_library_backend_smoke`（真实后端 34/34）、`smoke:all` 24 套件、`smoke:backend` 23 套件、`gate:full`、`contract:check`、`gate`（含索引一致）、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：review 原文复核、归档时专项 41/41 的逐条断言输出、归档时 `tests/index_smoke.mjs` 单独运行（已随 `gate:full` 索引回归覆盖）。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | `ASSET_TYPES` 补后端合法枚举 `SFX`（16 项与后端 `AssetType` 逐项一致） | `src/mock/assetLibrary.ts`（16 项）；mock `api-sfx-length-null-validation` SFX 创建成功 | `asset_library_smoke` 补跑 PASS（58.3s，`retro-smoke-all-rest.log`） | 复跑✓ |
| 1.2 | `license`≤100 / `source`≤500（trim 后）字段校验；显式 `null` 拒绝（`allow_null=False` 同构） | `src/mock/assetLibrary.ts` `fieldErrors` / `NON_NULL_FIELDS`；mock 与真实后端断言 | `asset_library_smoke` PASS；`bgm_library_backend_smoke` 本次 PASS 34/34（含 `api-sfx-length-null-400`） | 复跑✓ |
| 1.3 | 回归：SFX 创建成功、超长 license/source 400（POST/PATCH）、null 字段 400 | mock `api-sfx-length-null-validation`（`sfx=true len=400/400/400 null=400`）；真实后端 `api-sfx-length-null-400`（`sfx=201 len=400/400/400 null=400`） | `asset_library_smoke` PASS；`bgm_library_backend_smoke` 34/34 PASS | 复跑✓ |
| 2.1 | `isAudioAssetType` / `isImageAssetType` 共享判定，`LibraryCover` 与 `LibraryDrawer` 共用（review nit 后 `LibraryCover` 封面 `img` 也用 `isImageAssetType`） | `src/utils/library.ts`；`LibraryCard.tsx` / `LibraryDrawer.tsx` 改动 | `asset_library_smoke` PASS；`gate:full` PASS（tsc/build）；视觉 62/62 | 复跑✓ |
| 2.2 | 抽屉预览：`SFX`/`AUDIO` 走试听波形；`IMAGE` 走图片预览；非 `<video>`；`BG_IMAGE`/`TRANSITION` 既有分支行为不变 | `LibraryDrawer.tsx` 预览分派 | `asset_library_smoke` PASS（含抽屉预览 DOM 断言） | 复跑✓ |
| 2.3 | 回归：mock smoke 断言 SFX/AUDIO/IMAGE 抽屉预览 DOM（含 `BG_IMAGE`/`TRANSITION` 回归、`grid-cover-image-type-uses-file-url`） | mock `drawer-preview-sfx-audio-image`、`grid-cover-image-type-uses-file-url`；`tests/asset_library_smoke.mjs` | `asset_library_smoke` PASS | 复跑✓ |
| 3.1 | 真实后端 smoke 扩展断言 `api-sfx-length-null-400` 通过 | `bgm_library_backend_smoke` 34/34（隔离 Django :8011 临时 sqlite；jsonl 记录） | 2026-12-25 `smoke:backend` 全量中 `bgm_library_backend_smoke` PASS 34/34（`retro-smoke-backend-all.log`） | 复跑✓ |
| 3.2 | mock smoke、`gate` / `gate:full`、`index` + `tests/index_smoke.mjs`、视觉截图与 `visual:full`/`visual:diff` 通过 | mock 专项 41/41；核心 8/8（174.6s）；`gate:full` PASS；`contract:check` PASS；索引 | `smoke:all` 24 套件全通过（含补跑）；`gate:full` PASS（含索引回归）；`gate` PASS（索引一致）；`contract:check` PASS；视觉 `--full` 62/62 + diff PASS | 复跑✓ |
| 3.3 | 独立 review 通过（3 条 nit 已修）；更新 `openspec/PROGRESS.md` 与证据；提交并归档（`skip_specs: true`） | review 文件（本地）「通过」；PROGRESS 更新；`skip_specs: true` | 只读核对 tag 对应 `a839d17`、feat commit `bea87a2`、归档目录存在、`skip_specs: true`；review 文件为本地忽略证据未复核 | 历史（只读核对✓） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke:all` | `asset_library_smoke` 补跑 PASS（58.3s）；24 套件全通过 | `test-results/retro-smoke-all*.log` |
| `npm run smoke:backend`（全量 23 套件） | `bgm_library_backend_smoke` 34/34 PASS（`approval_backend_smoke` 首跑失败、修 seeder 后单跑 79/79，见 §4） | `test-results/retro-smoke-backend-all.log`、`test-results/observability/smoke-backend.jsonl` |
| `npm run gate` | PASS（索引一致、import 分层 0 违规） | `test-results/retro-gate-2026-12-26.log` |
| `npm run gate:full` | PASS（含 `tests/index_smoke.mjs` 索引回归） | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + `visual:diff` PASS | `test-results/retro-ia-visual-full.log`、`retro-ia-visual-diff.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **本 change 未重跑 `smoke:all` 全量（归档时）**：归档 evidence 说明改动仅触及 asset-library 模块的 mock/卡片/抽屉，当时只跑核心 8/8 + 专项 41/41；本次 2026-12-25 全量 `smoke:all` 已覆盖 `asset_library_smoke`（补跑 PASS）。
2. **无种子数据依赖**：抽屉 `IMAGE`/`SFX` 预览无种子数据，仅在 mock smoke 注入条目断言；未改种子与视觉基线。
3. **既有差异（未纳入本 change）**：reviewer 确认 `owner` 在 DRF 侧可写（`allow_null`），mock 忽略该字段（无前端调用路径）。
4. **本次会话曾改 `tests/index_smoke.mjs`**：因本次审计将 `creator_flow_smoke.mjs` 加入 `ALL_MOCK_TESTS`（23→24），`tests/index_smoke.mjs:85` 的套件计数断言同步改为 24（详见 phase1 附录 §4）；`gate:full` 索引回归 PASS。