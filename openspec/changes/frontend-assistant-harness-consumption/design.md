# Design: 助手 Harness 能力前端消费

## Context

工作台已有消息、提案、计划和轮询基础设施，但事件类型中 harness 事件仍是 `Record<string, unknown>`，并在 switch 中忽略。后端 trace 存在扁平 span 列表与轮次结束后的完整快照；历史树是独立于线性消息的 JSONL 权威结构。不能把它们都合成一条前端消息，否则会破坏刷新恢复与分支语义。

## Decisions

### D1: 轮次标识跟随用户消息，不从工具事件猜测

发送消息时保存 `message.id → task_record_id`；历史加载时读取 `AssistantMessage.task_record`。运行中续接使用会话的 `running_task_id`。`tool_call.tool_use_id`、span id 与 TaskRecord id 是不同命名空间，不得互换。

trace 按需加载，轮次尚未产出 trace 时展示运行状态而非错误；完成事件后可重新请求一次。当前轮次的实时摘要来自 span，完整历史来自 trace 端点。

### D2: span 按 trace_id 分组、span_id 幂等更新

保留每轮有界的调用摘要，按 `trace_id` 隔离，使用 `span_id` 去重；切换会话及主动新建会话时清空。`tool_error` 是终止通知，不等同整轮失败：模型可能根据错误 tool_result 继续并产出降级结果。界面区分“某工具已终止”和“整轮已完成”。

成功重试、参数修复、fallback 只在最终 span 出现后展示；不增加前端重试器，不自动重发付费请求。

### D3: 历史树单独建模，导航明确改变后续上下文

树视图复用现有通用树原语，但保留后端的 entry id/type/parent_id/active_entry_id；不以数组下标作为 id。只读浏览默认不改变活动分支。

导航必须二次说明“后续消息将从此处继续”；运行中、403 与 409 时禁止本地乐观切换。导航成功后重新加载会话消息、提案、计划和树。fork 返回的 path 用于显示新分支预览，不冒充已持久化的新 AssistantSession。

### D4: 计划和压缩以服务端状态为准

进入会话时请求 `GET /plan/`，以活跃计划恢复 planState；没有活跃计划时不把上一轮已完成事件误恢复成运行中。`plan_progress` 与 `plan_abandoned` 更新同一 plan id；取消成功后保留放弃态摘要。

手动压缩完成后刷新树和当前上下文提示；`compaction` 事件保留摘要，`reflection` 显示为诊断折叠项，不插入持久用户/助手消息。

### D5: 预算 UI 已接线（原“等待后端契约接线”已解除）

`2026-11-16-backend-assistant-harness-budget-wiring` 已归档（7/7），`AgentConfigSerializer` 白名单已含 `max_tool_attempts`、`max_total_tool_attempts`、`tool_retry_backoff_ms` 与 `max_collab_cost`；前端表单已实现并通过真实后端保存/读回验证（任务 5.3）。协作预算修复 `2026-11-15-phase2-multi-agent-budget-remediation` 也已归档（15/15）；仅剩 5.4 多 Agent 协作轮摘要联调，因 D-036（2026-12-16）后置 + P1 1.1 未开始保持 blocked。

## Verification Boundaries

- mock 验证状态归并、空/错误响应、跨会话隔离、分支操作和键盘交互。
- 真实后端验证刷新 trace、计划恢复、手动压缩和分支导航；后端缺口/未落地项记录阻塞，不勾选通过（当前仅 5.4 多 Agent 后置）。
- 多 Agent 与多方案属于 P1 消费变更（D-036 后置/待裁决）；这里只消费普通/协作轮次共同的 harness 可观测性，不实现角色时间线。
