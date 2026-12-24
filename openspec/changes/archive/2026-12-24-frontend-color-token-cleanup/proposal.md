# Proposal: 清零绕过 token 的原始色值并启用色值门禁

## Why

`npm run gate` 长期保留 2 条既有颜色 warning，目标均为 0；`node scripts/quality_gate.mjs --strict-colors` 以 exit 1 失败：

- 原始十六进制颜色：149 次（token 定义 58；组件/样式绕过 **91 次 / 17 文件**）。
- 原始 rgba 颜色：98 次（token 定义 9；组件/样式绕过 **89 次 / 12 文件**）。

绕过集中在 `src/pages/public/`（`publicTheme.ts` 18、`public.css` 7 hex + 35 rgba）、`src/styles/components.css`（17 hex + 8 rgba）、`src/pages/create/create.css`（20 rgba）、`src/components/auth/`、`src/pages/studio/`、`src/pages/dashboard/` 及少量 TSX 内联/SVG 色值。这些硬编码颜色与已定「石墨 + 琥珀」令牌体系脱节：改色时容易漏改，且无机械检查阻止继续新增。frontend-ui 规则要求颜色只用 token，gate 的 `--strict-colors` 已具备把绕过升为 error 的能力，但存量未清零前无法开启。

## What Changes

- 在 `src/index.css :root` 增补语义化 `--sp-color-*` 令牌（`on-primary`、文字/状态 tint、白色/黑色半透明阶梯、diff/告警/信息/遮罩/占位等），值与现有原始色值逐一相等。
- 在 `src/theme/tokens.ts` 增补 JS 侧消费的分类色与渐变调色板（素材类型色、发布平台色、角色标记色、题材封面渐变），供 `libraryMeta.tsx`、`PublicationDashboardPage.tsx`、`Timeline.tsx`、`publicTheme.ts` 引用，不在组件里保留 hex。
- `src/components/auth/auth.css`、`src/styles/components.css`、`src/pages/**/*.css`、`src/index.css`、`src/pages/public/public.css` 的原始 hex/rgba 改为 `var(--sp-*)` / 本地语义 token；`public.css` 的 `--lp-*` 令牌集中定义（入口当前不可达，保持样式值不变，恢复公开页时按三处同步约定处理）。
- TSX 内联样式与 SVG `fill` 改用 CSS 变量或 `tokens.ts` 导出值（`MainLayout.tsx`、`AuthContent.tsx`、`SettingsPage.tsx`、`Timeline.tsx`、`libraryMeta.tsx`、`PublicationDashboardPage.tsx`）。
- 清零后把色值门禁升级为机械约束：`package.json` 的 `gate` / `gate:full` 加 `--strict-colors`，并同步 `.claude/rules/frontend-ui.md` 与 CI 注释。
- 重跑 `npm run index` 刷新索引（`public.css` 仍不可达，源码/路由/端点结构计数不变）。

## Non-goals

- 不改变任何颜色的最终计算值、视觉方向、布局、字体、动效或页面结构；不新增/删除页面。
- 不调整令牌核心值（primary/background/card/elevated/border/foreground/muted 等），不做全站换肤。
- 不恢复公开区入口或 `public.css --lp-*` 的活跃同步（仍按原规则留待恢复公开页时处理）。
- 不统一/清理 3 位 `#fff` / `#000`、颜色名称或无关样式，不改业务逻辑、端点与契约。

## Capabilities

### New Capabilities

（无；颜色令牌收口与门禁，按惯例 `skip_specs: true`。）

### Modified Capabilities

（无）

## Impact

- 配置 / 规则 / 门禁：`package.json`、`scripts/quality_gate.mjs`（绕过为 0 时颜色统计由 warning 改为 note，有绕过时严格语义不变）、`.claude/rules/frontend-ui.md`、`.github/workflows/quality-gate.yml`（仅注释）
- 令牌：`src/index.css`、`src/theme/tokens.ts`
- 样式：`src/pages/public/public.css`、`src/styles/components.css`、`src/components/auth/auth.css`、`src/components/work/work.css`、`src/pages/create/create.css`、`src/pages/studio/{studio.css,selection-quote.css}`、`src/pages/admin/assets/assets.css`、`src/pages/dashboard/{dashboard.css,provider/provider.css}`、`src/pages/console/{ai-providers/providers.css,generation/console.css}`
- 组件 / 页面 / 工具：`src/layouts/MainLayout.tsx`、`src/components/auth/AuthContent.tsx`、`src/components/tree/Timeline.tsx`、`src/pages/admin/assets/libraryMeta.tsx`、`src/pages/dashboard/publication/PublicationDashboardPage.tsx`、`src/pages/settings/SettingsPage.tsx`、`src/pages/public/publicTheme.ts`
- 测试 / 验证：`npm run gate`（strict-colors）、`npm run gate:full`、`npm run lint`、`npm run smoke`、`npm run contract:check`、视觉审计 52/52 + `visual:diff --subset`、独立只读 review

## 验收判据

- `node scripts/quality_gate.mjs --strict-colors` exit 0；gate 中 hex/rgba 绕过均为 0（不再有颜色 warning）。
- 所有替换色值与基线逐一相同；`npm run visual:diff --subset` 通过（无基线更新）；视觉审计 52/52 正常。
- `npm run gate`、`npm run gate:full`、`npm run lint`、`npm run contract:check`、核心 `npm run smoke` 通过；不改 API/mock 契约与业务行为。
- 独立只读 reviewer 审查通过，`evidence.md` 落盘。
