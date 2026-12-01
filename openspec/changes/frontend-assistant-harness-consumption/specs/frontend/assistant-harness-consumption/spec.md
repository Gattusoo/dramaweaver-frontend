# Spec Delta

## Purpose

让创作工作台可见并可操作后端已有的 harness 执行状态、轮次 trace、会话树、压缩和计划能力，同时保持服务端状态权威与消息/事件来源分离。

## ADDED Requirements

### Requirement: 工具执行摘要与终止反馈

系统 SHALL 消费 `span` 与 `tool_error` 事件，按 `trace_id` 和 `span_id` 归并工具/模型调用结果，并在对应轮次展示已发生的重试、参数修复、备用工具和终止原因。`tool_error` SHALL 表示单次工具调用终止，SHALL NOT 被等同于整轮失败。实时界面 SHALL NOT 把后端未推送的重试中状态伪造成已发生事件。切换会话 SHALL 清空当前轮次诊断状态。

#### Scenario: 成功重试后的摘要

- **WHEN** 工具首次瞬时失败、第二次成功并收到最终 tool_call span
- **THEN** 执行摘要显示两次尝试与一次重试，且工具状态为成功

#### Scenario: 工具终止后轮次继续

- **WHEN** 收到终止型 tool_error，模型随后依据错误 tool_result 给出降级答复
- **THEN** 工具摘要保留错误类别与停止原因，而整轮按 done 的实际结果显示完成

### Requirement: 轮次 trace 查看与恢复

系统 SHALL 为带有 TaskRecord id 的用户轮次提供 trace 查看入口，调用 `GET /assistant/sessions/{session_id}/turns/{record_id}/trace/`，展示 spans 的调用时序、状态、耗时、token/费用归因与 evals。尚未产出 trace 的轮次 SHALL 显示其运行状态而非错误。trace 加载失败 SHALL 可重试且不影响会话消息。

#### Scenario: 刷新后查看历史轮次

- **WHEN** 用户刷新工作台并打开一条历史用户消息的 trace
- **THEN** 使用该消息的 task_record 字段查询，而非依赖已丢失的事件流或工具调用 id

#### Scenario: 切换会话不串轮次

- **WHEN** 用户在 trace 加载期间切换会话
- **THEN** 原请求结果不写入新会话视图，新会话不显示原轮次诊断数据

### Requirement: 会话树与分支操作

系统 SHALL 提供会话树只读视图，展示活动条目及 compaction、reflection、branch_summary 等条目。导航 SHALL 明确提示会改变后续模型上下文，并在服务端成功后更新当前分支；运行中、无写权限或请求失败时 SHALL NOT 本地伪造导航成功。fork 返回的路径 SHALL 仅用于分支预览，SHALL NOT 被宣称为已创建新会话。

#### Scenario: 导航失败保持当前分支

- **WHEN** 用户尝试在轮次运行中导航，服务端返回 409
- **THEN** 当前活动条目和消息视图不变，并显示可理解的错误提示

### Requirement: 压缩与计划恢复操作

系统 SHALL 支持手动压缩及可选聚焦说明，并在成功后刷新树与压缩摘要。系统 SHALL 在进入会话时通过 `GET /plan/` 恢复活跃计划，支持取消活跃计划，并区分活跃、完成与放弃状态。压缩、反思及评估诊断 SHALL NOT 伪造为持久用户或助手消息。

#### Scenario: 刷新恢复计划

- **WHEN** 会话存在活跃计划且用户刷新工作台
- **THEN** 工作台重新显示该计划的目标、步骤与服务端进度，而非仅依赖刷新前的事件状态

#### Scenario: 取消活跃计划

- **WHEN** 用户确认放弃当前活跃计划且服务端取消成功
- **THEN** 该计划显示为已放弃并保留步骤摘要，不继续显示为执行中
