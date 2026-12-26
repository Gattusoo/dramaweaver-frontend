# 回溯验收附录：2026-12-19-frontend-assistant-realtime-trust-consumption

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `91e94d9`（tag `frontend-assistant-realtime-trust-consumption-archived`，feat commit `9dcd278`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d` 上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：14/14（`[x]`）。归档时 `tasks.md` 以「（证据：…）」内联记录，未写 `验收：` 行。
- 本次实际重跑：`realtime_trust_smoke`（mock，21.4s）、`realtime_backend_smoke`（真实后端 49/49）、`assistant_smoke`（40.8s）、`harness_smoke`（37.4s）、`correctness_smoke`（22.3s）、`smoke:all` 24 套件、`smoke:backend` 23 套件、`gate:full`、`contract:check`、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：review 原文复核、真实模型供应商（归档时亦未验证）、本地双进程（归档时明确不在范围）。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | `src/types/assistant.ts` 新增 `RealtimeConfig`（enabled/mode: 'ws'|'polling'）、`TrustLevelInfo`；`AssistantEvent` 联合补 `queued` 等 | 类型改动、tsc | `gate:full` PASS（tsc）；`realtime_trust_smoke` PASS（21.4s） | 复跑✓ |
| 1.2 | `src/api/assistant.ts` 新增 `getRealtimeConfig()`（GET `/assistant/realtime/config/`，认证用户可读、不受开关限制）与 `getTrustLevel()`（GET `/assistant/trust/`）；tsc 通过 | API 改动 | `realtime_backend_smoke` 本次 PASS 49/49（真实后端契约） | 复跑✓ |
| 2.1 | 新增 `src/hooks/useAssistantRealtime.ts`：挂载时探测 config（模块级缓存，StrictMode 单次请求）→ enabled=false 走长轮询；enabled=true 建连 `ws(s)://…/api/assistant/sessions/{id}/ws/?token=&cursor=` | hook 实现；mock/真实后端断言 | `realtime_trust_smoke` PASS；`realtime_backend_smoke` 49/49 | 复跑✓ |
| 2.2 | 断线重连：onclose 后按 1/2/5/10/30s 退避重连；首连失败/4403/4404/退避耗尽 → `onFallback` 长期轮询；已渲染消息不回滚；UI 层首连失败降级长轮询、已连断开退避重连 | mock 断言 + 归档补修（2026-12-19 最终复跑） | `realtime_trust_smoke` PASS；`realtime_backend_smoke` 49/49（含降级判据） | 复跑✓ |
| 2.3 | 组件卸载/会话切换/再次订阅时关闭 WS、取消 mock 轮询、清理退避定时器；同一会话重复 connect 先断开旧连接 | `assistant`/`correctness` 回归 | `assistant_smoke`、`correctness_smoke`、`realtime_trust_smoke` 本次 PASS | 复跑✓ |
| 3.1 | 运行中显示「停止」按钮；WS 已连接时发送 `{"type": "interrupt"}` 并置「停止中」，等到 `cancelled`/`done` 收尾；未连接时沿用 HTTP `cancel`；`error {code: 409}` 复位按钮 | 组件/ hook 改动；mock 断言 | `realtime_trust_smoke` PASS；`realtime_backend_smoke` 49/49（interrupt 链路） | 复跑✓ |
| 3.2 | `cancelled` 与 `done {outcome:"cancelled"}` 渲染取消反馈；mock `cancel` 补发 `cancelled` | mock 断言 | `realtime_trust_smoke` PASS | 复跑✓ |
| 3.3 | 实时开关开启时运行中输入框可提交：`202 {queued:true}` 显示「已排队」气泡且不并入消息流；`queued` 事件按 seq 去重；`409 {reason:"queue_full"}` 提示队列已满 | mock + 真实后端断言 | `realtime_trust_smoke` PASS；`realtime_backend_smoke` 49/49（指令队列） | 复跑✓ |
| 3.4 | 轮次结束/取消后排队气泡清空、输入区恢复；被取消轮次的未消费指令不渲染进消息流 | 归档 evidence：3.4 已收口（2026-12-18，后端过滤 `queued_on__isnull=False`，真实后端 49/49） | `realtime_backend_smoke` 49/49 PASS（含 DB 审计断言）；`realtime_trust_smoke` PASS | 复跑✓ |
| 4.1 | 工作台左栏展示 `trust_score`（百分比）与分档标签（谨慎/标准/可信）+ 说明；GET 失败静默隐藏 | mock 三档渲染（52%/20%/90%） | `realtime_trust_smoke` PASS | 复跑✓ |
| 4.2 | `ProposalCard`：APPLIED 且 `payload.auto_applied === true` 显示「已自动应用」角标；`auto_applied` 加入 `HIDDEN_FIELDS` 不再作为字段行展示 | mock 手动/自动应用断言 | `realtime_trust_smoke` PASS；`assistant_smoke` PASS | 复跑✓ |
| 5.1 | `src/mock`：realtime/config 路由（`sp-mock-realtime=on` 切换）、trust 路由（`sp-mock-trust` 可调）、执行中指令队列（202/queued/409 queue_full）、取消补发 cancelled/done、`sp-mock-turn-step-ms` 放慢轮次 | mock 路由改动 | `realtime_trust_smoke` PASS | 复跑✓ |
| 5.2 | 静态门：`tsc -b` / `npm run lint`（0 error，无新增文件告警）/ `npm run build` 全通过；`correctness_smoke` 11/11、`assistant_smoke` 13/13、`harness_smoke` 23/23 | 静态门与回归（归档时断言数） | `gate:full` PASS；`npm run lint` 0/0；`correctness_smoke`、`assistant_smoke`、`harness_smoke` 本次 PASS（各套件断言数随后续 change 增长） | 复跑✓ |
| 5.3 | 真实后端联调（需后端开 `ENABLE_REALTIME_EVENTS`，ASGI 启动）：WS 建连/续订/重连、中断、指令队列、降级探测；`ENABLE_PROGRESSIVE_AUTONOMY` 开启后验证 `auto_applied` 角标与 trust 读数；记录契约差异 | 归档 evidence：2026-12-19 后端归档后最终复跑隔离 Django + Daphne ASGI + 临时 sqlite + locmem，**49/49**（3 条 known-gap 转正向断言 + 新增 DB 审计断言） | 2026-12-25 `smoke:backend` 全量中 `realtime_backend_smoke` PASS **49/49**（`retro-smoke-backend-all.log` / `smoke-backend.jsonl`） | 复跑✓ |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke:all` | `realtime_trust_smoke` PASS（21.4s）、`assistant_smoke` 40.8s、`harness_smoke` 37.4s、`correctness_smoke` 22.3s；24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `npm run smoke:backend`（全量 23 套件） | `realtime_backend_smoke` 49/49 PASS（`approval_backend_smoke` 首跑失败、修 seeder 后单跑 79/79，见 §4） | `test-results/retro-smoke-backend-all.log`、`test-results/observability/smoke-backend.jsonl` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + `visual:diff` PASS | `test-results/retro-ia-visual-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **初始拒绝在浏览器为 1006 而非 4403/4404**：归档 evidence 记录——前端首次连接失败即回退，行为不受影响；若后续依赖具体关闭码，需要后端改为 accept 后关闭或前端按握手失败处理。本 change 未改动。
2. **未验证真实模型供应商**：本轮只验证脚本化/空转模型与真实后端协议。
3. **本地双进程不在范围**：`DEPLOYMENT_MODE=local + SQLiteStreams` 跨进程由 `local-workbench` 6.3 覆盖。
4. **既有风险**：runner `taskkill /F` 结束 Daphne 时 seeder 的 `TemporaryDirectory` 清理不执行（同类 seeder 共有）；非本 change 引入。
5. **3.4 收口记录**：后端按路径 A（`history.py` 过滤 `queued_on__isnull=False`，DB 审计保留、序列化器不暴露 `queued_on`）修复；本次 `realtime_backend_smoke` 49/49 PASS 与归档最终复跑一致。
