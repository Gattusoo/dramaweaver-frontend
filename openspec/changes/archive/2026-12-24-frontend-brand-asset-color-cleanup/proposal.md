# Proposal: 静态品牌资产色值收口

## Why

`frontend-color-token-cleanup` 已把 `src/**` 原始色值绕过清零并由 `--strict-colors` 阻断，但 gate 不扫描静态入口与 `public/**/*.svg`，仍残留旧紫色品牌资产：

- `index.html:7` 的 `theme-color` 为旧紫色 `#1E1B4B`，与当前石墨 + 琥珀（2026-11-27 定稿，底色 `#121316`）不一致，移动端浏览器工具栏会显示错误主题色。
- `public/favicon.svg` 为旧紫色渐变发光标识（`#863bff/#7e14ff/#ede6ff/#47bfff`、`color(display-p3)`、`feGaussianBlur`），违背平色 + 1px 描边方向，且与侧栏/登录弹窗使用的胶片板 `BrandMark` 不一致。
- `public/icons.svg` 是脚手架遗留的社交/文档图标 symbol（`#aa3bff/#08060d`），全仓无引用，仍作为静态资源随包发布。

## What

1. `index.html`：`meta[name="theme-color"]` 改为 `#121316`，与 `--sp-color-bg` / `tokens.ts colors.background` 同步。
2. `public/favicon.svg`：替换为 32×32 平色胶片板标识，复用 `MainLayout` / `AuthContent` 的 `BrandMark` 路径；深色圆角底 `#121316`、翻板 `#E6E7EA`、镂空 `#121316`、机身 `#FFFFFF`、播放三角 `#D9A441`；无渐变、无发光滤镜、无 `display-p3`。
3. 删除无引用的 `public/icons.svg`。
4. `scripts/quality_gate.mjs` 新增 `checkStaticBrandAssets`：
   - 剥离注释后逐个检查 `index.html` 所有 `meta[name="theme-color"]`：必须存在、6 位 hex 且与 `--sp-color-bg` / `tokens.ts background` 一致；
   - `index.html` 与 `public/**/*.svg` 只允许 `tokens.ts colors` 中品牌/中性色与 `#ffffff` 的 6 位 hex；拒绝 3/4/8 位 hex、`rgb()/hsl()/color()/color-mix()` 等颜色函数、CSS 命名色、渐变（含 `conic-gradient()`）、滤镜与 `display-p3`；
   - `public/favicon.svg` 必须存在。
5. 同步 `.claude/rules/frontend-ui.md` 的静态资产色值约定（frontmatter `paths` 增加 `index.html`、`public/**/*.svg`）；刷新代码索引（如结构变化）。

## Impact

- `index.html`
- `public/favicon.svg`（重写）、`public/icons.svg`（删除）
- `scripts/quality_gate.mjs`
- `.claude/rules/frontend-ui.md`
- `openspec/changes/frontend-brand-asset-color-cleanup/{.openspec.yaml,proposal.md,design.md,tasks.md,evidence.md}`

## Non-Goals

- 不改任何 `src/**` 页面、组件、样式、路由、逻辑或契约。
- 不新增 PNG / ICO / Apple Touch Icon 多尺寸图标。
- 不处理 `public/inspiration/*.jpg` 照片资源。
- 不改配色方向或核心令牌值。

## Acceptance

- `git grep` 在 `index.html` / `public/**/*.svg` 无旧紫色（`#1e1b4b/#863bff/#7e14ff/#aa3bff/#06b6d4/#7c5cff`），`public/icons.svg` 已删除。
- `npm run gate`（含 `--strict-colors` 与新静态品牌资产检查）PASS；`npm run gate:full` exit 0。
- 浏览器加载应用时 `theme-color` 为 `#121316`、`/favicon.svg` 正常返回并可渲染；视觉审计无回归。
- 独立只读 review 通过，证据落盘 `evidence.md`。
