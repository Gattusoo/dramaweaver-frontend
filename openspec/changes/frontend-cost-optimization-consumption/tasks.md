# Tasks: 成本优化前端消费

## 1. 类型与 API

- [ ] 1.1 `src/types`：`AgentConfig` 补 `assistant_models?: {small?: number; medium?: number; large?: number}`（三档 AIModel pk，空对象/缺省 = 单档回退）；新增 `CostOptimizationReport`（month/total_calls/total_cost/avg_cost_per_call/cache{entries,hit_count,hit_rate}/models[{model,call_count,total_cost}]/batch{batch_count,shot_count,estimated_saved_calls,estimated_saved_cost}）；验证：`npx tsc -b` 通过
- [ ] 1.2 `src/api/resources.ts`：`analyticsApi.costOptimizationReport(month?: string)`（GET `/analytics/cost-optimization/report/`）；`AgentConfigPayload` 补 assistant_models 可选提交；验证：`npx tsc -b` 通过

## 2. 多级模型配置 UI（前置：后端 assistant_models 序列化接线）

- [ ] 2.1 AgentConfig 编辑器新增「助手多级模型」区：small/medium/large 三档 ModelSelector（只列 supports_tools=true 的 LLM）；每档可清空；空档提示「该复杂度回退到助手主模型」；验证：表单交互（mock 下可暂存不提交）
- [ ] 2.2 提交接线（前置门控：后端 `2026-11-24-backend-agentconfig-assistant-models-wiring` 已归档后才可勾选本条）——payload 带 assistant_models 读写回一致；接线前置未落地时该区置灰并标注「待后端序列化接线」；验证：真实后端 PATCH 回读一致
  - 2026-11-25 后端接线已实现并通过真实 API 验收：PATCH/GET 回读一致、PATCH 其他字段不丢失、未知档位 `mid` 400、他人私有模型档位 400、null 清档成功（`tests/credentials_backend_smoke.mjs` 57/57）。后端 change 尚未归档、前端提交接线本身未实施，保持未勾选。
- [ ] 2.3 编辑既有配方时回显当前 assistant_models（空对象显示「未配置（单档）」）；验证：mock/真实双路径回显

## 3. 成本优化报告页（无阻塞，可先行）

- [ ] 3.1 CostDashboardPage 新增「成本优化」页签：月份选择（近 12 个月 + 缺省当月）；四组卡片——总量（调用数/总费用/单次均价）、缓存（条目/命中/命中率）、模型分布（表格降序）、批量节省（批量提案数/镜头数/节省调用与费用估算）；零数据零计数空态；验证：mock 渲染
- [ ] 3.2 权限与错误：admin-only 对齐既有 analytics 页；403/月份参数 400 分流；验证：mock 错误分支

## 4. Mock 与收尾

- [ ] 4.1 `src/mock`：cost-optimization report 路由（含空月/有数据月）、agent-config 提交回显 assistant_models（mock 不模拟序列化缺口，如实回显提交值——真实缺口由后端前置显式标注）；验证：mock 全流程
- [ ] 4.2 静态门：`npx tsc -b` / `npm run lint` / `npm run build` 全通过；`openspec validate` 通过
- [ ] 4.3 真实后端联调：报告页直接联调（无开关）；2.2 待后端接线变更归档后联调三档配置→发不同复杂度消息→（后端日志/trace 验证选档）——前端侧验证读写回一致即可；记录契约差异
