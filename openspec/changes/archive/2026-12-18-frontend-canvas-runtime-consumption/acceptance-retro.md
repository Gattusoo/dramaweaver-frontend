# 回溯验收附录：2026-12-18-frontend-canvas-runtime-consumption

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为该 **superseded（未实施）** change 补写事后验收口径与当前复验结果。
> 验收对象版本：commit `ba08459`（docs 标注 superseded，**无归档 tag**，见 §4）；归档目录 `openspec/changes/archive/2026-12-18-frontend-canvas-runtime-consumption/`（`--skip-specs`）。复验在 2026-12-25/26 的 HEAD `d99291d` 上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失；`下线` = 对象未实施/已废弃。**superseded 口径：本 change 未实施任何前端代码，验收标准按「未实施 + 标注/清理到位」判定，不做原功能复跑。**
> **结论：superseded（未实施）**——所依赖的后端 `2026-11-29-backend-harness-canvas-protocol` / `2026-11-29-backend-harness-canvas-web-runtime` 已被后端 D-036（2026-12-16）废弃并删除（恢复点 `532f839`）。

## 1. 总览

- 任务：19 项全部 `[-]`（不适用/未实施），非 `[x]`；archived 未完成任务统计为 0（`[-]` 不计任务）。
- 本 change 不是功能交付：仅按后端 D-036 把过时规划标注 superseded 并归档（proposal/tasks 加 superseded 标注、未实施项改 `[-]`、新增 `evidence.md`），无 `src/` 改动。
- 本次复验：`npx openspec validate --all` 38 passed / 0 failed；`npm run gate` PASS（archived 43 / 未完成任务 0、索引一致）；`npm run gate:full` PASS；`grep -rn "canvas-runtime\|canvasRuntime" src` 0 命中（确认无残留实现/引用）。
- 不适用：mock / 真实后端 / 视觉验证（superseded，未实施）。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（superseded 口径） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 不适用（未实施）：原任务为读取两份后端 change 契约并形成差异清单；现依赖已废弃 | `[-]`；tasks 头部 superseded 标注 + `evidence.md` | `openspec validate --all` 38/0；gate archived 未完成任务 0 | 下线 |
| 1.2 | 不适用（未实施）：原任务为新增 `src/types/canvasRuntime.ts`；当前 `src/` 无该文件 | `[-]`；`grep canvasRuntime src` 0 命中 | 同上（grep 0 命中） | 下线 |
| 1.3 | 不适用（未实施）：原任务为新增 `src/api/canvasRuntime.ts`；当前 `src/` 无该文件 | `[-]`；grep 0 命中 | 同上 | 下线 |
| 1.4 | 不适用（未实施）：原任务为 mock 路由与运行状态机；当前 mock 无 canvas runtime 路由 | `[-]`；grep 0 命中 | 同上 | 下线 |
| 2.1 | 不适用（未实施）：原任务为 `CanvasNode`→React Flow node 映射 | `[-]` | 同上 | 下线 |
| 2.2 | 不适用（未实施）：原任务为 `CANVAS_OPS` 提案预览 | `[-]` | 同上 | 下线 |
| 2.3 | 不适用（未实施）：原任务为 409 `stale_canvas` 冲突展示 | `[-]` | 同上 | 下线 |
| 2.4 | 不适用（未实施）：原任务为检查点/撤销入口 | `[-]` | 同上 | 下线 |
| 3.1 | 不适用（未实施）：原任务为运行浮层状态/进度/失败节点 | `[-]` | 同上 | 下线 |
| 3.2 | 不适用（未实施）：原任务为进度事件合并/乱序收敛 | `[-]` | 同上 | 下线 |
| 3.3 | 不适用（未实施）：原任务为失败节点定位与取消按钮权限 | `[-]` | 同上 | 下线 |
| 3.4 | 不适用（未实施）：原任务为刷新后重新 attach（`after_seq` 重建） | `[-]` | 同上 | 下线 |
| 4.1 | 不适用（未实施）：原任务为多标签/多设备只读订阅 | `[-]` | 同上 | 下线 |
| 4.2 | 不适用（未实施）：原任务为取消操作权限与 403/404/409 原因展示 | `[-]` | 同上 | 下线 |
| 4.3 | 不适用（未实施）：原任务为无 PTY/本地文件系统依赖约束 | `[-]` | 同上 | 下线 |
| 5.1 | 不适用（未实施）：原任务为 mock smoke 断线重连/进度合并等 | `[-]` | 同上 | 下线 |
| 5.2 | 不适用（未实施）：原任务为真实后端 smoke（依赖 canvas API，已不存在） | `[-]` | 同上 | 下线 |
| 5.3 | 不适用（未实施）：原任务为 `build`/`lint`/`openspec validate` 门禁 | `[-]`；`evidence.md` 记录 2026-12-18 `gate:full` 通过 | 本次 `gate:full` PASS、`openspec validate --all` 38/0 | 下线 |
| 5.4 | 不适用（未实施）：原任务为更新 tasks 计数/依赖状态与视觉审计三张图 | `[-]`；`evidence.md` 记录 tasks 已改 `[-]`、依赖状态已同步 | gate archived 43 / 未完成任务 0；无视觉专项图（不适用） | 下线 |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run gate` | PASS（archived 43 / 未完成任务 0；索引一致） | `test-results/retro-gate-2026-12-26.log` |
| `npm run gate:full` | PASS（tsc/lint/build/索引回归/openspec validate） | `test-results/retro-ia-gate-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |
| `grep -rn "canvas-runtime\|canvasRuntime" src` | 0 命中 | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **缺少归档 tag（流程偏差）**：`git tag -l "frontend-canvas-runtime-consumption-archived"` 无输出（与 `observability-replay-consumption` 等 superseded change 同批缺失）；归档目录与 commit `ba08459` 在，不补打 tag。
2. **归档例外（skill §5.3）**：归档 evidence 记录原因——后端 D-036 删除依赖并后置画布运行时；owner——产品/架构重新裁决（见 `docs/engineering/reference/backend-frontend-alignment.md` §7）；无计划实施，重新立项须另开 change。
3. **`--skip-specs` 归档**：`frontend/canvas-runtime-consumption` spec delta 所依据的后端能力已删除，未合并入主 spec；`openspec/specs` 不应含该 capability（本次未逐字核对主 spec 清单，validate 38/0 通过）。
4. **无 review 修复项遗漏在代码中**：归档时为纯文档清理，独立 reviewer 复核通过；本次无 `src/` 改动需要复核。
