# Proposal: /studio 首页项目卡去 AI 感改版

> **状态：superseded（2026-12-11 归档）**：目标页面 `/studio` 列表页已由 `frontend-assistant-entry-consolidation` 删除，本 change 的实现对象不存在；归档使用 `--skip-specs`，不合并本 change 的「创作助手首页」spec delta。

## Why

/studio 首页（创作助手首页）的继续创作大卡、待你拍板卡、项目网格卡三处，占位都使用 `--sp-color-primary → --sp-color-accent` 的亮紫渐变 + 一道 0.45~0.5 透明度的题材首字大字（`studio.css` 的 `hero-glyph / pending-glyph / glyph`），叠加整卡紫描边，观感偏「模板 dashboard / AI 生成占位」，与产品想要的「内容优先」不符。

同仓库 `WorkCard`（/works 作品卡，`work.css`）已确立一套更克制的语言：有封面用真实封面 + 底部渐变信息条；无封面回退题材深色渐变（`genreGradient`，8 种沉稳深色，与白字对比 ≥4.5:1）+ 极低透明度（0.18）水印或 muted 平色纸卡 + 题材徽章；待处理只用左上角标 + 细 ring，不整卡描边。本变更把 /studio 首页三处卡片对齐到这套语言，去除亮紫渐变 + 大字占位。

## What Changes

- **项目网格卡（ProjectCard）**：由横向任务卡（左 88px 拇指 + 右信息排）改为 3:4 竖卡，对齐 `WorkCard` 结构：封面链接（有封面=真实封面 + 底部渐变信息条；无封面=题材深色渐变 + 低透明水印或 muted 平色 + 题材徽章）+ 卡下细进度条 + hover 快捷操作。**主点击目标直达 `/studio/:playId`**（继续创作，区别于 works 卡整卡进详情）；待拍板卡主操作 = 去审核 `/console/:playId?action=review`。
- **待你拍板卡（PendingCard）**：横条卡保留横向布局，但占位由亮紫渐变 + 大字改为题材深色渐变 / muted 平色 + 题材徽章；整卡紫描边改为左上角标 + 细 ring。
- **继续创作大卡（ContinueHero）**：保留大卡信息结构（标题 / 状态 / 进度 / 上次看到第 N 集 / 主操作），封面块由亮紫渐变 + 大字改为真实封面或题材深色渐变 + 低透明水印。
- **网格容器**：项目网格由 `minmax(330px,1fr)` 横卡网格改为 `minmax(180px,1fr)` 竖卡网格，移动 2 列。
- **不改 `CoverGlyph` 本体**（被 RankRow / WorkCard / PosterCard / studio 多处共用），只改 studio 自己的占位样式类，避免把 /works、/rank 一起带变（R6 全域改动另立）。

## Non-goals

- 不改 /works、/rank、/ 等其他页面的卡片（仅 /studio 首页）。
- 不改卡片的业务逻辑：状态判定、进度计算、路由跳转目标、筛选/排序逻辑保持不变。
- 不引入 shadcn/Tailwind 新依赖（沿用 antd + 自定义 CSS 复刻目标观感）。
- 不改 ContinueHero 的信息结构与主操作分派逻辑（仅视觉占位与描边）。

## 影响范围

- `src/pages/studio/StudioIndexPage.tsx`：三个卡片组件的 JSX 结构与 className。
- `src/pages/studio/studio.css`：`sp-studio-home__*` 相关占位 / 描边 / 网格样式。
- 不涉及 API、类型、mock、路由变化。

## 验证

- 视觉：`node tests/visual_audit.mjs` 桌面 1440×900 + 移动 390×844 截图（改动前后对比）。
- 门禁：`npm run gate -- --change frontend-studio-home-card-redesign --require-complete`、`npm run gate:full`。
- 冒烟：`npm run smoke`（确认卡片跳转与状态展示不回归）。
