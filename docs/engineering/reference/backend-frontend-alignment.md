# 后端已归档 change ↔ 前端对齐台账（backend-frontend-alignment）

> **核实日期**：2026-12-26。后端仓库只读基线：`D:\pythonproject\ShortPlayGenerating`（`openspec/changes/archive/` **76** 项、`openspec/changes/` **5** 项 active = 既有 3 项 + 2026-12-25 前端交接 2 项、HEAD `fea1fba`（`master`），含 12-19 后新增归档：`2026-12-19-backend-minimal-assistant-harness`、`2026-11-11-agent-maturity-upgrade`（D-037 关闭剩余 56 项后归档）、`2026-12-23-backend-code-style-baseline`、`2026-12-23-backend-harness-stop-loss-wiring`、`2026-12-24-backend-remote-middleware-config`、`2026-12-25-backend-acceptance-evidence-gate`（`skip_specs: true`，后端验收标准/证据回填门禁，无前端面，2026-12-26 盘点点入）；`docs/harness/decision-log.md` D-036、D-037、D-043）。
> 前端基线：`openspec/changes/` **9** 项 active + `openspec/changes/archive/` **45** 项 + 29 个主 specs；2026-12-26 归档 `frontend-inspiration-library-consumption`（15/15，新增主 spec `frontend/inspiration-library`；`/inspirations` 页 + `src/api/inspiration.ts`；mock 68/68 + 隔离真实后端 72/72 + 视觉 66/66；新套件已登记 `SUITES` 24 项，未重跑全量；已知边界：后端 `_is_admin` 含 `is_superuser` 但登录响应不暴露）；2026-12-26 归档 `frontend-acceptance-guardrails`（12/12，`skip_specs: true`，验收可靠性加固：`approval_smoke` 过期分支去竞态 + `approval_backend_smoke` §6 同源去竞态 + 归档 tag 门禁 + seeder 漂移回扫规则，无业务/契约改动）；2026-12-25 归档 `frontend-ia-project-shell-phase1`（16/16，新增主 spec `frontend/project-shell`）；2026-12-25 规划拆分（仅文档/OpenSpec）：原 `frontend-assistant-feedback-inspiration-consumption` 收窄为协作/审查反馈（0/9，blocked 于 D-037），灵感库部分 `frontend-inspiration-library-consumption` 已于 2026-12-26 完成并归档；最新真实后端全量：2026-12-25/26 `npm run smoke:backend` **23/23 套件通过**（首跑 22/23，唯一失败 `approval_backend_smoke` 修 D-037 seeder `ENABLE_MEMORY_SYSTEM` 后单跑 79/79；日志 `test-results/retro-smoke-backend-all.log`、`retro-approval-backend-rerun.log`，gitignored；2026-12-25 `ia_shell_backend_smoke` 30/30；2026-12-26 `guardrails` 改动后 `approval_backend_smoke` 再连续 2 次 79/79，`test-results/guardrails-approval-backend-run1.log`、`-run2.log`）+ `npm run contract:check` **7/7 PASS**（仅静态，覆盖 7 个模型；2026-12-19 为 7/7，2026-12-26 复跑 7/7）。
> 维护规则：后端新增归档 / 前端 change 完成或归档 / D-036 与 D-037 后续处置变化 / 后端 D-xxx 决策或默认开关变更（须同时回扫前端 `tests/smoke_*.py` seeder 显式 env 与 backend smoke 断言，见 `isolated-backend-smoke.md`「后端决策 / 默认开关漂移」）时更新本表；本表是对齐台账，不替代各 change 的 `tasks.md` 与 `evidence.md`。

## 0. 状态与处置口径

| 标签 | 含义 |
|---|---|
| **已对齐** | 前端有对应实现，且在最新后端 HEAD 的真实后端 smoke（或明确无前端契约变化）中验证通过 |
| **部分** | 前端已基本实现，但对应 change 仍 open，存在未完成 / blocked 任务（见 §3） |
| **未消费** | 后端已归档，前端零实现、未调用端点，或后台设施的展示面缺失 |
| **过时（D-036）** | 所依赖的后端规划已被删除 / 产品方向已被 D-036 后置或砍除；前端活跃 change 需撤销或重写（2026-12-18 已清理：`frontend-canvas-runtime-consumption`、`frontend-observability-replay-consumption` 标 superseded 归档）；D-037（2026-12-20）进一步默认冻结多 Agent/审查反馈/多方案/故事资产工具，相关前端 change 保持 blocked 而非删除 |
| **blocked（D-037）** | 后端能力已实现但默认开关关闭（代码/测试/模型/REST 保留、开关默认 false）；前端对应 change 保持 `[ ]`，D-037 开关重新启用或产品重新裁决后再开工 |
| **可选字段** | 后端明确不要前端必需改动，仅新增可选展示字段尚未消费 |
| **无前端面** | 纯后端能力 / 安全修复 / 审计设施，无前端契约要求 |

**关键原则**：`已对齐` ≠ `前端 change 已归档`；`后端归档了` ≠ `前端必须实现`（D-036 已砍除或后置、D-037 默认冻结的能力要先裁决）。

## 1. 后端方向更新：D-036（2026-12-16）与 D-037（2026-12-20）

来源：`ShortPlayGenerating/openspec/changes/archive/2026-12-07-backend-shortplay-agent-mvp/conclusion.md` 与 `docs/harness/decision-log.md` D-036；`ShortPlayGenerating/openspec/changes/archive/2026-12-19-backend-minimal-assistant-harness/`、`openspec/specs/assistant/minimal-harness/spec.md` 与 `docs/harness/decision-log.md` D-037。

