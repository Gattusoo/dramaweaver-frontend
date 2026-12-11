# Proposal: 收敛创作助手入口——删除 /studio 列表页，待拍板并入作品页

## Why

/studio 首页（创作助手首页）与 /plays（作品页）职责重复：两页都列全部短剧、都按状态筛选排序。经逐项核对：

- 「继续创作」冗余——作品页 `WorkCard` hover 已有「助手」直达 `/studio/:playId`。
- 「全部项目网格」冗余——作品页的搜索/防抖/状态多选/类型筛选/排序比 studio 首页更全。
- studio 首页唯一不可替代的是「待你拍板」（审核暂停、卡住付费流水线的剧，直达 `/console/:id?action=review`）。

结论：删除 /studio 列表页与主导航「助手」一级入口，保留 /studio/:playId 工作台；把「待你拍板」并入 /plays，采用**网格置顶**形态（preview=3）：待拍板卡排到作品网格最前（复用 WorkCard `is-paused` 角标），不新增任何区块；待拍板卡 hover 操作增加「去审核」主操作。

## What Changes

- **删除 /studio 列表页路由与页面**：`src/pages/studio/StudioIndexPage.tsx` 及其样式中 `sp-studio-home__*`（含上一轮卡片改版新增部分）随页面一并删除。
- **删除主导航「助手」一级入口**：`MainLayout.tsx` 导航项 `{ to: '/studio', label: '助手' }` 移除；`/studio/:playId` 工作台仍可经作品卡「助手」/ URL 直达进入。
- **/plays 待拍板置顶**：`PlayListPage` 排序时把 `isPausedStatus` 的剧排到最前（保留当前 sort 键的组内次序）。
- **WorkCard 可选 review prop**：新增可选 `reviewTo?: string`；传入且作品处于审核暂停时，hover 操作区增加「去审核」主操作（`Link` 到 `/console/:id?action=review`）。默认不传时行为不变，不影响 /create 等其它用 WorkCard 的页面。
- **清理预览代码**：删除 `PlayListPage` 的 `preview_pending` 开关与全部 Preview* 组件、`studio.css` 末尾预览样式、`scripts/preview_shots.mjs`、`scripts/preview_proxy.mjs`。

## Non-goals

- 不删除 `/studio/:playId` 工作台（三栏创作工作台保留，仅去掉其列表首页）。
- 不改「待你拍板」的数据来源与判定（仍用 `isPausedStatus` + `REVIEW_POINT_OF`）。
- 不改 WorkCard 的默认结构与其它页面的卡片观感（review prop 为可选，默认不渲染）。
- 不做上一轮待定的 studio 首页卡片改版（页面已删，`frontend-studio-home-card-redesign` 随页面删除而作废，归档时标注 superseded）。

## 影响范围

- `src/pages/admin/plays/PlayListPage.tsx`、`src/components/work/WorkCard.tsx`、`src/layouts/MainLayout.tsx`、`src/router/index.tsx`
- 删除 `src/pages/studio/StudioIndexPage.tsx`；`src/pages/studio/studio.css` 移除 studio-home 相关段（工作台 `sp-studio__*`/`sp-canvas__*` 等保留）
- 不涉及 API、类型、mock、后端变化。

## 验证

- `npm run gate:full`（tsc / lint / build / openspec validate）
- `npm run smoke`（删除路由后核心路径不回归）
- 视觉：`node tests/visual_audit.mjs`（/studio 路由移除后更新路由清单；/plays 待拍板置顶与 hover「去审核」截图）
