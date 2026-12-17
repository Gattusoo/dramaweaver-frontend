# Gate 报告：frontend-assistant-realtime-trust-consumption

**范围**：关闭任务 5.3 真实后端联调（`ENABLE_REALTIME_EVENTS=true` + `ENABLE_PROGRESSIVE_AUTONOMY=true`，Daphne/ASGI 启动）——WS 建连/续订/cursor 重连、interrupt、运行中指令队列、拒绝连接的降级判据；UI 层首连失败降级长轮询与已连断开后的退避重连；trust 读数与自动应用提案 `auto_applied` 角标。本 change 无产品代码改动：联调确认既有 `useAssistantRealtime` / `useAssistantSession` / 页面与真实后端一致；新增隔离 seeder 与真实后端套件并登记 runner。3.4 的取消排队指令历史泄漏受后端契约缺口阻塞（见下），不随 5.3 关闭。
**验证状态**：真实后端通过（隔离 Django + Daphne ASGI + 临时 sqlite + locmem + 临时 MEDIA_ROOT，48/48）；mock 通过（`realtime_trust_smoke` 15/15）；静态门禁与 `gate:full` 通过；3.4 blocked。
**review**：第 2 轮独立只读审查通过（第 1、2 轮 findings 已全部修复，第 3 轮短复验确认；记录于 `test-results/review-frontend-assistant-realtime-trust-consumption.md`）。

**变更文件**：
- 测试：`tests/smoke_realtime.py`（新建；owner/other、剧本/场景/会话、TrustLevel 初值 0.9、自动应用大纲提案、脚本化“运行中轮次”控制端点、WS accept/disconnect/interrupt 计数与 `block_ws` / `drop_ws` 测试控制、ASGI 自定义 `/__smoke__/db`；Daphne 启动）
- 测试：`tests/realtime_backend_smoke.mjs`（新建；48 项断言：seed 1、API/控制 6、UI 主流程 13、known-gap 3、UI 降级 5、UI 重连 6、WS 协议 10、拒绝连接 3、no-page-errors 1）
- 测试编排：`scripts/smoke_backend_runner.mjs`（SUITES 登记 `realtime_backend_smoke`，seeder `smoke_realtime.py`，`needsFrontend: true`）
- 文档：`tasks.md`（5.3 勾选与真实后端确认、3.4 blocked）、本文件

**契约（真实后端观察，2026-12-17）**：
- 判据：开关开启时 `GET /assistant/realtime/config/` 返回 `{enabled:true, mode:"ws"}`；认证用户可读。
- 信任：`GET /assistant/trust/` 返回 `{trust_score, auto_approve_threshold, level}`；无 TrustLevel 行时按 `TRUST_INITIAL_SCORE` 返回（本测试配置 0.9 → trusted；默认 0.5 → standard），并非视图注释/旧 API.md 的 0；auto apply 后 apply 计分 +0.02（0.9→0.92）。自动应用提案 payload 带 `auto_applied:true` 且状态 APPLIED。
- WS：仅会话创建者可连；事件 `{id,type,data,ts}`，id 为 `ms-seq` 字符串；cursor 透传，重连只补 missed 事件（验证 old event 不重复）。`interrupt` 对 PENDING 轮次返回 `interrupt_ack{status:CANCELLED}` 并推送 `cancelled` + `done{outcome:"cancelled"}`，任务置 CANCELLED、`running_task` 清空。
- 队列：运行中 POST messages 返回 202 `{queued:true,seq}`，第 4 条 409 `reason:"queue_full"`；`queued` 事件按 seq 去重（前端 chip 3 条）。
- 拒绝连接：鉴权/归属/开关拒绝发生在 `accept` 前，浏览器观察到握手失败 1006（不是 4403/4404）；前端首次连接失败即回退长轮询，不依赖具体关闭码。UI 层用 `block_ws` 验证了该回退：首连被拒后无 WS accept 增长，queued 事件经长轮询渲染，停止走 HTTP cancel（不产生 WS interrupt）。
- 重连：`drop_ws` 由测试端主动断开已连通 consumer（应用关闭码 4000；Daphne 仅接受 1000 或 3000–4999）后，前端按退避重连；重连 WS 的 `cursor` 查询参数等于断开前最后 cursor（`ui-ws-reconnect-cursor`），重连帧只含断开期间的 missed 事件、不含该 cursor 对应事件（`ui-ws-reconnect-replays-missed`）；停止恢复走 WS interrupt。
- 缺口：取消轮次的未消费指令仍在 `GET /assistant/sessions/{id}/` 的 `messages` 中（`queued_on` 未过滤、序列化器未暴露），刷新后前端无法排除，排队文本重新渲染 → 3.4 blocked。
- 测试夹具：seeder 为 fake running turn 补一条 USER 消息（真实轮次必有；否则页面走空态欢迎页）；`MESSAGE_RPM=1000` 仅隔离进程内生效；事件后端为进程内 MemoryStreams（shared 模式无 Redis，Daphne 与轮次同进程）；不触达真实 LLM/付费任务。

