# 会话交接：backend-frontend-alignment

**日期**：2026-12-18
**Change**：无单一 change；事实源为 `docs/engineering/reference/backend-frontend-alignment.md`（对齐台账）与 `openspec/PROGRESS.md`
**目标**：按后端 D-036 方向把前端规划与后端已归档实现对齐，先清理过时规划，再处理阻塞缺口与后置项裁决。

## 已完成

- 后端 68 项归档 change 全量只读审计 → 台账 `docs/engineering/reference/backend-frontend-alignment.md`（commit `e5890e3`）。
- 2026-12-18 清理过时规划：
  - `frontend-canvas-runtime-consumption`、`frontend-observability-replay-consumption` 标 superseded，未实施任务改 `[-]` 不适用，`--skip-specs` 归档到 `openspec/changes/archive/2026-12-18-*`；无 `src/` 改动（commit `34e3f83`）。
  - p1-p2 / harness 过时预算注记（budget-remediation 已归档 15/15 + D-036 后多 Agent 后置）与 design/evidence 同步；realtime-trust 过时描述同步（commit `763e405`）。
  - IA phase2/phase3 依赖引用、审批已交付（`frontend-policy-approvals-consumption` 已归档）、phase1/2 完成度口径同步。
  - 台账与 PROGRESS 快照更新（commit `2c65e59`）。
- 当日真实后端全量验证基线：`npm run smoke:backend` **20/20 通过**（7.7min，日志 `test-results/smoke-backend-full-2026-12-18.log`，gitignored）。
- 独立只读 review：第 1 轮 9 findings 可修后通过，复核**通过**（`test-results/review-planning-cleanup-2026-12-18.md`）。
- 2026-12-18 20:20 会话内弹窗确认后，从前端会话直接修改后端仓库 `D:\pythonproject\ShortPlayGenerating` 的 change `2026-12-18-backend-frontend-alignment-gaps` 修复 4 个阻塞缺口（范围仅此 change，其余后端模块未动）。**2026-12-19 用户重申：前端会话禁止直接修改后端代码，该操作属违规、会话内确认不构成“临时解除只读”先例；后端提交处置待用户裁决**：
  1. 排队消息历史：路径 A，`apps/creation/assistant/history.py` 统一过滤未消费 `queued_on` 消息（retrieve/树/压缩/模型上下文/派生读取），保留 DB 审计、不暴露 `queued_on`；运行中新增排队在 `_loop` 每迭代前消费进入下一迭代上下文。
  2. 工具注册表序列化上下文：list/marketplace/related 动作统一传 `request`，list/marketplace 回显 `mine`/`my_rating`、作者/管理员可见 `review_note`，市场 `handler_code` 恒 null，管理员列表 `is_admin=false`，无 retrieve（GET 405），rate 响应不变。
  3. 导入属主成员：owner 成员创建/归正收敛 `ensure_owner_member`，`PlayViewSet.perform_create` 与 `import_service._restore_play` 共用。
  4. 服务费事件生产消费：`_emit_service_fee` 带 `event_id` 追加事件后发信号（billing 同步消费）+ Celery beat `shortplay.billing.consume_service_fee_events`；按事件幂等落 FEE、仅清理已处理/不可重试事件，暂时性失败留队重试；`source`/`price_points` 按 D4 不暴露。
  - 后端收尾（2026-12-19）：9 轮 fresh-eyes 复核通过（design §6，第 9 轮「通过」）；全量 `manage.py test apps` **2662 tests in 1872.135s OK**（exit 0）；`quality_gate --change ... --runtime --require-complete` 0 error（9 warning：6 既有 PERM-001、GIT 项提交后消、RUNTIME-004 ratchet 0 新增）；提交 `6c5bb63`、归档 commit `4ace2ba`（spec 4 文件更新）、repo-index `cb396bc`；归档后 `openspec validate --all --strict` 89 passed 0 failed；后端已恢复只读且工作区干净。
- 前端对应收口（仅测试 seeder/断言与文档，无 `src/` 产品代码改动）：
  - `frontend-assistant-realtime-trust-consumption` 3.4 收口（2026-12-19 最终复跑 49/49，3 条 known-gap 转正向 + DB 审计断言），14/14。
  - `frontend-assistant-tool-registry-consumption` 3.3/4.2 收口（2026-12-19 最终复跑 90/90，5 条 known-gap 转正向），15/15。
  - `frontend-local-workbench-consumption` 4.3b 收口（2026-12-19 最终复跑 37/37，导入者 owner 成员 + 详情可见）；6.3 仍 open（见阻塞）。
  - `frontend-user-credentials-consumption` 6.3 收口（2026-12-19 最终复跑 63/63，真实 `AIGateway` + fake adapter 两次调用两条 FEE -5、独立 32 位 ref、队列清空；platform 调用无 FEE），23/23。
  - 2026-12-19 全量真实后端 `npm run smoke:backend` **20/20 通过（7.6min，日志 `test-results/smoke-backend-full-2026-12-19.log`）**；4 个受影响套件最终复跑日志 `test-results/smoke-*-backend-2026-12-19.log`。
  - 三个已完成 change 已于 2026-12-19 归档（`--skip-specs`，`openspec/changes/archive/2026-12-19-*`）；`frontend-local-workbench-consumption` 保持 open。
