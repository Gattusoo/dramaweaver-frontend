# Tasks: 反馈与灵感库前端消费

## 1. 类型与 API

- [ ] 1.1 `src/types`：新增 `Inspiration`（id/play/user/category/content/source/rating/used_count/created_at/updated_at）、`InspirationCategory`、`CollabFeedbackPayload`（turn/rating/comment）；`src/api/assistant.ts` 新增 `sendCollabFeedback(sessionId, payload)`（POST `/assistant/sessions/${id}/feedback/`）；验证：`npx tsc -b` 通过
- [ ] 1.2 新增 `src/api/inspiration.ts`：`inspirationApi.list({play, category, q})` / `create` / `update` / `remove`（对齐 `/api/inspirations/`，注意无信封差异——统一走 http 封装）；验证：`npx tsc -b` 通过
- [ ] 1.3 `src/api/assistant.ts` 新增 `sendReviewFeedback({episode, rating, issues_feedback, review_log?})`（POST `/assistant/review/feedback/`）与 `getReviewFeedbackTrends(playId)`（GET `/assistant/review/feedback/trends/?play_id=`）；验证：`npx tsc -b` 通过

## 2. 协作轮反馈表单

- [ ] 2.1 工作台轮次结束（`done` 事件且本轮为协作轮）后显示反馈入口；Rate 1-5 + TextArea（≤500 字），提交 `sendCollabFeedback`；`turn` 不传由后端取最近协作轮；验证：mock 下协作轮结束后可提交并显示已反馈
- [ ] 2.2 错误分流：`404`（无协作轮）隐藏入口不报错；`429`/`403` 走通用错误提示；提交成功后表单置为已反馈态（允许再次提交=覆盖，后端 upsert）；验证：mock 覆盖三种错误分支

## 3. 灵感库页

- [ ] 3.1 新增灵感库页（路由 + 导航入口）：列表（分类筛选 Tabs + 关键词搜索）、新建/编辑/删除；`source` 标注（手动 / 助手沉淀）、`rating` 星标可改、`used_count` 只读展示；验证：mock CRUD 走通
- [ ] 3.2 GLOBAL 条目权限：`is_platform_admin` 为 false 时隐藏「全局灵感」新建入口（`play` 留空即 GLOBAL）；列表中 GLOBAL 条目只读展示；验证：mock 两种身份对照
- [ ] 3.3 灵感库挂到工作区导航：Play 级灵感默认按当前 play 过滤，提供「全局灵感」视图切换；验证：切换过滤参数正确

## 4. 审查报告反馈

- [ ] 4.1 审查报告展示区（复用 generation-console 既有审查入口）：issues 逐条渲染 agree/disagree 开关 + 建议输入（≤200 字），汇总提交 `sendReviewFeedback`；`issue_key` 按后端位置键规则（`det-{i}` / `{dimension}-{i}`）拼接；验证：mock 提交后 issue_key 结构正确
- [ ] 4.2 反馈趋势视图：按维度聚合条形展示（agree/disagree 双色）+ 最近 10 条反馈列表；非成员 404 / 开关关闭 404 时视图整体不渲染；验证：mock 趋势数据渲染

## 5. Mock 与收尾

- [ ] 5.1 `src/mock`：inspirations CRUD 路由（GLOBAL 权限、q 过滤）、feedback 路由（upsert 覆盖、无协作轮 404）、review feedback + trends 路由（404 降级）；验证：mock 演示全流程可走通
- [ ] 5.2 静态门：`npx tsc -b` / `npm run lint` / `npm run build` 全通过；`openspec validate` 通过
- [ ] 5.3 真实后端联调：开 `ENABLE_MULTI_AGENT`（反馈）与 `ENABLE_AGENT_REVIEW`（审查反馈）后验证提交、覆盖、404 分流；灵感库 REST 无开关直接联调；记录契约差异
