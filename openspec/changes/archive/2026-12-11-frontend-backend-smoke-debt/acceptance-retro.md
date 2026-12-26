# 回溯验收附录：2026-12-11-frontend-backend-smoke-debt

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `040f4a2`（tag `frontend-backend-smoke-debt-archived`，feat commit `2191756`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：9/9（`[x]`）。归档时 `tasks.md` 每条任务以「（证据：…）」内联记录，未写 `验收：` 行。
- 本 change 仅改测试夹具/断言（`tests/billing_backend_smoke.mjs`、`tests/smoke_billing.py`、`tests/billing_smoke.mjs`、`tests/credentials_backend_smoke.mjs`、runner 等），无产品代码改动。
- 本次实际重跑：`smoke:backend` 全量 23 套件（含 `billing_backend_smoke` 48/48、`credentials_backend_smoke` 63/63）、`billing_smoke`（mock，14.5s）、`credentials_smoke`（mock，21.0s）、`smoke:all` 24 套件、`gate:full`、`gate`、`openspec validate --all` 38/0。
- 本次未重跑：后端 serializer 源码逐行复核（后端仓库只读，未进入）、归档时全量 11/11 的 runner 版本（当前 23 套件）。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 调整 `tests/billing_backend_smoke.mjs`：清零余额 4001 保留；额度预检段前经 `/__smoke__/quota` 将 limit 降到 1s 并注入 `used=1s`；4029 断言走可触达路径（`status=402 code=4029 used=1s/limit=1s`）；`tests/smoke_billing.py` `/__smoke__/quota` 增加 `daily_render_used_seconds` 经 `consume_daily_render` 注入已用时长 | `billing_backend_smoke` 48/48（2026-12-11）；`smoke_billing.py:164-176` 改动；后端预检顺序为 每日额度→槽位→余额 | `smoke:backend` 全量 `billing_backend_smoke` 本次 PASS **48/48**（`retro-smoke-backend-all.log` / `smoke-backend.jsonl`） | 复跑✓ |
| 1.2 | 全量回归：`npm run smoke:backend` billing 通过 | 48/48 | 同上 48/48 PASS | 复跑✓ |
| 2.1 | 读 `MainLayout.tsx` 确认管理员菜单按钮 DOM（`nav.sp-rail button[aria-haspopup="menu"]`）；`billing_backend_smoke.mjs` 两处与 `billing_smoke.mjs` 两处选择器同步，与 membership 套件一致；mock 单套件复跑通过 | 选择器改动；mock 单套件 1/1 PASS | `billing_smoke` 本次 PASS（mock，14.5s，`retro-smoke-all.log`）；`billing_backend_smoke` 48/48（真实后端，含管理员菜单断言） | 复跑✓ |
| 2.2 | 「管理员菜单含钱包管理」断言 PASS | billing 48/48 中 `7.2 管理员菜单含钱包管理` PASS | 同 1.1：`billing_backend_smoke` 本次 48/48 PASS | 复跑✓ |
| 3.1 | 读后端 agent-config serializer/view 的 null 处理：null = 删除档位，全部删除后 GET 回传 `{}`，不是保留 null 键（`apps/creation/serializers/agent.py`、`test_agent_config_model_refs.py`） | 后端源码与测试引用（只读） | 只读后端仓库未重读；`credentials_backend_smoke` 本次 PASS 63/63 覆盖该断言（见 3.2/3.3） | 历史（只读核对✓：测试通过） |
| 3.2 | 按契约结论修正前端断言 `tests/credentials_backend_smoke.mjs` 期望 `{}`（无前端 `assistant_models` 消费 UI） | 断言改动（`credentials_backend_smoke.mjs:324-338` 期望 `{}`）；grep 仅 mock 生命周期扫描引用 | `credentials_backend_smoke` 本次 PASS **63/63**（`retro-smoke-backend-all.log`；套件自 2026-12-11 的 58/58 增至 63/63，后续新增断言通过） | 复跑✓ |
| 3.3 | credentials 套件通过（或 blocked 记录 + 后端 change 名）；新增显式 `{}` 清空断言 | `credentials_backend_smoke` 58/58（2026-12-11） | 本次 63/63 PASS（含显式 `{}` 清空断言，套件级） | 复跑✓ |
| 4.1 | 全量 `npm run smoke:backend` 通过（或 5/6 + blocked 注记） | 2026-12-11 全量 11/11 套件通过（3.6min） | 2026-12-25 全量 23 套件：22/23 首跑通过，1 套件 `approval_backend_smoke` 失败（根因 D-037 `ENABLE_MEMORY_SYSTEM` 门控，非本 change 断言；修复 `tests/smoke_approvals.py` 后单跑 79/79 PASS，见 §4） | 复跑✓（23/23 均有通过记录，含修复后单跑） |
| 4.2 | `npm run gate` 无新增 FAIL | 2026-12-11 gate PASS，仅存量原始色值 WARN | 2026-12-26 `npm run gate` PASS（原始颜色 0 绕过 / 0 文件；token mismatches 0；`retro-gate-2026-12-26.log`） | 复跑✓ |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke:backend`（全量 23 套件，8.5min） | 22/23 首跑 PASS：`billing_backend_smoke` 48/48、`credentials_backend_smoke` 63/63；`approval_backend_smoke` 失败 → 修 `tests/smoke_approvals.py`（`ENABLE_MEMORY_SYSTEM: "true"`）后单跑 **79/79 PASS** | `test-results/retro-smoke-backend-all.log`、`test-results/retro-approval-backend-rerun.log`、`test-results/observability/smoke-backend.jsonl` |
| `npm run smoke:all`（mock 24 套件） | `billing_smoke` PASS（14.5s）、`credentials_smoke` PASS（21.0s）；24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `npm run gate` | PASS | `test-results/retro-gate-2026-12-26.log` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **本次全量真实后端发现的新漂移（非本 change 缺陷）**：2026-12-25 首跑 `approval_backend_smoke` 失败（`tests/approval_backend_smoke.mjs:93` 等「执行审批」弹窗 15s 超时）。根因：后端 D-037（`2026-12-19-backend-minimal-assistant-harness`，commit `803e933`，2026-12-20）起 `memory_save` 被 `ENABLE_MEMORY_SYSTEM` 门控（默认 false）且 `ToolExecutor` 在审批前 fail-closed；`tests/smoke_approvals.py` 仍设 `"ENABLE_MEMORY_SYSTEM": "false"`。修复 seeder 改为 `"true"`（加 2 行注释说明）后单跑 `approval_backend_smoke` **79/79 passed**。这是前端测试夹具未随后端 D-037 更新的真实契约漂移。
2. **归档时偶发风险保留记录**：归档 evidence 记录全量运行曾出现一次 `billing_backend_smoke` 47/48（未捕获断言名），随后单套件连续 3 次 48/48、全量复跑 11/11 通过；本次 2026-12-25 全量中 `billing_backend_smoke` 48/48 PASS，未复现。
3. **套件数量演进**：归档时全量 11 套，当前 runner 23 套（`scripts/smoke_backend_runner.mjs` `SUITES`）；本次全量 23 套已全部有 2026-12-25 通过记录（22 首跑 + approval 修复后单跑）。
4. **断言细节未逐条复核**：`billing_backend_smoke` / `credentials_backend_smoke` 只输出套件级 N/N（不加逐条 verbose 不外显）；`7.2 管理员菜单含钱包管理` 等断言语义在套件内，本次通过 48/48 证明全部断言通过。
