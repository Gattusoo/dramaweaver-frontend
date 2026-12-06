# 去 AI 感 rollout 原则（2026-11-03）

> 已定结论存档。执行细则在 `.claude/rules/frontend-ui.md`；视觉方向见 `2026-11-27-ui-direction.md`。

**核心结论（仍有效）**：AI 感的根因不是缺语义色或交互组件，而是作品卡没有真实生成物封面、body 里堆功能磁贴。

- 每张承载作品的卡 = 真实封面在前：用 `coverStyle(play.thumbnail_url, play.genre)` + `CoverGlyph`；DRAFT 封面为空时用题材渐变 + 首字水印兜底。
- 功能导航只在左栏，不进 body：`CreateHomePage` 的 `cr-tools` 五个 NavTile 磁贴墙已删除；"等你拍板"改迷你封面卡。
- `ConsoleIndexPage` 的 `BoardCard` 已加 16:9 封面；`PageHeader` 已有可选 `media` 槽，`PlayDetailPage` / `GenerationConsolePage` 接入封面缩略图。
- **教训：删元素不等于加交互。** 宏观结构不动时用户会认为"没改"；首页类改动必须同时落地结构变化和交互变化。
- 公开区虽已下线，`publicTheme.ts` / `CoverGlyph.tsx` / `public.css` 仍被内部页复用，不要当死代码删除。

**Why**：2026-11-02 铺满语义色/NavTile 的页面仍被用户说 AI 感十足；真正差距是对标平台工作卡有真实缩略图，而本项目是零视觉报表。
**How to apply**：下次做"去 AI 感"先问是不是又在对报表上色——杠杆永远是让作品卡带真实视觉、让 body 是内容流而非功能磁贴墙。
