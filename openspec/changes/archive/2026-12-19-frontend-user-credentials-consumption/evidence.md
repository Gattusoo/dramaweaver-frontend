# Gate 报告：frontend-user-credentials-consumption

**范围**：闭环任务 6.3——后端接线服务费事件消费（`2026-12-18-backend-frontend-alignment-gaps`）后，补生产网关调用真实后端验收并勾选 6.3；前端只改测试 seeder/断言与文档，无产品代码改动。
**验证状态**：真实后端通过（2026-12-19 后端归档后最终复跑，隔离后端 **63/63**，含同一 custom 凭证两次真实 `AIGateway` 调用 → 两条 FEE 各 -5、独立 32 位 event_id ref、队列清空；platform 调用无 FEE；`source`/`price_points` 仍按 D4 不暴露）；mock smoke 通过（核心 8/8 回归）；视觉 N/A（无 UI 结构改动）
**review**：第 1 轮「可修后通过」（1 important：blocked 退出条件把后端已明确不做的 source/price_points 当解阻条件 + 6 nit：无测试表述、行号漂移、缺失 58/58 复验、review 文件、删除后重注解无回归、服务费率默认值口径）→ 修复后**第 2 轮「通过」**（无 C8 findings）；findings 见 `test-results/review-frontend-user-credentials-consumption.md`。2026-12-18 缺口闭环复验 review：第 1 轮「可修后通过」，findings 已修复，第 3 轮终审短复核通过（见 `test-results/review-backend-frontend-alignment-2026-12-18.md`）。
**变更文件**：`openspec/changes/frontend-user-credentials-consumption/tasks.md`（6.3 收口与证据）、`tests/smoke_credentials.py`（新增 `POST /__smoke__/gateway-call`，真实 `AIGateway` + fake adapter，不触网/不触发付费）、`tests/credentials_backend_smoke.mjs`（新增 2 条 service_fee 生产链路断言）、本文件
**契约**：
- 已核实（后端 + 真实后端套件）：`apps/ai_gateway/router.py::annotate_chain_with_source(chain, user=...)` 按 `provider.visibility` 推导 `source`：platform / credential（`SERVICE_FEE_PER_CALL`）；无启用凭证的 custom 节点与他人节点被剔除；删除凭证后重新注解节点被剔除。`AIProvider.service_fee_per_call` 为只读披露：platform=null；custom=部署配置 `SERVICE_FEE_PER_CALL`（默认 0，隔离套件 override 5，mock seed 的 5 仅为测试口径）。
- 服务费事件链路（2026-12-18 后端已接线）：`AIGateway._emit_service_fee` 追加带 `event_id` 的事件后发 `service_fee_emitted` 信号 + Celery beat `shortplay.billing.consume_service_fee_events` 定时消费；`billing` 信号接收器同步调用 `consume_service_fee_events()`，按事件生成幂等 FEE（`ref_kind=service_fee:{provider}`、`ref_id=event_id`、`note=task=-`），仅清理已处理/不可重试事件，部分失败保留待重试。真实调用路径验证：seeder `POST /__smoke__/gateway-call` 用真实 `AIGateway` + fake adapter（不触网/不触发付费）；同 custom 凭证连续两次调用 → wallet 新增两条 `type=fee, amount=-5`、32 位十六进制 `ref_id` 互异、余额 1000→990、`queued_events=0`；platform 路由调用无新流水、余额不变。
- 后端设计决策不变：消费端点不新增 `source`/`price_points`（`2026-11-25-backend-billing-error-contract-alignment` design.md:57 D4、`2026-11-25-backend-user-credentials-consumption-gaps` design.md:109），前端按 visibility 推导 source；`price_points` 缺失时显示「服务费率未提供」。
- 前端行为：无扣费逻辑；`FailoverSourceTag` 由 visibility 推导 source；`price_points` 未提供时显示「服务费率未提供」，不猜 0（符合 4.3）。
**测试**：
- `npm run gate -- --change frontend-user-credentials-consumption --require-complete --require-evidence`（2026-12-18）：**exit 0**（change 23/23 未完成 0；WARN：complete 未归档 ×3 + 存量原始色值，无 error；日志 `test-results/gate-credentials-2026-12-18.log`）
- `npm run gate:full`（2026-12-18）：**exit 0**；tsc / lint / build / 索引回归 / `openspec validate --all` 全通过（仅既有 overview WARNING；日志 `test-results/gate-full-2026-12-18-gaps.log`）
- mock smoke：`npm run smoke` **8/8**（2026-12-18 复跑；无产品代码改动；日志 `test-results/smoke-core-2026-12-18-gaps.log`）
- 契约静态对照：`npm run contract:check` **PASS**（7/7 模型，静态，不替代真实后端；日志 `test-results/contract-2026-12-18-gaps.log`）
- 真实后端（2026-12-19 后端归档后最终复跑）：`npm run smoke:backend -- --test credentials_backend_smoke` → **63/63 passed**（隔离 Django + 临时 sqlite + `AI_GATEWAY_STORE=memory` + `SERVICE_FEE_PER_CALL=5`，日志 `test-results/smoke-credentials-backend-2026-12-19.log`；2026-12-18 修复后首跑同为 63/63，日志 `test-results/smoke-credentials-backend-2026-12-18-gaps.log`）：6.1/6.2 全链路 + 6.3 函数级 source/剔除 + 生产链路 `6.3 生产网关调用同步消费 service_fee 事件（同凭证两次 → 两条 FEE、独立 ref_id、队列清空）` 与 `6.3 platform 路由调用不产生服务费/不落事件`。
- 历史（2026-12-17）：61/61（隔离后端 6.1/6.2 + 6.3 函数级 source/剔除，服务费落流水当时 blocked）；2026-11-25：51/51。
**同类扫描**：核对了服务费事件写入端（gateway `_emit_service_fee`）与消费端（wallet `consume_service_fee_events` + billing signal/Celery beat 调度）全仓引用；前端未新增任何本地扣费/流水模拟；mock 无 FEE 流水伪造。
**未完成 / 风险**：
- **6.3 已完成（2026-12-18）**：硬阻塞「服务费事件落流水后端未接线」已由后端 `2026-12-18-backend-frontend-alignment-gaps` 解除，真实调用路径已断言。
- **source/price_points 不是阻塞项**：后端已明确消费端点不新增这两个字段（D4），前端按 visibility 推导 source、`price_points` 缺失时显示「服务费率未提供」；若产品需要展示服务费率，先在后端立项。
- **服务费率口径**：`custom=5` 只是隔离 smoke override；部署默认 0，前端不把 5 当契约（mock seed 的 5 同属测试口径）。
**下一步**：复跑最终门禁并独立 review 后提交收口；change 23/23 完成后可按流程归档（不与同日其他 change 批量归档除非符合惯例）。source 展示按 D4 维持 visibility 推导，不等待后端字段。
