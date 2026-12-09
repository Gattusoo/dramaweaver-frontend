# Spec Delta

## ADDED Requirements

### Requirement: 模型分类标签（只读）

系统 SHALL 在 AI 供应商页的模型 chip 与「模型管理」抽屉的模型行中展示只读分类标签：类型、多模态、免费、上下文。标签只能来自模型数据中的显式字段，不得按模型名或空值推断。

- 类型：`model_type`（LLM→文本、IMAGE→图像、VIDEO→视频、TTS→语音）。
- 多模态：`capabilities.supports_vision === true`。
- 免费：`capabilities.is_free === true` 或 `cost_config.is_free === true`；空 `cost_config` / 单价为 0 不算免费。
- 上下文：`capabilities.context_window` 或 `capabilities.context_length` 为显式正数；格式化为 `128K` / `1M`；缺失、0、非法值不展示。

#### Scenario: 显式多模态

- **WHEN** 某模型 `capabilities.supports_vision === true`
- **THEN** 供应商卡片与「模型管理」抽屉展示「多模态」标签

#### Scenario: 显式供应商免费

- **WHEN** 某模型 `capabilities.is_free === true` 或 `cost_config.is_free === true`
- **THEN** 展示「免费」标签，并提示该口径为供应商侧不收费

#### Scenario: 零价格不推断免费

- **WHEN** 模型只有 `cost_config.cost_per_image === 0`，没有 `is_free === true`
- **THEN** 不展示「免费」标签

#### Scenario: 显式上下文

- **WHEN** 模型 `capabilities.context_window === 128000`
- **THEN** 展示「128K 上下文」标签

#### Scenario: 上下文缺省

- **WHEN** 模型没有 `context_window` / `context_length`，或值为 0 / 非数字
- **THEN** 不展示上下文标签，也不展示「未知」占位

#### Scenario: 可添加模型行不重复类型

- **WHEN** 「模型管理」抽屉的可添加模型行已有类型标签
- **THEN** 其余标签不再重复类型，只展示多模态/免费/上下文
