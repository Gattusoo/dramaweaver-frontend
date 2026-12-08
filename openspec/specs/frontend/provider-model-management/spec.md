# frontend/provider-model-management Specification

## Purpose
TBD - created by archiving change frontend-provider-model-management. Update Purpose after archive.

## Requirements

### Requirement: 统一模型工作台分组与类型选择

供应商模型管理必须（MUST）使用单一抽屉工作台（ProviderModelDrawer）承载发现、导入、启停、删除与冲突处理，不得在「获取模型」与「管理模型」两个容器间跳转。抽屉必须展示供应商身份（名称/类型/有效协议/可见性）、统计卡（已启用/已停用/可添加/冲突，点击作为筛选器）、搜索框、类型分段筛选，并按「已启用 / 已停用 / 可添加 / 冲突」分组。可添加行必须提供类型下拉：`suggested_model_type` 有值时预选该类型；`confidence=low` 的行必须标「低置信」tag；`model_type=null`（`model_type_source=unknown` 且 `confidence=none`）的行类型下拉默认空白（占位「请选择类型」）且「添加」按钮禁用，用户显式选择类型后才可添加。任何情况下不得为 unknown 类型默认预选 LLM。

#### Scenario: 低置信模型预选并标注

- **WHEN** 发现响应的某行 `suggested_model_type=IMAGE` 且 `confidence=low`
- **THEN** 该行类型下拉预选 IMAGE 且显示「低置信」tag，「+ 添加」可用

#### Scenario: unknown 类型禁用添加

- **WHEN** 发现响应的某行 `model_type=null`、`model_type_source=unknown`、`confidence=none`
- **THEN** 该行类型下拉显示占位「请选择类型」，「+ 添加」禁用；用户从下拉选择类型后「+ 添加」启用

#### Scenario: 截断提示

- **WHEN** 发现响应 `models_truncated=true`
- **THEN** 工作台顶部显示「列表被截断（已达上限）」提示

### Requirement: 已有模型展示与冲突行处理

工作台必须（MUST）以供应商现有模型（`provider.models`）渲染「已启用」「已停用」分组，行内展示类型、协议（缺省「继承 provider」）、参数摘要与启停开关。发现响应中已导入的 model_name 不得再次出现在「可添加」分组。导入响应的 `conflicts[{model_name,existing:{model_type,api_protocol},requested:{model_type,api_protocol}}]` 必须在「冲突」分组展示；冲突行标红，展示 `existing vs requested` 的类型/协议差异，并提供「删除旧模型」入口。删除旧模型被引用时必须展示 `references` 清单且不得静默失败；删除成功后冲突项消失、该模型回到「可添加」。`warnings` 含 `legacy_default_type` 时顶部 Alert 展示。

#### Scenario: 已导入模型分组

- **WHEN** 供应商已有 active 与 inactive 模型各 1 个
- **THEN** 「已启用」「已停用」分组各展示 1 行，统计卡计数一致，且这些模型不出现在「可添加」

#### Scenario: 冲突行展示差异

- **WHEN** 导入响应 `conflicts` 含 `{model_name:"m", existing:{model_type:"LLM",api_protocol:"openai_compat"}, requested:{model_type:"IMAGE",api_protocol:"openai_compat"}}`
- **THEN** 「冲突」分组展示该条目及 existing/requested 差异，冲突行标红

#### Scenario: 冲突行删除旧模型

- **WHEN** 冲突行点击「删除旧模型」且旧模型无引用
- **THEN** 旧模型被删除、冲突项消失，重新拉取后该 model_name 回到「可添加」

### Requirement: 显式导入提交（逐行添加与全部添加）

导入提交必须（MUST）使用契约 `{models:[{model_name,model_type,api_protocol?}]}`；「可添加」行必须提供逐行「+ 添加」，分组头必须提供「全部添加」。前端必须为每个导入项显式提交 `api_protocol`（不依赖后端 provider 默认协议兜底）。unknown 类型未选择类型的行不得参与逐行或全部添加；「全部添加」必须跳过这些行并提示。导入结果必须在工作台内分段展示 `imported/skipped/failed/conflicts/warnings`。

