# Gate 报告：frontend-user-credentials-consumption

**范围**：复核任务 6.3 可验证部分并记录 blocked（服务费事件落流水后端未接线）；无产品代码改动。
**验证状态**：真实后端部分通过（6.1/6.2 + 6.3 source/剔除：2026-12-17 隔离后端 **61/61**；仅服务费事件落流水与生产接线未验证，blocked）；mock smoke 通过（核心 8/8 回归）；视觉 N/A（无 UI 结构改动）
**review**：第 1 轮「可修后通过」（1 important：blocked 退出条件把后端已明确不做的 source/price_points 当解阻条件 + 6 nit：无测试表述、行号漂移、缺失 58/58 复验、review 文件、删除后重注解无回归、服务费率默认值口径）→ 修复后**第 2 轮「通过」**（无 C8 findings）；findings 见 `test-results/review-frontend-user-credentials-consumption.md`
**变更文件**：`openspec/changes/frontend-user-credentials-consumption/tasks.md`（6.3 blocked 注记与退出条件拆分）、`tests/credentials_backend_smoke.mjs`（删除凭证后重新注解回归）、本文件
**契约**：
- 已核实（后端只读 + 真实后端套件）：`apps/ai_gateway/router.py::annotate_chain_with_source(chain, user=...)` 按 `provider.visibility` 推导 `source`：platform / credential（`SERVICE_FEE_PER_CALL`）；无启用凭证的 custom 节点与他人节点被剔除；删除凭证后重新注解节点被剔除（2026-12-17 新增回归）。`AIProvider.service_fee_per_call` 为只读披露：platform=null；custom=部署配置 `SERVICE_FEE_PER_CALL`（默认 0，隔离套件 override 5，mock seed 的 5 仅为测试口径）。
- 已核实缺口（后端）：`apps/ai_gateway/gateway.py::_emit_service_fee`（def 386；写事件源 `ai_gateway:service_fee_events` 在 421-429；403-409 为 custom/user 守卫）；`apps/billing/services/wallet.py::consume_service_fee_events()` 在全后端仓库无任何生产调用方（仅定义、`apps/billing/services/__init__.py` 导出与后端归档 tasks 提及，无测试），事件不会自动落 FEE 流水。
- 后端设计决策：消费端点不新增 `source`/`price_points`（`2026-11-25-backend-billing-error-contract-alignment` design.md:57 D4、`2026-11-25-backend-user-credentials-consumption-gaps` design.md:109），前端按 visibility 推导 source；因此 6.3 的 source 验收只能在函数级（`__smoke__/annotate` 钩子），不能证明生产链路已接入，生产接线另行验收。
- 前端行为：无扣费逻辑；`FailoverSourceTag` 由 visibility 推导 source；`price_points` 未提供时显示「服务费率未提供」，不猜 0（符合 4.3）。
**测试**：
- `npm run gate -- --change frontend-user-credentials-consumption`（2026-12-17）：exit 0，WARN（任务 6.3 未完成，change 保持 open）
- `npm run gate:full`（2026-12-17）：exit 0；tsc / lint / build / 索引回归 / `openspec validate --all` 全通过（日志 `test-results/gate-full-credentials.log`）
- mock smoke：`npm run smoke` PASS **8/8**（2026-12-17，160.2s，含 credentials_smoke 21.9s，日志 `test-results/smoke-core.log`）
- 真实后端（2026-12-17 复跑）：`npm run smoke:backend -- --test credentials_backend_smoke` → **61/61 passed**（日志 `test-results/smoke-credentials-backend.log`）：6.1/6.2 全链路 + 6.3 函数级 source/剔除 + 新增「凭证重新启用 → 注解 credential → 删除 → 再注解节点被剔除」。
  - source/剔除通过 seeder 的 `__smoke__/annotate` 钩子直接调用 `annotate_chain_with_source`，属于函数级验证；生产链路是否调用该函数仍属后端接线（blocked），不得用钩子结果冒充。
- 历史（2026-11-25，记录于 tasks.md）：`tests/credentials_backend_smoke.mjs` 51/51；6.1 CRUD/末 4 位/他人 404/verify 200→401；6.2 custom 非 HTTPS 400、普通用户 POST platform 400、platform PATCH 403、他人 custom 404、配方引用他人私有模型 400、为他人 custom 建凭证 400。
**同类扫描**：核对了服务费事件写入端（gateway `_emit_service_fee`）与消费端（wallet `consume_service_fee_events`）全仓引用；前端未新增任何本地扣费/流水模拟；mock 无 FEE 流水伪造。
**未完成 / 风险**：
- **6.3 blocked（硬阻塞仅服务费落流水）**：原因——`consume_service_fee_events()` 无生产调用方，服务费事件不会自动转 FEE 流水；后端也没有该函数的测试。owner：后端（billing/ai_gateway 接线）。退出条件：接入真实计费触发点后，用真实调用路径（fake adapter，不触发付费）断言服务费事件生成 FEE 流水（金额/引用与 `SERVICE_FEE_PER_CALL` 一致、事件幂等清理），并补后端回归。
- **source/price_points 不是阻塞项**：后端已明确消费端点不新增这两个字段（D4），前端按 visibility 推导 source、`price_points` 缺失时显示「服务费率未提供」；若产品需要展示服务费率，先在后端立项。验收不得只用 `__smoke__/annotate` 钩子证明生产链路。
- **服务费率口径**：`custom=5` 只是隔离 smoke override；部署默认 0，前端不把 5 当契约（mock seed 的 5 同属测试口径）。
**下一步**：保持 change open（6.3 等服务费事件接线）；后端落地后补真实调用路径的 FEE 流水验收并勾选 6.3。source 展示按 D4 维持 visibility 推导，不等待后端字段。
