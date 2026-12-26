# Tasks: 协作与审查反馈前端消费（blocked 于 D-037）

> 验收口径（2026-12-25 补）：每条顶层任务至少一条可判定的 `验收：`（命令/断言/截图/真实后端记录）；三态口径为 mock 验证 / 真实后端验证 / 未验证；blocked 写明原因 + owner + 下次验收条件；`[x]` 必须有仓库内证据。
> 状态：**blocked**。2026-12-25 拆分：灵感库部分移入 `frontend-inspiration-library-consumption`（可开工）；本 change 仅保留协作轮反馈与审查反馈/趋势。
> 阻塞依据：D-037（2026-12-20）默认 `ENABLE_MULTI_AGENT=false`（`POST /api/assistant/sessions/{id}/feedback/` 404）与 `ENABLE_AGENT_REVIEW=false`（`GET/POST /api/assistant/review/feedback/*` 404）；owner：后端/产品。
> 下次验收条件：D-037 开关重新启用（后端 `openspec/specs/assistant/minimal-harness/spec.md` 再启用条件）或产品重新裁决；在此之前所有任务保持 `[ ]`，不开工、不勾完成、不用 mock 代替真实后端验收。

## 1. 类型与 API

- [ ] 1.1 `src/types`：新增 `CollabFeedbackPayload`（turn/rating/comment）；`src/api/assistant.ts` 新增 `sendCollabFeedback(sessionId, payload)`（POST `/assistant/sessions/${id}/feedback/`）。blocked 于 `ENABLE_MULTI_AGENT` 默认 false（D-037）。
  - 验收：`npx tsc -b` 通过；类型字段与后端 feedback 响应 `{rating, comment, turn}` 对齐
- [ ] 1.2 `src/api/assistant.ts` 新增 `sendReviewFeedback({episode, rating, issues_feedback, review_log?})`（POST `/assistant/review/feedback/`）与 `getReviewFeedbackTrends(playId)`（GET `/assistant/review/feedback/trends/?play_id=`）。blocked 于 `ENABLE_AGENT_REVIEW` 默认 false（D-037）。
  - 验收：`npx tsc -b` 通过；端点为 `AssistantReviewFeedbackViewSet`（`views.py:2606-2704`）

## 2. 协作轮反馈表单

- [ ] 2.1 工作台轮次结束（`done` 事件且本轮为协作轮）后显示反馈入口；Rate 1-5 + TextArea（≤500 字），提交 `sendCollabFeedback`；`turn` 不传由后端取最近协作轮。blocked 于 `ENABLE_MULTI_AGENT`（D-037）。
  - 验收：mock 下协作轮结束后可提交并显示已反馈；真实后端需 D-037 重新启用后验收
- [ ] 2.2 错误分流：`404`（无协作轮）隐藏入口不报错；`429`/`403` 走通用错误提示；提交成功后表单置为已反馈态（允许再次提交=覆盖，后端 `update_or_create`）。blocked 于 `ENABLE_MULTI_AGENT`（D-037）。
  - 验收：mock 覆盖三种错误分支；真实后端 404/覆盖语义在开关启用后验证

## 3. 审查报告反馈与趋势

- [ ] 3.1 审查报告展示区（复用 generation-console 既有审查入口）：issues 逐条渲染 agree/disagree 开关 + 建议输入（≤200 字），汇总提交 `sendReviewFeedback`；`issue_key` 按后端位置键规则（`det-{i}` / `{dimension}-{i}`）拼接；`ENABLE_AGENT_REVIEW` 关闭（404）时反馈区整体不渲染。blocked 于 `ENABLE_AGENT_REVIEW`（D-037）。
  - 验收：mock 提交后 `issue_key` 结构正确；真实后端 404 降级与提交在开关启用后验证
- [ ] 3.2 反馈趋势视图：按维度聚合条形展示（agree/disagree）+ 最近 ≤10 条反馈列表；非成员 404 / 开关关闭 404 时视图整体不渲染。blocked 于 `ENABLE_AGENT_REVIEW`（D-037）。
  - 验收：mock 趋势数据渲染；真实后端 `{play, window_days, dimensions, recent}` 形状在开关启用后验证

## 4. Mock 与收尾

- [ ] 4.1 `src/mock`：feedback 路由（upsert 覆盖、无协作轮 404）、review feedback + trends 路由（404 降级、非成员 404）；只返回真实序列化字段。blocked 于 D-037（与 1.x–3.x 同步）。
  - 验收：mock 覆盖 upsert、无协作轮 404、审查反馈/趋势 404 降级
- [ ] 4.2 静态门：`npx tsc -b` / `npm run lint` / `npm run build` / `openspec validate` 通过。blocked 于 D-037（随实现任务一并）。
  - 验收：全部 0 error（既有 warning 逐条说明）
- [ ] 4.3 真实后端联调：开 `ENABLE_MULTI_AGENT=true`（协作反馈）与 `ENABLE_AGENT_REVIEW=true`（审查反馈/趋势）后验证提交、覆盖、404 分流、非成员 404；记录契约差异。blocked 于 D-037 开关默认 false，owner 后端/产品；下次验收条件：开关重新启用或产品重新裁决后，用隔离真实后端复跑并落日志。
  - 验收：`npm run smoke:backend` 对应套件全绿并落日志；不得用 mock 代替真实后端验收
