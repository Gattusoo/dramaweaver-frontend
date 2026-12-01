# Tasks

## 1. UI 基础组件

- [x] 1.1 创建 src/utils/statusMap.ts（状态->颜色/标签映射）
- [x] 1.2 实现 StatusBadge
- [x] 1.3 实现 EmptyState
- [x] 1.4 实现 ConfirmDialog
- [x] 1.5 实现 StatCard
- [x] 1.6 实现 ProgressRing

## 2. 素材组件

- [x] 2.1 实现 AssetPreview（按 type 分发渲染）
- [x] 2.2 实现 ImageViewer
- [x] 2.3 实现 AudioWaveform（duration + 播放控制）

## 3. 树与时间轴

- [x] 3.1 实现 TaskTree（ant Tree 封装 + StatusBadge 节点）
- [x] 3.2 实现节点点击回调（onSelect）
- [x] 3.3 实现 Timeline（Shot 横向时间轴）

## 4. 类型定义

- [x] 4.1 为所有组件导出 Props 类型
- [x] 4.2 创建 src/types/components.ts

## 5. 验证

- [x] 5.1 创建组件预览页（/dev/components）展示全部组件
- [x] 5.2 测试 AssetPreview 各 type 渲染
- [x] 5.3 测试 TaskTree 展开折叠

## 依赖关系

- 前置: frontend-foundation
- 后续: frontend-admin-panel, frontend-agent-console, frontend-data-dashboard

> 2026-11-14 任务状态回填：本变更全部任务此前已随代码完成（client/组件/页面均已存在且 build 通过），tasks.md 勾选未同步，今日逐条核对现存代码后全量勾选。手测项（登录流、组件预览页、列表筛选）经 mock 模式与 tests/browser_smoke.mjs 验证；对接真实后端的项在 2026-11-03/2026-11-11 联调中验证（见 shortplayweb 前端记忆：信封解封、start 链路 6/6）。