**测试**：
- 真实后端：`npm run smoke:backend -- --test realtime_backend_smoke` → **48/48 passed**（2026-12-17；日志 `test-results/smoke-realtime-backend.log`）。分组：seed 1；API/控制 6（config、trust 读数与无记录初值、自动应用提案、会话 cursor、fake turn 运行态）；UI 主流程 13（真实信任分、auto_applied 角标与字段隐藏、真实 WS 建连、3 条排队去重、第 4 条 409、WS interrupt、cancelled 在 done 前、取消通知、running 清空、任务 CANCELLED、事件流 queued/cancelled/done）；known-gap 3；UI 降级 5（`block_ws` 首连确实被尝试并拒绝、长轮询渲染 queued、停止走 HTTP cancel + 任务 CANCELLED + 取消通知）；UI 重连 6（`drop_ws` 断开 → `ui-reconnect-queue-before-reconnect` 证明事件在重连 accept 前、重连 cursor 等于断开前 cursor、重连帧只补 missed、停止重新走 WS interrupt + 任务 CANCELLED）；WS 协议 10（cursor 续订只补 missed、客户端关闭码 1000/1005、interrupt_ack + cancelled 在 done 前 + 任务 CANCELLED）；拒绝连接 3；no-page-errors 1。
- mock：`node scripts/smoke_mock.mjs --test realtime_trust_smoke.mjs --verbose` → **15/15 passed**（2026-12-17；日志 `test-results/smoke-realtime-mock.log`）。
- 门禁：`npm run gate -- --change frontend-assistant-realtime-trust-consumption --require-evidence` → **exit 0**；notes 任务 13/14（未完成 1，即 3.4 blocked），warnings 仅存量原始色值（日志 `test-results/gate-realtime.log`）。
- `npm run gate:full` → **exit 0**（2026-12-17；tsc / lint / build / 代码索引回归 / `openspec validate --all` 全通过，日志 `test-results/gate-full-realtime.log`）。
- 代码索引：`npm run index` 重建（新增 `tests/smoke_realtime.py`）。

**同类扫描**：
- 真实 WS：UI 经 Vite `ws:true` 代理连接后端，seeder 统计 accept/disconnect/interrupt 证明非 mock 仿真；WS 协议断言在浏览器上下文执行（经 Vite 代理），拒绝连接断言由浏览器直连 backend（undici/Node 直连 Origin=null 会被 `AllowedHostsOriginValidator` 拒绝）。
- 降级/重连对照：真实后端用测试控制（`block_ws` / `drop_ws`）制造首连失败与已连断开；seeder 统计 connect attempts / blocked，断言降级页确实发起过被拒的 WS 首连；重连断言由 `page.on('websocket')` 捕获重连 URL cursor 与帧 id；mock 套件另覆盖 config=false 长轮询路径。
- 隔离：临时 sqlite、locmem、临时 MEDIA_ROOT；Daphne 进程内事件后端 MemoryStreams；不写真实 DB/媒体；不派发付费任务。
- 生命周期：页面运行中会话卸载/切换由既有 hook 清理；测试不修改产品代码。
- 三态：mock 15/15、真实后端 48/48、真实模型供应商未接入（seeder 不调用模型）。

**未完成 / 风险**：
- **3.4 blocked（后端契约缺口）**：取消轮次的未消费指令出现在会话历史，刷新后可见；退出条件与两条修复路径的断言处理见 tasks 3.4。三条 `known-gap-*` 是路径相关哨兵：按后端实际选定路径失效的断言改正向断言，不存在「三条同时失效」的单一路径。
- 初始拒绝在浏览器为 1006 而非 4403/4404：前端首次连接失败即回退，行为不受影响；若后续依赖具体关闭码，需要后端改为 accept 后关闭或前端按握手失败处理。
- 真实本地双进程（DEPLOYMENT_MODE=local + SQLiteStreams 跨进程）不在本任务范围，由 local-workbench 6.3 覆盖。
- 存量风险（pre-existing）：runner `taskkill /F` 结束 Daphne，seeder 的 `TemporaryDirectory` 清理不执行（同类 seeder 共有）。
- 未验证：真实模型供应商（本轮只验证脚本化/空转模型与真实后端协议）。

**下一步**：独立 review 通过后提交本 change（message 含 change 名）；change 保持 open（3.4 blocked），今日不归档（单日不批量归档）。
