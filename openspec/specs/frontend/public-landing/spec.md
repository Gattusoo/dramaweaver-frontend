# frontend/public-landing Specification

## Purpose
定义无需登录即可访问的平台首页：展示平台能力、生产流程与精选公开作品，并引导注册、登录或进入工作台。

## Requirements

### Requirement: 公开首页可匿名访问

系统 SHALL 在 `/` 渲染公开首页，未登录用户不得被重定向到登录页。首页 SHALL 包含导航、首屏、数据条、作品精选、平台能力、生产流程、创作助手介绍、底部 CTA 与页脚。

#### Scenario: 未登录访问根路径

- **WHEN** 未登录用户打开 `/`
- **THEN** 显示公开首页，地址栏保持 `/`，不跳转 `/login`

#### Scenario: 已登录访问根路径

- **WHEN** 已登录用户打开 `/`
- **THEN** 显示公开首页，导航右侧显示「进入工作台」并链接到 `/plays`，不显示「登录」

### Requirement: 首屏与行动号召

首屏 SHALL 给出一句话价值主张、主按钮「免费开始创作」（未登录 → `/register`，已登录 → `/plays/new`）与次按钮「浏览作品」（→ `/explore`）。首屏 SHALL 展示精选作品海报轮播；轮播 SHALL 在悬停或键盘聚焦时暂停，并在 prefers-reduced-motion 时不自动切换。

#### Scenario: 减少动效

- **WHEN** 系统开启 prefers-reduced-motion
- **THEN** 轮播不自动切换，用户仍可通过按钮切换

### Requirement: 数据条

首页 SHALL 展示公开统计：已发布短剧数、累计集数、总时长、题材数。统计接口失败或返回 0 部时 SHALL 隐藏数据条，不显示错误。

#### Scenario: 统计接口不可用

- **WHEN** GET /api/public/stats/ 返回错误
- **THEN** 数据条不渲染，页面其余部分正常显示

### Requirement: 作品精选

首页 SHALL 按题材 tab 展示最多 10 部已发布短剧的 9:16 海报卡，并提供「查看全部」链接到 `/explore`。无公开作品时 SHALL 显示空态和「开始创作」入口。

#### Scenario: 切换题材

- **WHEN** 用户点击题材 tab「甜宠」
- **THEN** 精选区只显示题材为「甜宠」的作品

### Requirement: 能力与流程展示

首页 SHALL 以卡片展示 6 项平台能力，并以 7 步时间线展示生产流程，标出大纲、剧本两个人工审核点。

#### Scenario: 查看生产流程

- **WHEN** 访客滚动到「生产流程」区
- **THEN** 看到大纲、剧本、定妆、分镜、素材、合成、发布 7 步，大纲与剧本步骤带「人工审核」标记
