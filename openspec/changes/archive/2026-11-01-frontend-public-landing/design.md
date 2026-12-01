# Design

## 调研与借鉴

本环境 WebSearch / WebFetch 不可用，以下结论来自已有认知，未经 2026 年实时调研核实。

| 平台 | 借鉴点 |
|---|---|
| 即梦 Dreamina、可灵 Kling、海螺 Hailuo | 首屏一句话价值主张 + 主 CTA；首页核心是「作品广场」瀑布流；题材 chip 筛选 |
| 红果短剧、抖音短剧 | 9:16 竖版海报卡、集数角标、播放量；详情页竖屏播放器 + 选集网格 |
| Runway、Pika | 能力分区用大卡片 + 短视频/示意图；生产流程用分步横向时间线 |
| Vercel、Linear 官网 | 数据条（社会证明）、深色首屏渐变、底部重复 CTA、简洁页脚 |

ui-ux-pro-max 规则：首屏 CTA 清晰、作品卡统一比例预留空间（防 CLS）、图片懒加载、动效尊重 prefers-reduced-motion、无 emoji 图标、对比度 ≥ 4.5:1、所有卡片可键盘访问。

## D1 页面结构

### 首页 `/`

    ┌ 导航（透明 → 滚动后白底）：Logo · 首页 · 作品广场 · 能力 · 流程 ·· [登录] [免费开始]   已登录：[进入工作台]
    ├ 首屏（深色渐变 #1E1B4B → 紫/青光晕）
    │   左：标题「一句话，生成一部 AI 短剧」、副标题、[免费开始创作] [浏览作品]、题材 chip
    │   右：3 张竖版海报层叠轮播（精选作品）
    ├ 数据条：已发布短剧 N 部 · 累计 N 集 · 总时长 N 小时 · 覆盖 N 个题材
    ├ 作品广场精选：题材 tab（全部/霸总/甜宠/穿越/…）+ 9:16 海报网格（最多 10 部）+ [查看全部]
    ├ 平台能力：6 张卡（AI 编剧、智能分镜、角色定妆、AI 配音、自动合成、多渠道发布）
    ├ 生产流程：7 步横向时间线（大纲→剧本→定妆→分镜→素材→合成→发布），标注两个人工审核点
    ├ 创作助手：左文案，右静态示意（对话 + diff 提案）
    ├ 底部 CTA 横幅
    └ 页脚：产品 / 资源 / 版权

### 作品广场 `/explore`

- 顶部：标题 + 搜索框；题材 chip 单选（全部 + 后端返回的题材）；排序 Segmented（最新 / 最热）
- 9:16 海报网格，`auto-fill minmax(160px, 1fr)`；「加载更多」按钮（不用无限滚动，键盘与读屏更友好）
- 空态、无结果态（附清除筛选）、错误态（附重试）

### 详情 `/watch/:playId`

- 左：9:16 播放器（有 video_url 时 `<video controls>`，否则海报 + 「该集暂无成片」）
- 右：标题、题材、集数、总时长、简介、选集网格（按集号，当前集高亮）、角色表（名称 + 角色定位 + 简介）
- 底部：同题材推荐（最多 6 部）
- 详情不存在 / 未公开 → 404 结果页 + 返回作品广场

## D2 公开接口契约（后端需新增，前端先按此 mock）

均 `AllowAny`，`authentication_classes = []`（避免携带过期 token 时 401），只返回 `status=PUBLISHED` 的短剧，不暴露 created_by、prompt、agent_config、成本等内部字段。

    GET /api/public/plays/?genre=&search=&ordering=-published_at|-play_count&page=
      → { count, next, previous, results: PublicPlay[] }
    GET /api/public/plays/{id}/          → PublicPlayDetail（404 若未发布）
    GET /api/public/stats/               → { plays, episodes, total_duration_seconds, genres: [{genre, count}] }

    PublicPlay       = { id, title, genre, synopsis, total_episodes, cover_url, published_at, play_count }
    PublicPlayDetail = PublicPlay & {
      episodes: [{ id, episode_number, title, duration_seconds, video_url, cover_url }],   // 仅已完成的集
      characters: [{ id, name, role, description }]
    }

play_count 后端暂无来源时返回 0，前端在为 0 时不显示播放量。

## D3 路由与鉴权

    /                 公开首页（PublicLayout）
    /explore          作品广场（PublicLayout）
    /watch/:playId    详情（PublicLayout）
    /login /register  不变
    /plays …          受保护（MainLayout），原 `index → /plays` 重定向删除，改为显式路由

- 已登录用户访问 `/` 仍显示首页，导航右侧变为「进入工作台」
- `safeRedirect` 默认值由 `/` 改为 `/plays`，登录、注册成功后默认进后台
- 后台品牌区（Logo）链接到 `/`
- 公开 API 使用独立 axios 实例：不加 Authorization、401 不触发刷新与跳转；mock 模式同样走 mockAdapter

## D4 视觉

- 沿用全站 token：主色 #7C3AED、青 #0891B2、深底 #1E1B4B；首屏与 CTA 横幅为深色，其余为浅底 #F7F6FB
- 海报无图时用「题材色渐变 + 标题排版」占位，保证网格整齐（题材→色值映射见 publicTheme.ts）
- 海报卡：9:16 `aspect-ratio`、右上集数角标、底部渐变遮罩上的标题；hover 上浮 2px（减少动效时关闭）
- 首屏轮播 5s 自动切换，悬停 / 聚焦时暂停，提供上一张/下一张按钮；prefers-reduced-motion 时不自动切换
- 单独的 public.css，类名前缀 `.sp-pub-`

## 风险

- 后端接口未实现前，真实环境首页只能显示空态（数据条隐藏、广场显示「暂无公开作品」），不会报错
- 公开详情直接给出 video_url，若对象存储是私有桶需后端签名 URL
