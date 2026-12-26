# Proposal: 协作与审查反馈前端消费（blocked 于 D-037）

> 状态：**blocked**。2026-12-25 由原「反馈与灵感库前端消费」拆分：灵感库 REST 不受开关限制，已拆到 `frontend-inspiration-library-consumption`（可开工）；本 change 仅保留协作轮反馈与审查反馈/趋势。
> 阻塞原因：D-037（2026-12-20 最小助手 harness）默认 `ENABLE_MULTI_AGENT=false`、`ENABLE_AGENT_REVIEW=false`（后端 `application/settings.py:598/671`），`POST /api/assistant/sessions/{id}/feedback/` 与 `GET/POST /api/assistant/review/feedback/*` 均先返回 404「协作反馈未启用」/「Agent 审查未启用」；提示词也不查 `AgentFeedback`。owner：后端/产品。下次验收条件：D-037 开关重新启用（见后端 `openspec/specs/assistant/minimal-harness/spec.md` 再启用条件）或产品重新裁决；在此之前不开工、不勾完成。

## Why

后端 `2026-11-21-backend-agent-feedback-inspiration` 已归档（16/16）：协作轮反馈 `POST /api/assistant/sessions/{id}/feedback/`、审查逐条反馈 `POST /api/assistant/review/feedback/` 与趋势 `GET /api/assistant/review/feedback/trends/`。D-037 将这些能力默认冻结（代码/测试/模型/REST 不删，开关默认 false，关闭时零暴露）。前端目前零封装零页面；开关重新启用后用户需要提交协作轮反馈、对审查报告逐条 agree/disagree 并查看趋势。

## What Changes

- **协作轮反馈表单**：助手工作台轮次结束后提供反馈入口（1-5 星 + 评论 ≤500 字），`POST /api/assistant/sessions/{id}/feedback/`；`turn` 缺省由后端取最近协作轮，无协作轮 `404` 时入口不出现/优雅隐藏；同轮重复提交覆盖（后端 `update_or_create`）。
- **审查报告逐条反馈**：审查报告 issues 每条提供 agree/disagree + 建议输入，`issues_feedback = [{issue_key, agree, suggestion?}]`（`issue_key` 为报告位置键 `det-{i}` / `{dimension}-{i}`）；`POST /api/assistant/review/feedback/`；`ENABLE_AGENT_REVIEW` 关闭时端点 404，反馈区整体不渲染。
- **反馈趋势**：`GET /api/assistant/review/feedback/trends/?play_id=` → 按维度聚合的 agree/disagree 计数与最近 ≤10 条反馈；开关关闭 404 时视图不渲染；非成员 404。
- **类型、API 与 mock**：协作/审查反馈相关类型、`assistantApi` 扩展（feedback / reviewFeedback / trends）、mock 路由（upsert 覆盖、无协作轮 404、审查反馈与趋势 404 降级）。

## Non-goals

- 不做灵感库管理（已拆到 `frontend-inspiration-library-consumption`，`/api/inspirations/` REST 无开关）。
- 不做后端反馈注入的可视化（低分反馈注入 system prompt 属后端行为）。
- 不做协作决策解释展示——由 `frontend-assistant-p1-p2-consumption` 1.1 通信记录呈现，本变更不重复实现。
- 不修改后端、不改开关默认值、不绕过 404 伪造数据；开关关闭期间不提供假入口。

## Capabilities

### New Capabilities

- `frontend/assistant-feedback-inspiration-consumption`：协作轮反馈、审查反馈与趋势（`skip_specs: true`，保留原 capability 名以免破坏既有引用）。

## Impact

- **前端**：`src/types/assistant.ts`、`src/api/assistant.ts`、`src/pages/studio/*`（反馈入口）、审查报告展示区（`src/components/assistant/*` + generation-console 审查卡）、`src/mock/*`。
- **后端参考（只读）**：`apps/creation/assistant/views.py:838-888`（session feedback）、`views.py:2606-2704`（review feedback + trends）；D-037 开关 `application/settings.py:598/671`。
- **联调开关**：协作反馈需 `ENABLE_MULTI_AGENT=true`；审查反馈/趋势需 `ENABLE_AGENT_REVIEW=true`；两者默认 false（D-037）。
- **依赖**：与 `frontend-assistant-p1-p2-consumption` 1.1 同批联调（协作轮结束处挂反馈入口）；D-037 未重新启用前 blocked。