- **方向定论（D-036）**：管线为骨、对话为面；**暂缓 AI 视频生成**、静态分镜优先；multimodal 质检与参考图、BGM 为当前主线。
- **六个冻结 harness change 全部废弃并移除目录**（12-16 commit `92a5c07`，恢复点 `532f839`）：
  `2026-11-29-backend-harness-plan-ir`、`-canvas-protocol`、`-canvas-web-runtime`、`-extension-hub`、`-learning-governance`、`-observability`。
- **已实现部分处置**：creator_flow、assistant 会话/工具循环、视觉质检、事件日志/run journal、权限/凭证、协议家族、风格锚 = 必要资产；提案/审批流、成本/预算 = 待证保留；planning / 记忆 / 技能 / 多 Agent = 包袱/待证（后置）。
- **creator-mvp-p1 backlog 顺序**：参考图产品化 → BGM 授权 → 风格预设 → 分镜质量调优 → 多角色同镜参考图 → 多集向导。
- **对前端的处理（2026-12-18 已清理）**：`frontend-canvas-runtime-consumption`（依赖已删除的 canvas-protocol / canvas-web-runtime）与 `frontend-observability-replay-consumption`（依赖已删除的 harness-observability）已标 superseded 并归档（`--skip-specs`，原任务改 `[-]` 不适用）；`frontend-assistant-p1-p2-consumption` 与 `frontend-assistant-harness-consumption` 的预算注记已改为“`2026-11-15-phase2-multi-agent-budget-remediation` 已归档（15/15），D-036 后多 Agent 后置，重新裁决前不开工”。见 §2、§3。

### 1.1 D-037 最小助手 harness（2026-12-20）

- **方向**：冻结保留 + 默认面收紧；默认工具面 23 个（视觉关）/ 24 个（视觉双开关开）；冻结能力代码/测试/模型/REST 不删，开关默认 false，关闭时零暴露；再启用条件见后端 `openspec/specs/assistant/minimal-harness/spec.md`。
- **默认关闭开关（后端 `application/settings.py`，全部默认 false）**：

| 开关 | 默认 | 效果 | 前端影响 |
|---|---|---|---|
| `ENABLE_MULTI_AGENT`（:598） | false | `POST /api/assistant/sessions/{id}/feedback/` 404「协作反馈未启用」；协作端点 400；提示词不查 `AgentFeedback` | 协作轮反馈 blocked（`frontend-assistant-feedback-inspiration-consumption`） |
| `ENABLE_MULTI_PROPOSAL`（:626） | false | 提案 `tree/compare/select` 404 | p1-p2 2.1 多方案对比 blocked |
| `ENABLE_CHANGE_SETS`（:631） | false | `propose_change_set` 隐藏；change-sets REST 保留 | 无前端消费（后置） |
| `ENABLE_STORY_ASSET_TOOLS`（:635） | false | 只隐藏 `story_asset_read/search_chapters/propose` 三个工具；REST 保留 | 小说工作台/故事资产工具 blocked（creative-workbench 后置） |
| `ENABLE_AGENT_REVIEW`（:671） | false | `GET /api/assistant/review/`、review feedback/trends 404「Agent 审查未启用」 | 审查报告反馈与趋势 blocked |
| `ENABLE_INSPIRATION_LIBRARY`（:739） | false | 只隐藏 `inspiration_save/search/recommend` 三个 agent 工具；`/api/inspirations/` REST 不受限、可用 | 灵感库 REST 已消费（`frontend-inspiration-library-consumption` 2026-12-26 归档）；三个 agent 工具仍关闭 |

- **对前端的处理（2026-12-25 拆分；2026-12-26 灵感库归档）**：原 `frontend-assistant-feedback-inspiration-consumption` 拆分为灵感库（`frontend-inspiration-library-consumption` 15/15，2026-12-26 已归档）与协作/审查反馈（原 change 收窄为 0/9，blocked 于 D-037）；不删任何已归档/活跃 change。

## 2. 未对齐清单（前端未消费 / 过时 / 部分）

### 2.1 未消费：后端已归档、前端零实现或未调用

