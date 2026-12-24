---
paths:
  - "src/**/*.css"
  - "src/theme/**/*.ts"
  - "src/pages/**/*.tsx"
  - "src/components/**/*.tsx"
  - "src/layouts/**/*.tsx"
  - "index.html"
  - "public/**/*.svg"
---

# 前端视觉与令牌规则（触达页面 / 组件 / 样式时加载）

## 已定视觉方向（不要重新讨论）

- **2026-11-27 定稿：石墨 + 琥珀**。中性底 `#121316/#17181c/#1d1f24`、琥珀主色 `#d9a441`；平色 + 1px 描边、6–8px 圆角；不要渐变发光文字、极光装饰、噪点纹理。详见 `docs/engineering/decisions/2026-11-27-ui-direction.md`。
- **已废弃方向不要再按它改**：2026-11-02 青蓝（`#06b6d4`）、2026-11-12 Stakent 暗紫（`#7C5CFF`）、2026-11-26 顶栏面包屑。
- **同品类 IA 参考**：即梦短剧工作台（项目壳 + 阶段页 + 右侧常驻 Agent；审批/变更集进 Agent 不进新页面；管理/生态页不进创作者导航）。核实记录见 `docs/engineering/reference/jimeng-short-drama-ia.md`；做方案时必须带 URL/截图，不得凭记忆编造参考。
- **去 AI 感的杠杆是作品卡真实视觉，不是给报表上色**：每张承载作品的卡必须带真实封面（`coverStyle(play.thumbnail_url, play.genre)` + `CoverGlyph`，DRAFT 空封面用题材渐变 + 首字水印兜底）；功能导航只在左栏，body 是内容流不是功能磁贴墙；删元素不等于加交互——宏观结构不动时用户会认为"没改"，首页类改动必须同时落地结构变化和交互变化。教训详见 `docs/engineering/decisions/2026-11-03-rollout-content-forward.md` 与 `docs/engineering/rework-lessons.md`。

## 令牌与硬编码

- 活跃令牌同步三处：`src/index.css --sp-*`、`src/theme/tokens.ts`、`src/components/auth/auth.css --sk-*`。`src/pages/public/public.css --lp-*` 当前入口不可达（见代码索引）；恢复公开页时一并同步，不能当作活跃样式。
- 颜色只用 token：组件/样式禁止写原始 6 位 hex 或 rgba；`npm run gate` 已内置 `--strict-colors`，绕过 token 的色值直接 FAIL（目标 0）。新增颜色先落 `src/index.css --sp-*`（CSS/全局语义与半透明阶梯）或 `src/theme/tokens.ts`（JS 侧分类色/渐变调色板，gate 视为 token 定义），公开区走本地 `--lp-*`；不要用 `var(--x, #fallback)` 规避统计。3 位 `#fff`/`#000` 不在统计内。改色先 grep 原始 hex/rgba 逐个替换；不要相信 token 名——例如 `--sp-text-violet` 的值可能已经是中性色。静态品牌资产同样收口：`index.html` 的所有 `theme-color` 必须等于 `--sp-color-bg`，`index.html` 与 `public/**/*.svg` 只用 `tokens.ts colors` 中品牌/中性色（primary/primaryHover/accent/background/card/elevated/foreground/muted/mutedForeground/border）与 `#ffffff` 的 6 位 hex；禁止 `rgb()/hsl()/color()/color-mix()` 等颜色函数、CSS 命名色（`purple`/`rebeccapurple` 等）、3/4/8 位 hex、渐变（含 `conic-gradient()`）、滤镜与 `display-p3`。`npm run gate` 会检查（禁止旧紫色 / 渐变发光 favicon）。
- 全站/全局改动必须先列受影响路由与文件，逐路由截图；只改“代表性页面”不算完成。改色后重跑 `npm run gate`，确认 hex/rgba 绕过为 0、统计没有回升。
- UI 完成必须有桌面 1440×900 + 移动 390×844 截图和 `manifest.json`；统一用 `node tests/visual_audit.mjs`，不要临时写一次性截图脚本。截图前等待动画 ≥500ms，避免 antd Modal 半透明入场帧误判。需要证明“确实改了”时跑 `npm run visual:diff`；确认变化后用 `-- --update` 接受基线。
- 设计诊断顺序：内容密度 → 装饰层 → 信息层级 → 交互 → 颜色。用户说“AI 感/单调”时不要默认改色或换组件；先对照同品类平台（即梦/可灵/海螺/LibTV）并给出带 URL/截图的方案。
- 一次只改一个页面/一个结构，用户确认后再铺开；禁止先全站换肤再让用户验收。
