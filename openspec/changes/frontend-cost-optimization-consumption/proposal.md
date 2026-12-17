# Proposal: 成本优化前端消费

## Why

后端 `2026-11-22-backend-cost-optimization` 已归档（主计划 3.3 组闭环）：多级模型选择 `AgentConfig.assistant_models` JSONField（`{small, medium, large}` 三档 AIModel pk，复杂度 <0.4/0.4-0.7/>0.7 选档，档位未配回退 assistant_model 单档；`select_model_for_task` 已接线 runner 首调与 compaction/session_tree 摘要固定 small 档）、SmartCache 精确+语义缓存（`SMART_CACHE_ENABLED` 默认关）、成本优化月度报告 `GET /api/analytics/cost-optimization/report/?month=YYYY-MM`（admin，缓存命中/模型分布/批量节省估算）、cost_comparison 型 A/B 实验（复用 StrategyExperiment）。

前端缺口两块：
- **`assistant_models` 不可配置**：后端 `2026-11-24-backend-agentconfig-assistant-models-wiring` 已于 2026-11-25 归档，序列化器已接线并校验（未知档位 400；small 允许不支持工具调用的 LLM，medium/large 须 supports_tools；模型/供应商须启用且当前用户可用；PATCH 按档合并、null 删档、`{}` 清空全部），但前端仍无配置入口。
- **成本优化报告无页面**：`/analytics/cost-optimization/report/` 零封装；现有 CostDashboardPage 只有全局 by-provider/by-model 聚合。

## What Changes

- **多级模型配置 UI**：AgentConfig 编辑器的「创作助手」卡内新增「多级模型（成本优化）」区——small/medium/large 三档 ModelSelector（small 列全部启用 LLM、允许无工具摘要/压缩模型；medium/large 仅列 `supports_tools=true` 的 LLM；模型与所属供应商均须启用，与后端 `AgentConfigSerializer.validate_assistant_models` 同口径）；空档提示回退助手主模型；清空档位保存时不提交 null（PUT 整体替换，空对象 = 清空全部）
- **成本优化报告页**：费用分析页 `/dashboard/cost` 内新增「成本优化」页签（与既有费用总览并列，页签切换时费用总览的范围日期控件仅总览显示）——月份选择（UTC 近 12 个月，缺省 UTC 当月）、总量卡（total_calls/total_cost/avg_cost_per_call）、缓存卡（entries/hit_count/hit_rate）、模型分布表（models 费用降序）、批量节省卡（batch_count/shot_count/estimated_saved_calls/estimated_saved_cost）；零数据空态（has data 判据：total_calls、cache.hit_count、batch.batch_count、models 全为 0；`cache.entries` 是全局总条目数，空月仍按真实后端返回非零）
- **类型、API 与 mock**：`AssistantModels`（{small?, medium?, large?}）、`CostOptimizationReport` 类型；`agentConfigApi` 提交含 assistant_models；`analyticsApi.costOptimizationReport(month?)`；mock 路由（与真实后端同构：权限 403、非法 month 回退当月、空月 entries 为全局条目数、PATCH 合并 / null 删档 / `{}` 清空）

## Non-goals

- 不做 SmartCache/语义缓存的开关与配置 UI（`SMART_CACHE_ENABLED`/`SEMANTIC_CACHE_ENABLED` 是后端 env，且对前端透明——缓存命中不产生 CostRecord，前端无感知面）
- 不做批量生成的开关 UI（`BATCH_GENERATION_ENABLED` 后端 env；批量提案的 `payload.batch_info` 展示随提案卡自然呈现，不单独建页）
- 不做复杂度分档阈值的配置（<0.4/0.4-0.7/>0.7 是后端硬编码语义，UI 只做文案说明）
- 不做 `cost_comparison` A/B 实验报告页面（本变更只消费月度成本优化报告端点）
- 不修改后端（序列化器接线已由后端变更 `2026-11-24-backend-agentconfig-assistant-models-wiring` 于 2026-11-25 归档）

## Capabilities

### New Capabilities

- `frontend/cost-optimization-consumption`：AgentConfig 多级助手模型配置、成本优化月度报告页。

## Impact

- **前端**：`src/types/models.ts`（AgentConfig + assistant_models）、`src/types/api.ts`（CostOptimizationReport）、`src/api/agentConfigDefaults.ts`（assistant_models 默认/归一/提交）、`src/api/resources.ts`（analyticsApi.costOptimizationReport）、AgentConfig 编辑器 `src/pages/console/agent-configs/*`、`src/pages/dashboard/cost/{CostDashboardPage,CostOptimizationTab,cost.css}`、`src/mock/{seed,adapter,routes}.ts`、mock/真实后端/索引 smoke、视觉基线
- **后端参考**：`ShortPlayGenerating/apps/creation/serializers/agent.py`（validate_assistant_models）、`apps/distribution/analytics.py:109` + `analytics_views.py:64`（报告端点与口径）、`application/urls.py:50`、`apps/creation/assistant/models.py`（payload.batch_info）
- **契约差异记录**：① 后端对非法 `month`（非 YYYY-MM 或月份越界）静默回退当月而不是 400；后端用 `month[:4]`/`month[5:7]` 切片 int() 解析（`2020-2` 也解析为 `2020-02`），mock 同口径；UI 月份选择器限定 UTC 近 12 个月，不接受任意文本。② `cache.entries = SmartCache.objects.count()` 为全局总条目数（非当月），空月仍非零，UI 文案注记口径。③ `cache.hit_rate = round(hit_count/(hit_count+total_calls),4)`。④ 后端 change `2026-11-24-backend-agentconfig-assistant-models-wiring` 已于 2026-11-25 归档（此前任务注记的「尚未归档 / 待后端接线」已过时）。⑤ 后端 `TIME_ZONE=UTC` 且报告按 `timezone.now()`/`created_at__date` 分桶，前端默认月份与可选边界统一取 UTC 月键（`src/utils/month.ts`），避免本地时区月界与后端桶错位。
- **权限**：报告端点仅平台管理员（`IsAdminOnly`）；非管理员前端展示错误态，不伪装零数据；配方编辑沿用登录用户自建/平台管理员可编辑任意配方，模型可用性由后端校验
