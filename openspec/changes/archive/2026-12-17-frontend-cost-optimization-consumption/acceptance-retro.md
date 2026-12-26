# 回溯验收附录：2026-12-17-frontend-cost-optimization-consumption

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `5257e89`（tag `frontend-cost-optimization-consumption-archived`，feat commit `97cc068`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d` 上执行；`/dashboard/cost`、`/agent-configs/*` 路由已由 `frontend-ia-project-shell-phase1` 重定向，见 §4。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：11/11（`[x]`）。归档时 `tasks.md` 以 `- 验证：` / `- 证据：` 行记录为主，未统一写 `验收：` 行。
- 本次实际重跑：`cost_optimization_smoke`（mock，23.2s）、`cost_optimization_backend_smoke`（真实后端 36/36）、`smoke:all` 24 套件、`smoke:backend` 23 套件、`gate:full`、`contract:check`、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：归档时视觉专项 `--routes dashboard/cost,agent-configs/2 --click ...` 重拍、review 原文复核。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | `src/types`：`AgentConfig` 补 `assistant_models?: AssistantModels`（`{small?: number | null; medium?: number | null; large?: number | null}`，三档 AIModel pk；空对象/缺省 = 单档回退）；`src/types/api.ts` 新增 `CostOptimizationReport` | 类型改动、tsc 通过 | `gate:full` PASS（tsc）；`cost_optimization_smoke` PASS（23.2s）；`cost_optimization_backend_smoke` 36/36 PASS | 复跑✓ |
| 1.2 | `src/api/resources.ts`：`analyticsApi.costOptimizationReport(month?)`（GET `/analytics/cost-optimization/report/`）；`agentConfigDefaults.ts` 默认值/读侧转换/写侧归一带 `assistant_models` | API 改动 | `cost_optimization_backend_smoke` 36/36（真实后端契约）；`gate:full` tsc PASS | 复跑✓ |
| 2.1 | AgentConfig 编辑器「创作助手」卡内新增「多级模型（成本优化）」区：small/medium/large 三档 ModelSelector（small 允许无工具 LLM；medium/large 只列 `supports_tools=true` 的 LLM） | mock 断言 | `cost_optimization_smoke` PASS；`cost_optimization_backend_smoke` 36/36（候选集合排除停用模型与停用供应商模型） | 复跑✓ |
| 2.2 | 提交接线：编辑器 PUT 全量 payload 带 `assistant_models` 读写回一致；清空档位保存时丢弃空键（空对象 = 清空全部） | mock 写回断言 | `cost_optimization_smoke` PASS；`cost_optimization_backend_smoke` 36/36 | 复跑✓ |
| 2.3 | 编辑既有配方时回显当前 `assistant_models`（未配置档位显示「不使用」，留空回退助手主模型）；重新进入/刷新后回显一致 | mock SPA 重进 + 真实后端 reload 回显 | `cost_optimization_smoke` PASS；`cost_optimization_backend_smoke` 36/36（reload 回显） | 复跑✓ |
| 3.1 | `CostDashboardPage` 新增「成本优化」页签（费用总览/成本优化切换；范围日期控件仅总览显示）；月份选择（UTC 近 12 个月 + 缺省 UTC 当月，对齐后端 `TIME_ZONE=UTC` 分桶） | mock 断言 | `cost_optimization_smoke` PASS；页面路由现为 `/admin?tab=dashboard&view=cost`（见 §4） | 复跑✓ |
| 3.2 | 权限与错误：admin-only 对齐既有 analytics 页；非管理员 403 → 页面错误态（不伪装零数据）；非法 month 静默回退当月（UI 选择器限定近 12 个月） | mock 权限/错误断言 | `cost_optimization_smoke` PASS；`cost_optimization_backend_smoke` 36/36（403 / 非法 month 回退） | 复跑✓ |
| 4.1 | `src/mock`：cost-optimization report 路由（管理员 403、当月有数据月、空月、非法 month 回退当月、切片解析同后端、entries 全局口径、批量估算）；agent-config `assistant_models` 校验 | mock 路由改动 | `cost_optimization_smoke` PASS（23.2s，`retro-smoke-all.log`） | 复跑✓ |
| 4.2 | 静态门：`npm run contract:check` / `npm run gate:full` 全通过；`npm run gate` 无本变更引入的 FAIL/WARN | 静态门通过 | 2026-12-25/26 `npm run gate:full` PASS、`npm run gate` PASS、`npm run contract:check` PASS | 复跑✓ |
| 4.3 | 真实后端联调：报告页直接联调（无开关）；三档配置经 UI 保存 → 真实后端读写回一致 → reload 回显 → 清空档位；候选集合排除停用模型与停用供应商模型；记录契约差异 | 归档 evidence：真实后端通过（隔离 Django + 临时 sqlite + 非 mock Vite） | 2026-12-25 `smoke:backend` 全量中 `cost_optimization_backend_smoke` PASS **36/36**（`retro-smoke-backend-all.log` / `smoke-backend.jsonl`） | 复跑✓ |
| 4.4 | 视觉验收：`visual_audit.mjs --routes dashboard/cost,agent-configs/2 --click "role=tab[name=\"成本优化\"]" --full-page` 覆盖成本优化页签与 `/agent-configs/2` 多级模型区桌面 1440×900 + 移动 390×844 截图与 manifest；`visual:diff` 通过 | 专项视觉 + 基线更新（`/dashboard/cost` 页签/副标题变化、seed `GPT-4.1-mini` 使 `/ai-providers`、`/console/4` 基线同步） | 全量视觉 `--full` 62/62 + 基线 diff PASS（当前路由集合 31×2 已含 `/admin?tab=dashboard&view=cost` 等新路径，`retro-ia-visual-full/`、`retro-ia-visual-diff.log`）；归档时专项命令未重跑 | 复跑✓（全路由）/历史（专项） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke:all` | `cost_optimization_smoke` PASS（23.2s）；24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `npm run smoke:backend`（全量 23 套件） | `cost_optimization_backend_smoke` 36/36 PASS（`approval_backend_smoke` 首跑失败、修 seeder 后单跑 79/79，见 §4） | `test-results/retro-smoke-backend-all.log`、`test-results/observability/smoke-backend.jsonl` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + `visual:diff` PASS | `test-results/retro-ia-visual-full.log`、`retro-ia-visual-diff.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **路由迁移**：`frontend-ia-project-shell-phase1` 将 `/dashboard/cost` 重定向为 `/admin?tab=dashboard&view=cost`、`/agent-configs/2` 重定向为 `/settings?tab=assistant&sub=agent-configs`（编辑页 `/agent-configs/new|:id` 保留）。本 change 的 `cost_optimization_smoke`（mock）与 `cost_optimization_backend_smoke`（真实后端 36/36）均 PASS，说明迁移后功能未回归（具体断言 URL 未逐条重读）。
2. **归档时备注保留**：真实后端原始 PUT 携带 `assistant_models: {small:null}` 的 null 键回显已按序列化器语义在 mock 对齐，但 UI 不提交 null（写侧归一）；真实后端 UI 流程仅验证全量 PUT 正整数档位/清空档位。
3. **视觉基线已变更**：归档时 `visual:diff` 已确认 `/dashboard/cost`、`/ai-providers`、`/console/4` 基线因页签/副标题与 seed 新增模型更新；当前 62 条基线来自 phase1 重拍（`tests/visual-baseline.json`），本次 `--full` 62/62 与 diff PASS。
4. **spec 处理**：纯消费 change，`skip_specs: true`，无主 spec 变更；`npx openspec validate --all` 38/0。
