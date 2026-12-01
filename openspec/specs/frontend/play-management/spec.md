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
