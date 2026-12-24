# Gate 报告：frontend-brand-asset-color-cleanup

**范围**：收口 `src/**` 之外的静态品牌资产色值残留：`index.html` 的 `theme-color` 由旧紫色 `#1E1B4B` 改为 `#121316`；`public/favicon.svg` 重写为石墨底 + 胶片板平色品牌标识；删除无引用 `public/icons.svg`；`scripts/quality_gate.mjs` 新增静态品牌资产门禁（`theme-color` 同步 + 静态 SVG 调色板/特性检查），并同步规则与 change 文档。不改任何 `src/**` 页面、组件、样式、路由或契约。
**验证状态**：mock 通过（核心 `npm run smoke` PASS 8/8；`npm run contract:check` PASS）；真实后端 N/A（仅静态入口 / SVG 资产与 gate 脚本改动，无端点 / 序列化器 / 权限 / 计费 / 成员 / 凭证 / 信封变化）；视觉通过（全路由视觉审计 52/52 截图 + `manifest.json`；`visual:diff --subset` PASS，无基线更新）；浏览器校验 `theme-color` 与 `/favicon.svg` 正常。
**review**：独立只读 reviewer（`.claude/agents/code-reviewer.md`）3 轮审查：首轮「可修后通过」（2 重要 + 1 nit：静态 gate 口径过窄、`theme-color` 注释/首个匹配绕过、规则 frontmatter 路径未含静态资产）→ 修复并补 8 组负向用例 → 二轮「通过」（2 条非阻断 nit：命名色/`color-mix`/`conic-gradient` 未覆盖、D3 措辞过时）→ 修复 → 三轮最终确认「通过」（仅 1 条文档 note 措辞 cosmetic，已同步）。findings 文件 `test-results/review-frontend-brand-asset-color-cleanup.md`。
**变更文件**：
- 静态资产：`index.html`、`public/favicon.svg`（重写）、`public/icons.svg`（删除）
- 门禁：`scripts/quality_gate.mjs`（`checkStaticBrandAssets()` + 顶部注释）
- 规则：`.claude/rules/frontend-ui.md`（frontmatter `paths` 增加 `index.html`、`public/**/*.svg`；令牌段新增静态资产约定）
- OpenSpec：`openspec/changes/frontend-brand-asset-color-cleanup/{.openspec.yaml,proposal.md,design.md,tasks.md,evidence.md}`
- 未改动：`src/**` 全部无 diff；`docs/engineering/codebase-index.json` 无 diff（仅被 `tests/index_smoke` 刷新 `generatedAt`，已还原）
- 本地证据（gitignore）：`test-results/baseline-brand-assets.log`、`gate-brand-negative.log`、`gate-brand-impl.log`、`gate-full-brand-impl.log`、`tsc-brand-impl.log`、`lint-brand-impl.log`、`contract-brand-impl.log`、`smoke-core-brand-impl.log`、`visual-brand-audit.log`、`visual-brand-diff.log`、`brand-assets-browser.log`、`brand-favicon-preview.png`、`visual-brand-asset-color-cleanup/manifest.json`、`review-frontend-brand-asset-color-cleanup.md`
**契约**：N/A（无 `src/types` / `src/api` / `src/mock` / 路由 / hooks / 权限 / 错误码 / 信封改动）。`npm run contract:check` PASS：Play 18/18、Asset 20/20、LibraryAsset 12/12、TaskRecord 20/20、CreationModel 4/4、AIProvider 19/19、AssistantMessage 7/7（后端只读）。
**测试**：
- 基线（HEAD `a773748`）：`index.html` `theme-color #1E1B4B`；`public/favicon.svg` 旧紫色渐变发光（`#863bff/#ede6ff/#7e14ff/#47bfff`、`display-p3`、`feGaussianBlur`）；`public/icons.svg` 遗留模板（`#08060d/#aa3bff`，无引用）；`npm run gate` PASS（日志 `test-results/baseline-brand-assets.log`）
- `npx tsc -b --force`：exit 0
- `npm run lint`：exit 0，0 error / 0 warning
- `npm run gate`：exit 0 PASS（新增 note `静态品牌资产：theme-color 与 --sp-color-bg 一致，静态 SVG 仅用核心调色板 6 位 hex 且无渐变/滤镜`；hex 115 / rgba 63 绕过 0，token 同步 0 mismatch，索引一致；日志 `test-results/gate-brand-impl.log`）
- `npm run gate:full`：exit 0（类型检查 ✓ 7925ms / lint ✓ 940ms / build ✓ 8502ms / 代码索引回归 ✓ 3171ms / openspec validate ✓ 1685ms；仅 3 条既有 overview Purpose warning；日志 `test-results/gate-full-brand-impl.log`）
- 静态资产负向回归（`node scripts/quality_gate.mjs --strict-colors`）：8 组全部 exit 1——legacy_assets（3 error）、commented_only_meta、correct_comment_wrong_real_meta、multiple_meta_one_wrong、favicon_bad_colors（`#000/#863bffff/rgb()`）、favicon_bad_features（SVG 渐变/滤镜/display-p3）、favicon_named_colors（`rebeccapurple/purple`）、favicon_color_mix_conic（`color-mix()`/CSS 渐变）；恢复后 gate PASS（日志 `test-results/gate-brand-negative.log`）
- `npm run contract:check`：PASS（见上；日志 `test-results/contract-brand-impl.log`）
- `npm run smoke`：PASS 8/8（175.8s，日志 `test-results/smoke-core-brand-impl.log`）
- 视觉：`node tests/visual_audit.mjs --full --serve --out test-results/visual-brand-asset-color-cleanup` PASS 52/52（manifest total 52 / failed 0 / blank 0 / pageErrors 0；consoleErrors 6 为既有 antd deprecation warning；日志 `test-results/visual-brand-audit.log`）；`npm run visual:diff -- --current test-results/visual-brand-asset-color-cleanup --subset` PASS（仅 `desktop|/studio/1` MAD 0.06 / max 21 低于阈值渲染噪声；未改基线；日志 `test-results/visual-brand-diff.log`）
- 浏览器校验（headless Edge，`test-results/brand-assets-browser.log`）：`theme=#121316`、`iconHref=/favicon.svg`、`faviconStatus=200`、`contentType=image/svg+xml`、`faviconSvg=true`、`legacyPurpleInFavicon=false`；32×32@4x 预览 `test-results/brand-favicon-preview.png` 目检通过
- 归档前组合门禁：`npm run gate -- --change frontend-brand-asset-color-cleanup --require-complete --require-evidence` exit 0（change 12/12、未完成 0、evidence 存在；仅未归档 warning；日志 `test-results/gate-change-brand.log`）；`bash scripts/gate_check.sh frontend-brand-asset-color-cleanup` 通过（1/4 gate 12/12；2/4 contract:check PASS；3/4 gate:full exit 0（类型检查 8248ms / lint 980ms / build 8773ms / 索引回归 3228ms / openspec validate 1357ms）；4/4 `npm run smoke` PASS 8/8（172.9s）；日志 `test-results/gate-check-brand.log`）
**同类扫描**：
- 旧紫色：`git grep -nEi "#(1e1b4b|863bff|7e14ff|aa3bff|06b6d4|7c5cff)" -- index.html public` 无输出；`public/` 下 SVG 仅剩新 `favicon.svg`，其余为 `inspiration/*.jpg`（非色值资产）。
- 无引用文件：`git grep icons.svg` 无源码 / 配置 / 测试引用，仅归档与本 change 文档提及；`public/icons.svg` 已删除。
- 门禁语义：`checkStaticBrandAssets` 始终生效（不依赖 `--strict-colors`）；`theme-color` 在剥注释后校验全部 meta 标签；静态资产仅允许 `tokens.ts colors` 品牌/中性色 10 键 + `#ffffff` 的 6 位 hex，拒绝 3/4/8 位 hex、颜色函数（含 `color-mix`/`device-cmyk`/`light-dark`）、148 个 CSS 命名色、SVG/CSS 渐变（含 `conic`/`repeating`）、滤镜与 `display-p3`；既有 `checkRawColors` / token 同步 / import 分层等检查未变。
- 活知识：`.claude/rules/frontend-ui.md` 更新静态资产约定并让 `index.html`、`public/**/*.svg` 自动加载规则；`proposal.md` / `design.md` / `tasks.md` 与实现、日志逐项对齐（含成功 note 措辞、D3 引用描述）。
- 变更边界：`git diff --stat -- src` 为空；无契约 / 权限 / 生命周期改动；`git diff --check` 无输出。
**未完成 / 风险**：
- 无阻塞项；review 3 轮通过，tasks 12/12，证据已落盘。
- gate / 规则 / 文档修复后重跑了 `gate` / `gate:full` / `tsc` / `lint` / 负向回归；smoke 8/8、视觉 52/52 与 `visual:diff` 在修复前完成（修复未改 `src/**` 或静态资产）；最终 `gate_check.sh` 会重跑 smoke 与 contract / gate:full。
- `test-results/` 下日志、截图、review 与预览图为 `.gitignore` 忽略的本地证据，不进版本库。
**下一步**：按仓库纪律提交（message 含 `frontend-brand-asset-color-cleanup`），`npx openspec archive frontend-brand-asset-color-cleanup --skip-specs --yes` 归档、打 tag `frontend-brand-asset-color-cleanup-archived` 并更新 `openspec/PROGRESS.md` 快照。
