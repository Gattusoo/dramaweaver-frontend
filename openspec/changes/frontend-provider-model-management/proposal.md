# Proposal: 供应商模型管理前端消费（第一期）

## Why

后端 `2026-12-03-backend-provider-model-capability`（66/66 已归档）与 `2026-12-03-backend-provider-model-metadata`（9/10，仅剩跨仓验收项）已完成：

- **能力分型发现**：`GET /api/ai-gateway/providers/{id}/models/` 返回每行 `suggested_model_type / suggested_protocol / confidence / model_type_source`（unknown 保持 null，不默认 LLM），并新增 `existing_models[{model_name,model_type,api_protocol,is_active}]` 与 `models_truncated`。
- **显式导入契约**：`POST .../models/import/` 接受 `{models:[{model_name,model_type,api_protocol?}]}`；空 body 400 `selection_required`；旧 `model_names` 路径返回 `warnings:["legacy_default_type"]`；同名不同类型/协议返回 `conflicts[{model_name,existing,requested}]`，不静默覆盖。
- **生命周期**：`POST /api/ai-models/bulk/` `{ids, action: enable|disable|delete}`；单项删除被引用 409 `model_in_use` 带 `references[{config_id,config_name,field}]`。
- **provider test 增强**：`POST .../test/` 接受 `model_id`，成功回显 `{model_id,model_name,model_type,api_protocol}`；无匹配 200 `{success:false,error:"no_model_for_provider_type:..."}`；IMAGE/VIDEO 不带 `confirm_cost` 返回 `requires_confirm:true`。
- **协议字段**：`AIProvider.api_protocol / protocol_config`、`AIModel.api_protocol`；`GET /api/ai-gateway/adapters/` 返回五类协议家族（`openai_compat` / `openai_responses` / `anthropic_messages` / `gemini_generate` / `custom`）及按能力分组的兼容视图，其中 `openai_compat` 一个协议覆盖 LLM/IMAGE/TTS/VIDEO；写时 `adapter_type` 归一为 `api_protocol`，冲突 400 `protocol_conflict`；能力不匹配 400 `protocol_capability_mismatch`；`protocol_config` 仅 `openai_compat` 合法；旧协议名（`openai_chat/openai_images` 等）与厂商别名在读写两侧均归一。
- **元数据透传**：`capabilities.context_window / is_free / supports_vision` 已从 live/static 目录落库（前端 badges 消费同一字段）。

前端现状：模型只能导入、不能管理（无启停/删除 UI，前端连 `aiModelApi.update/remove` 都不存在）；`ModelDiscoveryModal` 消费旧契约（`{model_names}` 提交 + `existing: string[]`）；`ProviderFormModal` 没有 `api_protocol` 概念；「测试连接」不支持选模型。

## What Changes

- **统一模型工作台（`ProviderModelDrawer`，2026-12-07 设计调整）**：获取模型与管理模型合并为一个抽屉（桌面 820px / 移动 100%），参考 Magpie 的「供应商上下文内管理模型」：身份头 + 统计卡（已启用/已停用/可添加/冲突，可点击筛选）+ 搜索/类型筛选 + 状态分组列表；已有模型行内启停/删除并支持 checkbox 批量；可添加模型逐行「+ 添加」+ 分组「全部添加」（类型下拉 `suggested_model_type` 预选、low confidence 标「低置信」、unknown 默认空白且「添加」禁用）；导入结果五段（imported/skipped/failed/conflicts/warnings）；冲突行展示 existing vs requested 差异并提供「删除旧模型」；删除被引用模型展示 `references` 清单（配方名 + 字段 + 链接 `/agent-configs/:id`）；已有行参数摘要 chip（`capabilities.parameters.fields` key 列表 + hover 逐字段 `{type,default,enum 数}`）。
- **provider test 选模型**：`ProviderCard` 测试按钮旁紧凑下拉（「自动（默认）」+ 该 provider 的 active 模型）；结果 Modal 展示 `success/latency_ms/error` + 回显 `model_name/api_protocol`；`requires_confirm` 二次确认带 `confirm_cost:true` 重发；`no_model_for_provider_type` 给「先导入/启用模型」引导文案。
- **协议字段展示与编辑**：`ProviderFormModal` 的协议下拉数据源换成 adapters 端点的 `families`（五类家族，含每协议支持的 `types`；展示 label + 能力后缀），值写 `api_protocol`；编辑旧数据时 alias 值显示「将归一为 xxx」迁移提示；`protocol_config` 仅协议 = `openai_compat` 时显示 JSON 编辑框；表单只提交单一 `api_protocol`（从源头消除 `protocol_conflict` 组合），并按协议 `types` 预校验能力不匹配。模型行协议列只读（缺省显示「继承 provider」）。读侧归一由后端 `AIProviderSerializer` / `AIModelSerializer.to_representation` 保证。
- **权限边界**：本期只做 admin 路径（后端发现/导入/测试/探测端点全 `IsAdminOnly`）；custom 属主（`canManage` 为 true 但非 admin）的「模型管理/测试」按钮置灰 + tooltip「自助管理待后端开放（后端 tasks 5.6 另立 change）」；登记依赖注记，不做前端绕过。
- **类型/API/mock/测试**：`src/types/api.ts` 扩展 `ProviderModelOption`（suggested_* 字段）、`ProviderModelsResult`（`existing_models/models_truncated`）、`ImportModelsResult`（`failed/conflicts/warnings`）、`ConnectionTestResult`（`model_id/model_name/model_type/api_protocol/requires_confirm`）、`AIModel`（`api_protocol`）；`src/api/resources.ts` 新增 `aiModelApi.bulk`、provider test 带参；`src/mock/routes.ts` + seed 补新契约分支；新增 `tests/provider_management_smoke.mjs`（mock）+ `tests/provider_management_backend_smoke.mjs`（隔离真实后端）。

