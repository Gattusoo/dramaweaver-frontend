# Gate 报告：frontend-assistant-p0-consumption

**范围**：关闭任务 4.2 真实后端联调（助手规划进度条 `ENABLE_PLANNING`、ToT 徽标 `ENABLE_PLANNING_TOT`、提案预览与成本 breakdown），并修复独立 review 发现的契约/单位/UI 缺口：`plan_progress` 0–1→0–100 换算、`preview_episode` 成本形状归一化、高成本 `requires_confirm` 提示（GENERATION 派发 + 非 GENERATION「应用并重做」两条路径）、计划目标副标题、`plan_abandoned` 类型。
**验证状态**：真实后端通过（隔离 Django + 临时 sqlite + 非 mock Vite）；mock smoke 通过（核心 8/8 + 助手 21/21 + 正确性 21/21 + 续接 23/23）；视觉：会话态桌面/移动截图 + manifest（路由级基线 N/A，无路由布局改动）
**review**：第 1 轮「可修后通过」（4 important + 6 nit）→ 第 2 轮定向复审「可修后通过」（2 important + 2 nit + 1 存量）→ 第 3 轮「仍需修复」（1 important：`ensureCost` 异步生命周期 + 1 存量：无重做 kind 的成本表误报 + 1 nit：截图覆盖）→ 第 4 轮「仍需修复」（1 important：费用预检期间「应用/丢弃」未锁定；2 nit：金额已缓存路径同 tick 连点可弹双确认框、evidence/tasks 数字旧）→ **第 5 轮「通过」**（R4 全部成立，未发现新问题）；findings 与处理记录见 `test-results/review-frontend-assistant-p0-consumption.md`

**变更文件**：
- 产品代码：`src/hooks/useAssistantSession.ts`（plan_progress ×100）、`src/types/assistant.ts`（PlanProgress 0–1 注释、`plan_abandoned`、`RawCostBreakdownItem`、`CostEstimate.breakdown`）、`src/components/assistant/ProposalPreviewModal.tsx`（两种 breakdown 形状归一化 + 时长列）、`src/components/assistant/ProposalCard.tsx`（GENERATION 卡拉取预览并展示 `requires_confirm` 费用提示 + 派发确认弹窗金额）、`src/components/assistant/PlanProgressIndicator.tsx`（计划目标副标题）、`src/components/assistant/labels.ts`（`PREVIEW` 标签）、`src/pages/studio/studio.css`（`.sp-plan__goal`）、`src/styles/components.css`（`.sp-proposal__cost-hint`）、`src/mock/assistant.ts`（plan_progress 事件改 0.66/1）
- 测试：`tests/smoke_assistant.py`（docstring 修正、第 4 次脚本化 `preview_episode`、`POST /__smoke__/play-status` 夹具）、`tests/assistant_backend_smoke.mjs`（24 项断言 + 会话态截图/manifest）、`tests/assistant_smoke.mjs`（重做费用提示/确认金额/stale 预览/预览失败降级回归）、`tests/correctness_smoke.mjs`（冷启动等待窗口与 hover 过渡轮询）、`tests/mock_409_smoke.mjs`（发送前等待可发送，消除消息被吞的竞态）
- 文档：`proposal.md` / `design.md` / `tasks.md` / 本文件

**契约**：
- 事件：`plan_created` / `plan_progress` / `plan_finished` / `tot_explored`（后端 `Plan.get_progress()` emit **0–1**；前端 `PlanState.progress` 统一 0–100，事件分支 ×100，`getPlan` 恢复路径原本已 ×100）；`plan_abandoned.data = {plan_id, goal?, reason?}`（runner stalled 分支只带 reason）。
- `GET /api/assistant/proposals/{id}/preview/`：
  - 纯文本提案（`propose_episode_script_edit`）返回 `estimated_cost:"0"`、`no_generation_cost:true`，前端不渲染成本表。
  - `request_generation(redo_shot)` breakdown 用 `asset_type/unit_cost/seconds/subtotal`：图片 1 × ¥0.05 + 配音 1 × 2.25s × ¥0.02/s = ¥0.0450，合计 ¥0.0950（< 阈值 ¥1.00，不触发 requires_confirm）；表格「时长」列显示 `2.25s`，单价显示 `¥0.02 / 秒`。
  - `request_generation(preview_episode)` 直接透传成本估算器形状 `provider_type/unit/unit_per/count/count_unit/subtotal`：整集预览 60 × 60s × ¥0.50/s = ¥30.0000，`requires_confirm:true`；卡片按钮旁显示「预计费用 ¥30.0000，超过单次确认阈值，派发前请确认」，Modal 显示「费用较高，派发生成前请确认」，「派发生成」确认弹窗带金额。
  - 非 GENERATION 且可「应用并重做」的提案（EPISODE_SCRIPT/SCENE/SHOT/CHARACTER_EDIT 等）：预览端点同样按 `impacted_asset_ids` 计价，合计 ≥ ALERT_THRESHOLD ¥1.00 时 `requires_confirm:true`；卡片按钮旁显示「应用并重做预计费用 ¥…」，重做确认弹窗带金额。纯「应用」不产生费用，不提示。
  - 预览失败降级：请求失败时卡片显示「费用估算未加载，派发/应用并重做前请先点『预览』确认费用」；点派发/重做时再现场重拉一次预览，仍未拿到才以「建议先在预览中确认」打开确认弹窗，不静默漏报。费用请求期间锁定所有会改状态的按钮（应用/应用并重做/丢弃）并防重；await 恢复后二次校验确认框未打开且提案仍为 PENDING；卸载后不 setState、不为旧提案弹确认框。
  - 无重做入口的 kind（OUTLINE / SHOT_DELETE，与后端 `_NO_REDO` 一致）：预览 Modal 不渲染成本表与「应用并重做」费用提示（后端仍会按受影响资产返回金额，但应用不会触发重生成）。
