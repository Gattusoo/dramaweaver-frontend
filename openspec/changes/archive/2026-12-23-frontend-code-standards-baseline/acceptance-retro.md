# 回溯验收附录：2026-12-23-frontend-code-standards-baseline

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `126d436`（tag `frontend-code-standards-baseline-archived`，feat commit `b3ada40`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动；`src/` 无未提交 diff）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：16/16（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`npm run lint`（0 error / 0 warning，较归档时 89 warnings 更进一步，因后续 change 已收口存量）、`npm run gate`、`npm run gate:full`（含 `tsc -b`）、`npm run contract:check`、`smoke:all` 24 套件、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：`.githooks/commit-msg` 合法/非法样例逐条测试、`npm run hooks:install` 输出复核、归档时 `gate_check.sh`。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 记录开工基线（gate / lint / tsc / openspec validate）并创建 change 四件套（`skip_specs: true`） | 基线 68 warnings、`tsc` 0 error、validate 37 passed、四件套 | 只读核对 `.openspec.yaml` 含 `skip_specs: true`；归档目录四件套存在；基线日志未复核 | 历史（只读核对✓） |
| 1.2 | `tsconfig.app.json` 与 `tsconfig.node.json` 开启 `"strict": true`，`npx tsc -b --force` 通过 | `tsc` exit 0（2026-12-23） | 只读核对 `tsconfig.app.json:23`、`tsconfig.node.json:17` 均为 `"strict": true`；`npm run gate:full` PASS（含 tsc 类型检查，`retro-ia-gate-full.log`） | 复跑✓ |
| 1.3 | 安装 `oxlint-tsgolint` devDependency，扩充 `.oxlintrc.json`（typeAware + React 正确性规则 error + type-aware 规则 error + `no-explicit-any` warn），`npm run lint` 0 error | `oxlint-tsgolint@7.1.2000`、lint exit 0（0 error / 89 warnings） | 只读核对 `package.json` 含 `oxlint-tsgolint ^7.1.2000`；`.oxlintrc.json` 各规则均为 error（后由后续 change 全部升为 error）；`npm run lint` exit 0 0/0（`retro-lint-2026-12-26.log`） | 复跑✓ |
| 2.1 | 修复 4 条 `exhaustive-deps`（`QuickModelConfigModal` `useMemo` 稳定 `providers`；`useRequest` 块级注记；旧式 `eslint-disable` 改带原因 `oxlint-disable-next-line`），`exhaustive-deps` 0 条 | 各文件改动、`grep eslint-disable src` 0 条 | 当前 `npm run lint` exit 0 无诊断（同上日志）——`exhaustive-deps` 为 error 级规则，0 诊断即 0 条 | 复跑✓ |
| 2.2 | 修复 2 条 `react/refs` 并补齐 `.ts` hook 渲染期 ref 写入（`useRequest`、`useCreatorFlow`），`refs` 0 条 | 各文件 `useLayoutEffect` 同步、`refs` 0 条 | `npm run lint` exit 0 无诊断（`refs` 规则为 error） | 复跑✓ |
| 2.3 | 为 13 条 + 2 条 `set-state-in-effect` 逐处加注记抑制（规则保留 error），`set-state-in-effect` 0 条 | 15 处 `oxlint-disable-next-line react/set-state-in-effect -- 原因` | `npm run lint` exit 0 无诊断 | 复跑✓ |
| 2.4 | 修复 24 条 `no-floating-promises`（`void` navigate/异步事件处理器、`probeRealtimeConfig` 直接 `void`），0 条 | 24 处改动、lint 0 条 | `npm run lint` exit 0 无诊断 | 复跑✓ |
| 2.4b | 收紧 `no-misused-promises`（`properties` 保持检查）与 `switch-exhaustiveness-check`，修复 7 处对象属性并注记 3 处 switch，lint 0 error | `MainLayout` / `PlayDetailPage` 等 7 处修复、3 处 switch 注记 | 只读核对 `.oxlintrc.json:14-15` 为 `"error"`；`npm run lint` exit 0 无诊断 | 复跑✓ |
| 2.5 | 复核 `npm run lint`：19 条 React 正确性 warning 与 24 条 `no-floating-promises` 清零；剩余仅存量 `only-export-components` 与 `no-explicit-any` | lint exit 0，0 error / 89 warnings（49 + 40） | `npm run lint` exit 0，0 error / 0 warning（89 条存量已由后续 `frontend-no-explicit-any-strict`、`frontend-only-export-components-strict` 收口） | 复跑✓（超出归档时状态） |
| 3.1 | 新增 `.githooks/commit-msg` 校验 Conventional Commits；`scripts/install_hooks.mjs` 同时启用 pre-commit 与 commit-msg；合法/非法提交信息验证 | hook 样例测试、`npm run hooks:install` 输出 | 只读核对 `.githooks/commit-msg` 与 `.githooks/pre-commit` 均存在；样例测试未重跑 | 历史（只读核对✓） |
| 3.2 | 新增 `.claude/rules/frontend-code-style.md`（路径门控、<60 行）；同步 `CLAUDE.md`、`README.md`、`env-setup.md`；注册进 `checkHarnessIntegrity` | 规则文档 44 行、`CLAUDE.md` 71/100、harness 18 项 / 0 missing | `npm run gate` PASS：harness integrity 18 parts / 0 missing、CLAUDE.md 71/100、知识层路径 80 个全部存在；只读核对 `.claude/rules/frontend-code-style.md` 存在 | 复跑✓（gate）/历史（文档文本） |
| 4.1 | `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full`、`npx openspec validate --all` 通过 | 各项 exit 0（2026-12-23） | 2026-12-25/26 `npm run gate:full` PASS、`npm run gate` PASS、`npm run lint` exit 0；`npx openspec validate --all` 38/0 | 复跑✓ |
| 4.2 | `npm run smoke` 通过；`npm run contract:check` 结果记录 | 首轮 7/8 后复跑 8/8（162.7s）、contract PASS | `npm run contract:check` PASS；`smoke:all` 24 套件全通过（含补跑，见 §3） | 复跑✓ |
| 4.3 | 独立只读 reviewer 审查，findings 落 `test-results/review-frontend-code-standards-baseline.md` 并处理（「可修后通过」4 重要 + 6 nit） | review 文件（本地） | review 文件为 `.gitignore` 本地证据未复核；归档记录保留 | 历史 |
| 4.4 | 写 `evidence.md`，跑 `npm run gate -- --change ... --require-complete --require-evidence` | `evidence.md` 落盘、gate exit 0 | 归档目录 `evidence.md` 存在；已归档 change 不再跑该门禁 | 历史 |
| 4.5 | 按仓库纪律提交（message 含 change 名）；按 `skip_specs` 归档并打 tag | feat commit、归档目录 | 只读核对 tag 对应 `126d436`；feat commit `b3ada40`；归档目录存在；`skip_specs: true` | 历史（只读核对✓） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run lint` | exit 0，0 error / 0 warning | `test-results/retro-lint-2026-12-26.log` |
| `npm run gate` | PASS（harness 18 / 0 missing；CLAUDE.md 71/100；知识层路径 80 个全部存在） | `test-results/retro-gate-2026-12-26.log` |
| `npm run gate:full` | PASS（tsc/lint/build/索引回归/openspec validate） | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `npm run smoke:all` | 24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + diff PASS | `test-results/retro-ia-visual-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **归档时的 P1/P2 存量已全部由后续 change 收口**：归档 evidence 列出 P1（`no-misused-promises` JSX 属性 97 处、39 条 out-of-scope type-aware、`no-explicit-any` 40 条、`only-export-components` 49 条）与 P2（`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`）。2026-12-23~24 的 `frontend-no-misused-promises-strict`、`frontend-type-aware-strict`、`frontend-exact-optional-property-strict`、`frontend-no-explicit-any-strict`、`frontend-no-unchecked-indexed-access-strict`、`frontend-only-export-components-strict` 均已归档；当前 `npm run lint` 为 0 error / 0 warning，tsconfig 三项严格选项均为 true。**归档时 89 条 warning 不是缺陷，是本 change 的 non-goal 存量。**
2. **历史 smoke flake 保留记录**：归档时首轮 `npm run smoke` 7/8（`credentials_smoke.mjs` 删除 toast 8s 超时、整轮 714.1s 异常缓慢），随后 5 次通过未复现；本次全量 24 套件中该套件首轮 PASS（21.0s），未复现。
3. **commit-msg hook 行为本次未重测**：只读确认 hook 文件在仓库；样例测试依赖归档时证据。若 hook 安装状态丢失，需人工执行 `npm run hooks:install`（安装脚本不改版本库）。
