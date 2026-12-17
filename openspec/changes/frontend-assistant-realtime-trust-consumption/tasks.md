# Tasks: 实时事件通道与信任分级前端消费

## 1. 类型与 API

- [x] 1.1 `src/types/assistant.ts`：新增 `RealtimeConfig`（enabled/mode: 'ws'|'polling'）、`TrustLevelInfo`（trust_score/auto_approve_threshold/level: 'cautious'|'standard'|'trusted'）；`AssistantEvent` 联合补 `queued`（data: {seq, text}）；`SendMessageResponse` 补 `queued?: boolean`；WS 消息类型 `WsServerMessage`（event | interrupt_ack | error）落在 `useAssistantRealtime.ts`（仅该 hook 使用）；验证：`npx tsc -b` 通过
- [x] 1.2 `src/api/assistant.ts` 新增 `getRealtimeConfig()`（GET `/assistant/realtime/config/`，认证用户可读、不受开关限制）与 `getTrustLevel()`（GET `/assistant/trust/`）；验证：`npx tsc -b` 通过

## 2. WS 连接管理与降级

- [x] 2.1 新增 `src/hooks/useAssistantRealtime.ts`：挂载时探测 config（模块级缓存，StrictMode 单次请求）→ enabled=false 走长轮询（现状）；enabled=true 建连 `ws(s)://…/api/assistant/sessions/{id}/ws/?token=&cursor=`；事件 `{id,type,data,ts}` 归一为 `{seq:id}` 后复用现有 `applyEvent`；`vite.config.ts` 的 `/api` 代理补 `ws: true`；验证：mock config=false 回归既有长轮询路径零变化（assistant/correctness 全绿）
- [x] 2.2 断线重连：onclose 后用最后事件 id 作 cursor 按 1/2/5/10/30s 退避重连；首次连接失败、4403/4404、退避耗尽 → `onFallback` 从最后 cursor 接长轮询；已渲染消息不回滚；验证：mock 下实时/降级两条路径均可演示（mock 无真实 WS，用事件短轮询仿真）
- [x] 2.3 组件卸载/会话切换/再次订阅时关闭 WS、取消 mock 轮询、清理退避定时器；同一会话重复 connect 先断开旧连接；验证：assistant/correctness 回归全绿（无双连接、无残留 running）

## 3. 中断按钮与指令队列

- [x] 3.1 运行中显示「停止」按钮；WS 已连接时发送 `{"type": "interrupt"}` 并置「停止中」，等到 `cancelled`/`done` 收尾；未连接时沿用 HTTP `cancel`；`error {code: 409}`（无运行轮次）复位按钮并 toast；验证：mock 中断后「已停止本轮」出现、停止按钮消失
- [x] 3.2 `cancelled` 与 `done {outcome:"cancelled"}` 渲染取消反馈；mock `cancel` 补发 `cancelled`（修复前只有 done，界面无取消提示）；验证：mock 取消后消息流正确收尾
- [x] 3.3 实时开关开启时运行中输入框可提交：`202 {queued:true}` 显示「已排队」气泡且不并入消息流；`queued` 事件按 seq 去重；`409 {reason:"queue_full"}` 提示「运行中指令队列已满（每轮最多 3 条）」；开关关闭保持既有 409 文案；验证：mock 双模式对照（3 条排队 + 第 4 条 409）
- [ ] 3.4 轮次结束/取消后排队气泡清空、输入区恢复；被取消轮次的未消费指令不渲染进消息流；验证：取消后 UI 无排队气泡，`GET /sessions/{id}/` 历史中不含排队文本——**blocked（后端契约缺口）**：真实后端 `GET /assistant/sessions/{id}/` 返回全部消息（含 `queued_on` 未消费指令），序列化器也未暴露 `queued_on`，前端刷新后无法过滤，排队文本会重新渲染（2026-12-17 真实后端确认，套件 `known-gap-cancelled-queued-in-history` / `known-gap-queued-on-not-exposed` / `known-gap-cancelled-queued-rendered-after-reload`）。owner：后端 `AssistantSessionViewSet.retrieve` 过滤未消费排队消息（或序列化器暴露 `queued_on` 由前端过滤）。下次验收按后端选定路径：(A) `retrieve` 过滤 → GET messages 不含排队文本且刷新不渲染，将 `known-gap-cancelled-queued-in-history` / `known-gap-cancelled-queued-rendered-after-reload` 改正向断言，`known-gap-queued-on-not-exposed` 保留作为序列化器现状记录（不再构成缺口）或删除；(B) 暴露 `queued_on` + 前端过滤 → 刷新不渲染，将 `known-gap-queued-on-not-exposed` / `known-gap-cancelled-queued-rendered-after-reload` 改正向断言，`known-gap-cancelled-queued-in-history` 保留为后端历史行为记录（GET 仍含文本，不再构成缺口）。

## 4. 信任分级展示

- [x] 4.1 工作台左栏展示 trust_score（百分比）与分档标签（谨慎/标准/可信）+ 「信任分由提案采纳自动累积」说明；GET 失败静默隐藏；验证：mock 三档渲染（52%/20%/90%）
- [x] 4.2 `ProposalCard`：APPLIED 且 `payload.auto_applied === true` 显示「已自动应用」角标；其余 APPLIED 维持「已应用」；`auto_applied` 加入 `HIDDEN_FIELDS` 不再作为字段行展示；验证：mock 手动应用/自动应用对照