## Non-goals

- 不做 probe 检测端点消费（第二期 `frontend-provider-probe-consumption`：表单内「检测协议」+ 卡片「探测」+ custom 协议引导 + `recommendation_limited` 展示）；表单本期只在「检测协议」按钮位留 disabled 占位 + tooltip「第二期开放」。
- 不做 deep 探测（1-token 计费）UI 入口（第二期再议，默认不做）。
- 不做 `voice_substituted` 警告展示（属生成结果消费链路，非管理链路）。
- 不做 custom provider 属主自助（后端 5.6 另立 change 解除 `IsAdminOnly` 后前端再放开）。
- 不改后端；不把 mock 当契约；mock 只返回真实序列化器/视图字段。

## Capabilities

### New Capabilities

- `frontend/provider-model-management`：发现/导入重做、批量生命周期、provider test 选模型、协议字段展示与编辑、admin-only 权限边界。

## Impact

- **前端（新增/修改）**：
  - 新增 `src/pages/console/ai-providers/ProviderModelDrawer.tsx`（统一模型工作台）；删除 `ModelDiscoveryModal.tsx` / `ModelManagementModal.tsx`
  - 修改 `AIProviderPage.tsx`（单一抽屉入口 + custom 属主置灰 + no_model 引导单入口）、`ProviderCard.tsx`（单一「模型管理」按钮 + 保留 test 下拉）、`ProviderFormModal.tsx`（协议字段）、`providers.css`
  - 修改 `src/api/resources.ts`、`src/types/api.ts`、`src/types/models.ts`、`src/mock/routes.ts`、`src/mock/seed.ts`
  - 新增 `tests/provider_management_smoke.mjs`、`tests/provider_management_backend_smoke.mjs`、`tests/provider_management_ui_backend_smoke.mjs`；迁移 `tests/provider_badges_smoke.mjs`、`tests/provider_discovery_smoke.mjs`；更新 `tests/visual_audit.mjs` 路由清单
- **后端参考（只读）**：
  - `D:\pythonproject\ShortPlayGenerating\apps\ai_gateway\model_catalog.py`（发现/导入组装）
  - `apps/ai_gateway/views.py`（provider_models/import/bulk/provider_test/adapters）
  - `apps/ai_gateway/serializers.py`（api_protocol/protocol_conflict/protocol_config 校验）
  - `apps/ai_gateway/protocols.py`（协议注册表 + alias）
  - `apps/ai_gateway/lifecycle.py`（model_references）
  - `apps/ai_gateway/parameters.py`（parameters schema）
  - `docs/API.md:440-447,466-472,474-492,589-590,613-645,695-715`
- **依赖**：后端 `2026-12-03-backend-provider-model-capability`（已归档 complete）、`2026-12-03-backend-provider-model-metadata`（9/10，透传完成）；custom 属主自助依赖后端 tasks 5.6 另立 change（登记注记）。
- **关联**：`frontend-provider-model-badges` 独立收尾（3.6 真实后端正例）；第二期 `frontend-provider-probe-consumption` 依赖本期的协议字段展示。