| 后端已归档 change | 后端内容 | 前端现状与证据 | 建议处置 |
|---|---|---|---|
| `2026-11-11-backend-public-api` | `/api/public/plays/`、详情、stats 已归档（16/16） | 前端公开区已下线：`src/router/index.tsx` 无 `/explore`、`/watch/:playId`；无 `src/api/public.ts`、`src/types/public.ts`；`frontend-public-landing` 归档例外只登记“恢复公开区时再验收” | 后置；恢复公开区时另立 change |
| `2026-11-14-backend-multi-agent` | 多 Agent、`AgentCommunication`、`collaborate/` 已归档（16/16）；D-037 `ENABLE_MULTI_AGENT` 默认 false（协作端点 400、提示词不查 `AgentFeedback`） | `frontend-assistant-p1-p2-consumption` 1.1 未开始（1/3，3.1 实时协作 UI 已于 2026-12-18 随载体收口）；`useAssistantSession` 未消费 `collaboration` / `agent_communication` 事件 | blocked（D-036 后置 + D-037 默认冻结）；D-037 重新裁决后再评估 |
| `2026-11-15-phase2-multi-agent-budget-remediation` | 协作预算修复已归档（15/15） | 随上条未消费；p1-p2 / harness 5.4 注记已于 2026-12-18 修正为“已归档 + D-036 后置” | 随 multi-agent 后置 |
| `2026-11-14-backend-proposal-tree-versions` | 提案树 / 多方案 compare / select / 剧本版本分支已归档（18/18）；D-037 `ENABLE_MULTI_PROPOSAL` 默认 false（`tree/compare/select` 404） | 剧本版本 UI 已实现（learning 17/18，真实后端 52/52）；`proposals/{id}/tree/`、`proposals/compare/`、`select/` 与同组多方案并排对比未实现（p1-p2 2.1） | 剧本版本保留（5.4 等 merge 409 明细）；多方案对比 blocked 于 D-037 默认开关 |
| `2026-11-21-backend-agent-feedback-inspiration` | 协作轮反馈、审查反馈、灵感库 REST 已归档（16/16） | 灵感库 REST 已消费：`frontend-inspiration-library-consumption` 2026-12-26 归档 **15/15**（`/inspirations` 页 + `src/api/inspiration.ts` + mock；mock 68/68、隔离真实后端 72/72、视觉 66/66）；协作轮反馈/审查反馈被 D-037 默认开关关闭 → 原 `frontend-assistant-feedback-inspiration-consumption` 收窄为 **0/9**（blocked，`ENABLE_MULTI_AGENT` / `ENABLE_AGENT_REVIEW` 默认 false）；已知边界：仅 `is_superuser` 账号前端按普通用户处理（登录响应不返回 `is_superuser`） | 协作/审查反馈等 D-037 开关重新启用或产品重新裁决；灵感库已闭环 |
| `2026-11-23-backend-novel-film-workbench` | 小说工作区 / 改编 / 排版 / 画布 / 导演台 / 六轨剪辑 API 已归档（34/34）；`ENABLE_STORY_ASSET_TOOLS` 默认 false（D-037，只隐藏 `story_asset_read/search_chapters/propose` 三工具，REST 保留） | `frontend-creative-workbench-expansion` **0/26**；无对应页面/API；后端 `ProposalKind.STORY_ASSET` 不在前端 `ProposalKind`（`src/types/assistant.ts:142`） | 待产品裁决；D-036 后置 + D-037 工具默认关闭，开前需重新澄清范围 |
| `2026-11-29-backend-assistant-change-set` | 原子变更集已归档（59/59）；端点 `/api/assistant/change-sets/`；开关 `ENABLE_CHANGE_SETS` 默认 `false`（`application/settings.py:631`，D-037） | 前端无 change-set API/UI；`ProposalStatus` 无 `ROLLED_BACK`；开关开启后子提案默认隐藏语义、回滚/反向入口都缺 | 默认关闭期间后置；若要开 `ENABLE_CHANGE_SETS` 必须先立前端消费 change |
| `2026-11-29-backend-harness-event-journal` | RunSummary / 持久事件日志 / 恢复 / 幂等已归档（54/54）；`GET /api/assistant/runs/{run_id}/`、`/events/?after_seq=`、`/stream/` | 前端只调 `/assistant/runs/{run_id}/approvals/`；未展示运行摘要或 journal 事件（原 `frontend-observability-replay-consumption` 依赖的 `backend-harness-observability` 已被 D-036 删除，`/replay` / metrics API 不存在；该前端 change 已于 2026-12-18 标 superseded 归档） | 审计设施无强制前端契约；如需展示，另立消费 `/runs/{id}` 的 change |
| `2026-12-07-backend-shortplay-agent-mvp` | D-036 结论（见 §1），归档 39/39 | 前端 D-036 已同步（2026-12-18）：`frontend-canvas-runtime-consumption`（原 0/19）、`frontend-observability-replay-consumption`（原 0/15）标 superseded 并归档（`--skip-specs`） | **已清理**；画布运行时 / 可观测性回放如需重新立项另开 change |

### 2.2 部分对齐：前端 active change 仍有未完成 / blocked 任务

| 后端已归档 change（及关联） | 前端 change | 当前进度 | 未完成 / blocked 事实（后端 HEAD 复核） |
|---|---|---|---|
| `2026-11-18-backend-local-creative-workbench` | `frontend-local-workbench-consumption` | 16/17 | **6.3 blocked**（唯一后端阻塞）：`retry_failed` 未拦截已恢复原任务（重复计费风险，套件 `known-gap-recovered-original-retry-api`）；2026-12-25 已写入后端交接 change `ShortPlayGenerating/openspec/changes/2026-12-25-backend-retry-failed-recovery-guard/`（仅规划文档，待后端会话实施；归档后前端把 known-gap 改 400 并复跑 `workbench_backend_smoke`）；**4.3b 已于 2026-12-18 闭环**（`ensure_owner_member` 修复导入成员缺口，`workbench_backend_smoke` **37/37**，2026-12-19 最终复跑 37/37，日志 `test-results/smoke-workbench-backend-2026-12-19.log`，导入者 GET 200 + 真实后端详情页 `草稿` 无 404）；`ImportPlayModal`/导出按钮组件级真实后端集成仍未验证；shared 12/12 通过 |
| `2026-11-14-backend-learning` | `frontend-assistant-learning-evaluation-consumption` | 17/18 | **5.4 仍 blocked**（后端 409 无冲突明细）：`merge_versions()` 产出 `conflicts: [{path, base, ours, theirs}]`，但 `merge_to_new_version()` 抛出的 `VersionConflict` 只带数量文案，`ScriptVersionViewSet.merge` 只回 `{detail: "存在 N 处未解决冲突"}`；当前只能用 `resolutions` JSON 显式输入兜底，逐冲突 UI 缺失。2026-12-25 已写入后端交接 change `ShortPlayGenerating/openspec/changes/2026-12-25-backend-script-merge-conflict-details/`（仅规划文档，待后端会话实施）；无冲突合并与带 resolutions 路径真实后端 52/52 已通过，不覆盖逐冲突 UI |
| `2026-11-11-backend-assistant-harness-resilience` + `2026-11-16-backend-assistant-harness-budget-wiring` + `2026-11-29-backend-harness-tool-manifest` | `frontend-assistant-harness-consumption` | 18/19 | **5.4** 多 Agent 协作轮次摘要未联调；根因是 p1-p2 1.1 未开始（非后端缺口），且 D-036 后多 Agent 后置 |
| `2026-11-14-backend-proposal-tree-versions`（剧本版本部分） | `frontend-assistant-learning-evaluation-consumption` | 17/18 | 见 learning 5.4（409 冲突明细，已写后端交接）；多方案对比部分见 §2.1（`ENABLE_MULTI_PROPOSAL` 默认 false，D-037） |