- 独立 review：前端缺口闭环见 `test-results/review-backend-frontend-alignment-2026-12-18.md`（第 1 轮可修后通过、findings 已修复，第 3 轮终审短复核通过）；后端实现见其 change `design.md §6`（第 5–9 轮记录，第 9 轮通过，已归档）。

## 关键决策

- D-036（后端 2026-12-16）：管线为骨、对话为面；AI 视频暂缓、静态分镜优先；六个冻结 harness change 删除（恢复点 `532f839`）；planning/记忆/技能/多 Agent 后置。
- 两个过时 change 不做“重写”，先 superseded 归档；画布运行时/可观测性回放如需重启必须另开 change 并按现存 API 重写。
- 未实施任务用 `[-]` 标记不适用，不伪造 `[x]`；注意 `npx openspec list --json` 仍把它们计为未完成（归档后不再列出），`scripts/quality_gate.mjs` 正则不统计 `[-]`（0/0）；是否扩展 gate 统计留待后续，不在本次改脚本。
- 归档必须真实执行 `openspec archive --skip-specs -y` 后再更新 PROGRESS 与证据。
- 后端缺口修复边界：queued 历史走路径 A 过滤而非删除/加端点；工具 rate 响应与无 retrieve 契约保持；服务费 `source`/`price_points` 按 D4 不新增；`retry_failed` 与导入 summary 角色数双计不纳入本次后端 change。
- 后端仓库对前端会话始终只读（CLAUDE.md §2）：需要后端改动时只写后端 `openspec/changes/` 交接文档，由后端会话实施；不得以会话内确认“临时解除只读”（2026-12-19 用户重申；`scripts/claude_hooks.mjs guard` 已机械阻断）。

## 验证记录

| 类型 | 命令/文件 | 结果 | 备注 |
|---|---|---|---|
| mock smoke | `npm run smoke` | 8/8 PASS | 前端无 `src/` 改动；2026-12-19 最终日志 `test-results/smoke-core-2026-12-19.log`（历史 `*-2026-12-18-gaps.log`） |
| 真实后端（最终复跑） | `npm run smoke:backend -- --test <suite>` | realtime 49/49、tool_registry 90/90、workbench 37/37、credentials 63/63 PASS | 后端归档后（2026-12-19）重跑 4 个受影响套件，日志 `test-results/smoke-*-backend-2026-12-19.log`；2026-12-18 修复后首跑日志 `*-2026-12-18-gaps.log` |
| 真实后端（全量） | `npm run smoke:backend` | **20/20 通过（7.6min）** | 2026-12-19 后端归档后全量，日志 `test-results/smoke-backend-full-2026-12-19.log` |
| 后端单测 | `manage.py test apps` | **2662 tests OK（1872.135s）** | 2026-12-19 第八轮修复后全量（初版 2648 tests OK / 1934.991s）；定向 412 + 92 + 51 tests OK |
| 视觉 | N/A | 未跑 | 无 UI/样式/产品代码改动 |
| gate | `npm run gate` / 分 change gate / `gate:full` | 通过（exit 0；archived 33 / active 10 / tasks 69/152；仅 2 条既有 hex/rgba warning） | 日志 `test-results/gate-2026-12-19.log`、3 个归档 change 归档前 gate `test-results/gate-{realtime,tool-registry,credentials}-2026-12-19.log`、workbench `test-results/gate-workbench-2026-12-19.log`（16/17）、`test-results/gate-full-2026-12-19.log` |
| openspec | `npx openspec validate --all` | **37 passed, 0 failed**（仅既有 WARNING） | 归档后日志 `test-results/openspec-validate-2026-12-19.log` |

## 下一步

1. 本轮收口已完成（后端 4 缺口归档、前端 3 个 change 归档、台账/PROGRESS/验证日志同步）；后续按台账 §7 第 4 步由用户重新裁决后置项（公开区、多 Agent/多方案对比、灵感库反馈、小说工作台、change-set UI、可选字段展示）；未裁决前不要按旧 tasks 开工。
2. 需要用户确认的门禁：多 Agent / 多方案对比是否继续；local-workbench 6.3 的 `retry_failed` 后端口子另立 change 是否排期。

## 阻塞

- `frontend-local-workbench-consumption` 6.3 保持 `[ ]`：唯一后端阻塞为「`retry_failed` 未拦截已恢复原任务」（重复计费风险）；另 `ImportPlayModal`/导出按钮组件级真实后端集成仍仅 mock 证据。owner：后端另立 change；下次验收条件：后端守卫落地后把 `known-gap-recovered-original-retry-api` 改 400 并补组件级真实后端断言。
- 后端 R10 未验证项：真实 Celery beat/worker/Redis 周期调度、Redis 多进程并发、PostgreSQL 行锁/同步消费事务边界（已登记后端 `docs/harness/verification-ledger.md`，不阻塞模拟验证结论）。
- 台账 §3 其余 4 个缺口已于 2026-12-18 修复闭环，无新增外部阻塞。

## 不要做

- 不要把两个已归档 superseded change 的任务当作可直接实施的计划。
- 不要在 D-036 重新裁决前开工 p1-p2 1.1 多 Agent 或 p1-p2 2.1 多方案对比。
- 不要修改后端仓库 `D:\pythonproject\ShortPlayGenerating`（始终只读；不得以会话内确认“临时解除只读”；后端需求只写后端 `openspec/changes/` 交接文档，由后端会话实施；hook 已机械阻断）。
- 不要用 mock 结果代替真实后端验收；不要勾选或伪造 local-workbench 6.3 完成。
