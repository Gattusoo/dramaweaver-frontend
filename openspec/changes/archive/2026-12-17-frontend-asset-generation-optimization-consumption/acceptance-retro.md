# 回溯验收附录：2026-12-17-frontend-asset-generation-optimization-consumption

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `9f775cc`（tag `frontend-asset-generation-optimization-consumption-archived`，feat commit `9f56b11`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：15/15（`[x]`）。归档时 `tasks.md` 以 `- 验证：` / `- 证据：` 行记录为主，未统一写 `验收：` 行。
- 本次实际重跑：`asset_optimization_smoke`（mock，60.9s）、`asset_optimization_backend_smoke`（真实后端 52/52）、`smoke:all` 24 套件、`smoke:backend` 23 套件、`gate:full`、`contract:check`、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：review 原文复核、归档时视觉专项 2 张（分集编辑页 + 抽屉 + 批量弹窗）重拍、质检其余三形态真实后端（依赖视觉质检任务执行，stub Celery 下不运行）。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | `src/types` 新增 `BatchGenerateResponse`（dispatched/reused/skipped 三桶 + summary）、`AssetCompareResult`（identical/version_a/b/asset_a/b/status_a/b/cost_a/b/cost_delta/created_at_a/b/field_diffs[]）、`AssetVersionsList`（versions[]）等 | 类型改动、tsc 通过 | `asset_optimization_smoke` 本次 PASS（60.9s）；`gate:full` PASS（tsc）；`contract:check` PASS（Asset 20/20 在列） | 复跑✓ |
| 1.2 | `src/api`：`assetApi.previewGenerate(shotId)`（POST `/assets/preview-generate/`）、`assetApi.compare(id, against?)`（GET `/assets/${id}/compare/`）、`playsApi.batchGenerate(playId, {scope, target_id, asset_types})`；`npx tsc -b` 通过 | API 改动、tsc 通过 | `asset_optimization_backend_smoke` 本次 PASS **52/52**（真实后端，`retro-smoke-backend-all.log`）；`gate:full` tsc PASS | 复跑✓ |
| 2.1 | 镜头编辑面板「预览画面」入口：点击 → `previewGenerate` → 201 后跳转/提示任务记录；409（同镜头进行中）提示防重复 | mock 提交与 409 双路径 | `asset_optimization_smoke` PASS（mock 全流程） | 复跑✓ |
| 2.2 | 开关降级：首次 404 后本会话内收起按钮（`ENABLE_ASSET_PREVIEW` 未启用）；不以其他方式猜测开关状态 | mock 404 收起 | `asset_optimization_smoke` PASS | 复跑✓ |
| 2.3 | 预览结果展示：预览资产行按 `metadata.preview_of_shot` 与镜头关联；展示时标注「预览草稿」区分正式图；「满意后去重做」引导按钮走既有 redo 预检链路 | mock 预览展示断言 | `asset_optimization_smoke` PASS；`asset_optimization_backend_smoke` 52/52（含 preview 开关开启路径） | 复跑✓ |
| 3.1 | 版本清单（先列后选）：「版本对比」无 against 调 compare 拿 versions 列表（含 SUPERSEDED）；渲染 version/status/cost/created_at/缩略图 | mock 历史版本展示 | `asset_optimization_smoke` PASS；`asset_optimization_backend_smoke` 52/52 | 复跑✓ |
| 3.2 | 字段级对比：选定另一版本 `?against=` 拿 field_diffs；`artifact_url/prompt/ai_model/parameters/metadata/cost` 差异行渲染；status 单独展示不进 diff；`cost_delta` 高亮 | mock diff 断言 | `asset_optimization_smoke` PASS；`asset_optimization_backend_smoke` 52/52 | 复跑✓ |
| 3.3 | 边界分流：跨位置/跨剧 400、against 缺参校验提示；viewer 身份可用（只读权限即可对比） | mock 400 分支 | `asset_optimization_smoke` PASS；`asset_optimization_backend_smoke` 52/52（权限断言） | 复跑✓ |
| 4.1 | 场景/分集操作区「批量生成素材」：scope 选择（场景/分集）+ asset_types 勾选（默认 IMAGE+AUDIO）；提交后三桶结果分列（dispatched `task_record_id` 可跳任务记录 / reused `already_ready` 文案 / skipped） | mock 三桶断言 | `asset_optimization_smoke` PASS；`asset_optimization_backend_smoke` 52/52（batch-generate 无开关直接联调） | 复跑✓ |
| 4.2 | 权限与冻结：viewer 不显示入口（edit 权限才可见）；4003 冻结提示（含原因）；400 跨剧/未知目标分流 | mock 权限与冻结分支 | `asset_optimization_smoke` PASS；`asset_optimization_backend_smoke` 52/52 | 复跑✓ |
| 5.1 | IMAGE 资产 `metadata.quality` 展示：`needs_regeneration=true` → 「建议重做」Tag + suggestions 列表 + analysis.issues；`false` → 「质检通过」；`skipped=true` → 不渲染面板 | mock 质检断言 | `asset_optimization_smoke` PASS（mock 覆盖质检四形态） | 复跑✓（mock） |
| 5.2 | 质检标记与既有重做入口联动：「建议重做」点击引导至既有 redo 流程（不自动派发） | mock 引导跳转 | `asset_optimization_smoke` PASS | 复跑✓ |
| 6.1 | `src/mock`：preview-generate（404 开关/409 去重/201）、compare（versions 清单/against diff/identical/400）、batch-generate（三桶/4003/400）、资产 `metadata.quality` 四形态种子 | mock 全流程演示 | `asset_optimization_smoke` PASS（60.9s，`retro-smoke-all.log`） | 复跑✓ |
| 6.2 | 静态门：`npx tsc -b` / `npm run lint` / `npm run build` 全通过；`openspec validate` 通过 | 静态门通过 | 2026-12-25/26 `npm run gate:full` PASS（tsc/lint/build/索引回归/openspec validate）；`npm run lint` 0/0 | 复跑✓ |
| 6.3 | 真实后端联调：compare 与 batch-generate 无开关直接联调；preview 需后端开 `ENABLE_ASSET_PREVIEW`；验证计费闸异步契约（无同步 HTTP 402：201+FAILED / skipped(billing_gate)）与 4003 业务码提示链路 | 归档 evidence：后续补齐 `asset_optimization_backend_smoke` 51/51（2026-12-16，隔离 Django + 临时 sqlite + stub Celery + 非 mock Vite） | 2026-12-25 `smoke:backend` 全量中 `asset_optimization_backend_smoke` PASS **52/52**（`retro-smoke-backend-all.log` / `smoke-backend.jsonl`） | 复跑✓ |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke:all` | `asset_optimization_smoke` PASS（60.9s）；24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `npm run smoke:backend`（全量 23 套件） | `asset_optimization_backend_smoke` 52/52 PASS（`approval_backend_smoke` 首跑失败、修 seeder 后单跑 79/79，见 §4） | `test-results/retro-smoke-backend-all.log`、`test-results/observability/smoke-backend.jsonl` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + `visual:diff` PASS | `test-results/retro-ia-visual-full.log`、`retro-ia-visual-diff.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **任务 6.3 的验收是后续补齐的**：归档 `tasks.md` 记载 6.3 原为「真实后端联调…」，归档 evidence 说明随后补了 `tests/smoke_asset_optimization.py` + `tests/asset_optimization_backend_smoke.mjs` 并登记 runner，把「6.3 尚未执行」替换为通过记录（2026-12-16 51/51）；本次 2026-12-25 全量 `smoke:backend` 中 52/52 PASS。
2. **真实后端未覆盖质检其余三形态**：归档 evidence 明确 `needs_regeneration=false/skipped` 等形态依赖视觉质检任务执行，stub Celery 下不运行，由 mock 套件（`asset_optimization_smoke`）覆盖；本次 `asset_optimization_smoke` PASS，但逐条断言未加 `--verbose` 外显。
3. **review 修复已并入**：归档 evidence 记载两轮 review findings（`tts_disabled` 文案与类型枚举、预览计费闸异步失败提示、预览空态等）已修复并回归，本次未复核 review 原文。
4. **视觉专项截图未重拍**：归档时补拍分集编辑页 + 抽屉 + 批量弹窗（桌面/移动各 2 张）；本次仅全量视觉 62/62 与基线 diff 通过。
