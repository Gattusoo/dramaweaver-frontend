# frontend/play-management Specification

## Purpose
定义前端作品管理——短剧列表与队列、详情页、创建入口与权限分层。

## Requirements

### Requirement: 短剧列表页与队列视图

系统 SHALL 实现 `/plays` 作为唯一跨项目作品列表，以卡片网格展示当前用户可见的 Play，每张卡片显示标题、类型、集数、状态（StatusBadge）。页面 SHALL 支持 `view=all|queue`（缺省或非法值回退 `all`）：`all` 为作品墙，提供搜索（标题/简介/类型）、状态多选、类型筛选、排序（最近更新/最近创建/按标题）与待拍板置顶；`queue` 为状态队列，以同一份 `playsApi.list()` 数据按待我审核 / 生成中 / 草稿 / 已完成分组，复用统计卡，保留搜索与类型筛选，不显示状态多选与排序。`queue` SHALL 开启 15 秒轮询，`all` SHALL NOT 轮询。页面 SHALL 保留「发布记录」（`/publications`）、导入与新建短剧（`/create`）入口。队列卡片 SHALL 打开 `/plays/:id?stage=runs`，待审核且当前用户可写的卡片 SHALL 带 `action=review`；`all` 的作品卡 SHALL 打开 `/plays/:id` 概览。Phase 1 尚未实现项目壳层 `runs` 阶段，`PlayDetailPage` SHALL 将 `/plays/:id?stage=runs` 兼容重定向到 `/console/:id` 并保留 `action` 等其余 query（`action=review` 由控制台打开审核弹窗）；Phase 2 落地 `runs` 阶段后移除该桥接。`/console` SHALL 重定向 `/plays?view=queue`；旧 `ConsoleIndexPage` 表格与迷你流水线 SHALL NOT 作为第二套页面保留。

#### Scenario: 查看短剧列表

- **WHEN** 用户访问 `/plays`
- **THEN** 页面调用 `GET /api/plays/`，以卡片网格展示所有短剧

#### Scenario: 搜索短剧

- **WHEN** 用户在搜索框输入「霸总」
- **THEN** 列表筛选标题、简介或类型包含「霸总」的短剧

#### Scenario: 切换到队列视图

- **WHEN** 用户在作品墙切换到「队列」
- **THEN** URL 更新为 `?view=queue`
- **AND** 页面按待我审核 / 生成中 / 草稿 / 已完成分组展示同一批列表数据
- **AND** 状态多选清空并停用
- **AND** 不新增第二次 `playsApi.list()` 请求

#### Scenario: 队列进入运行阶段

- **WHEN** 用户在队列视图点击一部生成中的短剧
- **THEN** 进入 `/plays/:id?stage=runs`
- **AND** Phase 1 兼容桥接重定向到 `/console/:id`
- **AND** 待审核卡仍能直接带 `action=review` 打开审核弹窗

#### Scenario: 访问旧控制台索引

- **WHEN** 用户访问 `/console`
- **THEN** 跳转到 `/plays?view=queue`

#### Scenario: 非法视图回退

- **WHEN** 用户访问 `/plays?view=unknown`
- **THEN** 按 `view=all` 作品墙渲染

### Requirement: 短剧详情页

系统 SHALL 实现短剧详情页（/plays/:id），展示基本信息（标题/简介/类型/集数/状态/审核模式/重做粒度）、生产进度（已完成集数/总集数）、TaskTree 组件（展开 Episode->Scene->Shot）、操作按钮（启动生成/审核/重做/发布）。

#### Scenario: 查看短剧详情

- **WHEN** 用户点击列表中的短剧卡片
- **THEN** 跳转到 /plays/:id，展示详情信息和 TaskTree

### Requirement: 短剧创建入口

系统 SHALL 在 `/create` 提供新建短剧入口（含高级设置折叠面板），字段包括标题、简介、类型、集数、智能体配方与创作方式等，模型高级参数由当前模型 schema 驱动；提交后调用 `POST /api/plays/`。旧路由 `/plays/new` SHALL 重定向 `/create`。

#### Scenario: 创建短剧

- **WHEN** 用户在 `/create` 填写创建信息并提交
- **THEN** 调用 `POST /api/plays/`，创建成功后跳转到详情页

#### Scenario: 旧新建路由

- **WHEN** 用户访问 `/plays/new`
- **THEN** 重定向到 `/create`

### Requirement: 待拍板置顶于作品列表

系统 SHALL 在 `/plays` 作品墙（`view=all`）将处于审核暂停状态（isPausedStatus）的短剧排在作品网格最前，组内次序沿用当前排序键（最近更新/最近创建/按标题）；队列视图（`view=queue`）待我审核分组排最前，组内按更新时间倒序。待拍板卡 SHALL 复用作品卡的审核暂停高亮（描边 + 状态角标），SHALL NOT 为待拍板新增横幅、通栏、下拉或独立区块。

#### Scenario: 待拍板排在最前

- **WHEN** 作品列表中同时存在审核暂停（如 PAUSED_AT_OUTLINE）与非暂停的短剧
- **THEN** 审核暂停的卡出现在网格最前
- **AND** 同一暂停/非暂停分组内仍按当前排序键排序

#### Scenario: 无待拍板时网格无变化

- **WHEN** 没有短剧处于审核暂停
- **THEN** 网格排序完全由当前排序键决定，无置顶项、无额外区块

### Requirement: 作品卡「去审核」快捷操作

作品卡（WorkCard）SHALL 提供可选的「去审核」hover 快捷操作：仅当页面传入 `reviewTo` 且该作品处于审核暂停时渲染。/plays 作品墙 SHALL 仅对当前用户有写权限（canWritePlay）的审核暂停作品传入 `/console/:id?action=review`；队列视图 SHALL 传入 `/plays/:id?stage=runs&action=review`；viewer 等只读成员 SHALL NOT 看到该操作。未传入 `reviewTo` 的页面 SHALL 保持原有 hover 操作（打开详情 / 进入助手），DOM 不新增元素。触屏设备无 hover 语义，操作区按既有 `@media (hover: none)` 隐藏，用户经详情页审核入口操作。

#### Scenario: owner 在 /plays 显示去审核

- **WHEN** 有写权限的用户在 /plays 作品墙 hover 一部审核暂停的作品卡
- **THEN** hover 操作区出现「去审核」操作
- **AND** 点击导航到 `/console/:id?action=review`

#### Scenario: 队列待审核卡直达审核

- **WHEN** 有写权限的用户在 `/plays?view=queue` hover 一部待审核卡
- **THEN** 点击「去审核」导航到 `/plays/:id?stage=runs&action=review`
- **AND** Phase 1 兼容桥接重定向到 `/console/:id?action=review` 并打开审核弹窗

#### Scenario: viewer 不显示去审核

- **WHEN** 只有查看权限的成员在 /plays hover 一部审核暂停的作品卡
- **THEN** hover 操作区不出现「去审核」操作

#### Scenario: 未传 reviewTo 的页面不受影响

- **WHEN** 其它未传 `reviewTo` 的页面 hover 作品卡
- **THEN** hover 操作区仍为「打开详情 / 进入助手」，不出现「去审核」
