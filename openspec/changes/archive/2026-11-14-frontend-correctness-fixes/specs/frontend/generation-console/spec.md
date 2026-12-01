# Spec Delta

## MODIFIED Requirements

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
