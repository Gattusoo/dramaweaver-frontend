# Tasks

## 1. 基线、变更准备

- [x] 1.1 记录静态品牌资产基线（旧紫色 / 无引用 icons.svg / gate PASS）并创建 change 四件套。
  - 证据（2026-12-24）：`test-results/baseline-brand-assets.log`：`index.html:7` theme-color `#1E1B4B`；`public/favicon.svg` 含 `#863bff/#ede6ff/#7e14ff/#47bfff` 与 `display-p3`/`feGaussianBlur`；`public/icons.svg` 含 `#08060d/#aa3bff`，`git grep icons.svg` 仅命中归档 evidence 文档，无代码引用；`npm run gate` 基线 PASS；开工 HEAD `a773748` 工作区干净；已建 `openspec/changes/frontend-brand-asset-color-cleanup/{.openspec.yaml,proposal.md,design.md,tasks.md}`（`skip_specs: true`）。

## 2. 静态资产收口

- [x] 2.1 `index.html` 的 `theme-color` 改为 `#121316`（与 `--sp-color-bg` / `tokens.ts background` 一致）。
  - 证据：`index.html:7` 为 `<meta name="theme-color" content="#121316" />`；`src/index.css --sp-color-bg: #121316`、`tokens.ts colors.background: '#121316'`；浏览器校验 `meta[name=theme-color]` 读出 `#121316`（`test-results/brand-assets-browser.log`）。
- [x] 2.2 重写 `public/favicon.svg` 为 32×32 平色胶片板品牌标识（复用 `BrandMark` 路径，核心调色板）。
  - 证据：`public/favicon.svg` 为 32×32 `viewBox`，圆角底 `rx=8` `#121316` + `translate(4 4)` 复用 `MainLayout`/`AuthContent` 的 `BrandMark` 路径（翻板 `#e6e7ea`、镂空 `#121316`、机身 `#ffffff`、播放三角 `#d9a441`）；无渐变 / 滤镜 / `display-p3`；浏览器 32×32@4x 预览 `test-results/brand-favicon-preview.png` 目检为石墨底 + 白色胶片板 + 琥珀播放键；`/favicon.svg` HTTP 200 `image/svg+xml`。
- [x] 2.3 删除无引用的 `public/icons.svg`。
  - 证据：已删除 `public/icons.svg`（初始化提交遗留模板，无任何代码 / 配置 / 测试引用；`git grep icons.svg` 仅剩归档与本 change 文档提及）；`public/` 下仅保留 `favicon.svg`、`inspiration/*.jpg` 与空 `mock/`。

## 3. 门禁与文档

- [x] 3.1 `scripts/quality_gate.mjs` 新增 `checkStaticBrandAssets()`（theme-color 同步、`index.html` + `public/**/*.svg` 核心调色板白名单、favicon 存在性）。
  - 证据（review 两轮修复后）：`scripts/quality_gate.mjs` 从 `tokens.ts colors` 读取品牌/中性色 `primary/primaryHover/accent/background/card/elevated/foreground/muted/mutedForeground/border` + `#ffffff` 构成调色板；剥离注释后逐个校验 `index.html` 所有 `meta[name="theme-color"]`（缺失/非 6 位 hex/与 `--sp-color-bg` 或 `tokens.background` 不一致 → error）；扫描 `index.html` 与 `public/**/*.svg` 的 3/4/6/8 位 hex（仅白名单 6 位合法）、`rgb()/rgba()/hsl()/hsla()/hwb()/lab()/lch()/oklab()/oklch()/color()/color-mix()/device-cmyk()/light-dark()` 颜色函数、CSS 命名色（`fill`/`stroke`/`color`/`background` 等属性或声明中的 148 个标准名）、SVG/CSS 渐变（含 `conic-gradient()` / `repeating-*`）、`<filter>`/`filter:` 滤镜与 `display-p3`；favicon 缺失 → error。负向回归 `test-results/gate-brand-negative.log` 8 组全部 exit 1：legacy_assets（3 error）、commented_only_meta、correct_comment_wrong_real_meta、multiple_meta_one_wrong、favicon_bad_colors（`#000/#863bffff/rgb()`）、favicon_bad_features（SVG 渐变/滤镜/display-p3）、favicon_named_colors（rebeccapurple/purple）、favicon_color_mix_conic（color-mix()/CSS 渐变）；恢复后 `npm run gate` PASS（`test-results/gate-brand-impl.log`）。
- [x] 3.2 同步 `.claude/rules/frontend-ui.md` 静态资产色值约定；刷新索引并做同类扫描（无旧紫色 / 无 icons.svg 引用残留）。
  - 证据：`.claude/rules/frontend-ui.md` frontmatter `paths` 增加 `index.html`、`public/**/*.svg`；令牌段新增静态资产约定（所有 `theme-color` = `--sp-color-bg`、只用品牌/中性色 + `#ffffff` 的 6 位 hex、禁止颜色函数/3·4·8 位 hex/渐变/滤镜/display-p3、gate 检查）；未改 `src/**` 结构，`docs/engineering/codebase-index.json` 仅被 `tests/index_smoke` 刷新 `generatedAt`，已还原避免时间戳噪声，gate 索引一致性通过；`git grep -nEi "#(1e1b4b|863bff|7e14ff|aa3bff|06b6d4|7c5cff)" -- index.html public` 无输出；`git grep icons.svg` 无代码/配置/测试引用（仅文档提及）；`git diff --check` 无输出。

