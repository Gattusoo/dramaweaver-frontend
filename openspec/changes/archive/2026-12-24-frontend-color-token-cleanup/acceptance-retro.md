# 回溯验收附录：2026-12-24-frontend-color-token-cleanup

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `a773748`（tag `frontend-color-token-cleanup-archived`，feat commit `9f66089`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动；`src/` 无未提交 diff）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：13/13（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`npm run gate --strict-colors`（等价于 `npm run gate`，`package.json` 已带该 flag）、`npm run lint`、`npm run gate:full`、`npm run contract:check`、`smoke:all` 24 套件、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：归档时 `gate_check.sh` 组合命令、归档时 52 张视觉基线 diff 逐项核验（当前 62 条基线已通过）。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 记录颜色绕过基线（hex 91 处/17 文件、rgba 89 处/12 文件，`--strict-colors` exit 1）与 `gate` 基线，并建 change 四件套（`skip_specs: true`） | `test-results/baseline-color-strict.log`、`color-occurrences-baseline.txt`、开工 HEAD `14a086a`、四件套 | 只读核对 `.openspec.yaml` 含 `skip_specs: true`；基线日志为本地忽略证据未复核 | 历史（只读核对✓） |
| 2.1 | `src/index.css` 增补全局语义/半透明令牌；`src/theme/tokens.ts` 增补 JS 分类色与渐变调色板；仅保留有消费方的令牌 | `index.css :root` 新令牌、`tokens.ts` 新调色板、review 后删 4 项未使用令牌 | 间接验证：`npm run gate` PASS（token mismatches 0；raw colors 115 total 全部为 token 定义 / 绕过 0；raw rgba 63 total 全部为 token 定义 / 绕过 0，`retro-gate-2026-12-26.log`） | 复跑✓（gate 间接） |
| 2.2 | 13 个 CSS 文件原始色值替换为令牌（消除基线 135 处绕过）；替换值与原值等价 | 13 CSS 文件替换清单与逐文件计数（`index.css` 5 … `public.css` 42） | `npm run gate --strict-colors` PASS：绕过 hex 0 / rgba 0，无绕过文件（同上日志） | 复跑✓ |
| 2.3 | 7 个 TS/TSX 文件原始色值替换（消除基线 45 处绕过），SVG fill/内联样式改 CSS 变量，无行为变化 | 7 文件替换清单（`MainLayout` 3 … `publicTheme` 18） | `npm run gate --strict-colors` PASS：绕过 0（同上日志）；`npm run gate:full` PASS（tsc/build/build 通过，`retro-ia-gate-full.log`） | 复跑✓ |
| 2.4 | `node scripts/quality_gate.mjs --strict-colors` exit 0（hex/rgba 绕过 0）；`npx tsc -b --force`、`npm run lint` 通过 | `strict-colors-color-impl.log`、`tsc` exit 0、lint 0 error/0 warning | 2026-12-26 `npm run gate` PASS（含 `--strict-colors`，绕过 0）；`npm run gate:full` PASS（tsc ✓）；`npm run lint` exit 0 0/0（`retro-lint-2026-12-26.log`） | 复跑✓ |
| 3.1 | `package.json` 的 `gate` / `gate:full` 启用 `--strict-colors`；同步 `.claude/rules/frontend-ui.md` 与 CI 注释；`npm run index` 刷新索引 | `package.json` 改动、规则文档、索引 | 只读核对：`npm run gate` 实际调用 `node scripts/quality_gate.mjs --strict-colors`（日志首行）；`npm run gate` PASS 含索引一致 | 复跑✓（只读+gate） |
| 3.2 | 同类扫描：无 `var(--x, #fallback)` 新规避、无 6 位 hex/rgba 绕过残留、替换值逐一相等、活知识无过时断言 | `git diff` 扫描、gate 绕过 0、token 同步 0 mismatch | `npm run gate` PASS：token mismatches 0、绕过 0、知识层路径 80 个全部存在；`git diff` 逐行扫描未重跑 | 复跑✓（gate）/历史（diff 扫描） |
| 4.1 | `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full` 通过 | `gate-full-color-impl.log`、`tsc`、`lint`、`gate` | 2026-12-25/26 `npm run gate:full` PASS、`npm run gate` PASS、`npm run lint` exit 0（同上日志） | 复跑✓ |
| 4.2 | `npm run smoke`、`npm run contract:check` 通过 | `smoke-core-color-impl.log` 8/8、`contract-color-impl.log` | `npm run contract:check` PASS（`retro-ia-contract.log`）；`smoke:all` 24 套件全通过（`approval_smoke` 首轮 flake→复跑 PASS；`asset_library_smoke`/`creator_flow_smoke` 补跑 PASS，见 §3） | 复跑✓ |
| 4.3 | 视觉审计 52/52 + `manifest.json`、`visual:diff --subset` 通过 | `visual-color-token-cleanup` 52/52 + manifest、`visual-color-token-cleanup-diff.log` | 2026-12-25 全量视觉 `--full` 62/62 + `visual:diff` PASS（基线 62 条一致，路由扩至 31×2） | 复跑✓ |
| 4.4 | 独立只读 reviewer 审查（结论「通过」，1 nit），findings 落 `test-results/review-frontend-color-token-cleanup.md` 并处理 | review 文件（本地） | review 文件为 `.gitignore` 本地证据未复核；归档 `tasks.md`/`evidence.md` 记录保留（nit 已删 4 个未使用令牌并重跑） | 历史 |
| 4.5 | `evidence.md` 落盘；`gate --change ... --require-complete --require-evidence` 与 `bash scripts/gate_check.sh` 通过 | `gate-change-color.log`、`gate-check-color.log` | 归档目录 `evidence.md` 存在；`gate_check.sh` 未重跑 | 历史 |
| 4.6 | 按仓库纪律提交（message 含 change 名）并 `--skip-specs` 归档，打 tag `frontend-color-token-cleanup-archived`，更新 `PROGRESS.md` 快照 | feat commit、tag、归档目录、PROGRESS | 只读核对 tag 对应 `a773748`；feat commit `9f66089`；归档目录存在；`skip_specs: true` | 历史（只读核对✓） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run gate`（= `quality_gate.mjs --strict-colors`） | PASS（raw colors 115 total / 0 bypass / 0 files；raw rgba 63 total / 0 bypass；token mismatches 0） | `test-results/retro-gate-2026-12-26.log` |
| `npm run lint` | exit 0（0 error / 0 warning） | `test-results/retro-lint-2026-12-26.log` |
| `npm run gate:full` | PASS（tsc/lint/build/索引回归/openspec validate） | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS（7 组字段全对齐） | `test-results/retro-ia-contract.log` |
| `npm run smoke:all` | 24 套件全通过（含补跑，见 brand-asset 附录 §3） | `test-results/retro-smoke-all*.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 | `test-results/retro-ia-visual-full/` + `.log` |
| `node tests/visual_diff.mjs --current test-results/retro-ia-visual-full` | PASS | `test-results/retro-ia-visual-diff.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **范围外残留已由后续 change 接续**：本 change 归档时明确 `index.html` theme-color 与 `public/*.svg` 不在 `src/**` gate 扫描范围、另立 change；后续 `frontend-brand-asset-color-cleanup`（feat `a9e9206`）已收口，当前 `npm run gate` 同时通过颜色令牌检查与静态品牌资产检查。
2. **视觉审计规模变化**：归档时 52 张（26 路由×2）；当前 HEAD 为 62 张（31 路由×2，`frontend-ia-project-shell-phase1` 迁移后），本次 `--full` 62/62 与基线 diff 通过。
3. **归档时 `--strict-colors` 的出口状态**：归档 evidence 记录绕过已清零后 `checkRawColors` 在绕过为 0 时输出 note 不再留颜色 warning；本次 `npm run gate` 实测 notes 中确为「原始十六进制颜色 115 次（全部为 token 定义），组件/样式绕过 0 次」与对应 rgba note，与归档一致。
