# Tasks: 成本优化前端消费

## 1. 类型与 API

- [x] 1.1 `src/types`：`AgentConfig` 补 `assistant_models?: AssistantModels`（`{small?: number | null; medium?: number | null; large?: number | null}`，三档 AIModel pk；空对象/缺省 = 单档回退）；`src/types/api.ts` 新增 `CostOptimizationReport`（month/total_calls/total_cost/avg_cost_per_call/cache{entries,hit_count,hit_rate}/models[{model,call_count,total_cost}]/batch{batch_count,shot_count,estimated_saved_calls,estimated_saved_cost}）；验证：`npx tsc -b` 通过
- [x] 1.2 `src/api/resources.ts`：`analyticsApi.costOptimizationReport(month?: string)`（GET `/analytics/cost-optimization/report/`，month 缺省不传）；`src/api/agentConfigDefaults.ts`：`AgentConfigPayload` 默认值/读侧转换/写侧归一带 `assistant_models`（只保留正整数档位）；验证：`npx tsc -b` 通过

## 2. 多级模型配置 UI（前置：后端 assistant_models 序列化接线）

- [x] 2.1 AgentConfig 编辑器「创作助手」卡内新增「多级模型（成本优化）」区：small/medium/large 三档 ModelSelector（按后端契约：small 允许无工具 LLM 供摘要/压缩；medium/large 只列 supports_tools=true 的 LLM）；每档可选「不使用」清空；空档提示「留空回退助手主模型」与复杂度分档文案；验证：mock/真实后端 UI 候选集合与保存
- [x] 2.2 提交接线（后端前置 `2026-11-24-backend-agentconfig-assistant-models-wiring` 已于 2026-11-25 归档）——编辑器 PUT 全量 payload 带 assistant_models 读写回一致；清空档位保存时丢弃空键（空对象=清空全部）；验证：mock + 真实后端 PATCH/PUT/GET 回读一致
  - 2026-11-25 后端接线已实现并通过真实 API 验收：PATCH/GET 回读一致、PATCH 其他字段不丢失、未知档位 `mid` 400、他人私有模型档位 400、null 清档成功（`tests/credentials_backend_smoke.mjs` 57/57）；后端 change 于 2026-11-25 归档。
- [x] 2.3 编辑既有配方时回显当前 assistant_models（未配置档位显示「不使用」，留空回退助手主模型）；重新进入/刷新后回显一致；验证：mock SPA 重进 + 真实后端 reload 回显

## 3. 成本优化报告页（无阻塞，可先行）

- [x] 3.1 CostDashboardPage 页内新增「成本优化」页签（费用总览/成本优化切换；范围日期控件仅总览显示）：月份选择（UTC 近 12 个月 + 缺省 UTC 当月，对齐后端 TIME_ZONE=UTC 分桶，见 `src/utils/month.ts`）；四组数据——总量（调用数/总费用/单次均价）、缓存（条目/命中/命中率）、模型分布（表格按费用降序）、批量节省（批量提案数/镜头数/节省调用与费用估算）；零数据空态（按 total_calls/hit_count/batch_count/models 判空；entries 为全局总条目数口径注记）；验证：mock/真实后端渲染
- [x] 3.2 权限与错误：admin-only 对齐既有 analytics 页；非管理员 403 → 页面错误态（不伪装零数据）；月份参数按真实后端契约：非法 month 静默回退当月（非 400，UI 选择器限定近 12 个月不可输入任意月份）；验证：mock 错误分支 + 真实后端 401/403/非法 month 回退

## 4. Mock 与收尾

