# Design: AI 供应商模型分类标签

## D1 数据契约：只读、显式、可缺省

标签只从真实存在的字段派生，不新增一等字段：

| 标签 | 来源 | 规则 |
|---|---|---|
| 类型 | `model_type` | LLM→文本、IMAGE→图像、VIDEO→视频、TTS→语音 |
| 多模态 | `capabilities.supports_vision` | 严格 `=== true`；与后端视觉路由同义 |
| 免费 | `capabilities.is_free` / `cost_config.is_free` | 严格 `=== true`；供应商侧口径 |
| 上下文 | `capabilities.context_window` / `context_length` | 显式正数才展示；缺失/0/非法值不展示 |

硬约束：

- **空 `cost_config` 或单价为 0 不推断免费**。免费必须是供应商明确标注。
- **上下文缺失不展示占位**（不显示「未知」「—」），避免把未提供误读为 0 或很小。
- 不按模型名猜模态/上下文/价格。

## D2 展示位置

- `ProviderCard`：模型 chip 内联标签。类型标签仅在 `model.model_type !== provider.provider_type` 时展示；多模态/免费/上下文始终按规则展示。
- `ProviderModelDrawer`（2026-12-07 起取代 `ModelDiscoveryModal`）：模型行展示多模态/免费/上下文标签；类型标签保留，标签不重复类型。
- 免费标签加 `title="供应商侧不收费"`，避免与平台积分计费混淆。

## D3 样式

- 复用 `providers.css` 的 `--sp-color-*` 令牌，不新增硬编码颜色。
- 标签为小号圆角 pill；多模态用 primary 色，免费用 success 色，上下文/类型用中性色。
- 移动端沿用现有卡片换行；标签 `flex-wrap`，不挤压模型名。

## D4 后端依赖与阻塞

- 2026-12-08 更新：后端 live 发现已透传上游 `context_length` / `pricing` / `architecture` 并映射为 `capabilities.context_window` / `is_free` / `supports_vision`（`_extract_capabilities`），导入时保留元数据；原 blocked 条件解除。
- 前端仍对缺省字段静默不展示，不推断；隔离真实后端正例已通过（tasks 3.6 / evidence.md）。
- 后端需求留在后端 OpenSpec（`2026-12-03-backend-provider-model-metadata`）；本仓库只留依赖注记，不改后端 `.py`。后端 change 尚未归档。

## D5 测试

- `tests/model_badges_smoke.mjs`：类型、显式多模态、显式免费、零价不免费、128K/1M 格式化、缺失/0 不展示、`showType:false`。
- `tests/provider_badges_smoke.mjs`：mock 模式下供应商卡片与统一模型抽屉（`ProviderModelDrawer`）出现正例标签。
- 隔离真实后端：正例（多模态/免费/128K 上下文）与缺省元数据负例均已验证（tasks 3.6 / evidence.md）。
- 视觉：`tests/visual_audit.mjs` 桌面 1440×900 + 移动 390×844。
