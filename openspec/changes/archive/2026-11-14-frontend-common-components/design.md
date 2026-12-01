# Design

## Overview

封装 3 类通用组件：UI 基础组件、素材预览组件、树与时间轴组件。所有组件基于 antd 封装，提供 TypeScript 类型声明。

## 组件清单

### UI 基础组件 (src/components/ui/)
- StatusBadge: 接受 status 字符串，映射颜色和中文标签（DRAFT->灰/OUTLINING->蓝/COMPLETED->绿/FAILED->红）
- EmptyState: 空数据占位，支持图标+文字+操作按钮
- ConfirmDialog: 基于 antd Modal 的确认弹窗，支持危险操作红色警告
- StatCard: 统计数据卡片（数字+标题+趋势）
- ProgressRing: 环形进度条（百分比+颜色）

### 素材组件 (src/components/asset/)
- AssetPreview: 根据 asset_type 自动渲染
  - IMAGE -> <img> + 点击放大
  - AUDIO -> <audio controls>
  - VIDEO -> <video controls>
  - OUTLINE/SCRIPT -> 文本预览
- ImageViewer: 图片放大查看（基于 antd Image）
- AudioWaveform: 音频波形展示（简单版：duration + 播放控制）

### 树与时间轴 (src/components/tree/)
- TaskTree: Play->Episode->Scene->Shot 四级树
  - 基于 antd Tree
  - 每个节点显示名称 + StatusBadge
  - 支持展开/折叠
  - 支持点击节点跳转详情
- Timeline: Shot 时间轴
  - 横向排列 Shot 卡片
  - 显示时长比例
  - 颜色区分有/无对白

## 设计原则

- 所有组件提供 props 类型声明
- 状态颜色映射统一在 src/utils/statusMap.ts
- 组件默认导出 + 具名导出
- 支持 antd 主题定制（ConfigProvider）

## 技术选型

- antd v5 组件作为基础
- 无额外依赖（不引入图表库，简单可视化用 CSS/SVG）