- [x] 4.1 `src/mock`：cost-optimization report 路由（管理员 403、当月有数据月、空月、非法 month 回退当月、切片解析同后端、entries 全局口径、批量估算）；agent-config assistant_models 校验（未知档位/非 LLM/medium-large 无工具/停用模型或供应商 400、small 无工具放行、校验读运行时模型表）与 PATCH 合并/null 删档/`{}` 清空、PUT 整体替换（保留 null 键回显）；模型删除引用检查覆盖 assistant_models 数字 pk；ModelSelector/FailoverChain 候选过滤停用供应商模型；验证：`npm run smoke:all -- --test cost_optimization_smoke.mjs` 通过 + `npm run smoke` 核心套件不回归
- [x] 4.2 静态门：`npm run contract:check` / `npm run gate:full`（含 tsc -b、lint、build、索引回归、`openspec validate --all`）全通过；`npm run gate` 无本变更引入的 FAIL/WARN
- [x] 4.3 真实后端联调：报告页直接联调（无开关）；三档配置经 UI 保存 → 真实后端读写回一致 → reload 回显 → 清空档位；候选集合排除停用模型与停用供应商模型；记录契约差异（非法 month 回退当月、cache.entries 全局口径、UTC 月份分桶）；验证：`npm run smoke:backend -- --test cost_optimization_backend_smoke`
- [x] 4.4 视觉验收：`visual_audit.mjs --routes dashboard/cost,agent-configs/2 --click "role=tab[name=\"成本优化\"]" --full-page` 覆盖成本优化页签与 `/agent-configs/2` 多级模型区桌面 1440×900 + 移动 390×844 截图与 manifest；`npm run visual:full` + `npm run visual:diff` 一致（确认变化后更新基线）；截图路径与 manifest 落 evidence.md

## 证据索引

- 1.1 / 1.2：`npx tsc -b`（exit 0）；`src/types/models.ts`、`src/types/api.ts`、`src/api/resources.ts`、`src/api/agentConfigDefaults.ts`；`npm run contract:check` PASS（7 模型）。
- 2.1 / 2.2：mock `editor-multitier-section` / `editor-small-lists-no-tools-llm` / `editor-medium-only-tool-llm` / `editor-ui-save-tiers` / `editor-ui-clear-tier-drops-key`（`tests/cost_optimization_smoke.mjs`，1/1 套件 PASS，36 checks）；真实后端 `ui-editor-small-includes-no-tools-llm` / `ui-editor-medium-only-tool-llm` / `ui-editor-large-only-tool-llm` / `ui-editor-save-persists-tiers` / `ui-editor-clear-tier-drops-key`（`tests/cost_optimization_backend_smoke.mjs`，36/36 PASS，隔离 Django :8011）。
- 2.3：mock `editor-ui-reload-echo`（SPA 重进回显）与 `editor-ui-stale-provider-selection-echo`；真实后端 `ui-editor-reload-echo`（reload 回显）与 `ui-editor-stale-provider-selection-echo`。
- 3.1 / 3.2：mock `report-kpi-totals` / `report-cache-card` / `report-batch-card` / `report-model-table-desc` / `report-empty-month-zero-state` / `report-api-month-slice-parity` / `utc-month-helper-boundary` / `non-admin-report-error-state` / `non-admin-report-api-403`；真实后端 `ui-report-kpis` / `ui-report-cache-card` / `ui-report-batch-card` / `ui-report-model-table-desc` / `ui-report-empty-month-zero-state` / `ui-report-switch-back-current-month` / `ui-non-admin-report-error-state` / `report-anonymous-401` / `report-non-admin-403` / `report-invalid-month-falls-back-current`。
- 4.1：`npm run smoke:all -- --test cost_optimization_smoke.mjs` PASS（1/1，23.9s）；`npm run smoke` 8/8 PASS（161.8s）；`npm run smoke:all -- --test creator_flow_smoke.mjs` 1/1 PASS（152.9s）。
- 4.2：`npm run gate:full` PASS（tsc/lint/build/index smoke/openspec validate；仅存量原始色值 WARN）；`npm run contract:check` PASS；`npm run gate -- --change frontend-cost-optimization-consumption --require-complete --require-evidence` 见 evidence.md。
- 4.3：`npm run smoke:backend -- --test cost_optimization_backend_smoke` **36/36 PASS**（隔离 Django :8011 临时 sqlite、stub Celery、不触发付费生成；记录 `test-results/observability/smoke-backend.jsonl` 2026-12-17T14:44:32Z）。
- 4.4：`test-results/visual-frontend-cost-optimization-consumption-tabs/manifest.json`（4/4，desktop/mobile `/dashboard/cost` 点击成本优化页签 + `/agent-configs/2`）；`test-results/visual-full/manifest.json`（52/52）；`npm run visual:diff` PASS；`tests/visual-baseline.json` 已更新（`/dashboard/cost` 桌面/移动及 seed 新增模型导致的 `/ai-providers`、`/console/4` 变化）。
