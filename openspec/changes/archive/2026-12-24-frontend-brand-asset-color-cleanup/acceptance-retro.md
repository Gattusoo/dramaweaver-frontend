# 回溯验收附录：2026-12-24-frontend-brand-asset-color-cleanup

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `57cdc50`（tag `frontend-brand-asset-color-cleanup-archived`，feat commit `a9e9206`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动；`src/` 无未提交 diff）上执行，测试/文档脚本有本次会话未提交改动。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失；`下线` = 对象已下线。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：12/12（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`npm run gate`（含 `checkStaticBrandAssets` 成功 note）、`npm run lint`、`npm run gate:full`、`npm run contract:check`、`smoke:all` 24 套件、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：静态资产负向回归 8 组（`test-results/gate-brand-negative.log`，历史）、浏览器校验（`test-results/brand-assets-browser.log`，历史）、归档时 `gate_check.sh` 组合命令（历史）。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 记录静态品牌资产基线（旧 theme-color / 旧 favicon / 无引用 icons.svg / gate PASS）并建 change 四件套（`skip_specs: true`） | `test-results/baseline-brand-assets.log`（本地）、change 四件套 | 只读核对：`.openspec.yaml` 含 `skip_specs: true`；四件套在归档目录；基线日志为 `.gitignore` 本地证据未复核 | 历史（只读核对✓） |
| 2.1 | `index.html` `theme-color` 一致等于 `--sp-color-bg` / `tokens.ts background`（`#121316`），gate 检查通过 | `index.html:7`、浏览器校验 `brand-assets-browser.log` | 只读 `index.html:7` 为 `<meta name="theme-color" content="#121316" />`；`npm run gate` PASS，note「静态品牌资产：theme-color 与 --sp-color-bg 一致，静态 SVG 仅用核心调色板 6 位 hex 且无渐变/滤镜」（`test-results/retro-gate-2026-12-26.log`）；浏览器校验未重跑 | 复跑✓（浏览器校验历史） |
| 2.2 | `public/favicon.svg` 为 32×32 平色胶片板品牌标识（复用 `BrandMark` 路径与核心调色板），无渐变/滤镜/display-p3，`/favicon.svg` 可访问 | favicon 文件、`brand-favicon-preview.png` 目检、HTTP 200 | 只读核对文件存在；`npm run gate` 静态品牌资产检查 PASS（同上日志）；旧紫色/渐变特征由该 gate 覆盖；浏览器预览与 HTTP 200 未重跑 | 复跑✓（静态）/历史（浏览器） |
| 2.3 | `public/icons.svg` 已删除且全仓无代码/配置/测试引用 | 已删除、`git grep icons.svg` 仅文档提及 | 只读核对 `ls public/icons.svg` 不存在，`public/` 下为 `favicon.svg`、`inspiration/`、`mock/`；gate 全项 PASS | 复跑✓（只读核对） |
| 3.1 | `scripts/quality_gate.mjs` 新增 `checkStaticBrandAssets()`（theme-color 同步 / 静态 SVG 调色板白名单 / favicon 存在性 error），负向回归 8 组 exit 1 | `quality_gate.mjs`、`gate-brand-negative.log` 8 组 | 只读核对 `grep -c checkStaticBrandAssets scripts/quality_gate.mjs` = 2（定义+调用）；`npm run gate` PASS 含对应 note；负向回归 8 组未重跑 | 复跑✓（正向）/历史（负向） |
| 3.2 | `.claude/rules/frontend-ui.md` 同步静态资产约定与 `paths`；索引一致；无旧紫色/icons.svg 残留 | 规则文档、索引一致 | `npm run gate` PASS（import 分层 169 文件 / 0 违规、索引一致、知识层路径 80 个全部存在）；旧紫色 grep 未重跑 | 复跑✓（gate）/历史（grep） |
| 4.1 | `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full` 通过 | `tsc-brand-impl.log`、`lint-brand-impl.log`、`gate-brand-impl.log`、`gate-full-brand-impl.log` | 2026-12-25 `npm run gate:full` PASS（`retro-ia-gate-full.log`，含 tsc/lint/build/索引回归/openspec validate）；2026-12-26 `npm run gate` PASS、`npm run lint` exit 0 无诊断（`retro-gate-2026-12-26.log`、`retro-lint-2026-12-26.log`） | 复跑✓ |
| 4.2 | `npm run smoke`、`npm run contract:check` 通过；真实后端 N/A 说明成立（仅静态资产与 gate 脚本） | `smoke-core-brand-impl.log` 8/8、`contract-brand-impl.log` | `npm run contract:check` PASS（`retro-ia-contract.log`）；`smoke:all` 24 套件全通过（`approval_smoke` 首轮 65/66 失败后单套件复跑 PASS；`asset_library_smoke`/`creator_flow_smoke` 补跑 PASS，见 §3）；真实后端 N/A 成立 | 复跑✓ |
| 4.3 | 视觉审计全路由通过 + `manifest.json`、`visual:diff --subset` 通过；浏览器校验 theme-color 与 `/favicon.svg` 可访问 | 52/52 + manifest + `visual:diff --subset` PASS（未改基线）+ 浏览器校验 | 2026-12-25 全量视觉 `--full` **62/62**（路由已扩至 31 路由×2）+ `visual:diff` PASS（基线 62 条一致，`retro-ia-visual-full.log`/`retro-ia-visual-diff.log`）；浏览器校验未重跑 | 复跑✓（视觉）/历史（浏览器校验） |
| 4.4 | 独立只读 reviewer 3 轮审查，findings 落 `test-results/review-frontend-brand-asset-color-cleanup.md` 并处理 | review 文件 3 轮记录（本地） | review 文件为 `.gitignore` 本地证据，本次未复核原文；归档 `tasks.md` 4.4/`evidence.md` 记录结论保留 | 历史 |
| 4.5 | `evidence.md` 落盘；`gate --change ... --require-complete --require-evidence` 与 `bash scripts/gate_check.sh` 通过 | `gate-change-brand.log`、`gate-check-brand.log` | 归档目录 `evidence.md` 存在（已归档 change 不再跑 `--change` 门禁）；`gate_check.sh` 未重跑 | 历史 |
| 4.6 | 按仓库纪律提交（message 含 change 名）并 `--skip-specs` 归档，打 tag `frontend-brand-asset-color-cleanup-archived`，更新 `PROGRESS.md` 快照 | feat commit、tag、归档目录、PROGRESS | 只读核对 `git log -1 --format=%h frontend-brand-asset-color-cleanup-archived` = `57cdc50`；feat commit `a9e9206`；归档目录存在；`skip_specs: true` | 历史（只读核对✓） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run gate` | PASS（含静态品牌资产 note；raw colors 115 total / 0 bypass / 0 files） | `test-results/retro-gate-2026-12-26.log` |
| `npm run lint` | exit 0（0 error / 0 warning） | `test-results/retro-lint-2026-12-26.log` |
| `npm run gate:full` | PASS（tsc/lint/build/索引回归/openspec validate） | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS（7 组字段全对齐） | `test-results/retro-ia-contract.log` |
| `npm run smoke:all` | 24 套件：首轮 21 套 PASS + `approval_smoke` 65/66 FAIL（会话中断于第 23 套件）；补跑：`approval_smoke` PASS（84.3s）、`asset_library_smoke` PASS（58.3s）、`creator_flow_smoke` PASS（157.5s） | `test-results/retro-smoke-all.log`、`retro-smoke-all-rest.log`、`retro-smoke-all-creator.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 | `test-results/retro-ia-visual-full/` + `retro-ia-visual-full.log` |
| `node tests/visual_diff.mjs --current test-results/retro-ia-visual-full` | PASS（基线 62 条一致） | `test-results/retro-ia-visual-diff.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出（与 `gate:full` 内一致） |

## 4. 本次回溯发现（不追认、不掩盖）

1. **视觉审计规模变化**：归档时视觉审计为 52 张（26 路由×2）；当前 HEAD 路由表经 `frontend-ia-project-shell-phase1` 迁移后为 31 路由×2 = 62 张，基线 `tests/visual-baseline.json` 共 62 条。本次 `--full` 62/62 与基线 diff 均通过，覆盖范围大于归档时。
2. **范围外遗留已由后续 change 接续**：本 change 归档时明确把旧紫色残留范围限定为 `src/**` 之外另立 change（见归档 evidence「未完成 / 风险」），后续 `frontend-color-token-cleanup`（`src/**`）与本 change（`index.html`/`public`）均已归档，`npm run gate` 现同时覆盖两者。
3. **负向回归未重跑**：`checkStaticBrandAssets` 的 8 组负向用例（legacy_assets / commented_only_meta / favicon_bad_colors 等）本次未重新逐组构造；正向 gate PASS 只证明当前仓库资产合规，不重复证明负向分支仍生效（历史证据保留）。
4. **gate 当前总览（2026-12-26）**：raw colors 115 total / 0 bypass / 0 files；raw rgba 63 total / 0 bypass；token mismatches 0；import layering 169 files / 0 violations；popconfirm 0 direct / 6 files via AsyncPopconfirm；harness integrity 18 parts / 0 missing；索引一致。
