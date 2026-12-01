# Tasks: 资产生成优化前端消费

## 1. 类型与 API

- [x] 1.1 `src/types`：新增 `BatchGenerateResponse`（dispatched/reused/skipped 三桶 + summary）、`AssetCompareResult`（identical/version_a/b/asset_a/b/status_a/b/cost_a/b/cost_delta/created_at_a/b/field_diffs[]）、`AssetVersionsList`（versions[]）、`AssetQuality`（asset_id/skipped/needs_regeneration/analysis?/comparison?/suggestions?/budget_stopped?）；验证：`npx tsc -b` 通过
- [x] 1.2 `src/api`：`assetApi.previewGenerate(shotId)`（POST `/assets/preview-generate/`）、`assetApi.compare(id, against?)`（GET `/assets/${id}/compare/`）；`playsApi.batchGenerate(playId, {scope, target_id, asset_types})`；验证：`npx tsc -b` 通过

## 2. 预览画面按钮

- [x] 2.1 镜头编辑面板「预览画面」入口：点击 → `previewGenerate` → `201` 后跳转/提示任务记录；`409`（同镜头进行中）提示防重复；验证：mock 提交与 409 双路径
- [x] 2.2 开关降级：首次 `404` 后本会话内收起按钮（`ENABLE_ASSET_PREVIEW` 未启用）；不以其他方式猜测开关状态；验证：mock 404 收起
- [x] 2.3 预览结果展示：预览资产行按 `metadata.preview_of_shot` 与镜头关联（列表查询不依赖 shot FK 导航）；展示时标注「预览草稿」区分正式图；「满意后去重做」引导按钮走既有 redo 预检链路；验证：mock 预览行渲染与跳转

## 3. 资产版本对比面板

- [x] 3.1 版本清单（先列后选）：对任意资产点「版本对比」→ 无 against 调 compare 拿 versions 列表（含 SUPERSEDED）；列表渲染 version/status/cost/created_at/缩略图；验证：mock 历史版本展示
- [x] 3.2 字段级对比：选定另一版本 → `?against=` 拿 field_diffs；artifact_url/prompt/ai_model/parameters/metadata/cost 差异行渲染（added/removed/modified 复用既有 diff 呈现）；status 单独展示不进 diff；`cost_delta` 高亮费用差额；`identical=true` 显示「内容一致」空态；验证：mock 对比渲染
- [x] 3.3 边界分流：跨位置/跨剧 400、against 缺参校验提示；viewer 身份可用（只读权限即可对比）；验证：mock 400 分支

## 4. 批量生成入口

- [x] 4.1 场景/分集操作区「批量生成素材」：scope 选择（场景/分集）+ asset_types 勾选（默认 IMAGE+AUDIO）；提交后三桶结果分列——dispatched（task_record_id 可跳任务记录）/ reused（already_ready 文案）/ skipped（in_progress/no_dialogue/billing_gate 各自文案）；`summary` 计数汇总行；验证：mock 三桶渲染与跳转
- [x] 4.2 权限与冻结：viewer（只读成员）不显示入口（edit 权限才可见）；`4003` 冻结提示（含原因）；`400` 跨剧/未知目标分流；验证：mock 权限与冻结分支

## 5. 视觉质检展示

- [x] 5.1 IMAGE 资产 `metadata.quality` 展示：`needs_regeneration=true` → 「建议重做」Tag + suggestions 列表 + analysis.issues 逐条；`needs_regeneration=false` → 「质检通过」轻量标记；`skipped=true` → 不渲染面板（无质检=无噪音）；`budget_stopped=true` → 标注「预算中止，结论不完整」；验证：mock 四种形态
- [x] 5.2 质检标记与既有重做入口联动：「建议重做」点击引导至既有 redo 流程（不自动派发）；验证：mock 引导跳转

## 备注

- 证据：`tests/asset_optimization_smoke.mjs`（mock，Playwright/Edge）24/24 passed（2026-11-25）：质检四形态、预览 201/409/404 收起、版本清单+字段 diff+费用差额、三桶、冻结 4003、计费闸、跨剧 400、跨位置 400、viewer 入口隐藏。
- 6.3 尚未执行：真实后端隔离联调待做；预览按钮需要后端 `ENABLE_ASSET_PREVIEW=True` 才可验证 201 路径。

## 6. Mock 与收尾

- [x] 6.1 `src/mock`：preview-generate（404 开关/409 去重/201）、compare（versions 清单/against diff/identical/400）、batch-generate（三桶/4003/400）、资产 metadata.quality 四形态种子数据；验证：mock 全流程演示
- [x] 6.2 静态门：`npx tsc -b` / `npm run lint` / `npm run build` 全通过；`openspec validate` 通过
- [ ] 6.3 真实后端联调：compare 与 batch-generate 无开关直接联调；preview 需后端开 `ENABLE_ASSET_PREVIEW`；验证 402（计费闸）/4003 业务码提示链路；记录契约差异
