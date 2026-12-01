# Proposal

## Why

打开站点会直接跳到登录页，访客看不到平台能做什么，也看不到已经产出的作品。作为 AI 短剧生产平台，首页应该先展示能力和成片，再引导注册、登录。用户已经确认改为「先展示、后登录」。

## What Changes

- 新增公开首页 `/`：顶部导航、首屏（价值主张 + 主 CTA + 成片轮播）、数据条、作品广场精选、平台能力、生产流程、创作助手介绍、底部 CTA、页脚
- 新增作品广场 `/explore`：浏览全部已公开发布的短剧，支持按题材筛选、按最新/最热排序、关键词搜索、分页加载
- 新增短剧详情 `/watch/:playId`：竖屏播放器、选集、简介、角色表、同题材推荐
- 路由调整：`/` 不再重定向到 `/plays`，改为公开首页；后台首页改为 `/plays`；登录后默认进入 `/plays`
- 新增公开 API 客户端（不带 token、401 不跳登录），以及对应的 mock
- **BREAKING（后端依赖）**：需要后端新增匿名可读的公开接口（见 design.md D2），目前后端所有接口都要求登录

## Capabilities

### New Capabilities

- `frontend/public-landing`：公开首页与平台能力展示
- `frontend/public-gallery`：作品广场与公开短剧详情

### Modified Capabilities

- `frontend/app-infrastructure`：路由新增公开区；`/` 不再重定向；登录默认去向改为 `/plays`

## Non-goals

- 不做 C 端账号体系（点赞、收藏、评论、关注），只展示统计数字
- 不做付费、会员
- 不改后端代码（后端接口另开 change）

## Impact

- 新增：src/pages/public/**、src/api/public.ts、src/types/public.ts、src/mock/public.ts、src/layouts/PublicLayout.tsx
- 修改：src/router/index.tsx、src/pages/auth/LoginPage.tsx（默认去向）、src/utils/redirect.ts（默认值）、src/layouts/MainLayout.tsx（品牌区可回到首页）
- 后端：需新增 `/api/public/*` 只读接口
