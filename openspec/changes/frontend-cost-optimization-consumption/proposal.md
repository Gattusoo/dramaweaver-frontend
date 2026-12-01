# Proposal: 成本优化前端消费

## Why

后端 `2026-11-22-backend-cost-optimization` 已归档（主计划 3.3 组闭环）：多级模型选择 `AgentConfig.assistant_models` JSONField（`{small, medium, large}` 三档 AIModel pk，复杂度 <0.4/0.4-0.7/>0.7 选档，档位未配回退 assistant_model 单档；`select_model_for_task` 已接线 runner 首调与 compaction/session_tree 摘要固定 small 档）、SmartCache 精确+语义缓存（`SMART_CACHE_ENABLED` 默认关）、成本优化月度报告 `GET /api/analytics/cost-optimization/report/?month=YYYY-MM`（admin，缓存命中/模型分布/批量节省估算）、cost_comparison 型 A/B 实验（复用 StrategyExperiment）。

前端缺口两块：
- **`assistant_models` 不可配置**：模型字段已建、runner 已消费，但 `AgentConfigSerializer` fields 未含 `assistant_models`——API 提交被静默丢弃（read_only 拒写），与 `max_collab_cost`/`assistant_models` 白名单缺口同构。**已按惯例在后端仓库立项 `2026-11-24-backend-agentconfig-assistant-models-wiring`（只写文档）**，本变更的配置 UI（任务 2.x）以其落地为前置。
- **成本优化报告无页面**：`/analytics/cost-optimization/report/` 零封装；现有 CostDashboardPage 只有全局 by-provider/by-model 聚合。

## What Changes

- **多级模型配置 UI**：AgentConfig 编辑器新增「助手多级模型」区——small/medium/large 三档模型选择器（复用现有 ModelSelector，只列 `supports_tools=true` 的 LLM）；空档=回退 assistant_model 的语义提示；序列化器接线前置落地后接 `assistant_models` 字段提交；前置未落地时该区只读展示并标注「待后端接线」
- **成本优化报告页**：管理区成本看板新增「成本优化」页签——月度选择（YYYY-MM，缺省当月）、总量卡（total_calls/total_cost/avg_cost_per_call）、缓存卡（entries/hit_count/hit_rate）、模型分布表（models 降序）、批量节省卡（batch_count/shot_count/estimated_saved_calls/estimated_saved_cost）；零数据零计数空态
- **类型、API 与 mock**：`AssistantModels`（{small?, medium?, large?}）、`CostOptimizationReport` 类型；`agentConfigApi` 提交含 assistant_models；`analyticsApi.costOptimizationReport(month?)`；mock 路由（含无数据月）

## Non-goals

- 不做 SmartCache/语义缓存的开关与配置 UI（`SMART_CACHE_ENABLED`/`SEMANTIC_CACHE_ENABLED` 是后端 env，且对前端透明——缓存命中不产生 CostRecord，前端无感知面）
- 不做批量生成的开关 UI（`BATCH_GENERATION_ENABLED` 后端 env；批量提案的 `payload.batch_info` 展示随提案卡自然呈现，不单独建页）
- 不做复杂度分档阈值的配置（<0.4/0.4-0.7/>0.7 是后端硬编码语义，UI 只做文案说明）
- 不修改后端序列化器（接线由后端变更 `2026-11-24-backend-agentconfig-assistant-models-wiring` 实施）

## Capabilities

### New Capabilities

- `frontend/cost-optimization-consumption`：AgentConfig 多级助手模型配置、成本优化月度报告页。

## Impact

- **前端**：`src/types/models.ts`（AgentConfig + assistant_models）、AgentConfig 编辑表单（`src/pages/console/agent-configs/*` 或既有配方编辑页）、CostDashboardPage 新页签、`src/api/resources.ts`、`src/mock/*`
- **后端参考**：`ShortPlayGenerating/apps/ai_gateway/router.py`（select_model_for_task:221+）、`docs/API.md` 1026-1031（报告端点）、`apps/creation/models/agent.py:34`
- **阻塞**：任务 2.1-2.3（配置 UI 提交）以后端 `2026-11-24-backend-agentconfig-assistant-models-wiring` 落地为前置；报告页（任务 3.x）无阻塞可直接开工
- **依赖**：三档模型选择器复用 provider-model-discovery 的模型列表基建；报告页是 admin-only（对齐既有 analytics 页权限模型）
