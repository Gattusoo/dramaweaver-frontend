# Proposal: 反馈与灵感库前端消费

## Why

后端 `2026-11-21-backend-agent-feedback-inspiration` 已归档（Phase 3.2.8 / 3.5.1 / 3.5.2 可本地落地项收尾）：协作轮反馈 `POST /api/assistant/sessions/{id}/feedback/`、灵感库 `/api/inspirations/`（CRUD + agent 工具自动沉淀）、审查逐条反馈 `POST /api/assistant/review/feedback/` 与趋势 `GET /api/assistant/review/feedback/trends/`。前端目前零封装零页面——用户对协作决策的反馈无处提交、灵感素材无管理入口、审查报告的 agree/disagree 无法回流影响后续审查权重。

## What Changes

- **协作轮反馈表单**：助手工作台轮次结束后提供反馈入口（1-5 星 + 评论 ≤500 字），`POST /sessions/{id}/feedback/`；`turn` 缺省由后端取最近协作轮，非协作轮 `404` 时入口不出现/优雅隐藏；同轮重复提交覆盖（无需先查再改）
- **灵感库管理页**：`GET/POST/PATCH/DELETE /api/inspirations/`（`?play=&category=&q=` 过滤）；分类 `plot_twist|dialogue|scene|character|other`；GLOBAL 条目仅平台管理员可建（UI 按 `is_platform_admin` 隐藏普通用户的全局新建入口）；展示 `source`（manual/agent 自动沉淀）、`rating`、`used_count`
- **审查报告逐条反馈**：审查报告 issues 每条提供 agree/disagree + 建议输入，`issues_feedback = [{issue_key, agree, suggestion?}]`（issue_key 为报告位置键 `det-{i}` / `{dimension}-{i}`）；`POST /api/assistant/review/feedback/`；开关 `ENABLE_AGENT_REVIEW` 关闭时端点 404，反馈区整体不渲染
- **反馈趋势**：`GET /api/assistant/review/feedback/trends/?play_id=` → 按维度聚合的 agree/disagree 计数与最近 ≤10 条反馈，简单条形/列表展示，帮助用户理解自己的反馈如何影响审查口径
- **类型、API 与 mock**：`Inspiration` / 反馈相关类型、`assistantApi` 扩展（feedback/inspirations/reviewFeedback/trends）、mock 路由（含 404 降级、GLOBAL 权限、upsert 覆盖语义）

## Non-goals

- 不做后端反馈注入的可视化（低分反馈注入 system prompt 属后端行为，前端不展示注入内容）
- 不做协作决策解释展示——后端 3.2.7 的 `decision` 字段随 `agent_communication` 事件到达，由 `frontend-assistant-p1-p2-consumption` 1.1 的通信记录一并呈现，本变更不重复实现
- 不伪造灵感推荐（`inspiration_recommend` 是 agent 工具，前端只做人工管理面）
- 不修改后端、不猜测未实现接口；REST 不受 `ENABLE_INSPIRATION_LIBRARY` 限制（开关只控 agent 工具面），前端灵感库页不按该开关降级

## Capabilities

### New Capabilities

- `frontend/assistant-feedback-inspiration-consumption`：协作轮反馈、灵感库管理、审查反馈与趋势。

## Impact

- **前端**：`src/types/assistant.ts`（或新 `inspiration.ts`）、`src/api/assistant.ts`、`src/pages/studio/*`（反馈入口）、新增灵感库页、审查报告展示区（`src/components/assistant/*` + generation-console 审查卡）、`src/mock/*`、路由与导航
- **后端参考**：`ShortPlayGenerating/docs/API.md`「反馈与灵感库」节（775 行起）；`apps/creation/assistant/views.py`（feedback:399 / InspirationViewSet / review feedback + trends:1590）
- **联调开关**：反馈表单需 `ENABLE_MULTI_AGENT`（有协作轮才可反馈）；审查反馈需 `ENABLE_AGENT_REVIEW`；灵感库 REST 无开关
- **依赖**：与 `frontend-assistant-p1-p2-consumption` 1.1 同批联调（反馈入口挂协作轮结束处）
