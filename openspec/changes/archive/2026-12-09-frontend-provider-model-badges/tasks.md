# Tasks: AI 供应商模型分类标签

## 1. 派生规则与展示

- [x] 1.1 新增 `src/utils/modelBadges.ts`：类型 / 多模态 / 免费 / 上下文；显式字段才展示，零价不推断免费
  - 证据：`tests/model_badges_smoke.mjs` 14/14；`npm run smoke` PASS 8/8
- [x] 1.2 `ProviderCard` 模型 chip 内联标签；类型标签仅在模型类型与供应商类型不同时展示
  - 证据：`ProviderCard.tsx` 使用 `modelBadges(m, { showType: m.model_type !== p.provider_type })`；截图 `test-results/visual-provider-badges/desktop__ai-providers.png`
- [x] 1.3 `ProviderModelDrawer`（原 `ModelDiscoveryModal`，2026-12-07 被统一抽屉取代）的模型行展示标签；类型标签保留，标签不重复类型
  - 证据：`provider_badges_smoke.mjs` PASS（`drawer-multimodal`、`drawer-context`、`drawer-type-label-zh`、`drawer-has-add-sections`）；截图见 3.5
  - 修复：类型列 `MODEL_TYPE_LABEL` 键原为小写导致显示原始 `LLM`，已改为大写键值（LLM:文本/IMAGE:图像/VIDEO:视频/TTS:语音）；新增 `drawer-type-label-zh` 回归断言（2026-12-08 核实 `tests/provider_badges_smoke.mjs`）
- [x] 1.4 `providers.css` 增加标签样式，只用 `--sp-color-*` 令牌
  - 证据：新增 `.sp-prov__badge*` 仅使用 `--sp-color-*` / `color-mix`；未新增十六进制/rgba

## 2. mock 与契约

- [x] 2.1 `src/mock/seed.ts` 为部分模型补充 `supports_vision` / `context_window` / `is_free` / `cost_config`
  - 证据：GPT-4o 多模态+128K；DeepSeek-V3 128K；Qwen-Max 32.8K；SD-XL `is_free`；Flux/Kling `cost_config`
- [x] 2.2 `src/mock/routes.ts` 发现结果返回 `capabilities` / `cost_config`，导入时保留元数据
  - 证据：`MODEL_CATALOG_META` 用于 GET models 与 import；`provider_badges_smoke.mjs` 弹窗显示 GPT-4o 标签
- [x] 2.3 确认 mock 字段只使用真实序列化器已有的 `capabilities` / `cost_config` 自由 JSON，不新增顶层字段
  - 证据：`src/types/api.ts` `ProviderModelOption` 未改；`AIModelSerializer` 字段未变

## 3. 测试与证据

- [x] 3.1 新增 `tests/model_badges_smoke.mjs` 并加入 `scripts/smoke_mock.mjs` 核心套件
  - 证据：核心套件 8/8 通过；新增用例覆盖零价不免费、上下文缺省/0/非法不展示
- [x] 3.2 新增 `tests/provider_badges_smoke.mjs`，验证 mock 页面正例
  - 证据：`node scripts/smoke_mock.mjs --test model_badges_smoke.mjs --test provider_badges_smoke.mjs` PASS 2/2；2026-12-07 迁移到统一抽屉后断言为 `drawer-multimodal` / `drawer-context` / `drawer-type-label-zh` / `drawer-has-add-sections`（套件 7/7）
- [x] 3.3 `npm run smoke` 通过
  - 证据：PASS 8/8（157.0s，2026-12-08）
- [x] 3.4 `npm run gate:full` 通过
  - 证据：类型检查 / lint / build / openspec validate 全通过；WARN 为既有条目 + 本 change「任务已完成未归档」（归档后消失，2026-12-08 复跑）
- [x] 3.5 视觉审计：`/ai-providers` 桌面 + 移动截图，含 LLM 与 IMAGE 标签
  - 证据：`test-results/visual-provider-badges/`（LLM，桌面/移动）、`test-results/visual-provider-badges-image/`（IMAGE，免费）、`test-results/visual-provider-badges-full/` 与 `...-image-full/`（全页移动）；manifest 各 2/2
- [x] 3.6 隔离真实后端：显式元数据正例（多模态/免费/128K 上下文）与缺省元数据负例均验证通过
  - 证据：`npm run smoke:backend -- --test provider_discovery_smoke` 23/23（0.6min，隔离 Django :8011 + 临时 sqlite + stub Celery；记录 `test-results/observability/smoke-backend.jsonl`）；seeder 假 OpenAI 端点显式返回 `context_length=128000` / `architecture.input_modalities=[text,image]` / `pricing{prompt:0,completion:0}`，断言 `3.6 显式多模态展示「多模态」`、`3.6 显式供应商免费展示「免费」`、`3.6 显式上下文展示「128K 上下文」`、`3.6 免费标签标注供应商侧口径`、`3.6 抽屉徽标不重复类型`、`3.6 空元数据旧行不按名推断标签`、`3.6 缺省元数据不误标免费/上下文`、`3.6 导入落库保留元数据（上下文/视觉/免费）`、`3.6 导入后已启用行保留三类徽标`、`3.6 可灵无元数据不显示免费/上下文` 全 PASS
  - 依赖闭环：后端 `2026-12-03-backend-provider-model-metadata` 的 live 映射与导入落库已实现（后端 tasks 1.1–3.2 已勾，`_extract_capabilities` / `import_provider_models` 保留元数据），本证据同时满足其 4.3 跨仓验收；后端 change 尚未归档（后端仓库只读，不在本仓库操作）

## 4. 依赖注记

- [x] 4.1 后端需求落到后端 `openspec/changes/`（发现接口透传 `context_window` / `is_free` / `supports_vision`），前端 change 只留依赖门控
  - 证据：`ShortPlayGenerating/openspec/changes/2026-12-03-backend-provider-model-metadata/`（proposal/design/tasks）
