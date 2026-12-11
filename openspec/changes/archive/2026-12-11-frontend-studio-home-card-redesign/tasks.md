# Tasks: /studio 首页项目卡去 AI 感改版

> **状态：superseded（2026-12-11 归档）**：目标页面 `/studio` 列表页已由 `frontend-assistant-entry-consolidation` 删除；以下勾选与截图是当时的历史证据，当前代码已无对应页面。归档使用 `--skip-specs`。

## 1. 项目网格卡（ProjectCard → 3:4 竖卡）

- [x] 1.1 改写 `ProjectCard`：3:4 封面链接（有封面=真实封面 + 底部渐变信息条；无封面=题材深色渐变 + 低透明水印 / muted 平色 + 题材徽章），主点击直达 `/studio/:playId`
  - 证据：`src/pages/studio/StudioIndexPage.tsx` `ProjectCard`（cover-link + card-bg + card-paper）；`studio.css` `sp-studio-home__card-cover/-bg/-paper`
- [x] 1.2 卡下细进度条（默认可见）+ hover 快捷操作（详情 / 控制台）
  - 证据：`sp-studio-home__card-foot / -actions`；无封面剧「闪婚后被大佬宠上天」等以纸卡呈现（截图 `test-results/visual/desktop__studio.png`）
- [x] 1.3 待拍板态：左上角标 + 细 ring，移除整卡紫描边
  - 证据：`sp-studio-home__card.is-pending .sp-studio-home__card-cover`（primary 边 + 3px 20% ring）
- [x] 1.4 网格容器 `sp-studio-home__grid` 改 `minmax(180px,1fr)`，移动 2 列；hover 去 `translateY`
  - 证据：`studio.css` 网格改为竖卡网格，hover 仅 `border-color` 变深

## 2. 待你拍板卡（PendingCard）

- [x] 2.1 占位由亮紫大字改题材深色渐变 / muted 平色 + 题材徽章
  - 证据：`sp-studio-home__pending-glyph` opacity 0.45→0.18、font-weight 700→600
- [x] 2.2 整卡紫描边改左上角标 + 细 ring；主操作去审核、次操作和助手讨论保持不变
  - 证据：`pending-card` 描边改 `border + 3px 20% ring`；新增 `pending-corner` 角标（截图 desktop__studio.png）

## 3. 继续创作大卡（ContinueHero）

- [x] 3.1 封面块：真实封面或题材深色渐变 + 低透明水印（移除亮紫渐变 + 大字）
  - 证据：`sp-studio-home__hero-glyph` opacity 0.45→0.18、font-weight 700→600
- [x] 3.2 hero 背景移除 `radial-gradient(primary 12%)`，改 `--sp-color-card`
  - 证据：`sp-studio-home__hero` 背景改为 `var(--sp-color-card)`

## 4. 收口

- [x] 4.1 视觉审计：桌面 + 移动截图（改动前后对比），确认无亮紫渐变大字残留
  - 证据：历史 `node tests/visual_audit.mjs` PASS 18/18（2026-12-01，当时 /studio 在默认路由）；`test-results/visual/desktop__studio.png` / `mobile__studio.png`。当前页面已删除，manifest 未保留，截图仅作历史记录。
- [x] 4.2 `npm run gate -- --change frontend-studio-home-card-redesign --require-complete` 通过
  - 证据：勾选后重跑通过（见下）
- [x] 4.3 `npm run gate:full` 通过（tsc / lint / build / openspec validate）
  - 证据：`npm run gate:full` → WARN（仅历史遗留：public-landing 归档余项、全仓原始色值基线），无本 change 新增错误
- [x] 4.4 `npm run smoke` 通过（卡片跳转 / 状态展示不回归）
  - 证据：`npm run smoke` PASS 6/6 套件
- [x] 4.5 同类扫描：确认 `/plays`、`/` 未被本改动影响（CoverGlyph 本体未动）
  - 证据：仅改 `StudioIndexPage.tsx` 与 `studio.css` 的 `sp-studio-home__*`；`CoverGlyph.tsx`、`work.css`、`publicTheme.ts` 未改
