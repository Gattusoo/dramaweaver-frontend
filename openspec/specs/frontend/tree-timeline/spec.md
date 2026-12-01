# frontend/tree-timeline Specification

## Purpose
定义树形组件与时间轴——TaskTree（生产树形结构展示）、Timeline（Shot 时间轴可视化）。

## Requirements

### Requirement: TaskTree 生产树

系统 SHALL 实现 TaskTree 组件，接受 Play 数据，渲染 Play->Episode->Scene->Shot 四级树形结构。每个节点显示名称和 StatusBadge。支持展开/折叠。支持点击节点回调。

#### Scenario: 展开短剧树

- **WHEN** 传入 Play 数据（含 Episode->Scene->Shot）
- **THEN** TaskTree 渲染树形结构，默认展开第一层，每节点带状态徽章

### Requirement: Timeline 时间轴

系统 SHALL 实现 Timeline 组件，接受 Shot 列表，横向排列 Shot 卡片，按 duration_estimate 比例分配宽度，有对白的 Shot 显示对白角色颜色标记。

#### Scenario: 展示场景时间轴

- **WHEN** Scene 有 3 个 Shot，duration 分别为 2s/1.5s/3s
- **THEN** Timeline 横向排列 3 个卡片，宽度比例 2:1.5:3
