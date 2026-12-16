# Proposal: 资产生成优化前端消费

## Why

后端 `2026-11-22-backend-asset-generation-optimization` 已归档（主计划 3.5.3 组收尾）：低分辨率预览草稿图 `POST /api/assets/preview-generate/`（独立预览资产行 `metadata.preview_of_shot`，四路隔离不污染版本链）、资产版本对比 `GET /api/assets/{id}/compare/?against=`（无 against 返回同位置版本清单）、智能批量生成 `POST /api/plays/{id}/batch-generate/`（三桶结果 dispatched/reused/skipped）。后端 `docs/API.md`「前端消费清单：资产生成优化」节（838 行起）逐条登记了前端入口。前端零封装——预览按钮、版本对比面板、批量入口都不存在。

另有一项同属资产侧的后端已交付能力：视觉质检把结论写入 `asset.metadata.quality`（`{asset_id, skipped, needs_regeneration, analysis?, comparison?, suggestions?, budget_stopped?}`，`apps/creation/tasks.py` 写入），前端无质量标记或建议展示（PROGRESS §3.7-C 遗留项）。

## What Changes

- **预览画面按钮**：镜头编辑面板新增「预览画面」（`POST /api/assets/preview-generate/` body `{shot_id}` → `201 {task_record_id, shot_id, preview: true}`）；`404`（开关 `ENABLE_ASSET_PREVIEW` 关）时按钮隐藏——以开关探测或首次 404 后收起；`409`（同镜头预览进行中）提示；计费/冻结（402/4003）走既有业务码提示；完成后预览图按 `metadata.preview_of_shot` 关联展示（**不能靠 shot 导航**——预览行不挂 shot FK，需 `GET /api/assets/?metadata` 或从任务记录跳转）；满意后引导走既有 redo/提案链路
- **资产版本对比面板**：`GET /api/assets/{id}/compare/`——无 `against` 先列同位置版本清单（含 SUPERSEDED 历史版本，`{versions: [{id, version, status, cost, created_at, artifact_url, prompt}]}`），用户选定后 `?against=` 拿 `{identical, version_a/b, asset_a/b, status_a/b, cost_a/b, cost_delta, field_diffs[]}` 字段级对比（metadata 摘要级；status 排除在 diff 外单独展示）；viewer 可用（剧内读权限）
- **批量生成入口**：场景/分集操作区「批量生成素材」（`POST /api/plays/{id}/batch-generate/` body `{scope: 'scene'|'episode', target_id, asset_types?}`）；三桶结果分列展示——dispatched（可跳转任务记录）/ reused（含 `already_ready` 原因）/ skipped（`in_progress|no_dialogue|billing_gate` 各原因文案化）；`summary` 计数；edit 权限 + 冻结剧 4003 提示
- **视觉质检展示**：IMAGE 资产 `metadata.quality` 存在时展示质量标记——`needs_regeneration=true` 显示「建议重做」标记 + suggestions 列表；`analysis.issues` 逐条展示；`skipped=true`（预算/模型不可用）不显示错误只隐藏面板；`budget_stopped=true` 标注「预算中止，建议不完整」
- **类型、API 与 mock**：`BatchGenerateResponse`/`AssetCompare`/`AssetVersionSummary`/`AssetQuality` 类型、`assetApi.previewGenerate/compare`、`playsApi.batchGenerate`、mock 三套路由（含 409/4003/三桶语义）

## Non-goals

- 不做跨请求合并与批量 redo（后端 v1 明确排除，前端不伪造入口）
- 不做预览成本的自算（后端按 `cost_config.preview_cost` 或 1/3 比例估算，前端只展示任务记录的费用）
- 不做版本回滚操作（compare 只读；回滚属未来后端能力，不预设 UI）
- 质检 `needs_regeneration` 只做标记与建议展示，不自动触发重做（执行仍走既有 redo/提案通道）

## Capabilities

### New Capabilities

- `frontend/asset-generation-optimization-consumption`：预览草稿图、资产版本对比、批量生成三桶展示、视觉质检标记。

## Impact

- **前端**：`src/types/models.ts`、`src/api/plays.ts`/`src/api/resources.ts`（asset 动作）、镜头编辑组件（EpisodeEditor 内）、资产对比面板组件、`src/mock/*`
- **后端参考**：`ShortPlayGenerating/docs/API.md` 240-246（batch-generate）/330-344（preview-generate + compare）/838-846（消费清单）；`apps/creation/views/asset.py:79`（preview-generate）/126（compare）、`apps/creation/views/play.py:457`（batch-generate）
- **联调开关**：预览生成需 `ENABLE_ASSET_PREVIEW`（默认关，404 即未启用）；compare 与 batch-generate 无开关
- **依赖**：批量生成的 402（计费闸）/4003（冻结）提示文案与 `frontend-billing-wallet-consumption`/`frontend-play-membership-consumption` 的业务码映射共用，同批联调