> 2026-12-19 缺口闭环、独立 review 通过并最终复跑后移出本表并归档（`--skip-specs`）：`frontend-assistant-realtime-trust-consumption`（14/14，49/49）、`frontend-assistant-tool-registry-consumption`（15/15，90/90）、`frontend-user-credentials-consumption`（23/23，63/63）；详见 §3、§4。

**后端归档任务中的“假缺口”（仅记录滞后，不是前端未对齐）：**

- `2026-11-25-backend-assistant-compact-write-permission` 3.2 未勾选：前端 `harness_backend_smoke` 已通过 `compact-viewer-403`（26/26）。
- `2026-11-25-backend-billing-error-contract-alignment` 5.3 未勾选：前端 `billing_backend_smoke` 48/48 已覆盖 4001/4029/202 形状。
- `2026-11-25-backend-user-credentials-consumption-gaps` 5.2 未勾选：`credentials_backend_smoke` 63/63 已通过（2026-12-19 最终复跑，日志 `test-results/smoke-credentials-backend-2026-12-19.log`）。
- `2026-11-16-backend-play-membership` 7.4 未勾选：前端消费已在 `frontend-play-membership-consumption` 完成，`membership_backend_smoke` 45/45。

### 2.3 可选字段（后端明确不要求前端改动）

| 后端已归档 change | 新增可选内容 | 前端现状 |
|---|---|---|
| `2026-12-16-backend-review-repair-agent` | `metadata.quality.severity`、`repair_proposal_id`；复用 SHOT 提案 | `AssetQuality`（`src/types/assetOptimization.ts:79`）与 `AssetQualityPanel` 未展示 `severity`；SHOT 提案 diff/apply/redo 复用已可用 |
| `2026-12-17-backend-reference-image-productization` | `capabilities.reference_images`、资产 `metadata.reference_images` 警告 | 后端明确不做前端管理界面；前端只读 capabilities，不写该字段；警告未展示 |
| `2026-12-10-backend-harness-run-lifecycle-hardening` | 等待态 409 `run_id`/`can_resume`/`can_resume_reason`；幂等重放 `retried` | 前端只展示 `detail`/`reason`；`can_resume=false` 已有真实后端断言（approval 79/79），未展示 `can_resume_reason` |
| `2026-11-29-backend-harness-event-journal` | `GET /assistant/runs/{run_id}` 运行摘要 | 未展示（见 §2.1） |

## 3. 阻塞已实现前端的后端缺口（2026-12-25 更新）

> 2026-12-18 前端会话在会话内弹窗确认后越界直接修改了后端仓库以修复 4 个缺口（2026-12-19 用户重申：前端会话禁止直接修改后端代码，该操作属违规，会话内确认不构成“临时解除只读”先例；后端提交处置待用户裁决），后端 change `2026-12-18-backend-frontend-alignment-gaps` 已于 2026-12-19 归档（commit `4ace2ba`，全量 2662 tests in 1872.135s OK，9 轮 fresh-eyes 复核通过；后端工作区干净）；前端 4 个真实后端套件最终复跑通过并收口对应 blocked 任务。第 5/6 项不在该 change 范围，仍需另行立项（2026-12-25 已写入两个后端交接 change）。

1. **已修复（2026-12-18 修复，2026-12-19 归档）`queued_on` 历史过滤**（realtime-trust 3.4）：后端走路径 A——`apps/creation/assistant/history.py` 统一过滤 `queued_on__isnull=False` 的未消费指令（retrieve/history/tree/compaction/模型上下文均不可见，DB 审计保留，序列化器不暴露 `queued_on`）。`realtime_backend_smoke` **49/49 passed**（2026-12-19 最终复跑，日志 `test-results/smoke-realtime-backend-2026-12-19.log`；原 3 条 `KNOWN_GAP` 转正向断言 + DB 审计 + 刷新 UI）。
2. **已修复（2026-12-18 修复，2026-12-19 归档）工具列表序列化上下文**（tool-registry 3.3/4.2）：`AssistantToolViewSet._tool_context` 向 list/create/update/activate/deactivate/review_queue/verify/marketplace 传 `request`、`is_author`、`is_admin`、`show_review_note`；list 作者/管理员可读 `review_action`/`review_note`，marketplace `my_rating` 按用户回显且 `handler_code` 恒 null，管理员列表仍 `is_admin=false`、无 retrieve 端点（GET 405）；rate 响应保持 `{rating,comment,avg_rating}`。`tool_registry_backend_smoke` **90/90 passed**（2026-12-19 最终复跑，日志 `test-results/smoke-tool-registry-backend-2026-12-19.log`；原 5 条 `KNOWN_GAP` 转正向断言）。
3. **已修复（2026-12-18 修复，2026-12-19 归档）本地导入恢复 `PlayMember`**（local-workbench 4.3b）：owner 成员创建/规范化收敛为共享 helper `ensure_owner_member`（`PlayViewSet.perform_create` 与 `import_service._restore_play` 共用）。`workbench_backend_smoke` **37/37 passed**（2026-12-19 最终复跑，日志 `test-results/smoke-workbench-backend-2026-12-19.log`；`import-owner-member-access` + 真实后端详情 UI `import-detail-ui-no-404`）。
4. **已修复（2026-12-18 修复，2026-12-19 归档）服务费事件落流水**（user-credentials 6.3）：`_emit_service_fee` 追加带 `event_id` 事件后发信号（billing 同步消费）+ Celery beat `shortplay.billing.consume_service_fee_events` 定时消费；消费按事件幂等生成 FEE 并只清理已处理/不可重试事件。`credentials_backend_smoke` **63/63 passed**（2026-12-19 最终复跑，日志 `test-results/smoke-credentials-backend-2026-12-19.log`；真实 `AIGateway` + fake adapter 两次调用 → 两条 FEE -5、独立 32 位 ref、队列清空；platform 调用无 FEE）。`source`/`price_points` 仍按 D4 不暴露。
5. **仍开放** local-workbench 6.3（重复计费风险）：`retry_failed` 未拦截已恢复的原任务（owner 直接调 API 仍返回 200 新建付费执行，`known-gap-recovered-original-retry-api` 钉住）；owner：后端。2026-12-25 已写入后端交接 change `ShortPlayGenerating/openspec/changes/2026-12-25-backend-retry-failed-recovery-guard/`（仅规划文档，未改后端代码）；待后端会话实施并归档后，前端把 known-gap 断言改 400、复跑 `workbench_backend_smoke` 并收口 6.3。
6. **仍开放** learning 5.4（409 无冲突明细）：`merge_to_new_version()` 抛出的 `VersionConflict` 只带数量文案，`ScriptVersionViewSet.merge` 只回 `{detail}`，前端无法逐冲突选择 `resolutions`；后端 `merge_versions()` 已产出 `conflicts: [{path, base, ours, theirs}]` 但被丢弃（与后端 spec「三方合并与冲突解决」Scenario「冲突需显式解决」已写“列出冲突路径”存在偏差）。owner：后端。2026-12-25 已写入后端交接 change `ShortPlayGenerating/openspec/changes/2026-12-25-backend-script-merge-conflict-details/`（仅规划文档，未改后端代码）；待后端会话实施并归档后，前端补逐冲突 UI、扩展 `learning_backend_smoke` 断言并复跑后收口 5.4。

