# frontend/provider-model-discovery Specification

## Purpose
定义前端供应商模型发现能力——按供应商拉取可用模型列表、勾选批量导入为 AIModel、特殊供应商表单填写提示。

## Requirements

### Requirement: 拉取供应商可用模型

系统 SHALL 在供应商管理处以单一「模型管理」抽屉工作台提供模型发现（仅 admin、provider 已保存后可用），调用 GET /api/ai-gateway/providers/{id}/models/ 获取该供应商可用模型。响应中的 `source` 为 `live`（实时拉取）或 `static`（内置清单），必须如实展示；`existing` / `existing_models` 为已导入模型（含 `model_type` / `api_protocol` / `is_active`），用于把已导入模型放入「已启用/已停用」分组并在发现列表中排除；`models_truncated=true` 时展示截断提示。系统不再提供独立的「获取模型」弹窗入口。

#### Scenario: 查看 LLM 供应商模型

- **WHEN** admin 打开某 LLM 供应商的「模型管理」抽屉
- **THEN** 身份头显示「实时拉取」来源，「已启用/已停用」分组展示已导入模型，「可添加」分组展示后端返回的其余模型

#### Scenario: 查看非 LLM 供应商模型

- **WHEN** admin 打开某可灵供应商的「模型管理」抽屉
- **THEN** 身份头显示「内置清单」来源，「可添加」分组展示 kling-v1 等内置模型

#### Scenario: 标记已导入模型

- **WHEN** 发现响应中某 model_name 已在 `existing` / `existing_models` 中
- **THEN** 该模型不出现在「可添加」分组，而是出现在「已启用」或「已停用」分组

### Requirement: 批量导入模型

系统 SHALL 支持在「模型管理」抽屉逐行「+ 添加」或分组「全部添加」，调用 POST /api/ai-gateway/providers/{id}/models/import/（body `{models:[{model_name, model_type, api_protocol?}]}`）导入为 AIModel，并展示导入结果 `imported/skipped/failed/conflicts/warnings` 五段。导入接口幂等，重复导入不报错；已存在模型不得静默覆盖，必须出现在 `conflicts` 或 `skipped`。

#### Scenario: 添加单个模型

- **WHEN** admin 在「可添加」分组点击某行的「+ 添加」
- **THEN** 调用导入接口（该项带显式 `api_protocol`），成功后该模型移入「已启用」分组并从「可添加」消失

#### Scenario: 全部添加跳过未识别模型

- **WHEN** admin 点击「全部添加」且存在未选择类型的 unknown 行
- **THEN** 请求只包含已确定类型的模型，unknown 行被跳过并提示先选择类型

#### Scenario: 导入所选模型

- **WHEN** admin 在「可添加」分组用逐行「+ 添加」或分组「全部添加」导入 2 个未导入模型
- **THEN** 调用导入接口（每项带显式 `api_protocol`），成功后提示已导入 N 个并刷新供应商模型列表

#### Scenario: 导入后出现在选择器

- **WHEN** 模型导入成功
- **THEN** 该模型出现在供应商卡片的模型列表与配方编辑的 ModelSelector 中

#### Scenario: 重复导入

- **WHEN** admin 再次添加已存在的 model_name
- **THEN** 该模型进入 `skipped` 或 `conflicts`，界面如实展示且不产生重复 AIModel

### Requirement: 特殊供应商表单提示

系统 SHALL 在供应商表单中按所选协议（`api_protocol`，兼容 legacy `adapter_type` 展示值归一）动态显示字段填写提示：选中 `kling_async` 时 api_key 提示填 `access_key:secret_key`；选中 `hailuo_async` / `minimax_t2a` 时 base_url 提示需带 `?GroupId=xxx`；选中 `openai_compat` 时提示任意 OpenAI 兼容端点即可；选中 `gemini_generate` 时提示模型名会插入 URL 路径（仅限字母/数字/._-，≤128）。提示不改变表单字段结构。

#### Scenario: 选中可灵适配器

- **WHEN** admin 在表单中选择 `kling_async` 协议
- **THEN** api_key 字段下方提示「填 access_key:secret_key（冒号分隔），用于签 JWT」

#### Scenario: 选中海螺适配器

- **WHEN** admin 在表单中选择 `hailuo_async` 或 `minimax_t2a` 协议
- **THEN** base_url 字段下方提示需带 `?GroupId=xxx` 并给出示例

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
