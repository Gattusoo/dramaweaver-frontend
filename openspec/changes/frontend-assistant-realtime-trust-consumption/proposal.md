# Proposal: 实时事件通道与信任分级前端消费

## Why

后端 `2026-11-20-backend-realtime-events` 已归档（Phase 3.2 轨道 2 第二项）：WebSocket 事件通道（`/api/assistant/sessions/{id}/ws/?token=<JWT>&cursor=`，断线用最后事件 id 重连不丢不重）、实时中断（WS `{"type": "interrupt"}` → `interrupt_ack`）、运行中指令队列（运行中发消息 `202 {queued: true}` / 队列满 `409 queue_full`）、降级判据端点 `GET /api/assistant/realtime/config/` → `{enabled, mode}`。后端 `2026-11-22-backend-trust-autonomy` 已归档：`GET /api/assistant/trust/`（本人信任分/分档标签，只读）、渐进自主 `payload.auto_applied` 标记（自动应用与手动 apply 区分角标）。

前端 `frontend-assistant-p1-p2-consumption` 3.1 仍写「后端未开始，保持占位」——**描述已过时**，本变更承接实时协作 UI（原 3.1 的消费端细化）与信任分级展示，并解除 p1-p2 3.1 的门控。

## What Changes

- **启动探测**：助手工作台挂载时 `GET /api/assistant/realtime/config/`——`enabled=false` 直接长轮询（现状路径不动）；`enabled=true` 先试 WS、连接失败/中途断开自动回退长轮询；探测端点不受开关限制（关闭时恰是要探测的场景）
- **WS 连接管理**：query token 鉴权（浏览器 WS 无法自定义 header，沿用 access token）、`cursor` 从最后事件 id 续订、断线重连不丢不重、同一会话多连接幂等；事件格式与长轮询一致（`{id, type, data, ts}`），事件处理复用现有 `applyEvent`
- **中断按钮**：轮次运行中显示「停止」；发送 `{"type": "interrupt"}`，按 `interrupt_ack` / `error {code: 409}`（无运行轮次）更新 UI；取消后消费 `cancelled` 与 `done {outcome: "cancelled"}` 事件反馈
- **运行中指令队列**：轮次运行中输入框不再禁用——`202 {queued: true}` 显示「已排队」；事件流 `queued {seq, text}` 渲染排队提示；`409 {reason: "queue_full"}` 提示队列已满（默认 3 条）；开关关闭时保持既有 409「上一轮尚未结束」文案
- **信任分级展示**：个人页/工作台侧栏展示 `trust_score` 与分档标签（cautious 谨慎 / standard 标准 / trusted 可信，纯展示无行为差异）；提案列表对 `payload.auto_applied=true` 的 APPLIED 提案显示「已自动应用」角标，其余 APPLIED 正常显示「已应用」
- **类型、API 与 mock**：`RealtimeConfig` / `TrustLevel` 类型、`assistantApi.getRealtimeConfig`/`getTrustLevel`、WS 客户端 hook（`useAssistantRealtime`，含降级回退）、`queued`/`interrupt_ack` 事件类型、mock 双模式（config enabled=false 长轮询路径回归 / enabled=true 模拟 WS 用短轮询仿真）

## Non-goals

- 不实现 WS 服务端或协议心跳（后端空批每秒静默轮询即存活信号，无心跳帧）
- 不做 `interrupt` 抢占模型调用（后端在下一次迭代点退出，前端如实反馈「将在当前步骤后停止」）
- 不做 TrustLevel 手工设置（后端无此端点，分数由提案生命周期事件驱动）
- 不做渐进自主的开关/阈值配置 UI（后端字段内部累积，`auto_approve_threshold` 只读）
- 开关 `ENABLE_REALTIME_EVENTS` / `ENABLE_PROGRESSIVE_AUTONOMY` 默认关闭——mock 模式先行，真实联调等后端开启

## Capabilities

### New Capabilities

- `frontend/assistant-realtime-trust-consumption`：WS 事件通道与降级、实时中断、运行中指令队列、信任分级展示与自动应用角标。

## Impact

- **前端**：`src/types/assistant.ts`、`src/api/assistant.ts`、新增 `src/hooks/useAssistantRealtime.ts`、`src/hooks/useAssistantSession.ts`（queued/事件分流）、`src/pages/studio/*`（中断按钮/排队提示/信任展示）、`src/components/assistant/ProposalCard.tsx`（auto_applied 角标）、`src/mock/*`
- **后端参考**：`ShortPlayGenerating/docs/API.md`「实时事件通道」729-779 行与「信任分级」790-836 行；`application/asgi.py:35`（WS 路由）、`apps/creation/assistant/consumers.py`
- **联动**：本变更落地后 `frontend-assistant-p1-p2-consumption` 3.1 的「后端未开始」表述作废，由本变更承接实时协作 UI；p1-p2 3.1 保留人工介入入口（中断按钮即介入的入口形态）指向本变更
- **安全注意**：token 走 query 会出现在反代日志——后端 API.md 已明示，前端不做额外处理（生产部署属后端/运维侧决策）