- 权限/错误：沿用既有提案应用/审核链路（owner 应用 → v2 → 审核通过 → STORYBOARD 真实落镜头）；本轮无端点/权限变更。
- 测试夹具：`POST /__smoke__/play-status {"status":"PAUSED_AT_ASSETS"}` 仅存在于隔离 seeder——隔离环境跳过 IMAGE/TTS 任务，素材检查点不会自然到达，高成本提案的应用门禁需要暂停态才能打开确认弹窗（不真正派发）。

**测试**：
- `npm run gate -- --change frontend-assistant-p0-consumption --require-complete --require-evidence`（2026-12-17）：exit 0，11/11 任务完成；WARN 仅「change 已完成未归档」与存量原始色值
- `npm run gate:full`（2026-12-17）：exit 0；tsc / lint / build / 索引回归 / `openspec validate --all` 全通过（日志 `test-results/gate-full-assistant-p0.log`）
- `npm run contract:check`（2026-12-17）：PASS（7 个模型字段对照一致）
- mock smoke：
  - `npm run smoke` **8/8 套件通过**（核心套件，日志 `test-results/smoke-core.log`）
  - `node scripts/smoke_mock.mjs --test assistant_smoke.mjs --test correctness_smoke.mjs --test harness_smoke.mjs --verbose` **3/3 套件通过**：`assistant_smoke` **21/21**、`correctness_smoke` **21/21**、`harness_smoke` **23/23**（日志 `test-results/smoke-assistant-harness.log`）
  - `assistant_smoke` 新增：`redo-cost-hint`、`redo-cost-confirm-shows-cost`、`stale-preview-alert`、`cost-preview-failure-hint`、`cost-confirm-single-on-double-click`（费用请求期间连点只弹一个确认框）、`cost-confirm-not-shown-after-unmount`（请求返回前切会话，旧提案不弹确认框）、`cost-confirm-single-with-loaded-cost`（金额已缓存时同 tick 连点只弹一个确认框）、`cost-pending-locks-state-buttons`（费用预检期间「应用/丢弃」均禁用）
  - `correctness_smoke` 新增 `preview-no-redo-hides-cost`（OUTLINE 高成本预览不渲染成本表与重做提示）
  - `harness_smoke` 的 `plan-finished` 覆盖 plan_finished →「已完成」；`mock_409_smoke` 10/10 单跑通过（`test-results/mock409-standalone.log`）
