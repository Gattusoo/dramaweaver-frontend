# Proposal: 学习、评估与剧本版本前端消费

## Why

后端 2026-11-14 归档了三项已实现但前端零消费的能力：

- **learning**（`2026-11-14-backend-learning`）：技能库 `GET/POST/PATCH/DELETE /api/assistant/skill-library/` + `POST /{id}/archive/`（触发条件打分检索注入、置信度 Laplace 平滑）、A/B 实验 `/api/assistant/experiments/` + `report`/`outcome`（含 cost_comparison 型费用对比报告）——proposal 明写「技能库/实验可视化归 shortplayweb/openspec」
- **evaluation**（评估聚合，`AssistantEvaluationViewSet`）：`GET /api/assistant/evaluation/?play=&period=7d` → 按指标名聚合的 `{metrics: {name: {avg, count}}, trend: {name: [{day, avg, n}]}, period_days, since}`（注意：经 ViewSet 挂 router，路径是 `/assistant/evaluation/` 而非 API.md 旧文的 `/evaluation/`）
- **script-versioning**（`2026-11-14-backend-proposal-tree-versions` 组成部分）：`/api/scripts/{play_id}/versions/`（list/create）、`/{id}/branch/`、`/{id}/diff/?against=`、`/merge`——前端无剧本版本分支/对比/合并入口（p1-p2 只覆盖提案对比，不含剧本版本）

## What Changes

- **技能库页**：列表（按 play/GLOBAL 过滤、active 筛选、置信度与成功/失败计数排序展示）、新建/编辑（name/scope/skill_type/description/trigger_conditions ≤8 条/execution_steps ≤8 条）、归档（archive 动作=停用）；置信度与计数只读（由学习流程维护）；普通用户可见 GLOBAL + 自己可访问剧的技能
- **实验页**：实验列表/新建（name/description/variants JSON）；`GET /{id}/report/` 报告渲染（成功率分桶统计；cost_comparison 型渲染两组 CostRecord 均值对比）；`POST /{id}/outcome/` 记录结果
- **评估指标页**：`GET /api/assistant/evaluation/?play=&period=7d`——指标均值/计数表格 + 按日趋势线图（复用 CostDashboard 图表基建）；period 可选 7d/30d/90d；无数据零计数空态（后端保证）
- **剧本版本管理**：EpisodeEditor/剧本页新增「版本」入口——版本列表（branch 分组）、创建快照、从版本建分支（branch_name/summary）、版本间结构化 diff（`script_diff` 字段级）、三分支合并向导（merge：base/ours/theirs/branch_name/resolutions?，冲突时 resolutions 逐集选择）；只读成员可看列表，写权限才可建分支/合并（后端权限已保证，前端按钮态对齐）
- **类型、API 与 mock**：`SkillLibraryEntry`/`StrategyExperiment`/`EvaluationMetrics`/`ScriptVersion`/`ScriptDiff` 类型；`skillLibraryApi`/`experimentApi`/`evaluationApi`/`scriptVersionApi`；mock 全套路由

## Non-goals

- 不做技能检索打分的可视化调参（后端 `search_skills` 内部逻辑，前端只展示 trigger_conditions）
- 不做 eval 事件的实时展示（harness 变更已承接轮次内 eval 摘要；本页做跨会话聚合视图）
- 不做 CharacterVersion 独立页面（角色版本快照随剧本版本页带出即可，后端已序列化但消费面小）
- 不修改后端、不虚构指标（评估指标是后端 eval 钩子产出的真实聚合，无数据就空态）

## Capabilities

### New Capabilities

- `frontend/assistant-learning-evaluation-consumption`：技能库管理、A/B 实验、评估指标聚合、剧本版本分支/对比/合并。

## Impact

- **前端**：`src/types/assistant.ts`、`src/api/assistant.ts`（或新模块）、新增技能库/实验/评估三页（助手工作台或管理区导航）、EpisodeEditor 版本入口与合并向导、`src/mock/*`
- **后端参考**：`apps/creation/assistant/views.py`（AssistantSkillLibraryViewSet:829 / AssistantExperimentViewSet:908 / AssistantEvaluationViewSet:1061 / ScriptVersionViewSet:670）、`apps/creation/assistant/serializers.py`（字段清单见 102-160）、`application/urls.py:99-128`
- **联调开关**：技能库注入与实验分流需 `ENABLE_LEARNING`/`ENABLE_SKILL_LIBRARY`，但 REST 管理面无开关（与 skills API 同型）——管理页不做开关降级；评估数据依赖 eval 钩子开启（无数据空态即可）
- **依赖**：剧本版本的写操作走剧内写权限，与 `frontend-play-membership-consumption` 的 canWritePlay 语义一致，同批联调
