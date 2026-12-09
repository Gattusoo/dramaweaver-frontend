# Proposal: AI 供应商模型分类标签（只读、最小实现）

## Why

AI 供应商页当前只在卡片上显示模型名称，发现弹窗只有「模型标识 / 显示名称 / 类型 / 状态」。管理员无法在选模型时直接判断：是不是多模态、供应商是否免费、上下文多大。

契约核对结果：

- `AIModel` 只有 `model_type` + `capabilities` / `cost_config` 两个自由 JSON，没有 `modalities` / `context_window` / `is_free` 一等字段。
- 真实库当前只有 3 条测试模型，`capabilities` / `cost_config` 均为 `{}`。
- 供应商发现接口（`GET /api/ai-gateway/providers/{id}/models/`）返回可选的 `capabilities` / `cost_config`；立项时（2026-12-03）mock 尚未返回这两个字段（2026-12-08 已补齐并在导入时保留）。
- 后端 live 拉取（`_live_openai_models` / `_live_claude_models`）立项时只保留 `model_name/display_name/model_type`，上游的上下文/价格/模态元数据未透传（2026-12-08 已实现映射透传，见 tasks 3.6）。

因此本 change 只做**只读展示**：有显式元数据就展示，没有就不展示；不推断、不新增一等字段、不做手工编辑器。

## What Changes

- 新增 `src/utils/modelBadges.ts`，统一从模型数据派生标签：
  - 类型：文本 / 图像 / 视频 / 语音（来自 `model_type`）。
  - 多模态：仅当 `capabilities.supports_vision === true`（与后端视觉路由同义）。
  - 免费：仅当 `capabilities.is_free === true` 或 `cost_config.is_free === true`（供应商侧明确标注）。
  - 上下文：仅当 `capabilities.context_window` / `capabilities.context_length` 是显式正数；格式化 `128K` / `1M`。
- `ProviderCard` 的模型 chip 内联展示标签；类型标签只在模型类型与供应商类型不同时展示，避免同类型重复。
- `ProviderModelDrawer`（2026-12-07 起取代 `ModelDiscoveryModal`）的模型行展示标签；类型标签保留，标签不重复类型。
- mock 的供应商模型与发现结果补充少量 `capabilities` / `cost_config`，用于验证正例；导入时保留这些字段。
- 新增 `tests/model_badges_smoke.mjs`（派生规则）与 `tests/provider_badges_smoke.mjs`（mock 页面正例）。

## Non-goals

- 不做模型元数据手工编辑器；元数据来源是供应商接口/后端数据。
- 不改后端 `.py`；不自动从供应商接口富化（作为后端依赖单独记录）。
- 不覆盖配方编辑 / 创作首页的模型选择器；本 change 只改 AI 供应商页。
- 不把「供应商免费」等同于「平台积分免费」；供应商页只展示供应商侧口径。

## 影响范围

- `src/utils/modelBadges.ts`（新增）
- `src/pages/console/ai-providers/ProviderCard.tsx`
- `src/pages/console/ai-providers/ProviderModelDrawer.tsx`（原 `ModelDiscoveryModal.tsx`，2026-12-07 由 frontend-provider-model-management 合并）
- `src/pages/console/ai-providers/providers.css`
- `src/mock/seed.ts`、`src/mock/routes.ts`
- `tests/model_badges_smoke.mjs`（新增）、`tests/provider_badges_smoke.mjs`（新增）、`scripts/smoke_mock.mjs`

## 后端依赖

- 2026-12-08 更新：真实后端 live 发现已透传上游元数据并映射为 `capabilities`（`context_window` / `supports_vision` / `is_free`），导入落库保留；原 blocked 条件解除，隔离真实后端正例已通过（tasks 3.6 / evidence.md）。
- 元数据缺失时本 change 仍不显示任何标签（负例已覆盖）。
- 后端需求留在后端 `openspec/changes/2026-12-03-backend-provider-model-metadata/`，前端不修改后端 `.py`；后端 change 尚未归档。

## 验证

- `npx tsc -b --force`、`npm run lint`、`npm run build`、`openspec validate --all`
- `npm run smoke`（含新增派生规则测试）
- `node tests/provider_badges_smoke.mjs <mock-url>`
- `node tests/visual_audit.mjs --serve --routes ai-providers ...`（桌面 + 移动截图）
