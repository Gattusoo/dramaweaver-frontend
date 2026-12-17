# frontend/assistant-p0-consumption Specification

## Purpose
定义前端助手面板对后端 P0 能力的消费：提案预览（成本与影响审阅）与计划/多路径探索事件的可视化。

## Requirements

### Requirement: 提案预览面板

系统 SHALL 在提案卡片上提供「预览」入口，点击后调用 `GET /api/assistant/proposals/{id}/preview/` 获取提案的 before/after 对比、字段级 diff、成本估算与过期原因。预览 SHALL 展示成本 breakdown（按资产类型统计数量、单价、小计；AUDIO/VIDEO 按秒计价并显示秒数）与 `stale_reason`（存在时提示提案已过期）。预览数据加载失败时 SHALL 不阻塞提案应用，仅显示可重试的错误提示。

#### Scenario: 查看预览

- **WHEN** 用户点击 PENDING 提案卡片上的「预览」
- **THEN** 展示该提案的 before/after diff 与成本估算 breakdown

#### Scenario: 高成本提示

- **WHEN** 预览返回 `requires_confirm: true`（成本≥阈值）
- **THEN** 预览中突出显示该费用，应用按钮旁提示需要确认

#### Scenario: 提案已过期

- **WHEN** 预览返回 `stale_reason` 非空
- **THEN** 预览顶部显示过期原因，并提示用户「基于最新版本重新生成」

### Requirement: 计划进度与多路径探索事件消费

系统 SHALL 在事件订阅中消费以下事件类型并渲染对应 UI：`plan_created`（显示计划目标与步骤骨架）、`plan_progress`（更新步骤状态与进度百分比）、`plan_finished`（标记计划完成并保留摘要）、`tot_explored`（显示候选方案数量与选中方案摘要）。事件类型联合 SHALL 包含这些事件；事件到达时 SHALL 更新助手面板内独立的进度指示区，不污染消息列表。

#### Scenario: 计划创建与推进

- **WHEN** 收到 `plan_created` 事件
- **THEN** 消息流顶部出现计划进度条与步骤列表
- **AND** 收到 `plan_progress` 时对应步骤更新为完成/进行中，进度条百分比随之变化
- **AND** 收到 `plan_finished` 时进度条转为完成态并保留步骤摘要

#### Scenario: 多路径探索

- **WHEN** 收到 `tot_explored` 事件
- **THEN** 显示候选方案数徽标与选中方案的摘要文本

#### Scenario: 未知事件容错

- **WHEN** 收到未识别的事件类型
- **THEN** 忽略该事件，不中断事件轮询循环，不产生未捕获异常
