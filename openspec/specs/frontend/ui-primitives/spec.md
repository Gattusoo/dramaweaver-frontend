# frontend/ui-primitives Specification

## Purpose
定义前端 UI 基础组件——StatusBadge、EmptyState、ConfirmDialog、StatCard、ProgressRing。

## Requirements

### Requirement: StatusBadge 状态徽章

系统 SHALL 实现 StatusBadge 组件，接受 status 字符串，映射到颜色和中文标签。映射规则：DRAFT->灰/OUTLINING->蓝/SCRIPTING->蓝/STORYBOARDING->蓝/ASSET_GEN->橙/COMPOSING->橙/COMPLETED->绿/PUBLISHED->绿/FAILED->红/SUPERSEDED->灰。

#### Scenario: 显示 Play 状态

- **WHEN** Play status=COMPLETED
- **THEN** StatusBadge 渲染绿色徽章，文字为"已完成"

### Requirement: StatCard 统计卡片

系统 SHALL 实现 StatCard 组件，接受 title、value、icon、trend 参数，展示统计数据。

#### Scenario: 展示 Play 总数

- **WHEN** StatCard title="短剧总数" value=50
- **THEN** 渲染卡片显示数字 50 和标题

### Requirement: EmptyState 与 ConfirmDialog

系统 SHALL 实现 EmptyState（空数据占位）和 ConfirmDialog（确认弹窗，支持危险操作红色警告）。

#### Scenario: 空列表占位

- **WHEN** Play 列表为空
- **THEN** EmptyState 渲染图标+"暂无短剧"+创建按钮
