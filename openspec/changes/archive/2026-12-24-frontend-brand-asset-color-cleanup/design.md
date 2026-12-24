# Design: 静态品牌资产色值收口

## Decisions

### D1: `theme-color` 与背景令牌同步

- `index.html` 的 `theme-color` 取 `#121316`（= `--sp-color-bg` = `tokens.ts colors.background`），不再保留旧紫色 `#1E1B4B`。
- gate 读取 `index.html` 的 `meta[name="theme-color"]` 与 `tokens.ts background` / `src/index.css --sp-color-bg` 比较，缺失或不一致直接报 error。

### D2: favicon 复用应用内 BrandMark

- `public/favicon.svg` 用 32×32 `viewBox`，深色圆角底（`rx=8`，`#121316`）承托 24×24 胶片板 `BrandMark`（`translate(4 4)`）：
  - 翻板 `#E6E7EA`（`colors.foreground`，替代应用内半透明白，16px 下更清晰）；
  - 翻板镂空 `#121316`（与底色同值，形成镂空视觉）；
  - 机身 `#FFFFFF`（纯白，与应用 `rect fill="#fff"` 一致）；
  - 播放三角 `#D9A441`（`colors.primary`）。
- 不使用渐变、`feGaussianBlur`、`color(display-p3)`、外部引用；文件保持 LF、自包含 SVG。
- 独立文件不引用页面 CSS 变量（favicon 在无页面上下文的请求中渲染），所以使用核心调色板字面量。

### D3: 删除无引用 `public/icons.svg`

- 无任何源码 / 配置 / 测试引用，仅历史与本 change 文档提及；6 个 symbol（bluesky/discord/documentation/github/social/x）为脚手架模板遗留，删除以避免旧紫色随包发布。

### D4: 静态品牌资产门禁

- `scripts/quality_gate.mjs` 新增 `checkStaticBrandAssets()`，在 `checkRawColors()` 之后执行：
  - 调色板：`tokens.ts colors` 中的品牌/中性色 `primary/primaryHover/accent/background/card/elevated/foreground/muted/mutedForeground/border` + `#ffffff`（归一化小写）；不重复硬编码核心色值，避免 token 改动漂移；状态色 `success/warning/error/info` 不在静态品牌资产允许集合内。
  - 检查范围：`index.html` 与 `public/**/*.svg`；先剥离 HTML/SVG 注释。
  - 色值：提取 3/4/6/8 位 hex，仅 6 位且属于调色板的合法，3/4/8 位或非白名单 6 位 → error；同时拒绝 `rgb()/rgba()/hsl()/hsla()/hwb()/lab()/lch()/oklab()/oklch()/color()/color-mix()/device-cmyk()/light-dark()` 等 CSS 颜色函数与 CSS 命名色（`fill`/`stroke`/`color`/`background` 等属性或声明中的 `purple`/`rebeccapurple` 等）→ error（列出文件与色值）。
  - 特性：拒绝 SVG/CSS 渐变（`<linearGradient>`/`<radialGradient>`/`<conicGradient>`、`linear-gradient()`/`radial-gradient()`/`conic-gradient()` 及 `repeating-*`）、`<filter>`/`filter:` 滤镜、`color(display-p3 ...)` → error（列出文件与特性）。
  - `theme-color`：对剥离注释后的 `index.html` 收集所有 `meta[name="theme-color"]` 标签并逐个校验；任一缺失（无标签）、content 非 6 位 hex、与 `--sp-color-bg` / `tokens.ts background` 不一致 → error；避免注释内 meta 或后续 meta 绕过。
  - `public/favicon.svg` 缺失 → `addProblem`。
  - 通过时输出 note：`静态品牌资产：theme-color 与 --sp-color-bg 一致，静态 SVG 仅用核心调色板 6 位 hex 且无渐变/滤镜`。
- 该检查始终生效（不依赖 `--strict-colors`），因为旧紫色属于明确的废弃方向而非样式偏好。

### D5: 规则与验证

- `.claude/rules/frontend-ui.md` 令牌与硬编码段补充：静态入口 `theme-color` 与 `--sp-color-bg` 同步；`index.html` 与 `public/**/*.svg` 只用核心调色板 6 位 hex，禁止颜色函数、3/4/8 位 hex、渐变、滤镜与 `display-p3`；gate 会检查。规则 frontmatter 的 `paths` 增加 `index.html` 与 `public/**/*.svg`，确保只改静态资产时规则自动加载。
- 验证：`npm run gate` / `gate:full`、`npx tsc -b --force`、`npm run lint`、`npm run contract:check`、`npm run smoke`、视觉审计 52/52 + `visual:diff`、浏览器加载校验（`theme-color` 与 `/favicon.svg` HTTP 200）。
- 真实后端 N/A：无 API / 契约 / 权限 / 生命周期变化。
