# Gate 报告：frontend-color-token-cleanup

**范围**：清零 `src/**` 全部原始色值绕过（hex 91 处 / 17 文件 + rgba 89 处 / 12 文件，共 180 处），以同值语义/半透明/分类色令牌替代，并把 `--strict-colors` 接入 `npm run gate` / `gate:full`；颜色值、视觉方向、布局、端点/字段/权限/错误码均不变。
**验证状态**：mock 通过（核心 `npm run smoke` PASS 8/8；`npm run contract:check` PASS）；真实后端 N/A（纯样式/令牌/门禁脚本改动，无端点 / 序列化器 / 权限 / 计费 / 成员 / 凭证 / 信封变化，由静态契约对照与 mock / 视觉回归覆盖）；视觉通过（全路由视觉审计 52/52 截图 + `manifest.json`；`visual:diff --subset` PASS，仅既有渲染噪声，未改基线）。
**review**：独立只读 reviewer（`.claude/agents/code-reviewer.md`）判断「通过」（0 阻断 / 0 important / 1 nit，CONFIRMED）；nit 为 4 个新增令牌（`--sp-color-overlay-panel-strong`、`--sp-color-black-a55`、`--sp-color-black-a94`、`colors.onPrimary`）无消费方且 tasks 2.1 “逐一相等”措辞不准确，已删除 4 项并同步 design/tasks，`npm run index` 刷新后重跑全部静态门禁通过；findings 文件 `test-results/review-frontend-color-token-cleanup.md`。
**变更文件**：
- 配置 / 门禁 / 规则 / 索引：`package.json`、`scripts/quality_gate.mjs`、`.claude/rules/frontend-ui.md`、`.github/workflows/quality-gate.yml`、`docs/engineering/codebase-index.json`
- 令牌与样式（14）：`src/index.css`、`src/theme/tokens.ts`、`src/components/auth/auth.css`、`src/components/work/work.css`、`src/pages/create/create.css`、`src/pages/studio/{studio,selection-quote}.css`、`src/styles/components.css`、`src/pages/admin/assets/assets.css`、`src/pages/dashboard/dashboard.css`、`src/pages/dashboard/provider/provider.css`、`src/pages/console/ai-providers/providers.css`、`src/pages/console/generation/console.css`、`src/pages/public/public.css`
- 组件 / 布局 / 页面 TS/TSX（7）：`src/layouts/MainLayout.tsx`、`src/components/auth/AuthContent.tsx`、`src/components/tree/Timeline.tsx`、`src/pages/admin/assets/libraryMeta.tsx`、`src/pages/dashboard/publication/PublicationDashboardPage.tsx`、`src/pages/settings/SettingsPage.tsx`、`src/pages/public/publicTheme.ts`
- OpenSpec：`openspec/changes/frontend-color-token-cleanup/{.openspec.yaml,proposal.md,design.md,tasks.md,evidence.md}`
- 本地证据（gitignore）：`test-results/review-frontend-color-token-cleanup.md`、`test-results/color-occurrences-baseline.txt`、基线 / strict / gate / gate-full / tsc / lint / contract / smoke / visual 日志、`test-results/visual-color-token-cleanup/manifest.json`
**契约**：N/A（未改 `src/types`、`src/api`、`src/mock`、hooks/stores/router；TSX 仅替换常量、内联样式与 import，无逻辑 / effect / 请求 / 路由参数变化；antd `Tag color`、`--sp-type`、widget color 接收到的仍是与基线相同的 hex 字符串）。`npm run contract:check` PASS：Play 18/18、Asset 20/20、LibraryAsset 12/12、TaskRecord 20/20、CreationModel 4/4、AIProvider 19/19、AssistantMessage 7/7（后端只读）。
**测试**：
- 基线（HEAD `14a086a`）：`node scripts/quality_gate.mjs --strict-colors` exit 1；hex 149 total / token 定义 58 / 绕过 91 / 17 文件，rgba 98 total / token 定义 9 / 绕过 89 / 12 文件（日志 `test-results/baseline-color-strict.log`）
- `npx tsc -b --force`：exit 0
- `npm run lint`：exit 0，0 error / 0 warning
- `node scripts/quality_gate.mjs --strict-colors`：exit 0 PASS，hex 115 全部 token 定义 / 绕过 0，rgba 63 全部 token 定义 / 绕过 0（日志 `test-results/strict-colors-color-impl.log`）
- `npm run gate`：exit 0 PASS（0 error / 0 warning；hex 115 / rgba 63 全 token 定义、绕过 0；token 同步 0 mismatch；代码索引一致；import 分层 163 文件 / 0 违规；日志 `test-results/gate-color-impl.log`）
- `npm run gate:full`：exit 0（类型检查 ✓ 7569ms / lint ✓ 898ms / build ✓ 8076ms / 代码索引回归 ✓ 3034ms / openspec validate ✓ 1683ms；仅 3 条既有 overview Purpose warning；日志 `test-results/gate-full-color-impl.log`）
- `npm run index`：重建 `docs/engineering/codebase-index.json`（源码 214 / 入口可达 211 / 路由配置 39 / 页面 33 / 端点调用 177 / 孤立 3 / 未解析导入 0）
- `npm run contract:check`：PASS（见上；日志 `test-results/contract-color-impl.log`）
- `npm run smoke`：PASS 8/8（170.7s，日志 `test-results/smoke-core-color-impl.log`）
- 视觉：`node tests/visual_audit.mjs --full --serve --out test-results/visual-color-token-cleanup` PASS 52/52（manifest total 52 / failed 0 / blank 0 / pageErrors 0；6 条 consoleErrors 为既有 antd deprecation warning）；`npm run visual:diff -- --current test-results/visual-color-token-cleanup --subset` PASS（51 张精确同 hash，仅 `desktop|/studio/1` MAD 0.06 / max 21 低于阈值渲染噪声；未改基线）；日志 `test-results/visual-color-audit.log`、`test-results/visual-color-diff.log`
- 归档前组合门禁：`npm run gate -- --change frontend-color-token-cleanup --require-complete --require-evidence` exit 0（change 13/13、未完成 0、evidence 存在；仅未归档 warning；日志 `test-results/gate-change-color.log`）；`bash scripts/gate_check.sh frontend-color-token-cleanup` 通过（1/4 gate 13/13；2/4 contract:check PASS；3/4 gate:full exit 0（类型检查 7614ms / lint 928ms / build 8053ms / 索引回归 3043ms / openspec validate 1677ms）；4/4 `npm run smoke` PASS 8/8（162.1s）；日志 `test-results/gate-check-color.log`）
**同类扫描**：
- 色值绕过：180 处（hex 91 + rgba 89）全部清零；每文件消除数经 reviewer 逐文件核算（CSS 135 处：`index.css` 5、`auth.css` 11、`work.css` 7、`create.css` 20、`studio.css` 12、`selection-quote.css` 1、`components.css` 25、`assets.css` 4、`dashboard.css` 2、`provider.css` 4、`providers.css` 1、`console.css` 1、`public.css` 42；TS/TSX 45 处：`MainLayout` 3、`AuthContent` 3、`Timeline` 6、`libraryMeta` 8、`PublicationDashboardPage` 6、`SettingsPage` 1、`publicTheme` 18）。
- 值等价性：reviewer 逐项对照基线明细与当前源码，所有替换值与基线等值（大小写无关 hex）；`--sp-color-accent` (#e2b769) 与 `--sk-accent` (#d9a441) 未混用；alpha 阶梯与状态 tint 逐档独立；`color-mix` / gradient / box-shadow 等值；`public.css --lp-*` 与 `tokens.ts` 四个调色板逐值相等，`Timeline` 顺序不变，`publicTheme.ts` 渐变字符串格式不变。
- 规避与残留：`git diff -U0 -- src` 无新增 `var(..., #fallback)`、`oxlint-disable`、`console.log`、`debugger`；无 hsl()/8 位 hex；3 位 `#fff`/`#000` 与命名色按 non-goal 未动；`assets.css` 仅 `.sp-voice--female` 拆为独立 token 定义行。
- 门禁语义：`checkRawColors` 在绕过 0 时改输出 note（消除长期颜色 warning），绕过 > 0 时 `--strict-colors` 仍报 error（exit 1）、无 flag 仍 warning；`gate` / `gate:full` 已默认带 `--strict-colors`，`gate_check.sh` 与 CI 自动继承；`.claude/rules/frontend-ui.md` 与 CI 注释同步。
- 活知识：`frontend-ui.md` 记录颜色只用 token、新增颜色落位、禁止 fallback 规避、3 位色不统计；`public.css` 头注释同步“入口不可达，恢复公开页时再同步”；`npm run gate` 知识层路径 80 个全部存在；无其它被推翻的文档断言。
- import 分层：163 文件 / 0 违规（白名单 4 条存量注记）。
**未完成 / 风险**：
- 无阻塞项；tasks 13/13 完成，review 通过，证据已落盘。
- review nit 修复（删除 4 个无消费方令牌）后重跑了 `tsc` / `lint` / `--strict-colors` / `gate` / `gate:full`；视觉审计与 `visual:diff` 在删除前完成，删除项无任何 `var(...)` / TS 引用（reviewer 亦判定无需行为回归）；`gate_check.sh` 中 smoke 在最终代码上重跑。
- 范围外既有项（不在本 change，另立 change 处理）：`index.html` 的 `theme-color #1E1B4B`、`public/favicon.svg`、`public/icons.svg` 仍含原始 hex / 旧紫色，均不在 `src/**` gate 扫描范围。
- `test-results/` 下日志、review 与截图目录为 `.gitignore` 忽略的本地证据，不进版本库。
**下一步**：按仓库纪律提交（message 含 `frontend-color-token-cleanup`），`npx openspec archive frontend-color-token-cleanup --skip-specs --yes` 归档、打 tag `frontend-color-token-cleanup-archived` 并更新 `openspec/PROGRESS.md` 快照。