#### Scenario: 缺类型行阻止添加

- **WHEN** 某 available 行 `model_type=null` 且用户未选择类型
- **THEN** 该行「+ 添加」禁用，且「全部添加」不会提交该行

#### Scenario: 全部添加跳过 unknown

- **WHEN** 可添加分组有 3 个已知类型行和 1 个未选类型的 unknown 行，用户点击「全部添加」
- **THEN** 请求只包含 3 个已知类型项且每项带 `api_protocol`，并提示 1 个未识别模型需先选择类型

#### Scenario: 结果五段展示

- **WHEN** 导入响应 `{imported:["a"],skipped:["b"],failed:["c"],conflicts:[...],warnings:["legacy_default_type"]}`
- **THEN** 结果区分别展示五段内容，legacy_default_type 以 Alert 展示

### Requirement: 批量启停/删除与删除引用保护

工作台必须（MUST）为已有模型提供 checkbox 多选与底部批量操作栏（启用/停用/删除），调用 `POST /api/ai-models/bulk/` `{ids, action}`；同时提供行内启停 Switch 与行内删除。enable/disable 幂等（响应 `updated` 含请求中存在的全部 id，views.py:210-222）。批量删除被引用模型时后端返回 200 的 `blocked[{id,references[{config_id,config_name,field}]}]`（非 409；单条 DELETE 才是 409 `model_in_use`），必须展示 `references` 清单（`field` 形如 `llm_model`/`llm_failover`/`assistant_models.small`），config_name 链接到 `/agent-configs/:id`；成功删除的行即时移除。

#### Scenario: 批量启用幂等

- **WHEN** 用户对 3 个已启用模型执行批量启用
- **THEN** 请求发送 `{ids:[1,2,3], action:"enable"}`，响应 `updated` 含请求的全部 id 时提示「已启用 3 个模型」且不报错（幂等，不视为失败）

#### Scenario: 删除被引用模型展示清单

- **WHEN** 批量删除中某模型被引用，bulk 响应 200 的 `blocked` 含 `{id:9,references:[{config_id:5,config_name:"默认配方",field:"llm_model"}]}`（单条 DELETE 才会返回 409 `model_in_use`）
- **THEN** Alert 展示「默认配方 · llm_model」链接至 `/agent-configs/5`，其他成功删除的行从列表移除

### Requirement: 模型参数摘要展示

工作台已有模型行必须（MUST）在存在 `capabilities.parameters.fields` 时渲染参数摘要 chip（key 列表）；hover tooltip 展示逐字段 `{type, default, enum 数（如有 values）}`；无 parameters 的模型不渲染参数 chip。不展示 `_negotiation` 或 `voice_substituted`（它们只在生成结果 Asset.metadata 中出现，不经管理 REST）。

#### Scenario: TTS 模型参数渲染

- **WHEN** 某模型 `capabilities.parameters.fields` 含 `voice_id{enum 12}, response_format{enum 6}, speed{number, default 1}`
- **THEN** 参数摘要显示 `voice_id, response_format, speed`，hover tooltip 逐字段展示类型/默认值/枚举数

### Requirement: provider test 选择模型与回显

ProviderCard 的测试按钮旁必须（MUST）提供紧凑下拉，选项为「自动（默认）」+ 该 provider 的 active 模型（`is_active=true`）。选择后调用 `POST /api/ai-gateway/providers/{id}/test/` 带 `model_id`。结果必须展示 `success/latency_ms/error` 及成功回显的 `model_name/api_protocol/model_type`。响应 `error` 以 `no_model_for_provider_type` 开头时展示「没有与默认类型匹配的启用模型，请先导入/启用」及跳转入口；响应 `requires_confirm=true` 时必须弹确认「本次测试会产生真实调用费用」并在确认后带 `confirm_cost:true` 重发。

#### Scenario: 指定模型测试回显

