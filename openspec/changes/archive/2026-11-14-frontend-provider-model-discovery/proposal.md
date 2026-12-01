# Proposal

## Why

后端已打通主流 TTS / Image / Video 供应商（可灵、海螺 MiniMax、Flux、即梦 Seedream、火山豆包等），并新增「按供应商拉取可用模型 + 批量导入」能力。但当前前端 `aiModelApi` 只有 `list()`，模型无法在前端创建，只能靠 Django admin 手工建——管理员填好 base_url + api_key 后无法直接看到该供应商支持哪些模型、也无法一键导入。同时部分供应商有特殊填写约定（可灵 api_key 需 `access_key:secret_key`、海螺 base_url 需带 `?GroupId=xxx`），表单缺提示易填错。

## What Changes

- AI 供应商 API 层新增两个方法：拉取供应商可用模型、批量导入模型
- 供应商配置处新增「获取模型」入口：弹窗列出可拉取的模型（区分 live / static 来源），勾选后批量导入为 AIModel
- 供应商表单针对特殊供应商增加填写提示（可灵 ak:sk、海螺 GroupId）
- 适配器下拉已动态渲染，新增的 adapter_type 自动出现（无需改动，仅确认）

## Capabilities

### New Capabilities

- `frontend/provider-model-discovery`: 供应商模型发现——按供应商拉取可用模型列表（live 实时 / static 内置清单）、勾选批量导入为 AIModel、导入结果反馈（imported / skipped）

### Modified Capabilities

- `frontend/agent-config`（轻改）：ModelSelector 数据源不变，但导入后的模型会自动出现在可选列表
- 供应商表单（`ProviderFormModal`）增加字段提示，不改变表单字段结构

## Impact

- **代码**: src/api/resources.ts（新增 2 个 API 方法）、src/pages/console/ai-providers/（ProviderFormModal 提示 + 新增获取模型入口）、可能新增 ModelDiscoveryModal 组件
- **对接**: 后端 GET /api/ai-gateway/providers/{id}/models/、POST /api/ai-gateway/providers/{id}/models/import/
- **前置**: frontend-foundation, frontend-common-components, frontend-admin-panel
- **后端依赖**: 已完成（apps/ai_gateway model_catalog + 两个端点），无需后端改动

## 状态（2026-11-14）

13/18 完成：1–3 全部实现（API 方法、ModelDiscoveryModal、ProviderFormModal 供应商专属提示、`gatewayApi.providerModels`/`importProviderModels`）。

剩余 5 条全在第 4 节验证：4.1–4.4 需对接真实后端手测（实时拉取 LLM 模型、可灵内置清单、勾选导入、重复导入 skipped）——后端端点已就绪，等下次真实环境联调窗口一起跑；4.5（kling `access_key:secret_key` / hailuo `?GroupId=` 提示文案）**可离线手测**，无需后端。