## 4. 后端归档 76 项全量索引

> 验证证据默认引用 2026-12-19 全量真实后端运行（20/20）中的对应 suite，以及 2026-12-25/26 扩展后 runner（23 套件）的单独复跑记录（`ia_shell_backend_smoke` 30/30、`envelope_smoke` 9/9、`gen_params_backend_smoke` 12/12、`approval_backend_smoke` 79/79，见 §5「全量运行口径」）；标记“无专门 suite”的项前端页面存在但不在套件内，列于 §5 覆盖缺口。

| # | 后端已归档 change | 前端对应 | 状态 | 备注 |
|---|---|---|---|---|
| 1 | `2026-10-31-backend-ai-gateway` | 供应商 / 模型 / 协议 | 已对齐 | provider_management 27/27 + UI 5/5、discovery 23/23、cost 36/36 |
| 2 | `2026-10-31-backend-auth-permissions` | 登录 / 权限 / 成员 | 已对齐 | membership 45/45、credentials 63/63 |
| 3 | `2026-10-31-backend-data-model` | 核心数据模型 | 已对齐 | creator_flow 51/51、workbench 37/37 |
| 4 | `2026-10-31-backend-distribution-subtitle` | 字幕 / 发布 / 分发页 | 已对齐（无专门 suite） | 见 §5 |
| 5 | `2026-10-31-backend-pipeline-engine` | 生成控制台 / 流水线 | 已对齐 | creator_flow 51/51 |
| 6 | `2026-10-31-backend-production-steps` | 生产步骤 / 控制台 | 已对齐 | 无专门 UI 真实后端 suite |
| 7 | `2026-10-31-backend-video-composition-enhancements` | 成片 / 合成页面 | 已对齐（无专门 suite） | 见 §5 |
| 8 | `2026-11-01-backend-assistant-toolset` | MemoryPanel / QuestionCard / ProposalKind | 已对齐 | assistant 24/24 |
| 9 | `2026-11-01-backend-ffmpeg-derivatives-style` | 产出页派生 / 样式 | 已对齐（无专门 suite） | 见 §5 |
| 10 | `2026-11-01-backend-ffmpeg-quality-distribution` | 产出 / 分发 | 已对齐（无专门 suite） | 见 §5 |
| 11 | `2026-11-01-backend-play-assistant` | `frontend-play-assistant`（archived） | 已对齐 | assistant 24/24 |
| 12 | `2026-11-02-fix-circuit-breaker-4xx` | 无前端面（错误分类） | 已对齐 | 后端修复；错误信封由 client 消费 |
| 13 | `2026-11-02-fix-dns-rebinding-toctou` | 无前端面 | 已对齐（无前端变更） | 纯后端安全修复 |
| 14 | `2026-11-02-fix-media-play-scoping` | 媒体访问鉴权 | 已对齐 | 无前端变更 |
| 15 | `2026-11-02-fix-rbac-roles-scenario` | 权限后端修复 | 已对齐 | 无前端变更 |
| 16 | `2026-11-02-fix-send-failure-redispatch` | 后端派发修复 | 已对齐 | 无前端变更 |
| 17 | `2026-11-02-fix-subtitle-dispatch` | 字幕任务派发 | 已对齐（无专门 suite） | 见 §5 |
| 18 | `2026-11-02-fix-subtitle-review-findings` | 字幕审查修复 | 已对齐（无专门 suite） | 见 §5 |
| 19 | `2026-11-02-restructure-dvadmin-skeleton` | API 信封 / 分页 | 已对齐 | 前端 foundation + error-envelope-consumption；所有 smoke 走真实信封 |
| 20 | `2026-11-11-backend-assistant-harness-resilience` | `frontend-assistant-harness-consumption` | 部分 | 18/19；5.4 multi-agent 摘要（见 §2.2）；需求 26/26 |
| 21 | `2026-11-11-backend-public-api` | 公开区（已下线） | 未消费 / 后置 | 见 §2.1 |
| 22 | `2026-11-12-assistant-aux-loop-fixes` | plan_progress / session tree 修复 | 已对齐 | p0 consumption；assistant 24/24 |
| 23 | `2026-11-12-backend-play-gen-params` | `frontend-play-gen-params`（archived） | 已对齐（suite 未注册 runner） | 见 §5；历史 10/10（2026-12-04） |
| 24 | `2026-11-12-code-review-max-remediation` | 无前端面（后端修复） | 已对齐 | 无前端变更 |
| 25 | `2026-11-14-backend-assistant-api-contract` | 契约文档对齐 | 已对齐 | 无接口变更 |
| 26 | `2026-11-14-backend-error-envelope-extra` | `frontend-error-envelope-consumption`（archived） | 已对齐 | 顶层附加字段已消费 |
| 27 | `2026-11-14-backend-learning` | `frontend-assistant-learning-evaluation-consumption` | 部分 | 17/18；5.4 合并冲突 UI（见 §2.2）；52/52 |
| 28 | `2026-11-14-backend-multi-agent` | `frontend-assistant-p1-p2-consumption` 1.1 | 未消费（D-036 后置） | 见 §2.1 |
| 29 | `2026-11-14-backend-multimodal` | AssetQualityPanel / asset-optimization | 已对齐 | asset_optimization 52/52；severity 见 §2.3 |
| 30 | `2026-11-14-backend-proposal-tree-versions` | scriptVersion UI + p1-p2 2.1 | 部分 / 未消费 | 剧本版本已做；提案树/多方案未做（§2.1） |
| 31 | `2026-11-14-phase0-max-review-remediation` | 无前端面（后端修复） | 已对齐 | 无前端变更 |
| 32 | `2026-11-14-phase2-review-remediation` | 后端修复（前端契约不变） | 已对齐 | 无前端变更 |
| 33 | `2026-11-15-phase1-max-review-remediation` | 后端修复 | 已对齐 | 无前端变更 |
| 34 | `2026-11-15-phase2-multi-agent-budget-remediation` | 多 Agent 预算 | 未消费（D-036 后置） | 前端注记已修正（2026-12-18；§2.1） |
| 35 | `2026-11-16-backend-assistant-harness-budget-wiring` | `frontend-assistant-harness-consumption` 5.3 | 已对齐 | harness 26/26 |
| 36 | `2026-11-16-backend-billing-wallet` | `frontend-billing-wallet-consumption`（archived） | 已对齐 | billing 48/48 |
| 37 | `2026-11-16-backend-play-membership` | `frontend-play-membership-consumption`（archived） | 已对齐 | membership 45/45；后端 7.4 仅登记 |
| 38 | `2026-11-16-backend-user-credentials` | `frontend-user-credentials-consumption` | 已对齐 | 23/23；6.3 于 2026-12-18 闭环（服务费事件生产消费）；63/63；source/price_points 按 D4 不暴露 |
| 39 | `2026-11-18-backend-local-creative-workbench` | `frontend-local-workbench-consumption` | 部分 | 16/17；4.3b 闭环（2026-12-18），6.3 blocked 于 retry-failed 缺口（§2.2/§3#5）；37/37 + shared 12/12 |
| 40 | `2026-11-20-backend-billing-wiring` | 计费派发闸 | 已对齐 | billing 48/48 |
| 41 | `2026-11-20-backend-layered-memory` | 无前端面 | 已对齐（无消费项） | 纯后端上下文能力 |
| 42 | `2026-11-20-backend-pipeline-awareness` | 无前端面 | 已对齐（无消费项） | 纯 agent 工具能力 |
| 43 | `2026-11-20-backend-realtime-events` | `frontend-assistant-realtime-trust-consumption` | 已对齐 | 14/14；3.4 路径 A 闭环（2026-12-18）；49/49（含 cancelled-queued 4 条正向断言） |
| 44 | `2026-11-20-backend-tool-registry-sandbox` | `frontend-assistant-tool-registry-consumption` | 已对齐 | 15/15；3.3/4.2 闭环（2026-12-18 上下文/show_review_note）；90/90 全正向 |
| 45 | `2026-11-21-backend-agent-feedback-inspiration` | `frontend-inspiration-library-consumption`（archived，15/15）+ `frontend-assistant-feedback-inspiration-consumption`（收窄，0/9） | 已对齐（灵感库）/ 部分 blocked（协作/审查反馈） | 灵感库 REST 已消费并归档（mock 68/68、真实后端 72/72，2026-12-26）；协作/审查反馈 blocked 于 D-037 默认开关（§2.1、§1.1） |
| 46 | `2026-11-21-backend-tool-marketplace` | `frontend-assistant-tool-registry-consumption` | 已对齐 | 同上（marketplace my_rating/mine/handler_code 上下文已复测，2026-12-18） |
| 47 | `2026-11-22-backend-asset-generation-optimization` | `frontend-asset-generation-optimization-consumption`（archived） | 已对齐 | asset_optimization 52/52 |
| 48 | `2026-11-22-backend-cost-optimization` | `frontend-cost-optimization-consumption`（archived） | 已对齐 | cost_optimization 36/36 |
| 49 | `2026-11-22-backend-trust-autonomy` | realtime-trust（trust/config/auto_applied） | 已对齐 | realtime 49/49（2026-12-18） |
| 50 | `2026-11-23-backend-novel-film-workbench` | `frontend-creative-workbench-expansion` | 未消费 | 0/26（§2.1） |
| 51 | `2026-11-24-backend-agentconfig-assistant-models-wiring` | `frontend-cost-optimization-consumption` 2.2 | 已对齐 | cost_optimization 36/36 |
| 52 | `2026-11-25-backend-assistant-compact-write-permission` | harness | 已对齐 | `compact-viewer-403` 通过；后端 3.2 记录滞后 |
| 53 | `2026-11-25-backend-billing-error-contract-alignment` | billing | 已对齐 | billing 48/48；后端 5.3 记录滞后 |
| 54 | `2026-11-25-backend-play-member-reaccept-unique` | membership | 已对齐 | membership 45/45；无前端改动 |
| 55 | `2026-11-25-backend-user-credentials-consumption-gaps` | `frontend-user-credentials-consumption` | 已对齐 | 同 38；6.3 闭环（2026-12-18）；63/63 |
| 56 | `2026-11-29-backend-assistant-change-set` | 无前端消费 | 未消费（开关默认 off） | §2.1 |
| 57 | `2026-11-29-backend-harness-event-journal` | 运行摘要 / 事件 API | 未消费（审计，非破坏） | §2.1；observability-replay 已 superseded 归档（2026-12-18） |
| 58 | `2026-11-29-backend-harness-policy-approvals` | `frontend-policy-approvals-consumption`（archived） | 已对齐 | approval 79/79 |
| 59 | `2026-11-29-backend-harness-tool-manifest` | `frontend-assistant-harness-consumption` | 部分 | 18/19；5.4 同 20 |
| 60 | `2026-12-01-creator-mvp-flow` | `frontend-creator-mvp-flow-consumption`（archived） | 已对齐 | creator_flow 51/51 |
| 61 | `2026-12-03-backend-provider-model-capability` | `frontend-provider-model-management`（archived） | 已对齐 | 27/27 + UI 5/5 + discovery 23/23；families 已消费 |
| 62 | `2026-12-03-backend-provider-model-metadata` | `frontend-provider-model-badges`（archived） | 已对齐 | discovery 23/23 |
| 63 | `2026-12-05-backend-billing-settlement-wiring` | 无前端契约变化 | 已对齐 | billing 48/48（2026-12-18 新跑） |
| 64 | `2026-12-07-backend-shortplay-agent-mvp` | D-036 方向更新 | 已清理/已同步（2026-12-18） | 见 §1、§2.1 |
| 65 | `2026-12-10-backend-harness-run-lifecycle-hardening` | 无必需前端变更 | 已对齐（可选字段未展示） | approval 79/79；§2.3 |
| 66 | `2026-12-16-backend-review-repair-agent` | 无必需前端变更 | 已对齐（severity 可选未展示） | asset_optimization 52/52；§2.3 |
| 67 | `2026-12-17-backend-reference-image-productization` | 无前端管理界面 | 已对齐（可选未展示） | provider / asset smoke 通过；§2.3 |
| 68 | `2026-12-18-backend-bgm-library-authorization` | `frontend-asset-library-bgm-license-consumption` + followup（archived） | 已对齐 | bgm_library 34/34 |
| 69 | `2026-12-18-backend-protocol-probe-url-normalization` | 协议探测 URL 归一 + Gemini 目录 null 兼容 | 已对齐（无必需前端变更） | 前端「测试连接」经 `build_adapter`/`join_api_url` 自动获得 URL 归一修复；独立 protocol probe 端点/UI 尚未消费（第二阶段） |
| 70 | `2026-12-18-backend-frontend-alignment-gaps` | 排队历史过滤 / 工具注册表序列化上下文 / 导入 owner 成员 / 服务费事件生产消费 | 已对齐 | realtime 49/49、tool_registry 90/90、workbench 37/37、credentials 63/63（2026-12-19 最终复跑）；前端对应 3 change 于 2026-12-19 归档（`--skip-specs`） |
| 71 | `2026-12-19-backend-minimal-assistant-harness` | D-037 最小默认工具面（23/24）、`tools._tool_enabled` 单点、最小提示词、REST 门控（review/feedback/proposal tree/compare/select 关闭 404）、核心接线、冻结清单 | 已对齐（无必需前端变更） | 默认工具面变化无前端契约破坏，已消费 REST 契约不变；协作反馈/审查反馈/多方案/故事资产工具被默认开关关闭 → 对应前端 change blocked（§1.1）；无专门 suite |
| 72 | `2026-11-11-agent-maturity-upgrade` | D-037 关闭剩余 56 项后归档（umbrella） | 已同步（无前端变更） | 前端 p1-p2 / harness 注记已同步（2026-12-18）；无新增前端面 |
| 73 | `2026-12-23-backend-code-style-baseline` | ruff 显式配置 + format 基线 + 门禁格式棘轮 | 无前端面 | 无前端契约变化 |
| 74 | `2026-12-23-backend-harness-stop-loss-wiring` | 审阅止损现场化 + 指标字段 + watchdog 补口 + 月度复盘到期 | 无前端面 | 不改产品运行时/API；无前端变化 |
| 75 | `2026-12-24-backend-remote-middleware-config` | PostgreSQL/Redis/MinIO 适配、docker compose、S3 下载；`GET /api/assets/{id}/download/` S3 受控 URL 推导 / 410 说明 | 已对齐（无必需前端变更） | 前端下载既有流程兼容（410 `remote_no_object` 已消费）；无必需前端变更 |
| 76 | `2026-12-25-backend-acceptance-evidence-gate` | 后端 quality_gate 增 ACCEPT/EVID 检查（proposal `## Acceptance`、tasks 验证证据）、D-043 | 无前端面 | `skip_specs: true`；不改产品运行时/API，无前端变化 |

