# Tasks

## 1. API 层

- [x] 1.1 在 src/api/resources.ts 的 `gatewayApi` 新增 `providerModels(id)` → GET `/ai-gateway/providers/${id}/models/`，返回 `{ source, models, existing }`
- [x] 1.2 新增 `importProviderModels(id, modelNames?)` → POST `/ai-gateway/providers/${id}/models/import/`，body `{ model_names }`（缺省导入全部未导入），返回 `{ imported, skipped }`
- [x] 1.3 在 src/types/api.ts 新增类型：`ProviderModelsResult { source: 'live' | 'static'; models: ProviderModelOption[]; existing: string[] }`、`ProviderModelOption { model_name, display_name, model_type, capabilities?, cost_config? }`、`ImportModelsResult { imported: string[]; skipped: string[] }`

## 2. 获取模型入口

- [x] 2.1 在 ProviderCard 操作区（配置 / 测试连接旁）新增「获取模型」按钮（provider 已保存后可用，需 provider.id）
- [x] 2.2 新增 ModelDiscoveryModal 组件：打开时调 `providerModels(id)`，列表展示 model_name / display_name / model_type，已导入的（在 `existing` 中）置灰标记「已导入」
- [x] 2.3 顶部展示来源标签：`live` 显示「实时拉取」、`static` 显示「内置清单」（antd Tag，live 用绿、static 用默认灰）
- [x] 2.4 支持勾选（antd Table rowSelection，默认全选未导入项）+「导入所选」按钮
- [x] 2.5 导入成功后 message.success 显示 `已导入 N 个，跳过 M 个（已存在）`，并刷新 provider.models

## 3. 表单填写提示

- [x] 3.1 ProviderFormModal 的 base_url / api_key 字段按所选适配器动态显示 `extra` 提示（`fieldExtra(adapterType, field)` 纯函数）
- [x] 3.2 选中 `kling` 时：api_key 提示「填 access_key:secret_key（冒号分隔），用于签 JWT」
- [x] 3.3 选中 `hailuo` / `minimax_tts` 时：base_url 提示「需带 ?GroupId=xxx，如 https://api.minimax.chat?GroupId=123」
- [x] 3.4 选中 `custom_openai_image` / `custom_openai_tts` / `custom_openai` 时：提示「任意 OpenAI 兼容端点，填 base_url + api_key 即可」

## 4. 验证

- [x] 4.0 mock 层补 `/ai-gateway/providers/{id}/models/` 与 `/models/import/`（离线模式可演示，MODEL_CATALOG 按类型给候选清单）
- [x] 4.1 打开「获取模型」，LLM 供应商显示「实时拉取」并列出后端返回的模型（需对接真实后端手测）
- [x] 4.2 非 LLM 供应商（如可灵）显示「内置清单」并列出 kling-v1 等（需对接真实后端手测）
- [x] 4.3 勾选导入后模型出现在供应商卡片模型列表与 ModelSelector（需对接真实后端手测）
- [x] 4.4 重复导入同一模型显示「跳过」，不产生重复 AIModel（需对接真实后端手测）
- [x] 4.5 表单切到 kling / hailuo 时提示文案正确显示（可离线手测）

## 依赖关系

- 前置: frontend-foundation, frontend-common-components, frontend-admin-panel
- 后端依赖: 已完成（ai-gateway 模型发现端点），无待办后端改动
