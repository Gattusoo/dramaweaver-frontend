# frontend/generation-console Specification

## Purpose
定义前端生成控制台——创建短剧后启动流水线、Pipeline 7 步进度可视化、任务状态实时更新、暂停/恢复控制。

## Requirements

### Requirement: Pipeline 进度可视化

系统 SHALL 在生成控制台展示 7 步 Pipeline 进度（大纲/剧本/定妆/分镜/素材/合成/发布），使用步骤条组件，已完成步骤为绿色，当前步骤为蓝色加载中，未开始为灰色。

#### Scenario: 查看进度

- **WHEN** 用户打开 /console/:playId
- **THEN** 步骤条显示到第 5 步（素材）为蓝色加载中，前 4 步绿色

### Requirement: Episode 进度网格

系统 SHALL 展示所有 Episode 的进度网格，每集显示状态徽章（PENDING/SCRIPTING/.../COMPLETED），点击进入该集详情。

#### Scenario: 查看各集进度

- **WHEN** 10 集中 EP1-2 已完成，EP3-4 素材生成中
- **THEN** 网格显示 EP1-2 绿色已完成，EP3-4 橙色生成中，EP5-10 灰色等待

### Requirement: 任务状态轮询

系统 SHALL 每 5 秒轮询 GET /api/plays/{id}/ 获取最新状态，自动更新 Pipeline 进度和任务列表。轮询在 Play status 为 COMPLETED 或 PUBLISHED 时停止。

控制台 SHALL 以当前 `:playId` 作为视图作用域：切换到另一部短剧时，上一部短剧的弹窗开关、自动弹审核的「已提示状态」等视图状态 SHALL 全部重置，不得带入新短剧。因此同一暂停状态在不同短剧间不得互相抑制自动弹审核。

#### Scenario: 自动更新

- **WHEN** 流水线运行中，控制台页面保持打开
- **THEN** 每 5s 刷新状态，进度条和任务列表自动更新

#### Scenario: 切换短剧

- **WHEN** 用户从 /console/3 切换到 /console/5（地址栏、前进后退或站内跳转）
- **THEN** 控制台按第 5 部短剧重新建立视图状态，第 3 部短剧的弹窗开关与「已提示状态」不生效

#### Scenario: 连续两部暂停在同一检查点

- **WHEN** 第 3 部短剧已自动弹出过审核（PAUSED_AT_OUTLINE），随后切换到同样处于 PAUSED_AT_OUTLINE 的第 5 部
- **THEN** 第 5 部仍会自动弹出审核界面，不被上一部的提示记录抑制

### Requirement: 启动生成

系统 SHALL 提供启动生成按钮，调用后端触发流水线启动（Play status DRAFT -> OUTLINING）。流水线启动后按钮变为暂停/恢复控制。

#### Scenario: 启动生成

- **WHEN** 用户点击"启动生成"按钮
- **THEN** 调用后端启动流水线，按钮变为"暂停"
