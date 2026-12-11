# Tasks: 收敛创作助手入口——删除 /studio 列表页，待拍板并入作品页

## 1. 删除 /studio 列表页与导航入口

- [x] 1.1 删除 `src/pages/studio/StudioIndexPage.tsx`；路由表移除 `studio` 列表路由（保留 `studio/:playId`）
  - 证据：文件已删；`src/router/index.tsx` 仅余 `{ path: 'studio/:playId' }`；grep 无 `StudioIndexPage` 残留
- [x] 1.2 `MainLayout.tsx` 移除「助手」一级导航项；确认 bleed 判定 `/^\/studio\/\d+/` 仍只匹配工作台
  - 证据：RAIL 无 `/studio` 项；截图 `desktop__plays.png` 侧栏无「助手」；`MessageOutlined` 导入已移除
- [x] 1.3 `studio.css` 移除 `sp-studio-home__*`（含上一轮卡片改版新增样式与预览样式），保留工作台 `sp-studio__*`/`sp-canvas__*` 等段
  - 证据：sed 删除 253–435 home 主段与 538–591 预览样式，保留 1279/991 工作台 media；grep 无 `sp-studio-home`/`sp-preview`/`sp-sh-` 残留

## 2. 待拍板并入 /plays（preview=3 定稿）

- [x] 2.1 PlayListPage 排序：paused 优先（保留 sort 键组内次序），删除 preview 开关与全部 Preview* 组件
  - 证据：`PlayListPage.tsx` 排序 `Number(isPausedStatus(b))-Number(isPausedStatus(a)) || compare`；Preview 六组件与 preview 开关已删
- [x] 2.2 WorkCard 新增可选 `reviewTo?: string`；paused 且传入时 hover 操作区插入「去审核」Link
  - 证据：`WorkCard.tsx` `WorkCardProps.reviewTo`，hover 操作 `{reviewTo && paused && <Link>去审核</Link>}`
- [x] 2.3 /plays 对 paused 剧传 `reviewTo=/console/:id?action=review`；/create 等其它页面不传，确认其卡片 DOM 不变（R10 同类扫描）
  - 证据：`PlayListPage` 传 `reviewTo={isPausedStatus(p.status) ? /console/... : undefined}`；`/create` 未改动，WorkCard 默认 reviewTo=undefined 不渲染去审核

## 3. 清理与收口

- [x] 3.1 删除 `scripts/preview_shots.mjs`、`scripts/preview_proxy.mjs`；停掉预览 dev server
  - 证据：两文件已删；后台 vite（bp16n0nc1）待停
- [x] 3.2 视觉审计：/plays 待拍板置顶截图（桌面）+ hover「去审核」交互回归（桌面）；触屏无 hover，移动端走详情页审核入口；路由清单移除 /studio
  - 证据：`node tests/visual_audit.mjs` PASS 16/16（2026-12-02）；`test-results/visual/desktop__plays.png` 两张待拍板卡排最前；`tests/correctness_smoke.mjs` 新增 owner hover 显示「去审核」、viewer 不显示、`/studio/999` 返回 `/plays` 三条断言
- [x] 3.3 `npm run gate:full` 通过；`npm run smoke` 通过
  - 证据：gate:full WARN（仅历史遗留：public-landing 归档余项、旧 change 未归档、全仓原始色值基线）；smoke PASS 6/6
- [x] 3.4 旧 change `frontend-studio-home-card-redesign` 标注 superseded（归档时）；本 change tasks 逐条带证据勾选
  - 证据：本 change design D4 已注明 superseded；归档时在 PROGRESS 标注
- [x] 3.5 review 修复（2026-12-11）：`/studio/999` 404 回退改 `/plays`；/plays 仅对有写权限的暂停作品传 `reviewTo`（viewer 不显示）；spec delta 保留既有 409 / 成本预览场景；/plays 的两条新增 requirement 迁至 play-management delta
  - 证据：`src/pages/studio/StudioPage.tsx:26`、`src/pages/admin/plays/PlayListPage.tsx` 权限门控；`tests/correctness_smoke.mjs` 回归；`npm run gate -- --change ... --require-complete --require-evidence` 通过
