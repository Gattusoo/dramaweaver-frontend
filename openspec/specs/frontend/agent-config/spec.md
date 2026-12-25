# frontend/agent-config Specification

## Purpose
定义前端智能体配置——AgentConfig 列表与编辑器入口、模型选择、降级链配置、prompt 模板编辑、克隆。

## Requirements

### Requirement: AgentConfig 列表与入口

系统 SHALL 以 `/settings?tab=assistant&sub=agent-configs` 作为智能体配方列表入口；旧 `/agent-configs` SHALL 重定向到该地址。编辑器 SHALL 保留独立路由 `/agent-configs/new` 与 `/agent-configs/:id`，不嵌入设置 hub 的 tab 内；编辑器的返回与删除后跳转 SHALL 回到设置 hub 的配方列表。访客访问设置 hub 时 SHALL 只看到登录提示，不挂载会发 token 请求的列表或编辑器。

#### Scenario: 配方列表入口

- **WHEN** 用户访问 `/agent-configs`
- **THEN** 重定向到 `/settings?tab=assistant&sub=agent-configs`
- **AND** 渲染智能体配方列表

#### Scenario: 配方编辑路由保留

- **WHEN** 用户在设置 hub 点击新建或编辑配方
- **THEN** 进入 `/agent-configs/new` 或 `/agent-configs/:id` 独立编辑路由

### Requirement: AgentConfig 编辑器

系统 SHALL 实现 AgentConfig 编辑页面，包含模型选择（LLM/TTS/IMAGE/VIDEO 各一个下拉，数据来源见下）、降级链配置（拖拽排序 AIModel ID 数组）、prompt 模板编辑（按步骤分 Tab 的 TextArea）、默认行为参数选择、风格参数 JSON 编辑。保存调用 PUT /api/agent-configs/{id}/。

模型选择的数据来源 SHALL 为 `GET /api/ai-providers/` 中当前用户可见的供应商目录（platform 行 + 本人的 custom 行）的嵌套 `models`，不再请求管理员专属的 `GET /api/ai-models/`（普通用户会得到 403）。属于 custom 供应商但当前用户没有启用中凭证的模型 SHALL 以禁用状态列出，并标注「未配置凭证」，避免用户保存运行期必然被跳过的配置。

Prompt 模板编辑器 SHALL 使用与后端任务一致的键名：outline_system、episode_script_system、storyboard_system、assistant_system。保存时 SHALL 将表单值与原有的 prompt_templates 深合并，SHALL NOT 删除表单未注册的键。

页面 SHALL 同时提供「助手模型与预算」区域（见 ADDED Requirement）。

#### Scenario: 配置降级链

- **WHEN** 用户在 LLM 降级链区域拖拽排序 [GPT-4o, Qwen-Max]
- **THEN** llm_failover 数组更新为 [GPT-4o_id, Qwen-Max_id]，保存时写入

#### Scenario: 普通用户打开配方编辑器

- **WHEN** 普通用户（非管理员）打开 AgentConfig 编辑页
- **THEN** 模型下拉只包含其在 /api/ai-providers/ 可见的 platform 与本人 custom 供应商下的模型
- **AND** 不发请求到 /api/ai-models/

#### Scenario: 无凭证的自定义供应商模型

- **WHEN** 模型所属的 custom 供应商没有当前用户的启用凭证
- **THEN** 该模型在下拉与降级链候选中显示为禁用，并标注「未配置凭证」

#### Scenario: 只改名称

- **WHEN** 用户打开一个已有 outline_system 的配方，只修改名称后保存
- **THEN** 提交的 prompt_templates 中仍包含原来的 outline_system

### Requirement: AgentConfig 克隆

系统 SHALL 提供克隆按钮，调用 POST /api/agent-configs/{id}/clone/，克隆后跳转到新配方的编辑页。

#### Scenario: 克隆模板

- **WHEN** 用户点击"克隆"按钮
- **THEN** 调用 clone API，跳转到新 AgentConfig 编辑页

### Requirement: 助手模型与预算

AgentConfig 编辑器 SHALL 提供助手模型选择（只列出 capabilities.supports_tools 为真的 LLM 模型，留空则使用 LLM 主模型）、助手降级链，以及助手预算（max_cost、max_iterations、max_tool_calls）。

#### Scenario: 选择助手模型

- **WHEN** 用户打开助手模型下拉框
- **THEN** 只显示支持工具调用的 LLM 模型
