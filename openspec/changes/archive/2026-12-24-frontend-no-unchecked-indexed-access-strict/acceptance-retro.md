# 回溯验收附录：2026-12-24-frontend-no-unchecked-indexed-access-strict

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `14a086a`（tag `frontend-no-unchecked-indexed-access-strict-archived`，feat commit `5f15d4d`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动；`src/` 无未提交 diff）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：13/13（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`npm run gate:full`（含 tsc）、`npm run gate`、`npm run lint`、`npm run contract:check`、`smoke:all` 24 套件、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：归档时受影响定向 14 套件 4 批（现已包含在 `smoke:all` 全量中）、归档时 52 张 `visual:diff --subset`（当前 62 条基线 diff 已通过）、归档时 `gate_check.sh`、review 原文复核。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 记录 `noUncheckedIndexedAccess` 基线（235 errors / 27 文件，含 `exactOptionalPropertyTypes`）与 `gate` / `lint` 基线，并创建 change 四件套（`skip_specs: true`） | `test-results/baseline-noUncheckedIndexedAccess.log`、四件套 | 只读核对 `.openspec.yaml` 含 `skip_specs: true`；四件套存在；基线日志未复核 | 历史（只读核对✓） |
| 2.1 | Mock 层 `src/mock` 8 文件 140 处类型与边界收窄修复（`routes.ts` 53、`assistant.ts` 38、`distribution.ts` 19、`learning.ts` 14 等） | 各文件处数清单 | `npm run gate:full` PASS（tsc 在 `noUncheckedIndexedAccess: true` 下 exit 0）；`npm run lint` 0 诊断；`tool_registry_smoke` / `assistant_smoke` / `learning_smoke` / `creator_flow_smoke` / `asset_library_smoke` / `approval_smoke`（复跑）/ `cost_optimization_smoke` 本次均 PASS | 复跑✓ |
| 2.2 | 组件/工具/hooks/API 8 文件 57 处修复（`lineDiff.ts` 22、`Markdown.tsx` 20 等），LCS 结果与输出顺序不变 | 各文件处数清单 | `npm run gate:full` PASS（tsc 0 error）；`correctness_smoke`、`learning_smoke` 等 PASS；`lineDiff`/`Markdown` 逐行等价未重跑 | 复跑✓（tsc/测试）/历史（等价核对） |
| 2.3 | 页面 `src/pages` 11 文件 38 处修复（`EvaluationPage.tsx` 10、`ProviderModelDrawer.tsx` 8 等） | 各文件处数清单 | `npm run gate:full` PASS（tsc 0 error）；视觉 `--full` 62/62 与 diff PASS | 复跑✓ |
| 2.4 | 开启 `noUncheckedIndexedAccess`（app + node）并确认 `npx tsc -b --force` exit 0（235 errors 清零） | `tsconfig.app.json:25`、`tsconfig.node.json:19` 均 true；tsc exit 0 | 只读核对 `tsconfig.app.json:25`、`tsconfig.node.json:19` 为 `"noUncheckedIndexedAccess": true`；`npm run gate:full` PASS（tsc） | 复跑✓ |
| 3.1 | 同步 `.claude/rules/frontend-code-style.md`（判空 / 迭代 / `find` 后存在性检查 / 正则与解析 `?? ''`）；确认索引与文档无过时断言 | 规则页头改 `npx tsc -b`、类型段新增约定 | `npm run gate` PASS：知识层路径 80 个全部存在、索引一致；规则文本未逐字复核 | 复跑✓（gate）/历史（文本） |
| 3.2 | 静态与同类扫描：无新增 `as` / 非空断言 / `any` / `oxlint-disable`；235 处错误类别清零 | `git diff -U0 -- src` 扫描；命中 `as ScriptBeat` / `params[1] as` 等有注释说明 | `npm run lint` exit 0 无诊断（`no-explicit-any` 为 error）；`npm run gate:full` PASS（tsc 0 error 即 235 处清零）；`git diff` 扫描未重跑 | 复跑✓（lint/tsc）/历史（diff 扫描） |
| 4.1 | `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full` 通过 | 各项 exit 0（2026-12-24） | 2026-12-25/26 `npm run gate:full` PASS、`npm run gate` PASS、`npm run lint` exit 0 | 复跑✓ |
| 4.2 | `npm run smoke`、受影响定向 mock smoke（4 批 14/14）、`npm run contract:check` 通过 | `npm run smoke` 8/8（159.5s）+ 定向 14/14（5/5+3/3+4/4+2/2）；contract PASS | `npm run contract:check` PASS；`smoke:all` 24 套件全通过（含 14 个受影响套件，`retro-smoke-all*.log`） | 复跑✓ |
| 4.3 | 视觉审计 52/52 截图与 `manifest.json`，`visual:diff --subset` 通过 | `visual-no-unchecked-indexed-access` 52/52 + manifest、diff PASS | 2026-12-25 全量视觉 `--full` 62/62 + 基线 diff PASS | 复跑✓ |
| 4.4 | 独立只读 reviewer 审查，findings 落 `test-results/review-frontend-no-unchecked-indexed-access-strict.md` 并处理 | review 文件（本地） | review 文件为 `.gitignore` 本地证据未复核；归档记录保留 | 历史 |
| 4.5 | `evidence.md` 落盘；`gate --change ... --require-complete --require-evidence` 与 `bash scripts/gate_check.sh` 通过 | `evidence.md`、gate exit 0、gate_check 通过 | 归档目录 `evidence.md` 存在；`gate_check.sh` 未重跑 | 历史 |
| 4.6 | 按仓库纪律提交（message 含 change 名）并 `--skip_specs` 归档，打 tag `frontend-no-unchecked-indexed-access-strict-archived`，更新 `PROGRESS.md` 快照 | feat commit、tag、PROGRESS | 只读核对 tag 对应 `14a086a`；feat commit `5f15d4d`；归档目录存在；`skip_specs: true` | 历史（只读核对✓） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run gate:full` | PASS（tsc 在 strict + exactOptionalPropertyTypes + noUncheckedIndexedAccess 下 exit 0） | `test-results/retro-ia-gate-full.log` |
| `npm run gate` | PASS | `test-results/retro-gate-2026-12-26.log` |
| `npm run lint` | exit 0，0 error / 0 warning | `test-results/retro-lint-2026-12-26.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `npm run smoke:all` | 24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + diff PASS | `test-results/retro-ia-visual-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **边界输入语义变化（归档时已披露）**：归档 evidence 列出与真实后端对齐或修复旧崩溃的边界行为——`mock/learning.ts` 成本样本不足 2 个变体返回 `cost_conclusion: null`；`mock/distribution.ts` 无 READY 视频返回 400；`mock/assistant.ts` 缺集/场景/角色时跳过提案；`EpisodeEditorPage` 无已越线段落回落首段；`EvaluationPage` 空趋势显示 Empty。本次未逐条重测这些边界，仅全量套件与视觉通过。
2. **严格选项现已全量开启**：当前 `tsconfig.app.json`/`tsconfig.node.json` 同时含 `strict`、`exactOptionalPropertyTypes`、`noUncheckedIndexedAccess`，`npm run gate:full` 的 tsc 通过同时覆盖三者。
3. **视觉 52→62**：归档时 52/52；当前 HEAD 62/62 + 基线 diff 通过（`frontend-ia-project-shell-phase1` 路由迁移后）。
4. **`membership_identities` 历史失败**：本 change 归档之后、本次 2026-12-25 全量 `smoke:all` 中该套件 PASS（79.4s），未复现归档 evidence（其他 change）所记失败。