- **WHEN** 用户从下拉选择模型 id=7 并执行测试，响应 `{success:true, latency_ms:320, model_id:7, model_name:"gpt-4o", model_type:"LLM", api_protocol:"openai_compat"}`
- **THEN** 结果 Modal 展示「gpt-4o · openai_compat · LLM · 320ms」

#### Scenario: 无默认类型模型引导

- **WHEN** 未选 model_id 且响应 `{success:false, error:"no_model_for_provider_type: ..."}`
- **THEN** 展示引导文案「没有与默认类型匹配的启用模型」+ 单一「模型管理」跳转按钮（打开统一工作台，不再拆分获取/管理）

#### Scenario: IMAGE 测试费用确认

- **WHEN** 测试 IMAGE 模型响应 `{success:false, requires_confirm:true, error:"..."}`
- **THEN** 弹确认弹窗，用户确认后重发请求带 `confirm_cost:true`

### Requirement: 协议字段编辑与归一

ProviderFormModal 的「协议」字段必须（MUST）以下拉展示 `GET /api/ai-gateway/adapters/` 返回的五类协议家族（`families[]`，含每个协议的 `types`），option 展示家族 label + 能力后缀；旧后端无 `families` 时兼容回退 `protocols` 分组。编辑旧数据时若存储值为 legacy alias（如 `kling/hailuo/gemini`），字段下显示「将归一为协议 xxx」迁移提示；保存只提交归一后的 `api_protocol`（单字段提交，从源头消除 `protocol_conflict` 组合）。`protocol_config` 仅协议为 `openai_compat` 时显示 JSON 编辑框，其他协议隐藏且提交时清空。前端必须按协议 `types` 预校验能力不匹配（`provider_type` 不在协议支持能力内时提示「协议 x 仅支持 ... 能力，不能用于 y 供应商」且不提交）。模型行的 `api_protocol` 有值时展示，缺省显示「继承 provider」。

#### Scenario: 协议家族下拉

- **WHEN** adapters 端点返回 `{count:5, families:[{family:"openai_compat",label:"OpenAI 兼容",types:["LLM","IMAGE","TTS","VIDEO"],protocols:[{protocol:"openai_compat",label:"OpenAI 兼容",types:["LLM","IMAGE","TTS","VIDEO"]}]},{family:"openai_responses",label:"OpenAI Responses",types:["LLM"],protocols:[{protocol:"openai_responses",label:"OpenAI Responses",types:["LLM"]}]},{family:"custom",label:"厂商专有",types:["IMAGE"],protocols:[{protocol:"bfl_async",label:"BFL",types:["IMAGE"]}]}]}`
- **THEN** 协议下拉按家族展示，option 带能力后缀；选择 `openai_compat` 后显示 `protocol_config` JSON 编辑框，选择 `bfl_async` 时隐藏

#### Scenario: alias 迁移提示

- **WHEN** 编辑的 provider 存储 `adapter_type="gemini"`（归一映射 `gemini→openai_compat`）
- **THEN** 协议字段显示归一后值并附「将归一为协议 openai_compat」提示，保存只提交 `api_protocol:"openai_compat"`

#### Scenario: 能力不匹配预校验

- **WHEN** 表单选择 `bfl_async`（仅支持 IMAGE）而 `provider_type=LLM`
- **THEN** 表单内提示「协议 bfl_async 仅支持 IMAGE 能力，不能用于 LLM 供应商」且不提交请求

### Requirement: admin-only 权限边界

发现、导入、批量、provider test、adapters 端点均为 admin-only。custom 属主（`visibility=custom` 且 `created_by=user.id`，非平台管理员）的「模型管理/测试连接」按钮必须（MUST）置灰并附 tooltip「自助发现/测试/导入待后端开放（后端 5.6 另立 change）」。普通成员与 viewer 只读；匿名 401。

#### Scenario: custom 属主按钮置灰

- **WHEN** 非 admin 用户查看自己创建的 custom provider
- **THEN** 「模型管理」「测试连接」按钮禁用并显示上述 tooltip

#### Scenario: 匿名 401

- **WHEN** 匿名用户直接调用任一管理端点
- **THEN** 返回 401
