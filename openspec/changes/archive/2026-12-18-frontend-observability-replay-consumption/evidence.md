# Gate 报告：frontend-observability-replay-consumption

**范围**：清理过时规划——按后端 D-036（2026-12-16）将本 change 标记 superseded 并归档；不实施任何前端代码。
**验证状态**：superseded（未实施，无需 mock / 真实后端 / 视觉验证）；后端依赖 `2026-11-29-backend-harness-observability` 已被后端 D-036 废弃并删除目录（`92a5c07`，恢复点 `532f839`），其规划的 `/replay` 与 metrics API 不存在。
**review**：独立只读 code-reviewer 第 1 轮「可修后通过」（9 findings，均已修复/记录；第二轮复核：**通过**，2026-12-18，findings 见 `test-results/review-planning-cleanup-2026-12-18.md`）。
**变更文件**：`openspec/changes/frontend-observability-replay-consumption/`（proposal/tasks 加 superseded 标注、tasks 未实施项改 `[-]`、新增 evidence.md；归档至 `openspec/changes/archive/2026-12-18-frontend-observability-replay-consumption/`）；无 `src/` 改动；附带更新 `frontend-ia-project-shell-phase2`（tasks 依赖引用与阶段状态）与 `frontend-ia-project-shell-phase3`（design/tasks/proposal/spec 审批与运行摘要引用）。
**契约**：N/A（无实现；`/replay` / metrics API 不存在）。现存运行侧 API 为 `2026-11-29-backend-harness-event-journal`（已归档）的 `GET /api/assistant/runs/{run_id}/`、`/events/?after_seq=`、`/stream/`；如需消费另立 change。
**测试**：
- `npx openspec validate --all`（2026-12-18）：exit 0，`Totals: 42 passed, 0 failed`，仅既有 WARNING
- `npm run gate:full`（2026-12-18）：tsc / lint / build / 代码索引回归 / openspec validate 全通过；WARN 仅既有 2 条原始色值
- `npm run gate -- --change frontend-observability-replay-consumption --require-complete --require-evidence`（2026-12-18）：exit 0，`change frontend-observability-replay-consumption: 0/0（未完成 0）`（`[-]` 不计任务；原 15 项明确不适用），WARN 仅既有 2 条原始色值
- 归档后复核（2026-12-18）：`npx openspec archive frontend-observability-replay-consumption --skip-specs -y` exit 0（归档为 `2026-12-18-frontend-observability-replay-consumption`）；`npx openspec list --json` 不再列出本 change（active 13）；`npx openspec validate --all` exit 0，`Totals: 40 passed, 0 failed`；`npm run gate` exit 0，archived 30（未完成任务 0），WARN 仅既有 2 条原始色值
- mock smoke / 真实后端 / 视觉：N/A（superseded，未实施）
**同类扫描**：全仓 grep `frontend-observability-replay-consumption`、`observability-replay` 引用；`src/` 0 命中；已同步 IA phase2/phase3 依赖/槽位说明；无代码索引影响（`npm run gate` 代码索引一致）。
**归档方式**：`--skip-specs`。`frontend/observability-replay-consumption` spec delta 所依据的后端能力已删除，合并会把不存在的能力写入主 spec。
**归档例外（skill §5.3）**：原因——后端 D-036 删除依赖并废弃 `/replay` 与 metrics API；owner——产品/架构重新裁决（见 `docs/engineering/reference/backend-frontend-alignment.md` §7）；截止日期——不适用（无计划实施，重新立项须另开 change）。
**未完成 / 风险**：原 15 项任务均未实施且不再计划实施（`[-]` = 不适用，保留原文供追溯）；运行摘要 / journal 展示需求如出现，另立消费 `/runs/{run_id}` 的 change。
**下一步**：维持 superseded；如需回放/指标，先重新走需求澄清与后端规划。
