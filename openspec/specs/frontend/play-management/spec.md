# frontend/play-management Specification

## Purpose
定义前端作品管理——短剧列表、详情页、创建编辑表单。

## Requirements

### Requirement: 短剧列表页

系统 SHALL 实现短剧列表页（/plays），以卡片网格展示所有 Play，每张卡片显示标题、类型、集数、状态（StatusBadge）。列表页 SHALL 提供搜索框（按标题搜索）、状态筛选（DRAFT/COMPOSING/COMPLETED 等）、类型筛选（霸总/穿越/重生等）、新建短剧按钮。

#### Scenario: 查看短剧列表

- **WHEN** 用户访问 /plays
- **THEN** 页面调用 GET /api/plays/，以卡片网格展示所有短剧

#### Scenario: 搜索短剧

- **WHEN** 用户在搜索框输入"霸总"
- **THEN** 列表筛选标题包含"霸总"的短剧

### Requirement: 短剧详情页

系统 SHALL 实现短剧详情页（/plays/:id），展示基本信息（标题/简介/类型/集数/状态/审核模式/重做粒度）、生产进度（已完成集数/总集数）、TaskTree 组件（展开 Episode->Scene->Shot）、操作按钮（启动生成/审核/重做/发布）。

#### Scenario: 查看短剧详情

- **WHEN** 用户点击列表中的短剧卡片
- **THEN** 跳转到 /plays/:id，展示详情信息和 TaskTree

### Requirement: 短剧创建表单

系统 SHALL 实现短剧创建表单（/plays/new），字段包括 title、synopsis、genre、total_episodes、agent_config（下拉选择 AgentConfig）、audit_mode、redo_granularity、consistency_mode。提交后调用 POST /api/plays/。

#### Scenario: 创建短剧

- **WHEN** 用户填写表单并提交
- **THEN** 调用 POST /api/plays/ 创建成功后跳转到详情页

### Requirement: 待拍板置顶于作品列表

系统 SHALL 在 /plays（作品列表页）将处于审核暂停状态（isPausedStatus）的短剧排在作品网格最前，组内次序沿用当前排序键（最近更新/最近创建/按标题）。待拍板卡 SHALL 复用作品卡的审核暂停高亮（描边 + 状态角标），SHALL NOT 为待拍板新增横幅、通栏、下拉或独立区块。

#### Scenario: 待拍板排在最前

- **WHEN** 作品列表中同时存在审核暂停（如 PAUSED_AT_OUTLINE）与非暂停的短剧
- **THEN** 审核暂停的卡出现在网格最前
- **AND** 同一暂停/非暂停分组内仍按当前排序键排序

#### Scenario: 无待拍板时网格无变化

- **WHEN** 没有短剧处于审核暂停
- **THEN** 网格排序完全由当前排序键决定，无置顶项、无额外区块

### Requirement: 作品卡「去审核」快捷操作

作品卡（WorkCard）SHALL 提供可选的「去审核」hover 快捷操作：仅当页面传入 `reviewTo` 且该作品处于审核暂停时渲染，点击直达 `/console/:id?action=review`。/plays SHALL 仅对当前用户有写权限（canWritePlay）的审核暂停作品传入 `reviewTo`；viewer 等只读成员 SHALL NOT 看到该操作。未传入 `reviewTo` 的页面 SHALL 保持原有 hover 操作（打开详情 / 进入助手），DOM 不新增元素。触屏设备无 hover 语义，操作区按既有 `@media (hover: none)` 隐藏，用户经详情页审核入口操作。

#### Scenario: owner 在 /plays 显示去审核

- **WHEN** 有写权限的用户在 /plays hover 一部审核暂停的作品卡
- **THEN** hover 操作区出现「去审核」操作
- **AND** 点击导航到 `/console/:id?action=review`

#### Scenario: viewer 不显示去审核

- **WHEN** 只有查看权限的成员在 /plays hover 一部审核暂停的作品卡
- **THEN** hover 操作区不出现「去审核」操作

#### Scenario: 未传 reviewTo 的页面不受影响

- **WHEN** 其它未传 `reviewTo` 的页面 hover 作品卡
- **THEN** hover 操作区仍为「打开详情 / 进入助手」，不出现「去审核」