- 真实后端：`npm run smoke:backend -- --test assistant_backend_smoke` → **24/24 passed**（2026-12-17；`tests/smoke_assistant.py` + `tests/assistant_backend_smoke.mjs`；`ENABLE_PLANNING=true`、`ENABLE_PLANNING_TOT=true`、临时 sqlite、stub Celery、不触发付费生成；日志 `test-results/smoke-assistant-backend.log`）
  - 覆盖：`login`、`plan-progress-percent`（两个写工具后计划条为 **50%**，验证 0–1 → 0–100 换算）、`plan-progress-visible`、`plan-goal-visible`（`.sp-plan__goal` 非空）、`tot-badge-visible`（探索了 2 个方案 + 选中方案）、`assistant-proposal`、`script-preview-diff`、`script-preview-no-generation-cost`、`generation-preview-cost`（新增 `¥0.02 / 秒`、`2.25s`、`¥0.045` 断言，不依赖 summary 文案）、`generation-preview-diff`、`backend-asset-v2`、`scene-updated`、`episode-editor-applied-scene`、`review-console-v2`、`approve-ok`、`storyboard-task-success`、`storyboard-produced-shots`、`episode-shots-updated`、`episode-editor-new-content`、`high-cost-card-hint`、`preview-episode-breakdown-normalized`（整集预览 / `¥0.50 / 秒` / `60s` / `¥30.0000` / 无 undefined）、`preview-episode-requires-confirm-notice`、`high-cost-confirm-shows-cost`、`no-page-errors`
  - 首次失败与修复：高成本段「派发生成」按钮 disabled——审核通过后剧停在 STORYBOARDING（媒体任务被 stub，素材检查点不会自然到达），`gateReason` 正常拦截；增加 `POST /__smoke__/play-status` 把夹具放到 `PAUSED_AT_ASSETS` 后通过。另修正 `¥0.5 / 秒` → 实际渲染 `¥0.50 / 秒` 的断言笔误。
- 视觉：标准路由级 visual_audit/visual:diff N/A（无路由布局改动）；会话态可见 UI（计划目标副标题、高成本费用提示、成本表时长列、非 GENERATION「应用并重做」费用提示）在 smoke 内产出桌面 1440×900 + 移动 390×844 截图与 manifest：
  - 真实后端：`test-results/visual-assistant-p0-consumption/`（计划条、GENERATION 高成本卡、成本表 Modal 各桌面/移动，`manifest.json`）
  - mock：`test-results/visual-assistant-p0-consumption-mock/`（非 GENERATION「应用并重做」费用提示桌面/移动，`manifest.json`）
  - 已人工核对：窄屏计划目标行截断、费用提示换行、Modal 成本表「时长 60s」列完整。

**同类扫描**（play_progress 单位、成本形状、高成本提示）：
- 计划进度三个入口一致：事件分支 ×100、`getPlan` 恢复 ×100、`plan_finished` 写 100；`plan_abandoned` 只存状态不读百分比。
- 成本 breakdown 两种形状（redo_* 的 `asset_type/unit_cost` 与 preview_episode 的 `provider_type/unit/count_unit`）统一在 `normalizeBreakdown` 归一化，表格时长/单价按是否按秒渲染；不再出现 `¥undefined`。mock 的 AUDIO 单价已与真实后端对齐为 `0.02`/秒，`requires_confirm` 阈值改为与后端一致（合计 ≥ ¥1.00）。
- 高成本提示覆盖两条付费路径：GENERATION 派发与可重做提案的「应用并重做」；三处同源读 `cost_estimate.requires_confirm/estimated_cost`。预览失败有降级提示，确认前会现场重拉一次，避免无提示付费；费用请求期间按钮 loading/禁用并防重，卸载后不 setState、不为旧提案弹确认框。无重做入口的 OUTLINE/SHOT_DELETE 不渲染成本表（与后端 `_NO_REDO` 对齐），避免「应用」被误当成付费动作。
- 知识时效：seeder docstring 与开关实际值同步；proposal/design 状态段更新；`IMPACT_TYPE_LABEL` 补 `PREVIEW`；`plan_abandoned` 类型对齐事件 payload；Modal 费用提示色由 `#faad14` 改为 `var(--sp-color-warning)`。
- 顺带修复的测试竞态：`correctness_smoke.mjs` 冷启动等待窗口放宽到 45s/30s、hover 透明度改为轮询至过渡完成；`mock_409_smoke.mjs` 发送前等待发送按钮可用的显式条件。三者断言本身未弱化，`npm run smoke` 复跑 8/8。

**未完成 / 风险**：
- 真实后端的 `stale_reason` 预览分支未构造用例（仅 mock `stale-preview-alert` 覆盖 UI）；`plan_finished` 的真实事件未单独断言（mock `plan-finished` 覆盖 UI，真实脚本化回合在 50% 进度后结束，计划未走完）。二者均为 UI 消费层，后端契约已按 `planning.py`/`preview.py` 只读核对。
- 非 GENERATION 的「应用并重做」高成本路径以 mock 注入 `impacted_asset_ids`（`sp-mock-impacted-ids`）回归 UI；真实后端该路径由 `preview.py` 的 ids 分支覆盖同一逻辑，未另建真实后端高成本夹具。
- `/__smoke__/play-status`、`sp-mock-impacted-ids`、`sp-mock-preview-down` 均为测试夹具/故障注入，仅隔离测试使用，不进产品逻辑。

**下一步**：提交本 change（message 含 change 名），随后归档（含 `specs/` delta，按 OpenSpec 正常合并，不用 `--skip-specs`）。
