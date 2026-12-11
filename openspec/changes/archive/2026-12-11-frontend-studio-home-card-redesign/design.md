# Design: /studio 首页项目卡去 AI 感改版

> **状态：superseded（2026-12-11 归档）**：`/studio` 列表页已由 `frontend-assistant-entry-consolidation` 删除；本设计仅作历史记录，不再实施，spec delta 不合并。

## 背景与根因

AI 味的具体来源（代码可指认，非玄学）：

1. **亮紫渐变占位**：studio 三处卡片无封面时用 `coverStyle(thumbnail_url, genre)`——等等，需先核对。实际 `coverStyle` 在图源非法时回退 `genreGradient`（题材深色渐变），并非亮紫。亮紫来自 `ContinueHero` 的 `hero` 背景 `radial-gradient(primary 12%)` 与占位大字的颜色/透明度，以及待拍板卡的 `color-mix(primary 45%)` 描边。真正的大字占位是 `sp-studio-home__glyph{ opacity .5 }`、hero-glyph `.45`、pending-glyph `.45`，叠在题材渐变上，字大且白，观感突兀。
2. **透明度差异**：works 卡水印 `opacity: 0.18`，studio 卡大字 `0.45~0.5` 且 `font-weight:700`，字更重更抢眼。
3. **整卡紫描边**：待拍板卡 `border-color: color-mix(primary 45%)`，一整片紫色描边卡片；works 卡待处理是 `border-color: primary + 3px 20% ring`，更收敛。

> 实施前须先核对每个占位元素的实际背景来源（`coverStyle` 渐变 vs hero radial），逐项替换，不要相信类名。

## 决策

### D1 卡片结构对齐 WorkCard，主操作分派保留 studio 语义

- 项目卡复用 `WorkCard` 的视觉结构（3:4 封面链接 + 底部渐变信息条 / 无封面纸卡 + 卡下细进度条 + hover 快捷操作），但**不复用其跳转**：studio 项目卡主点击 = `/studio/:playId`（继续创作），快捷操作给「详情 / 控制台」。
- 待拍板卡保留横向紧凑布局（信息密度），主操作 = 去审核，次操作 = 和助手讨论，仅替换占位与描边。
- ContinueHero 保留大卡在首屏的信息结构，仅替换封面块占位与背景。

理由：studio 首页定位「现在做什么」，主操作必须直达工作台/审核；works 卡定位「浏览」，整卡进详情。两者观感统一、语义各自成立。

### D2 占位统一为题材深色渐变 + 低透明水印 / muted 平色

- 无封面一律 `coverStyle`（回退 `genreGradient`），水印透明度对齐 works 的 `0.18`、`font-weight` 降到 600 以下或改用题材徽章。
- ContinueHero 的 `radial-gradient(primary 12%)` 背景移除，改 `var(--sp-color-card)`；封面块用真实封面或题材深色渐变。
- 待拍板描边对齐 works 的「primary 边 + 3px 20% ring」，移除整卡 45% 紫描边。

### D3 网格改竖卡

`sp-studio-home__grid` 由 `minmax(330px,1fr)` 改 `minmax(180px,1fr)`；移动端 2 列。hover 去掉 `translateY(-2px)`，仅边框变深 + 快捷操作淡入（对齐 works 的 `hover border-color`）。

### D4 不动共享 CoverGlyph

`CoverGlyph` 被 RankRow / WorkCard / PosterCard / studio 共用。本次只新增/修改 studio 自己的 `sp-studio-home__*` 占位类；若需水印，沿用 `CoverGlyph` 传 className，不改其内部样式，避免全域漂移（R6）。

## 契约 / 数据

无 API 变化。卡片仍消费 `playsApi.list()` 返回的 `Play`：`thumbnail_url / genre / title / status / total_episodes / updated_at / episodes`，字段不变。

## 回滚

单 change 单 commit；样式与 JSX 集中在 `StudioIndexPage.tsx` 与 `studio.css`，revert 即回滚。
