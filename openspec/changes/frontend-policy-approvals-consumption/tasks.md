# Tasks

> 迁移来源：后端 `2026-11-29-backend-harness-policy-approvals` 原任务 8.2（2026-12-02 迁入）。
> 依赖状态：后端审批 API 已实施；真实审批链需 `ASSISTANT_APPROVAL_MODE=interactive` 与真实工具调用，mock 不算真实验证。

## 1. 契约与类型

- [ ] 1.1 逐项登记审批字段、状态、错误码：`id / run_id / tool_use_id / tool_name / args_hash / policy_fingerprint / payer_id / status / expires_at / can_decide`；状态 PENDING/APPROVED/REJECTED/EXPIRED/CONSUMED/CANCELLED；reason `approval_expired / approval_consumed / approval_not_pending / approval_policy_changed / approval_invalidated / approval_payer_mismatch / approval_pending`
- [ ] 1.2 新增审批类型到 `src/types/assistant.ts`；会话补 `pending_approval` / `waiting_task_id`；事件补 `approval_required / approval_decided / approval_expired`
- [ ] 1.3 新增 API 封装：`GET /api/assistant/runs/{run_id}/approvals/?status=`、`POST /api/assistant/approvals/{id}/approve/`、`POST /api/assistant/approvals/{id}/reject/`；统一错误信封
- [ ] 1.4 mock 状态机：PENDING→APPROVED/REJECTED/EXPIRED/CANCELLED→CONSUMED；覆盖 `approval_pending` 409、`approval_invalidated` 409、payer 不匹配 403、过期不可批准

## 2. 审批弹层与待办列表

- [ ] 2.1 审批弹层：工具名、类别/风险摘要、参数 hash、`expires_at` 倒计时、批准/拒绝与理由输入；`can_decide=false` 或 payer 不匹配时只读展示
- [ ] 2.2 待办列表：按 run 展示审批，PENDING 置顶；APPROVED/REJECTED/EXPIRED/CONSUMED/CANCELLED 可展开查看；过期/已消费禁用操作
- [ ] 2.3 批准：提交可选 `expected_args_hash` 与理由；成功后按响应 `approval` / `resume` 更新轮次与列表，不重复提交
- [ ] 2.4 拒绝：理由回传；轮次恢复但模型收到 `approval_rejected`，UI 不把拒绝显示为失败
- [ ] 2.5 403 `approval_payer_mismatch`、409 `approval_invalidated` / `approval_expired` / `approval_consumed` / `approval_policy_changed` 分别展示稳定文案，不静默重试

## 3. 刷新重放与轮次语义

- [ ] 3.1 刷新后用会话 `pending_approval` / `waiting_task_id` 重建弹层与待办；等待审批不算运行中，`running_task_id=null`
- [ ] 3.2 事件 `approval_required / approval_decided / approval_expired` 幂等更新；重复事件不重复弹层
- [ ] 3.3 等待审批时发送新消息：展示 409 `approval_pending`（`approval_id / task_record_id / expires_at`），不创建新轮次、不自动批准
- [ ] 3.4 取消等待轮次：展示 `cancelled_approvals`；未消费审批转 CANCELLED 后不再展示为可操作

## 4. 验证与门禁

- [ ] 4.1 mock smoke：批准/拒绝、过期、已消费、payer 403、刷新重放、重复事件幂等、`approval_pending` 409
- [ ] 4.2 真实后端 smoke：后端 interactive 审批模式下跑一条 ask 工具，验证弹层→批准→恢复；记录三态（mock / 真实后端 / 真实模型供应商）
- [ ] 4.3 `npm run build`、`npm run lint`、`npx openspec validate --all`；新增 warning 逐条说明
- [ ] 4.4 更新 tasks 头计数与依赖状态；视觉审计补审批弹层/待办列表/过期只读三张图
