# frontend/policy-approvals-consumption Specification

## Purpose
让用户在前端看到并处理执行审批：等待审批的轮次展示待办与弹层，批准/拒绝走后端 `payer_id` 与参数 hash 校验，刷新后从会话与事件重放恢复；过期、已消费、策略变化与权限不匹配均有稳定反馈，前端不自动批准、不伪造结果。

## Requirements

### Requirement: 审批待办与弹层

前端 SHALL 在会话出现 `pending_approval` 或收到 `approval_required` 事件时展示审批弹层，并 SHALL 提供按 run 的待办列表；弹层 SHALL 展示工具名、风险摘要、参数 hash 与 `expires_at`。PENDING 审批 SHALL 可批准/拒绝；其他状态 SHALL 只读展示。

#### Scenario: 等待审批

- **WHEN** 一轮工具调用被策略判定为 ask
- **THEN** 轮次进入等待审批，弹层与待办列表展示该审批，且不显示为运行中

#### Scenario: 非付款方只读

- **WHEN** 当前用户不是审批的 `payer_id`
- **THEN** 弹层与列表只读展示，批准/拒绝不可用，不发起请求

### Requirement: 批准、拒绝与状态反馈

前端 SHALL 调用后端批准/拒绝端点，并 SHALL 按返回的审批状态更新 UI；`expected_args_hash` 不匹配、审批过期/已消费/策略变化与 payer 不匹配 SHALL 展示稳定原因，SHALL NOT 静默重试或伪装成功。拒绝 SHALL 展示为「已拒绝并恢复」，SHALL NOT 展示为轮次失败。

#### Scenario: 批准成功

- **WHEN** 付款方批准一条 PENDING 审批
- **THEN** UI 更新为 APPROVED/CONSUMED，轮次按后端 `resume` 恢复

#### Scenario: 参数已变化

- **WHEN** 批准时 `expected_args_hash` 与当前不一致
- **THEN** 展示 409 `approval_invalidated`，不把审批标记为已批准

### Requirement: 刷新重放与 approval_pending

刷新页面后，前端 SHALL 从会话 `pending_approval` / `waiting_task_id` 与审批事件重建待办，SHALL 幂等处理重复事件。等待审批时发送新消息收到 409 `approval_pending`，前端 SHALL 展示审批入口且 SHALL NOT 创建新轮次或自动批准。

#### Scenario: 刷新后仍有待办

- **WHEN** 用户刷新等待审批的会话
- **THEN** 待办与弹层恢复，不重复创建审批，不丢失 `expires_at`

#### Scenario: 等待审批时发消息

- **WHEN** 用户发送新消息且后端返回 409 `approval_pending`
- **THEN** 展示待处理审批入口，不显示为普通错误或自动重试
