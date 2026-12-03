# Spec Delta

## Purpose

让管理员在前端只读回放一次运行的完整时间线，并查看运行指标：回放不执行工具、不产生费用，指标不含 prompt、输出或参数正文；后端未落地的能力如实显示未上线。

## ADDED Requirements

### Requirement: 只读回放时间线

前端 SHALL 按 run 展示统一时间线，包含事件、工具调用、审批、计划步骤与压缩；SHALL 支持 `after_seq` 增量、类型过滤与 `step_id` 聚焦。回放 SHALL 只读，SHALL NOT 提供重跑、编辑或派发入口。

#### Scenario: 回放只读

- **WHEN** 用户打开某 run 的回放
- **THEN** 页面展示时间线，不执行工具、不产生费用、不改变运行状态

#### Scenario: 增量加载

- **WHEN** 用户继续加载或刷新回放
- **THEN** 以 `after_seq` 续接，已展示条目不去重丢失、不重复插入

### Requirement: 运行指标看板

前端 SHALL 展示工具调用量/成功率、p95 延迟、token、费用、审批等待时长与恢复成功率，并 SHALL 支持按时间、工具、模型筛选。维度不在白名单时 SHALL 展示后端 400 原因，SHALL NOT 在前端自行做高基数聚合。指标 SHALL NOT 展示 prompt、模型输出或参数正文。

#### Scenario: 指标查询

- **WHEN** 管理员选择时间范围与工具筛选
- **THEN** 看板展示对应指标，空数据展示空态

#### Scenario: 维度不受支持

- **WHEN** 请求的维度不在后端白名单
- **THEN** 展示 400 原因，不展示伪造的聚合结果
