# Tasks

## 1. 基础

- [x] 1.1 src/types/public.ts：PublicPlay、PublicPlayDetail、PublicStats、分页结果
- [x] 1.2 src/api/public.ts：独立 axios 实例（无 token、401 不跳转，mock 模式走 mockAdapter）；plays.list / plays.get / stats
- [x] 1.3 src/mock/public.ts：基于 seed 中 PUBLISHED 短剧生成公开数据（补充若干已发布作品），支持 genre / search / ordering / page，未发布返回 404
- [x] 1.4 publicTheme.ts：题材 → 渐变色映射；海报占位

## 2. 布局与路由

- [x] 2.1 PublicLayout：顶部导航（透明→滚动后白底，已登录显示「进入工作台」）、页脚、跳到主要内容链接
- [x] 2.2 router：新增 `/`、`/explore`、`/watch/:playId`；删除 index → /plays 重定向
- [x] 2.3 safeRedirect 默认值改为 `/plays`；后台 Logo 链接到 `/`

## 3. 首页

- [x] 3.1 首屏：价值主张、CTA（按登录态区分）、题材 chip、精选海报轮播（悬停/聚焦暂停，减少动效不自动播放）
- [x] 3.2 数据条（失败或为 0 时隐藏）
- [x] 3.3 作品精选：题材 tab + 海报网格（≤10）+ 查看全部；空态
- [x] 3.4 平台能力 6 卡、生产流程 7 步时间线（标注审核点）、创作助手示意、底部 CTA

## 4. 作品广场与详情

- [x] 4.1 PosterCard：9:16、集数角标、播放量（>0 时）、键盘可访问
- [x] 4.2 /explore：搜索（防抖）、题材 chip、排序、URL 同步、加载更多、空态/无结果/错误态
- [x] 4.3 /watch/:playId：播放器、选集（?ep=，aria-current）、简介、角色、同题材推荐、404

## 5. 验证

- [x] 5.1 npx tsc -b、oxlint、vite build 通过

## 归档例外（2026-12-11 记录）

- **5.2 mock 模式验证**：不适用——公开区实现已从当前代码下线。核实：`src/router/index.tsx` 无 `/explore`、`/watch/:playId` 路由，`/` 在 `ProtectedRoute` 内重定向 `/create`；`src/api/public.ts`、`src/types/public.ts`、`src/mock/public.ts` 均不存在；`src/pages/public/` 仅余样式/主题工具。
- **5.3 后端公开接口联调**：阻塞——后端公开接口未落地，且前端公开区当前不可达，无验收对象。
- **原因**：归档时公开区尚未完成验证；后续公开区入口被移除，原任务失去验收对象，不能勾选为通过。
- **owner**：前端仓库（恢复公开区时）。
- **下次验收条件**：启动恢复公开区的 change 时，先恢复路由/API/页面，再补 5.2 mock 验证与 5.3 真实后端联调；在此之前不得把本 change 当作已验证。
- **相关主 spec 现状**：`openspec/specs/frontend/public-landing|public-gallery|app-infrastructure` 仍保留公开区目标契约，恢复时需同步核实。