## 5. Mock 与收尾

- [x] 5.1 `src/mock`：realtime/config 路由（`sp-mock-realtime=on` 切换）、trust 路由（`sp-mock-trust` 可调）、执行中指令队列（202/queued/409 queue_full）、取消补发 cancelled/done、`sp-mock-turn-step-ms` 放慢轮次便于验收；mock 传输用事件短轮询仿真 WS；验证：mock 下实时路径（排队/中断）与降级路径（config=false 长轮询）都可演示
- [x] 5.2 静态门：`npx tsc -b` / `npm run lint`（0 error，无新增文件告警）/ `npm run build` 全通过；`correctness_smoke` 11/11（长轮询回归）、`assistant_smoke` 13/13、`harness_smoke` 23/23
- [x] 5.3 真实后端联调（需后端开 `ENABLE_REALTIME_EVENTS`，ASGI 启动）：WS 建连/续订/重连、中断、指令队列、降级探测；`ENABLE_PROGRESSIVE_AUTONOMY` 开启后验证 auto_applied 角标与 trust 读数；记录契约差异——证据：`tests/smoke_realtime.py` + `tests/realtime_backend_smoke.mjs` **48/48 passed**（2026-12-17，`npm run smoke:backend -- --test realtime_backend_smoke`，日志 `test-results/smoke-realtime-backend.log`；含 UI 首连被拒后降级长轮询、断线退避重连的 cursor 与只补 missed、WS interrupt 后任务状态与事件顺序）；契约差异见 `evidence.md`
  - 已核对契约（2026-11-25，对照 consumers.py/views.py/API.md，未改后端）：
    1. WS 仅允许会话创建者；开关关闭 close 4404、token 无效 4403、非本人 4403——前端把这些视为「降级长轮询」，不弹错误。
    2. 事件 id 是 Redis/SQLite Stream 的 `ms-seq` 字符串；前端把 cursor 当不透明字符串透传（mock 用数字 seq，不影响）。
    3. `interrupt_ack` 不含事件 id，前端只用它确认「停止中」状态；最终收尾依赖 `cancelled`/`done`。
    4. 运行中队列只统计未消费指令（`TURN_QUEUE_MAX` 默认 3）；取消后未消费指令保留审计，且会话 retrieve 也会返回（缺口，见 3.4）；runner 历史构建会排除其他轮次的 queued 消息。
    5. `/assistant/trust/` 无记录时按 `TRUST_INITIAL_SCORE` 返回（默认 0.5；本测试配置 0.9 因而返回 0.9/trusted），并非视图注释/旧 API.md 写的 0；前端按返回值展示、不本地假设初值。
  - 真实后端确认（2026-12-17）：
    6. 鉴权/归属/开关拒绝发生在 `accept` 前，浏览器观察到握手失败 1006 而非 4403/4404；前端首次连接失败即回退长轮询，不依赖具体关闭码。
    7. 取消 PENDING 轮次走 `interrupt`：`interrupt_ack{CANCELLED}` + `cancelled`/`done{outcome:"cancelled"}` 事件均送达；任务置 CANCELLED、`running_task` 清空。WS 以最后事件 id 作 cursor 重连只收到 missed 事件（`ms-seq` 单调）。
    8. 无信任记录用户 `/assistant/trust/` 返回配置的 `TRUST_INITIAL_SCORE`（本测试 0.9/trusted，默认配置为 0.5/standard），阈值 0.8（确认第 5 条口径）；自动应用后 `trust_score` 随 apply 计分 +0.02（0.9→0.92）。
    9. 取消轮次的未消费指令仍在会话历史（`queued_on` 未过滤/未序列化），3.4 因此 blocked（见该任务）。
    10. 前端降级/重连已在真实后端 UI 层覆盖：seeder `block_ws` 拒绝新连接时前端首连失败即回退长轮询（queued 照常渲染，停止走 HTTP cancel、不产生 WS interrupt）；`drop_ws` 服务端断开已连 socket（code 4000）后前端按 1s 退避重连，以最后 cursor 只补发 missed 事件，停止恢复走 WS interrupt。

## 验证记录

- 2026-11-25：`tests/realtime_trust_smoke.mjs` **15/15 passed**（mock + Edge headless）：config 默认 polling / 开启 ws、trust 默认与三档侧栏、运行中排队气泡去重、队列满 409、中断取消清空队列且历史无排队文本、手动应用无角标、auto_applied 角标与字段隐藏、无 pageerror。
- 回归：`assistant_smoke` 13/13、`correctness_smoke` 11/11、`harness_smoke` 23/23、`tool_registry_smoke` 41/41、`local_workbench_smoke` 31/31、`asset_optimization_smoke` 24/24、`learning_smoke` 17/17、`mock_409_smoke` 10/10。
- `npx tsc -b --force` exit 0；`npm run lint` 0 error（无新增文件告警）；`npm run build` ✓；`npx openspec validate --all` 34 passed / 0 failed。
- 中途修复：mock `cancel` 未发 `cancelled` 导致取消无提示（现 cancelled → done）；`sp-mock-trust` 空值被 `Number(null)=0` 当成 0 分（现回退默认 0.52）。
