# frontend/provider-model-discovery Specification

## Purpose
定义前端供应商模型发现能力——按供应商拉取可用模型列表、勾选批量导入为 AIModel、特殊供应商表单填写提示。

## Requirements

### Requirement: 拉取供应商可用模型

系统 SHALL 在供应商管理处提供「获取模型」入口（仅 admin、provider 已保存后可用），调用 GET /api/ai-gateway/providers/{id}/models/ 获取该供应商可用模型，返回 `{ source, models, existing }`。`source` 为 `live`（实时拉取）或 `static`（内置清单）；`existing` 为已导入的 model_name 列表，用于在 UI 标记。

#### Scenario: 查看 LLM 供应商模型

- **WHEN** admin 打开某 LLM 供应商的「获取模型」弹窗
- **THEN** 顶部显示「实时拉取」标签，列表展示后端返回的模型（model_name / display_name / model_type）

#### Scenario: 查看非 LLM 供应商模型

- **WHEN** admin 打开某可灵供应商的「获取模型」弹窗
- **THEN** 顶部显示「内置清单」标签，列表展示 kling-v1 等内置模型

#### Scenario: 标记已导入模型

- **WHEN** 弹窗列表中某 model_name 已在 `existing` 中
- **THEN** 该行置灰、checkbox 禁用并标记「已导入」

### Requirement: 批量导入模型

系统 SHALL 支持在弹窗中勾选未导入模型后调用 POST /api/ai-gateway/providers/{id}/models/import/（body `{ model_names }`）批量导入为 AIModel，并展示导入结果 `{ imported, skipped }`。导入接口幂等，重复导入不报错。

#### Scenario: 导入所选模型

- **WHEN** admin 勾选 2 个未导入模型并点击「导入所选」
- **THEN** 调用导入接口，成功后提示「已导入 N 个，跳过 M 个（已存在）」并刷新供应商模型列表

#### Scenario: 重复导入

- **WHEN** admin 再次导入已存在的 model_name
- **THEN** 该模型进入 `skipped`，界面提示跳过且不产生重复 AIModel

#### Scenario: 导入后出现在选择器

- **WHEN** 模型导入成功
- **THEN** 该模型出现在供应商卡片的模型列表与配方编辑的 ModelSelector 中

### Requirement: 特殊供应商表单提示

系统 SHALL 在供应商表单中按所选 adapter_type 动态显示字段填写提示：选中 kling 时 api_key 提示填 `access_key:secret_key`；选中 hailuo / minimax_tts 时 base_url 提示需带 `?GroupId=xxx`；选中 custom_openai 系列时提示任意 OpenAI 兼容端点即可。提示不改变表单字段结构。

#### Scenario: 选中可灵适配器

- **WHEN** admin 在表单中选择 kling 适配器
- **THEN** api_key 字段下方提示「填 access_key:secret_key（冒号分隔），用于签 JWT」

#### Scenario: 选中海螺适配器

- **WHEN** admin 在表单中选择 hailuo 或 minimax_tts 适配器
- **THEN** base_url 字段下方提示需带 `?GroupId=xxx` 并给出示例
