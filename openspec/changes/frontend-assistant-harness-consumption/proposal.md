# Proposal: 助手 Harness 能力前端消费

## Why

后端 `2026-11-11-backend-assistant-harness-resilience` 已归档工具错误分类、确定性重试、参数修复、备用工具、硬终止和轮次级 trace；`agent-maturity-upgrade` 又提供会话树、压缩、计划及评估接口。前端目前只消费普通消息、工具调用和 Plan/ToT 事件，`span`、`tool_error`、`compaction`、`reflection`、`eval` 被忽略，且没有 trace、会话树、手动压缩或计划恢复入口。后端已交付的能力对用户不可见，执行失败时也难以定位。

本次按后端**当前接口**补齐工作台消费层，不把所有后端内部 harness 能力都做成面向创作者的技术面板。

## What Changes

- **执行状态与终止反馈**：为 `span` / `tool_error` / `compaction` / `reflection` / `eval` 建立严格类型；消费工具调用的最终结果、尝试次数、参数修复、备用工具链和终止原因。后端只推送终止型 `tool_error`，不宣称支持实时“重试中”事件；成功重试与修复通过最终 span/trace 展示。
- **轮次 trace**：封装 `GET /assistant/sessions/{session_id}/turns/{record_id}/trace/`，在对应轮次的用户消息上提供查看入口；展示模型/工具调用时序、耗时、token、费用与 eval 摘要。记录本轮 `task_record_id` 及续接的 `running_task_id`，避免拿工具调用 id 充当轮次 id；切换会话清空状态。
- **会话树与历史分支**：提供只读树视图，标注当前活动条目与 compaction / reflection / branch_summary；提供导航与 fork 操作。导航是改变后续模型上下文，而非仅筛选可见消息，界面必须明确提示；树形数据与现有线性消息保持来源分离。操作受后端权限、运行中轮次及开关约束，失败不篡改当前分支。
- **压缩、计划与上下文反馈**：支持手动压缩及聚焦说明；工作台进入或刷新时调用 `GET /plan/` 恢复活跃计划，支持取消活跃计划；展示压缩与反思摘要。`eval` 仅作为轮次诊断数据，不包装成未经验证的质量评分。
- **mock 与验证**：补齐上述事件、trace、树、压缩和计划接口的 mock，覆盖刷新恢复、轮次/会话切换、空 trace、409/403、树操作失败和键盘可达性；与真实后端联调后再勾选联调任务。
- **进度同步**：P1 的多 Agent 与多方案后端功能已勾选完成，解除旧文档中的统一“等待后端”标记；实时协作后端也已交付（`2026-11-20-backend-realtime-events` 已归档），消费细化见 `frontend-assistant-realtime-trust-consumption`。

## Non-goals

- 不实现后端 harness、agent 循环或 WebSocket；不修改后端 Python、迁移或后端 OpenSpec 代码。
- 不做 token 级流式输出；不把 `tool_error` 虚构成重试中事件；不将内部 span 原始 JSON 直接倾倒给创作者。
- 不在此变更实现多 Agent 编排、多方案比较、技能库、评估看板或工具市场；多 Agent/多方案保留在 P1/P2 变更。
- 不在 AgentConfig 编辑器新增 harness 预算字段。~~当前 `AgentConfigSerializer` 拒绝 `max_tool_attempts`、`max_total_tool_attempts`、`tool_retry_backoff_ms`~~ **2026-11-24 更新：后端 `2026-11-16-backend-assistant-harness-budget-wiring` 已归档（7/7），三个韧性字段已进白名单，5.3 预算表单的后端前置已解除**。
- 不在前端绕过已确认的后端分支导航、压缩、成本与多 Agent 预算缺陷。

## Capabilities

### New Capabilities

- `frontend/assistant-harness-consumption`：工作台的工具执行摘要、轮次 trace、历史树、压缩与计划恢复/操作。

### Modified Capabilities

- `frontend/assistant-p1-p2-consumption`：仅更新前置能力状态（多 Agent / 多方案 / 实时协作后端均已交付；D-036 后多 Agent 后置）。该能力尚未建立主 spec，本次保持活动变更的 `skip_specs`，不虚增 MODIFIED delta。

## Impact

- **前端**：`src/types/assistant.ts`、`src/api/assistant.ts`、`src/hooks/useAssistantSession.ts`、`src/pages/studio/*`、`src/components/assistant/*`、`src/mock/assistant.ts`、`src/mock/routes.ts`。
- **后端参考**：归档的 `2026-11-11-backend-assistant-harness-resilience`、`2026-11-12-assistant-aux-loop-fixes`、`2026-11-14-backend-multi-agent`、`2026-11-14-backend-proposal-tree-versions` 及当前 `2026-11-11-agent-maturity-upgrade`。
- **后端修复前置**：~~`2026-11-15-phase1-max-review-remediation` 的分支导航权限、压缩与计划缺陷；`2026-11-15-phase2-multi-agent-budget-remediation` 的协作预算缺陷~~ **2026-11-24 复查：两者均已归档（35/35、15/15），真实联调前置全部解除**。
- **后端接线规划**：~~已立项，待实施~~ **`2026-11-16-backend-assistant-harness-budget-wiring` 已归档（7/7），`AgentConfigSerializer` 白名单已含韧性三字段与 `max_collab_cost`**；前端表单（任务 5.3）已实现并通过真实后端读回验证。

## Rollout

1. 类型/API/mock 与只读执行摘要、trace；2. 历史树、压缩、计划恢复及操作；3. 静态检查与 mock 浏览器回归；4. 后端修复与功能开关就绪后真实后端验收。每一阶段不得因 mock 通过而勾选真实联调项。