## 4. 验证与收口

- [x] 4.1 `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full` 通过。
  - 证据（2026-12-24，review 修复后最终代码）：`npx tsc -b --force` exit 0（`test-results/tsc-brand-impl.log`）；`npm run lint` exit 0（`test-results/lint-brand-impl.log`）；`npm run gate` PASS（note `静态品牌资产：theme-color 与 --sp-color-bg 一致，静态 SVG 仅用核心调色板 6 位 hex 且无渐变/滤镜`，hex 115 / rgba 63 绕过 0，token 同步 0 mismatch，索引一致；`test-results/gate-brand-impl.log`）；`npm run gate:full` exit 0（类型检查 7925ms ✓ / lint 940ms ✓ / build 8502ms ✓ / 索引回归 3171ms ✓ / openspec validate 1685ms ✓；`test-results/gate-full-brand-impl.log`）。
- [x] 4.2 `npm run smoke`、`npm run contract:check` 通过；真实后端 N/A 说明。
  - 证据（2026-12-24）：`npm run smoke` PASS 8/8（175.8s，`test-results/smoke-core-brand-impl.log`）；`npm run contract:check` PASS（Play 18/18、Asset 20/20、LibraryAsset 12/12、TaskRecord 20/20、CreationModel 4/4、AIProvider 19/19、AssistantMessage 7/7，后端只读；`test-results/contract-brand-impl.log`）；本 change 仅改 `index.html` / `public` 静态资产与 gate 脚本，无 API / 契约 / 权限 / 生命周期变化，真实后端 N/A。
- [x] 4.3 视觉审计 52/52 + `manifest.json`、`visual:diff --subset` 通过；浏览器校验 `theme-color` 与 `/favicon.svg` 可访问。
  - 证据（2026-12-24）：`node tests/visual_audit.mjs --full --serve --out test-results/visual-brand-asset-color-cleanup` PASS 52/52，manifest `test-results/visual-brand-asset-color-cleanup/manifest.json`（total 52 / failed 0 / blank 0 / pageErrors 0；consoleErrors 6 既有 antd warning；`test-results/visual-brand-audit.log`）；`npm run visual:diff -- --current test-results/visual-brand-asset-color-cleanup --subset` PASS（仅 `desktop|/studio/1` MAD 0.06 / max 21 渲染噪声；未改基线；`test-results/visual-brand-diff.log`）；浏览器校验（`test-results/brand-assets-browser.log`）：`theme=#121316`、`iconHref=/favicon.svg`、`faviconStatus=200`、`contentType=image/svg+xml`、`faviconSvg=true`、`legacyPurpleInFavicon=false`，预览图 `test-results/brand-favicon-preview.png`。
- [x] 4.4 独立只读 reviewer 审查，findings 落 `test-results/review-frontend-brand-asset-color-cleanup.md` 并处理。
  - 证据（2026-12-24，3 轮）：只读 code-reviewer 首轮「可修后通过」（2 重要：gate 静态资产口径过窄、`theme-color` 注释/首匹配绕过；1 nit：规则 frontmatter 未含静态资产）→ 已扩展 gate + 补 8 组负向用例 + frontmatter 路径；二轮「通过」（2 非阻断 nit：命名色/`color-mix`/`conic-gradient` 未覆盖、D3 措辞过时）→ 已补命名色/color-mix/conic 检测与 2 组负向用例、修正 D3；三轮最终确认「通过」（仅 1 条文档 note 措辞 cosmetic，已同步）；review 报告见 `test-results/review-frontend-brand-asset-color-cleanup.md`（本地 gitignore）。
- [x] 4.5 写 `evidence.md`，跑 `npm run gate -- --change frontend-brand-asset-color-cleanup --require-complete --require-evidence` 与 `bash scripts/gate_check.sh frontend-brand-asset-color-cleanup`。
  - 证据：`evidence.md` 已落盘；`npm run gate -- --change frontend-brand-asset-color-cleanup --require-complete --require-evidence` exit 0（change 12/12、未完成 0、evidence 存在，仅未归档 warning；日志 `test-results/gate-change-brand.log`）；`bash scripts/gate_check.sh frontend-brand-asset-color-cleanup` 通过（1/4 gate 12/12；2/4 contract:check PASS；3/4 gate:full exit 0（类型检查 8248ms / lint 980ms / build 8773ms / 索引回归 3228ms / openspec validate 1357ms）；4/4 `npm run smoke` PASS 8/8（172.9s）；日志 `test-results/gate-check-brand.log`）。
- [x] 4.6 按仓库纪律提交（message 含 change 名）并归档（skip_specs），更新 `openspec/PROGRESS.md` 快照。
  - 证据（2026-12-24）：feat commit（scope `frontend-brand-asset-color-cleanup`，含 `index.html` / `public/favicon.svg` / 删除 `public/icons.svg` / gate / 规则 / change 文档）后执行 `npx openspec archive frontend-brand-asset-color-cleanup --skip-specs --yes` 归档至 `openspec/changes/archive/2026-12-24-frontend-brand-asset-color-cleanup` 并打 tag `frontend-brand-asset-color-cleanup-archived`；`openspec/PROGRESS.md` 快照更新（已归档 41 → 42；活跃 11 → 10、tasks 81/164 → 69/152 回到归档后口径；真实联调未完成 5 不变）；由 `git log` / `git tag` / `npm run status` 复核。
