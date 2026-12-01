# Tasks

> 迁移来源：后端归档变更 `2026-11-14-backend-error-envelope-extra/tasks.md` §3（3.1–3.3）与 `2026-11-12-assistant-aux-loop-fixes/tasks.md` D.3。后端仓库仅保留指向本变更的衔接说明。

## 1. 错误体附加字段消费

- [x] 1.1 `src/api/client.ts` `normalizeEnvelopeError()`：在 `body.data` 之外合并信封顶层除 `code` / `msg` / `data` 外的附加键；`data` 为 `null` 不贡献字段，`detail` 不被覆盖；验证：`{code:4090,msg:"x",data:null,status:"STALE"}` 归一化为 `{detail:"x",status:"STALE"}`
- [x] 1.2 `src/components/assistant/MemoryPanel.tsx`：409 优先读响应体 `content` / `revision`，缺失才回查（现状已优先读响应体，待 1.1 打通真实后端路径）
- [x] 1.3 `src/components/assistant/ProposalCard.tsx`：409 优先读响应体 `status`，缺失才回查提案列表（现状已优先读响应体，待 1.1 打通真实后端路径）
- [x] 1.4 `src/hooks/useAssistantSession.ts` `send`：优先按 `reason === "budget_exceeded"` 分流，缺失时回落 `/费用|预算/` 正则；验证：预算 409 切到 budget 提示，忙碌 409 仍提示上一轮进行中

## 2. 验证

- [x] 2.1 `npx tsc -b` 与 `npx oxlint src` 全通过
- [x] 2.2 mock 模式：提案过期、记忆冲突、预算耗尽三处 409 行为不回退
- [x] 2.3 真实后端：三处 409 优先走响应体字段、回查不再触发（隔离冒烟脚本断言附加字段与请求次数）
