# frontend/public-gallery Specification

## Purpose
定义作品广场与公开短剧详情页：匿名浏览已公开发布的短剧，观看成片。

## Requirements

### Requirement: 公开 API 客户端

系统 SHALL 使用独立的 API 客户端访问 `/api/public/*`：请求不附带 Authorization，401 不触发 token 刷新与登录跳转。

#### Scenario: 携带过期 token 访问公开页

- **WHEN** 本地保存的 access token 已过期，用户打开 `/explore`
- **THEN** 公开接口请求不带 token，页面正常加载，不跳转登录页

### Requirement: 作品广场

系统 SHALL 在 `/explore` 以 9:16 海报网格展示已发布短剧，支持题材筛选、关键词搜索（300ms 防抖）、最新/最热排序，以「加载更多」分页。筛选条件 SHALL 同步到 URL 查询参数。

#### Scenario: 深链筛选

- **WHEN** 用户打开 `/explore?genre=甜宠&ordering=-play_count`
- **THEN** 题材「甜宠」与「最热」处于选中状态，列表按条件加载

#### Scenario: 无结果

- **WHEN** 筛选后没有作品
- **THEN** 显示「没有符合条件的作品」和「清除筛选」按钮

### Requirement: 短剧详情与观看

系统 SHALL 在 `/watch/:playId` 展示竖屏播放器、选集、简介、角色与同题材推荐。当前集 SHALL 同步到查询参数 `ep`。集无成片时 SHALL 显示海报和「该集暂无成片」。短剧不存在或未公开时 SHALL 显示 404 结果页并提供返回作品广场。

#### Scenario: 切换选集

- **WHEN** 用户在第 1 集点击选集「3」
- **THEN** 播放器加载第 3 集，地址变为 `?ep=3`，选集按钮「3」标记为当前（aria-current）

#### Scenario: 未公开的短剧

- **WHEN** 用户打开一部未发布短剧的 `/watch/:id`
- **THEN** 显示 404 结果页，不暴露任何内部字段

### Requirement: 海报卡可访问

海报卡 SHALL 为可键盘聚焦的链接，名称包含标题、题材与集数；无封面时 SHALL 使用题材色渐变占位并保持 9:16 比例。

#### Scenario: 键盘浏览

- **WHEN** 用户用 Tab 聚焦一张海报卡并按 Enter
- **THEN** 打开该短剧的 `/watch/:playId`，读屏朗读「标题，题材，N 集」

#### Scenario: 无封面

- **WHEN** 作品 cover_url 为空
- **THEN** 卡片显示题材色渐变与标题排版，尺寸与有封面的卡片一致
