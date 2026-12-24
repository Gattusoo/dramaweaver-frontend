# Tasks

## 1. 基线、变更准备

- [x] 1.1 记录颜色绕过基线（hex 91 / 17 文件、rgba 89 / 12 文件；`--strict-colors` exit 1）与 `npm run gate` 开工基线，并创建 change 四件套。
  - 证据（2026-12-24）：`node scripts/quality_gate.mjs --strict-colors` exit 1，errors：hex 149 total / token 定义 58 / 绕过 91 次 / 17 文件，rgba 98 total / token 定义 9 / 绕过 89 次 / 12 文件（日志 `test-results/baseline-color-strict.log`）；基线明细 `test-results/color-occurrences-baseline.txt`（138 行，含注释行，实际绕过以 gate 计数为准）；`npm run gate` exit 0（WARN 仅 2 条既有颜色 warning，其它检查全过）；开工 HEAD `14a086a` 工作区干净；已建 `openspec/changes/frontend-color-token-cleanup/{.openspec.yaml,proposal.md,design.md,tasks.md}`（`skip_specs: true`）。

## 2. 令牌与源码替换

- [x] 2.1 `src/index.css` 增补全局语义/半透明令牌；`src/theme/tokens.ts` 增补 JS 分类色与渐变调色板。
  - 证据：`src/index.css :root` 新增 `--sp-color-on-primary` / `logo-cutout` / `fg-soft` / `primary-a08` / `primary-border` / `modal-mask` / `overlay-panel` / `cover-duration-bg` / `flow-arrow` / `empty-icon` / `media-placeholder-a/b/fg` / `wave-track` / `border-strong` / `drag-handle`，success/warning/info/danger 的 text 与 tint，以及 white-a06..a95（18 档）/ black-a15..a88（13 档）半透明阶梯；`src/theme/tokens.ts` 新增 `libraryTypeColor`（4 键）、`platformColor`（6 键）、`characterMarkerColors`（6 键）、`genreGradientColors`（18 键，8 题材 × 2 + fallback）；均为基线实际出现且被替换处消费的色值，无多余预留项（review 后删除未使用的 overlay-panel-strong / black-a55 / black-a94 / colors.onPrimary 4 项）。
- [x] 2.2 CSS 替换：`index.css`、`auth.css`、`work.css`、`create.css`、`studio.css`、`selection-quote.css`、`components.css`、`assets.css`、`dashboard.css`、`provider.css`、`providers.css`、`console.css`、`public.css`。
  - 证据：13 个 CSS 文件共消除基线 135 处绕过（`index.css` 5、`auth.css` 11、`work.css` 7、`create.css` 20、`studio.css` 12、`selection-quote.css` 1、`components.css` 25、`assets.css` 4、`dashboard.css` 2、`provider.css` 4、`providers.css` 1、`console.css` 1、`public.css` 42）；`public.css` 在 `.sp-pub` 作用域集中定义 `--lp-ink/nav-dark-bg/shadow-poster(-hover)/overlay-navy-a94/a55/a20/rank-gold-light/gold/gold-ink/gold-fade`，其余共用全局 `--sp-color-white/black-*`；`assets.css` 的 `--sp-voice--female` 拆成独立 token 定义行；`color-mix` / gradient / box-shadow 内均替换为同值 `var(...)`。
- [x] 2.3 TSX/TS 替换：`MainLayout.tsx`、`AuthContent.tsx`、`Timeline.tsx`、`libraryMeta.tsx`、`PublicationDashboardPage.tsx`、`SettingsPage.tsx`、`publicTheme.ts`。
  - 证据：7 个 TS/TSX 文件共消除基线 45 处绕过（`MainLayout` 3、`AuthContent` 3、`Timeline` 6、`libraryMeta` 8、`PublicationDashboardPage` 6、`SettingsPage` 1、`publicTheme` 18）；SVG `fill` 与内联样式改用 CSS 变量（`var(--sp-color-...)`），`libraryMeta` 用 `colors.accent` + `libraryTypeColor`，`PublicationDashboardPage` 用 `platformColor`，`Timeline` 用 `characterMarkerColors`，`publicTheme` 用 `genreGradientColors`；`publicTheme.ts` 补 `@/theme/tokens` 导入。
- [x] 2.4 `node scripts/quality_gate.mjs --strict-colors` exit 0（hex/rgba 绕过 0）；`npx tsc -b --force`、`npm run lint` 通过。
  - 证据：`node scripts/quality_gate.mjs --strict-colors` exit 0，hex 115 次全部为 token 定义 / 绕过 0 次 / 0 文件，rgba 63 次全部为 token 定义 / 绕过 0 次 / 0 文件（日志 `test-results/strict-colors-color-impl.log`；review 后删除 4 个未使用令牌重跑）；`npx tsc -b --force` exit 0；`npm run lint` exit 0（0 error / 0 warning）。

## 3. 配置、文档与回归

- [x] 3.1 `package.json` 的 `gate` / `gate:full` 启用 `--strict-colors`；同步 `.claude/rules/frontend-ui.md` 与 `.github/workflows/quality-gate.yml` 注释；`npm run index` 刷新索引。
  - 证据：`package.json` 改为 `gate: node scripts/quality_gate.mjs --strict-colors`、`gate:full: node scripts/quality_gate.mjs --runtime --strict-colors`；`scripts/quality_gate.mjs` 调整 `checkRawColors`：绕过为 0 时输出 note（不再留颜色 warning），有绕过时 `--strict-colors` 仍报 error、无该 flag 仍报 warning；`.claude/rules/frontend-ui.md` 记录颜色只用 token、新增颜色落 `index.css --sp-*` / `tokens.ts` / 公开区 `--lp-*`、禁止 `var(--x, #fallback)` 规避、3 位 `#fff`/`#000` 不统计；`.github/workflows/quality-gate.yml` 注释更新；`npm run index` 重建 `docs/engineering/codebase-index.json`（源码 214 / 入口可达 211 / 路由配置 39 / 页面 33 / 端点 177 / 孤立 3 / 未解析导入 0）。