## 5. 验证覆盖缺口（不是已知契约漂移）

- **无专门真实后端 suite 的前端模块**：字幕（subtitles）、发布记录（publications）、分发渠道（distribution-channels）、成片输出（outputs / derivatives）等早期模块不在真实后端 smoke 套件内；前端有实现但只能记为“存量覆盖缺口”。
- **`envelope_smoke` / `gen_params_backend_smoke` 已纳入 runner（2026-12-25）**：`scripts/smoke_backend_runner.mjs` 的 `SUITES` 21 → 23 项（`args` 第三参新增 seeder 打印的 `<NAME>_SEED {json}` 原文）；`smoke_error_envelope.py` 补 owner `PlayMember` 行（成员体系后必需），`gen_params_backend_smoke.mjs` 同步当前创作页（内联参数条 + 项目设置折叠）。2026-12-25 单独复跑 `envelope_smoke` 9/9、`gen_params_backend_smoke` 12/12（合并 `PASS 2/2`，日志 `test-results/archive-audit-backend-registered.log`）。
- **全量运行口径**：最新一次完整 `npm run smoke:backend` 为 2026-12-25/26 的 **23 套件全量运行**（日志 `test-results/retro-smoke-backend-all.log`，gitignored）：首跑 22/23 通过，唯一失败 `approval_backend_smoke` 是 D-037 后 seeder 未显式开启 `ENABLE_MEMORY_SYSTEM`（见 `frontend-acceptance-guardrails`），修 seeder 后该套件单独复跑 **79/79 通过**（`test-results/retro-approval-backend-rerun.log`），即 23 个套件均有通过记录（此前 20/20 全量记录仍为 2026-12-19）；2026-12-25 新增 `ia_shell_backend_smoke` 30/30、`envelope_smoke` 9/9、`gen_params_backend_smoke` 12/12 均已登记 runner 并单独复跑通过；2026-12-26 新增 `inspiration_backend_smoke`（`SUITES` 24 项）单独复跑 **72/72 passed**（`test-results/inspiration-backend-smoke.log`），24 套件全量尚未重跑。
- `contract:check` 仅静态核对 7 个模型（Play / Asset / LibraryAsset / TaskRecord / CreationModel / AIProvider / AssistantMessage），不替代真实后端 smoke；2026-12-19 为 7/7 PASS，2026-12-26 复跑 **7/7 PASS**。

