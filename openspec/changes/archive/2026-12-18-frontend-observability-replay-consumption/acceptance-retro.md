# 回溯验收附录：2026-12-18-frontend-observability-replay-consumption

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为该 **superseded（未实施）** change 补写事后验收口径与当前复验结果。
> 验收对象版本：commit 见 `git log --grep`（docs 标注 superseded，**无归档 tag**，见 §4）；归档目录 `openspec/changes/archive/2026-12-18-frontend-observability-replay-consumption/`（`--skip-specs`）。复验在 2026-12-25/26 的 HEAD `d99291d` 上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失；`下线` = 对象未实施/已废弃。**superseded 口径：本 change 未实施任何前端代码，验收标准按「未实施 + 标注/清理到位」判定，不做原功能复跑。**
> **结论：superseded（未实施）**——所依赖的后端 `2026-11-29-backend-harness-observability` 已被后端 D-036（2026-12-16）废弃并删除（恢复点 `532f839`），`/replay` 与 metrics API 不存在。

## 1. 总览

- 任务：15 项全部 `[-]`（不适用/未实施），非 `[x]`；archived 未完成任务统计为 0。
- 本 change 仅按后端 D-036 把过时规划标注 superseded 并归档（proposal/tasks 标注、未实施项改 `[-]`、新增 `evidence.md`），无 `src/` 改动。
- 本次复验：`npx openspec validate --all` 38 passed / 0 failed；`npm run gate` PASS（archived 43 / 未完成任务 0、索引一致）；`npm run gate:full` PASS；`grep -rn "observability\|observabilityApi" src` 0 命中。
- 不适用：mock / 真实后端 / 视觉验证（superseded，未实施）。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（superseded 口径） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 不适用（未实施）：原任务为逐项登记回放载荷与指标字段 | `[-]`；tasks 头部 superseded 标注 + `evidence.md` | `openspec validate --all` 38/0；gate archived 未完成任务 0 | 下线 |
| 1.2 | 不适用（未实施）：原任务为新增 `src/types/observability.ts`；当前无该文件 | `[-]`；grep 0 命中 | 同上（grep 0 命中） | 下线 |
| 1.3 | 不适用（未实施）：原任务为新增 `src/api/observability.ts`；当前无该文件 | `[-]`；grep 0 命中 | 同上 | 下线 |
| 1.4 | 不适用（未实施）：原任务为 mock 回放时间线/增量/过滤/指标空态 | `[-]` | 同上 | 下线 |
| 2.1 | 不适用（未实施）：原任务为回放页统一时间线（审批显示决策与 hash，不显示参数正文） | `[-]` | 同上 | 下线 |
| 2.2 | 不适用（未实施）：原任务为类型过滤与 `step_id` 聚焦、取消旧请求 | `[-]` | 同上 | 下线 |
| 2.3 | 不适用（未实施）：原任务为 `after_seq` 增量加载与刷新重建、回放只读 | `[-]` | 同上 | 下线 |
| 2.4 | 不适用（未实施）：原任务为空时间线/404/「能力未上线」空态 | `[-]` | 同上 | 下线 |
| 3.1 | 不适用（未实施）：原任务为指标看板（调用量/成功率/p95/token/费用/审批等待/恢复成功率） | `[-]` | 同上 | 下线 |
| 3.2 | 不适用（未实施）：原任务为时间/工具/模型筛选与维度白名单外 400 | `[-]` | 同上 | 下线 |
| 3.3 | 不适用（未实施）：原任务为不展示 prompt/模型输出/参数正文与统一错误信封 | `[-]` | 同上 | 下线 |
| 4.1 | 不适用（未实施）：原任务为 mock smoke（回放只读/过滤/step 聚焦/增量/指标空态/400/404/403） | `[-]` | 同上 | 下线 |
| 4.2 | 不适用（未实施）：原任务为真实后端 smoke（依赖 observability API，已不存在） | `[-]` | 同上 | 下线 |
| 4.3 | 不适用（未实施）：原任务为 `build`/`lint`/`openspec validate` 门禁 | `[-]`；`evidence.md` 记录 2026-12-18 `gate:full` 通过 | 本次 `gate:full` PASS、`openspec validate --all` 38/0 | 下线 |
| 4.4 | 不适用（未实施）：原任务为更新 tasks 计数/依赖状态与视觉审计三张图 | `[-]`；`evidence.md` 记录 tasks 已改 `[-]`、依赖状态已同步 | gate archived 43 / 未完成任务 0；无视觉专项图（不适用） | 下线 |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run gate` | PASS（archived 43 / 未完成任务 0；索引一致） | `test-results/retro-gate-2026-12-26.log` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |
| `grep -rn "observability\|observabilityApi" src` | 0 命中 | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **缺少归档 tag（流程偏差）**：`git tag -l "frontend-observability-replay-consumption-archived"` 无输出（与 `canvas-runtime-consumption` 等 superseded change 同批缺失）；归档目录在，不补打 tag。
2. **现存运行侧 API 提示**：归档 evidence 注明现存运行侧 API 为 `2026-11-29-backend-harness-event-journal`（已归档）的 `GET /api/assistant/runs/{run_id}/`、`/events/?after_seq=`、`/stream/`；如需消费另立 change。当前前端已有运行诊断相关消费（assistant/harness 套件），与本 change 无关。
3. **无 `src/` 改动**：本 change 为纯规划清理，归档 evidence 记录独立 reviewer 两轮复核通过（9 findings 已修复/记录）；本次未复核 review 原文。
4. **spec 处理**：`--skip-specs`，未合并依赖已删除后端的 spec delta；`openspec validate --all` 38/0。