- [x] 3.2 同类/知识扫描：确认无 `var(--x, #fallback)` 新规避、无 6 位 hex/rgba 绕过残留；确认所有替换值与原值逐一相等；活知识断言无过时。
  - 证据：`git diff -U0 -- src` 新增行无 `var(..., #hex/rgba)` 规避、无 `oxlint-disable` / `console.log` / `debugger`；`node scripts/quality_gate.mjs --strict-colors` 绕过 hex 0 / rgba 0；逐项核对替换值与原值一致（alpha 阶梯 0.06–0.95、状态 tint/文字、平台/素材/角色/题材调色板、`public.css` `--lp-*`）；token 同步 0 mismatch；`npm run gate` 知识层路径 80 个全部存在；`public.css` 注释与不可达说明同步；视觉 diff 复核 52 路由无变化。

## 4. 验证与收口

- [x] 4.1 `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full` 通过。
  - 证据（2026-12-24，review 后删除未使用令牌并 `npm run index` 刷新）：`npx tsc -b --force` exit 0；`npm run lint` exit 0（0 error / 0 warning）；`npm run gate` **PASS**（hex 115 全 token 定义 / 绕过 0，rgba 63 全 token 定义 / 绕过 0，token 同步 0 mismatch，索引一致，import 分层 163 文件 / 0 违规；日志 `test-results/gate-color-impl.log`）；`npm run gate:full` exit 0（类型检查 7569ms ✓ / lint 898ms ✓ / build 8076ms ✓ / 索引回归 3034ms ✓ / openspec validate 1683ms ✓；日志 `test-results/gate-full-color-impl.log`）。
- [x] 4.2 `npm run smoke`、`npm run contract:check` 通过。
  - 证据（2026-12-24，最终代码）：`npm run smoke` PASS 8/8（170.7s，日志 `test-results/smoke-core-color-impl.log`）；`npm run contract:check` PASS（Play 18/18、Asset 20/20、LibraryAsset 12/12、TaskRecord 20/20、CreationModel 4/4、AIProvider 19/19、AssistantMessage 7/7，后端只读；日志 `test-results/contract-color-impl.log`）；本 change 纯样式/令牌/门禁改动，真实后端 N/A。
- [x] 4.3 视觉审计 52/52 截图与 `manifest.json`，`visual:diff --subset` 通过。
  - 证据（2026-12-24，最终代码）：`node tests/visual_audit.mjs --full --out test-results/visual-color-token-cleanup --serve` PASS 52/52，manifest `test-results/visual-color-token-cleanup/manifest.json`（total 52 / failed 0 / blank 0 / pageErrors 0 / consoleErrors 6 既有 antd warning）；`npm run visual:diff -- --current test-results/visual-color-token-cleanup --subset` PASS（仅 `desktop|/studio/1` MAD 0.06 / max 21 低于阈值渲染噪声；未改基线）；日志 `test-results/visual-color-audit.log`、`test-results/visual-color-diff.log`。
- [x] 4.4 独立只读 reviewer 审查，findings 落 `test-results/review-frontend-color-token-cleanup.md` 并处理。
  - 证据（2026-12-24）：只读 code-reviewer 结论「通过」，0 阻断 / 0 important / 1 nit（`--sp-color-overlay-panel-strong` / `--sp-color-black-a55` / `--sp-color-black-a94` / `colors.onPrimary` 无消费方，tasks 2.1 “逐一相等”措辞不准确）；已删除 4 个未使用令牌、同步 design/tasks，重跑 `--strict-colors` / `tsc` / `lint` / `gate` / `gate:full` 全部通过（hex 115 / rgba 63，绕过 0）；review 报告见 `test-results/review-frontend-color-token-cleanup.md`（本地 gitignore）。
- [x] 4.5 写 `evidence.md`，跑 `npm run gate -- --change frontend-color-token-cleanup --require-complete --require-evidence` 与 `bash scripts/gate_check.sh frontend-color-token-cleanup`。
  - 证据：`evidence.md` 已落盘；`npm run gate -- --change frontend-color-token-cleanup --require-complete --require-evidence` exit 0（change 13/13、未完成 0、evidence 存在，仅未归档 warning；日志 `test-results/gate-change-color.log`）；`bash scripts/gate_check.sh frontend-color-token-cleanup` 通过（1/4 gate 13/13；2/4 contract:check PASS；3/4 gate:full exit 0（类型检查 7614ms / lint 928ms / build 8053ms / 索引回归 3043ms / openspec validate 1677ms）；4/4 `npm run smoke` PASS 8/8（162.1s）；日志 `test-results/gate-check-color.log`）。
- [x] 4.6 按仓库纪律提交（message 含 change 名）并归档（skip_specs），更新 `openspec/PROGRESS.md` 快照。
  - 证据（2026-12-24）：feat commit（scope `frontend-color-token-cleanup`，含代码 / 门禁 / 规则 / 索引 / change 文档）后执行 `npx openspec archive frontend-color-token-cleanup --skip-specs --yes` 归档至 `openspec/changes/archive/2026-12-24-frontend-color-token-cleanup` 并打 tag `frontend-color-token-cleanup-archived`；`openspec/PROGRESS.md` 快照更新（已归档 40 → 41；活跃 11 → 10、tasks 79/165 → 69/152 回到归档后口径；真实联调未完成 5 不变）；由 `git log` / `git tag` / `npm run status` 复核。