## 6. 后端仍 active（未归档，不参与 76 项统计）

| 后端 active change | 前端关联 |
|---|---|
| `2026-11-27-backend-phone-sms-auth` | `frontend-phone-sms-auth` 5/6；1.6 待后端真实短信接口 |
| `2026-11-28-backend-play-editing-ux` | 前端设置抽屉已按约定对接，字段未支持时降级 |
| `2026-12-05-backend-creator-mvp-p1` | creator-mvp-p1 backlog（参考图/BGM 已另立并归档；多集向导后置） |
| `2026-12-25-backend-retry-failed-recovery-guard` | 2026-12-25 前端会话写入的交接 change（仅规划文档，待后端会话实施）；对应 `frontend-local-workbench-consumption` 6.3（§2.2、§3#5） |
| `2026-12-25-backend-script-merge-conflict-details` | 2026-12-25 前端会话写入的交接 change（仅规划文档，待后端会话实施）；对应 `frontend-assistant-learning-evaluation-consumption` 5.4（§2.2、§3#6） |

> `2026-11-11-agent-maturity-upgrade` 已归档为 #72（D-037 关闭剩余 56 项后归档）；`2026-12-18-backend-protocol-probe-url-normalization` 于 2026-12-18 归档为 #69（spec 更新，commit `4d02826`）；`2026-12-18-backend-frontend-alignment-gaps` 于 2026-12-19 归档为 #70；`2026-12-19-backend-minimal-assistant-harness` 等 5 项 12-19 后归档见 #71–#75。

