# 回溯验收附录：2026-12-24-frontend-exact-optional-property-strict

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `8905604`（tag `frontend-exact-optional-property-strict-archived`，feat commit `86943f3`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动；`src/` 无未提交 diff）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：13/13（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`npm run gate:full`（含 `tsc -b`）、`npm run gate`、`npm run lint`、`npm run contract:check`、`smoke:all` 24 套件、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：归档时受影响定向 7 套件隔离复跑（已包含在本次 `smoke:all` 中）、归档时 52 张 `visual:diff --subset`（当前 62 条基线 diff 已通过）、归档时 `gate_check.sh`。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 记录 `exactOptionalPropertyTypes` 基线（106 errors / 60 文件：TS2375 87、TS2379 17、TS2322 2）与 `gate` / `lint` 基线，并创建 change 四件套（`skip_specs: true`） | `test-results/baseline-exact-optional.log`、四件套 | 只读核对 `.openspec.yaml` 含 `skip_specs: true`；四件套存在；基线日志未复核 | 历史（只读核对✓） |
| 2.1 | API / types / hooks / mock（`src/types` 3 + `src/api` 6 + `src/hooks` + `src/mock`）类型与构造修复，自有类型显式 `| undefined`、第三方调用点归一化、不改运行时形状 | 各文件改动计数与说明 | `npm run gate:full` PASS（tsc 在 `exactOptionalPropertyTypes: true` 下 exit 0）；`npm run lint` exit 0 无诊断 | 复跑✓ |
| 2.2 | 组件 `src/components` 21 文件自有 props 与第三方 props 调用点修复 | 21 文件改动清单 | `npm run gate:full` PASS（tsc 0 error）；视觉 `--full` 62/62 证明 DOM/渲染无回归 | 复跑✓ |
| 2.3 | 页面 `src/pages` 22 文件自有 props / 第三方 props / 共享数据行类型修复 | 22 文件改动清单 | `npm run gate:full` PASS（tsc 0 error）；视觉 `--full` 62/62 与 diff PASS | 复跑✓ |
| 2.4 | 开启 `exactOptionalPropertyTypes`（app + node）并确认 `npx tsc -b --force` exit 0 | `tsconfig.app.json:24`、`tsconfig.node.json:18` 均 true；tsc exit 0 | 只读核对 `tsconfig.app.json:24`、`tsconfig.node.json:18` 为 `"exactOptionalPropertyTypes": true`；`npm run gate:full` PASS（tsc） | 复跑✓ |
| 3.1 | 同步 `.claude/rules/frontend-code-style.md`（`prop?: T | undefined`、第三方 props 归一化、条件展开前检查属性存在）；确认索引与文档无过时断言 | 规则页头改 `npx tsc -b`、类型段新增约定 | `npm run gate` PASS：知识层路径 80 个全部存在、索引一致；规则文本未逐字复核 | 复跑✓（gate）/历史（文本） |
| 3.2 | 静态与同类扫描：无新增 `as` / 非空断言 / `any` / `oxlint-disable`；106 处错误类别清零 | `git diff -U0 -- src` 扫描、唯一 `as const` 为既有代码 | `npm run lint` exit 0 无诊断（`no-explicit-any` 为 error）；`npm run gate:full` PASS（tsc 0 error 即 106 处清零）；`git diff` 扫描未重跑 | 复跑✓（lint/tsc）/历史（diff 扫描） |
| 4.1 | `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full` 通过 | 各项 exit 0（2026-12-24） | 2026-12-25/26 `npm run gate:full` PASS、`npm run gate` PASS、`npm run lint` exit 0 | 复跑✓ |
| 4.2 | `npm run smoke`、受影响定向 mock smoke、`npm run contract:check` 通过 | `npm run smoke` 8/8（170.7s）+ 定向 7/7（409.8s；首轮 `assistant_smoke` 5s 停止按钮超时后复跑通过）；contract PASS | `npm run contract:check` PASS；`smoke:all` 24 套件全通过（含 7 个受影响套件，`retro-smoke-all*.log`）；归档时 `assistant_smoke` flake 本次未复现（40.8s PASS） | 复跑✓ |
| 4.3 | 视觉审计 52/52 截图与 `manifest.json` | `visual-frontend-exact-optional-property-strict` 52/52 + manifest | 2026-12-25 全量视觉 `--full` 62/62 + 基线 diff PASS | 复跑✓ |
| 4.4 | 独立只读 reviewer 审查，findings 落 `test-results/review-frontend-exact-optional-property-strict.md` 并处理（第 1 轮「可修后通过」） | review 文件（本地） | review 文件为 `.gitignore` 本地证据未复核；归档记录保留 | 历史 |
| 4.5 | `evidence.md` 落盘；`gate --change ... --require-complete --require-evidence` 与 `bash scripts/gate_check.sh` 通过 | `evidence.md`、gate exit 0（13/13）、gate_check 通过 | 归档目录 `evidence.md` 存在；`gate_check.sh` 未重跑 | 历史 |
| 4.6 | 按仓库纪律提交（message 含 change 名）并 `--skip_specs` 归档，打 tag `frontend-exact-optional-property-strict-archived`，更新 `PROGRESS.md` 快照 | feat commit、tag、PROGRESS | 只读核对 tag 对应 `8905604`；feat commit `86943f3`；归档目录存在；`skip_specs: true` | 历史（只读核对✓） |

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

1. **范围外遗留已接续**：归档 evidence 注明 P2 `noUncheckedIndexedAccess` 为 non-goal，后续 `frontend-no-unchecked-indexed-access-strict`（feat `5f15d4d`）已开启并收口；当前 `tsconfig.app.json:24-25` 同时含两项严格选项，`npm run gate:full` 通过同时证明两者生效。
2. **归档时 89 条 lint warning 已清零**：归档时 `npm run lint` 0 error / 0 warning 的记录是在 `no-explicit-any` / `only-export-components` 收口之后（exact-optional 在两者之后实施），本次复核一致。
3. **历史 flake 保留记录**：归档时定向首轮 `assistant_smoke` 等待「停止」按钮 5s 超时（6/7）后单跑与隔离复跑通过；本次 `assistant_smoke` 40.8s PASS，未复现。
4. **语义未变**：本 change 不改运行时形状与序列化、不改端点/字段/权限/错误码；`contract:check` PASS 与视觉 62/62 与归档结论一致。
