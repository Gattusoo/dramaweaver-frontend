# Proposal

## Why

业务页面（作品管理、控制台、看板）需要大量通用组件：素材预览器、时间轴、任务树、状态徽章、配置表单等。提前封装通用组件库可避免重复开发，保证 UI 一致性，加速后续页面开发。

## What Changes

- 封装 UI 基础组件：StatusBadge（状态徽章）、EmptyState（空状态）、ConfirmDialog（确认弹窗）
- 封装素材预览组件：AssetPreview（根据 type 预览图/音/视频）、ImageViewer（图片放大查看）
- 封装时间轴组件：Timeline（可视化 Shot 时间轴排列）、AudioWaveform（音频波形展示）
- 封装任务树组件：TaskTree（Play->Episode->Scene->Shot 树形展示）、TreeNode（树节点）
- 封装配置表单组件：ModelSelector（模型选择下拉）、PromptEditor（prompt 编辑器）、JSONEditor（JSON 配置编辑）
- 封装数据展示组件：StatCard（统计卡片）、ProgressRing（环形进度）

## Capabilities

### New Capabilities

- `frontend/ui-primitives`: UI 基础组件——StatusBadge（Pipeline 状态色彩映射）、EmptyState、ConfirmDialog、StatCard、ProgressRing
- `frontend/asset-components`: 素材组件——AssetPreview（按 asset_type 自动渲染图片/音频/视频）、ImageViewer、AudioWaveform
- `frontend/tree-timeline`: 树与时间轴——TaskTree（生产树形结构展示+展开折叠）、Timeline（Shot 时间轴可视化）

### Modified Capabilities

无

## Impact

- **代码**: src/components/ui/、src/components/asset/、src/components/tree/
- **依赖**: 无新增（复用 antd）
- **前置**: frontend-foundation