## 7. 建议的对齐顺序（D-036 + D-037 下，待确认）

1. **保留并对齐**：核心管线、静态分镜质量、素材库/BGM、审批、计费、凭证、供应商模型管理；
2. **~~先清过时规划~~（2026-12-18 已完成）**：`frontend-canvas-runtime-consumption`、`frontend-observability-replay-consumption` 标 superseded 并归档（`--skip-specs`）；p1-p2 / harness 过时预算注记已修正；IA phase2/3 引用已同步；
3. **~~后端闭环 4 个阻塞缺口~~（2026-12-18 修复，2026-12-19 归档）**：后端 `2026-12-18-backend-frontend-alignment-gaps` 修复 4 项（§3#1–4），前端收口 realtime-trust 3.4、tool-registry 3.3/4.2、local-workbench 4.3b、user-credentials 6.3；
4. **~~灵感库 REST~~（2026-12-26 已消费并归档）**：`frontend-inspiration-library-consumption`（15/15；mock 68/68、真实后端 72/72）；
5. **等后端交接 change 实施后收口**：local-workbench 6.3（`retry_failed` 已恢复原任务守卫，§3#5，交接 `2026-12-25-backend-retry-failed-recovery-guard`）；learning 5.4（merge 409 冲突明细，§3#6，交接 `2026-12-25-backend-script-merge-conflict-details`）；
6. **D-037 重新裁决后再评估**：协作轮反馈/审查反馈与趋势（`frontend-assistant-feedback-inspiration-consumption` 0/9，blocked 于 `ENABLE_MULTI_AGENT` / `ENABLE_AGENT_REVIEW`）、多 Agent / 多方案对比（`ENABLE_MULTI_PROPOSAL`）、故事资产工具/小说工作台（`ENABLE_STORY_ASSET_TOOLS`）、公开区、change-set UI、可选字段展示；不在 D-036/D-037 主线内的不要按旧 tasks 直接开工。
