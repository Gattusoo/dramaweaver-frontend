# 后端已归档 change ↔ 前端对齐台账（backend-frontend-alignment）

> **核实日期**：2026-12-18。后端仓库只读基线：`D:\pythonproject\ShortPlayGenerating`（`openspec/changes/archive/` 68 项、`openspec/changes/` 5 项 active、HEAD 代码、`docs/harness/decision-log.md` D-036、`2026-12-07-backend-shortplay-agent-mvp/conclusion.md`）。
> 前端基线：`openspec/changes/` 13 项 active + `openspec/changes/archive/` 30 项 + `src/` 代码（2026-12-18 清理过时规划：`frontend-canvas-runtime-consumption`、`frontend-observability-replay-consumption` 标 superseded 并归档；p1-p2 / harness 过时预算注记已修正）；最新真实后端验证：2026-12-18 `npm run smoke:backend` **20/20 通过**（7.7min，日志 `test-results/smoke-backend-full-2026-12-18.log`，gitignored）+ `npm run contract:check` **7/7 PASS**（仅静态，覆盖 7 个模型）。
> 维护规则：后端新增归档 / 前端 change 完成或归档 / D-036 后续处置变化时更新本表；本表是对齐台账，不替代各 change 的 `tasks.md` 与 `evidence.md`。

## 0. 状态与处置口径

| 标签 | 含义 |
|---|---|
| **已对齐** | 前端有对应实现，且在最新后端 HEAD 的真实后端 smoke（或明确无前端契约变化）中验证通过 |
| **部分** | 前端已基本实现，但对应 change 仍 open，存在未完成 / blocked 任务（见 §3） |
| **未消费** | 后端已归档，前端零实现、未调用端点，或后台设施的展示面缺失 |
| **过时（D-036）** | 所依赖的后端规划已被删除 / 产品方向已被 D-036 后置或砍除；前端活跃 change 需撤销或重写（2026-12-18 已清理：`frontend-canvas-runtime-consumption`、`frontend-observability-replay-consumption` 标 superseded 归档） |
| **可选字段** | 后端明确不要前端必需改动，仅新增可选展示字段尚未消费 |
| **无前端面** | 纯后端能力 / 安全修复 / 审计设施，无前端契约要求 |

**关键原则**：`已对齐` ≠ `前端 change 已归档`；`后端归档了` ≠ `前端必须实现`（D-036 已砍除或后置的能力要先裁决）。

## 1. 后端方向更新：D-036（2026-12-16）

来源：`ShortPlayGenerating/openspec/changes/archive/2026-12-07-backend-shortplay-agent-mvp/conclusion.md` 与 `docs/harness/decision-log.md` D-036。

- **方向定论**：管线为骨、对话为面；**暂缓 AI 视频生成**、静态分镜优先；multimodal 质检与参考图、BGM 为当前主线。
- **六个冻结 harness change 全部废弃并移除目录**（12-16 commit `92a5c07`，恢复点 `532f839`）：
  `2026-11-29-backend-harness-plan-ir`、`-canvas-protocol`、`-canvas-web-runtime`、`-extension-hub`、`-learning-governance`、`-observability`。
- **已实现部分处置**：creator_flow、assistant 会话/工具循环、视觉质检、事件日志/run journal、权限/凭证、协议家族、风格锚 = 必要资产；提案/审批流、成本/预算 = 待证保留；planning / 记忆 / 技能 / 多 Agent = 包袱/待证（后置）。
- **creator-mvp-p1 backlog 顺序**：参考图产品化 → BGM 授权 → 风格预设 → 分镜质量调优 → 多角色同镜参考图 → 多集向导。
- **对前端的处理（2026-12-18 已清理）**：`frontend-canvas-runtime-consumption`（依赖已删除的 canvas-protocol / canvas-web-runtime）与 `frontend-observability-replay-consumption`（依赖已删除的 harness-observability）已标 superseded 并归档（`--skip-specs`，原任务改 `[-]` 不适用）；`frontend-assistant-p1-p2-consumption` 与 `frontend-assistant-harness-consumption` 的预算注记已改为“`2026-11-15-phase2-multi-agent-budget-remediation` 已归档（15/15），D-036 后多 Agent 后置，重新裁决前不开工”。见 §2、§3。

## 2. 未对齐清单（前端未消费 / 过时 / 部分）

### 2.1 未消费：后端已归档、前端零实现或未调用

| 后端已归档 change | 后端内容 | 前端现状与证据 | 建议处置 |
|---|---|---|---|
| `2026-11-11-backend-public-api` | `/api/public/plays/`、详情、stats 已归档（16/16） | 前端公开区已下线：`src/router/index.tsx` 无 `/explore`、`/watch/:playId`；无 `src/api/public.ts`、`src/types/public.ts`；`frontend-public-landing` 归档例外只登记“恢复公开区时再验收” | 后置；恢复公开区时另立 change |
| `2026-11-14-backend-multi-agent` | 多 Agent、`AgentCommunication`、`collaborate/` 已归档（16/16） | `frontend-assistant-p1-p2-consumption` 1.1 未开始（0/3）；`useAssistantSession` 未消费 `collaboration` / `agent_communication` 事件 | 后置（D-036：多 Agent 待证/后置）；需重评是否继续 |
| `2026-11-15-phase2-multi-agent-budget-remediation` | 协作预算修复已归档（15/15） | 随上条未消费；p1-p2 / harness 5.4 注记已于 2026-12-18 修正为“已归档 + D-036 后置” | 随 multi-agent 后置 |
| `2026-11-14-backend-proposal-tree-versions` | 提案树 / 多方案 compare / select / 剧本版本分支已归档（18/18） | 剧本版本 UI 已实现（learning 17/18，真实后端 52/52）；`proposals/{id}/tree/`、`proposals/compare/`、`select/` 与同组多方案并排对比未实现（p1-p2 2.1） | 剧本版本保留；多方案对比待产品裁决 |
| `2026-11-21-backend-agent-feedback-inspiration` | 协作轮反馈、审查反馈、灵感库 REST 已归档（16/16） | `frontend-assistant-feedback-inspiration-consumption` **0/13**；`src/api` 无 `inspirations` / review feedback，无灵感库页 | 待产品裁决（D-036 管线优先下优先级低） |
| `2026-11-23-backend-novel-film-workbench` | 小说工作区 / 改编 / 排版 / 画布 / 导演台 / 六轨剪辑 API 已归档（34/34） | `frontend-creative-workbench-expansion` **0/26**；无对应页面/API；后端 `ProposalKind.STORY_ASSET` 不在前端 `ProposalKind`（`src/types/assistant.ts:142`） | 待产品裁决；D-036 后置，开前需重新澄清范围 |
| `2026-11-29-backend-assistant-change-set` | 原子变更集已归档（59/59）；端点 `/api/assistant/change-sets/`；开关 `ENABLE_CHANGE_SETS` 默认 `false`（`application/settings.py:506`） | 前端无 change-set API/UI；`ProposalStatus` 无 `ROLLED_BACK`；开关开启后子提案默认隐藏语义、回滚/反向入口都缺 | 默认关闭期间后置；若要开 `ENABLE_CHANGE_SETS` 必须先立前端消费 change |
| `2026-11-29-backend-harness-event-journal` | RunSummary / 持久事件日志 / 恢复 / 幂等已归档（54/54）；`GET /api/assistant/runs/{run_id}/`、`/events/?after_seq=`、`/stream/` | 前端只调 `/assistant/runs/{run_id}/approvals/`；未展示运行摘要或 journal 事件（原 `frontend-observability-replay-consumption` 依赖的 `backend-harness-observability` 已被 D-036 删除，`/replay` / metrics API 不存在；该前端 change 已于 2026-12-18 标 superseded 归档） | 审计设施无强制前端契约；如需展示，另立消费 `/runs/{id}` 的 change |
| `2026-12-07-backend-shortplay-agent-mvp` | D-036 结论（见 §1），归档 39/39 | 前端 D-036 已同步（2026-12-18）：`frontend-canvas-runtime-consumption`（原 0/19）、`frontend-observability-replay-consumption`（原 0/15）标 superseded 并归档（`--skip-specs`） | **已清理**；画布运行时 / 可观测性回放如需重新立项另开 change |

### 2.2 部分对齐：前端 active change 仍有未完成 / blocked 任务

| 后端已归档 change（及关联） | 前端 change | 当前进度 | 未完成 / blocked 事实（后端 HEAD 复核） |
|---|---|---|---|
| `2026-11-20-backend-realtime-events` | `frontend-assistant-realtime-trust-consumption` | 13/14 | **3.4 blocked**：`GET /assistant/sessions/{id}/` 仍返回未消费排队消息，序列化器未暴露 `queued_on`；`realtime_backend_smoke` 48/48 含 3 条 `KNOWN_GAP`。WS / 中断 / 队列 / config / trust 已通过 |
| `2026-11-20-backend-tool-registry-sandbox` + `2026-11-21-backend-tool-marketplace` | `frontend-assistant-tool-registry-consumption` | 13/15 | **3.3 评分、4.2 驳回原因**未完成；后端 list 序列化器 known gap 仍在：`mine` 恒 `false`、`my_rating` 恒 `null`、作者列表无 `review_note`（`tool_registry_backend_smoke` 90/90 含 `KNOWN_GAP`） |
| `2026-11-18-backend-local-creative-workbench` | `frontend-local-workbench-consumption` | 15/17 | **4.3b / 6.3 blocked**：`apps/creation/workspace/import_service.py:102` `_restore_play` 仍未创建 `PlayMember`；local 双进程健康 / 恢复 / 导入导出真实联调未做（workbench 36/36、shared 12/12 通过） |
| `2026-11-16-backend-user-credentials` + `2026-11-25-backend-user-credentials-consumption-gaps` | `frontend-user-credentials-consumption` | 22/23 | **6.3 blocked**：`apps/billing/services/wallet.py:274` `consume_service_fee_events()` 仍无生产调用方（`gateway.py::_emit_service_fee` 只写事件队列），服务费事件不会转 FEE 流水；其余真实后端 61/61 通过（source/剔除为函数级 `__smoke__/annotate` 钩子） |
| `2026-11-14-backend-learning` | `frontend-assistant-learning-evaluation-consumption` | 17/18 | **5.4** 剧本版本合并向导 409 冲突 resolutions UI 缺失；无冲突合并、真实后端 52/52 已通过 |
| `2026-11-11-backend-assistant-harness-resilience` + `2026-11-16-backend-assistant-harness-budget-wiring` + `2026-11-29-backend-harness-tool-manifest` | `frontend-assistant-harness-consumption` | 18/19 | **5.4** 多 Agent 协作轮次摘要未联调；根因是 p1-p2 1.1 未开始（非后端缺口），且 D-036 后多 Agent 后置 |
| `2026-11-14-backend-proposal-tree-versions`（剧本版本部分） | `frontend-assistant-learning-evaluation-consumption` | 17/18 | 见 learning 5.4；多方案对比部分见 §2.1 |

**后端归档任务中的“假缺口”（仅记录滞后，不是前端未对齐）：**

- `2026-11-25-backend-assistant-compact-write-permission` 3.2 未勾选：前端 `harness_backend_smoke` 已通过 `compact-viewer-403`（26/26）。
- `2026-11-25-backend-billing-error-contract-alignment` 5.3 未勾选：前端 `billing_backend_smoke` 48/48 已覆盖 4001/4029/202 形状。
- `2026-11-25-backend-user-credentials-consumption-gaps` 5.2 未勾选：`credentials_backend_smoke` 61/61 已通过。
- `2026-11-16-backend-play-membership` 7.4 未勾选：前端消费已在 `frontend-play-membership-consumption` 完成，`membership_backend_smoke` 45/45。

### 2.3 可选字段（后端明确不要求前端改动）

| 后端已归档 change | 新增可选内容 | 前端现状 |
|---|---|---|
| `2026-12-16-backend-review-repair-agent` | `metadata.quality.severity`、`repair_proposal_id`；复用 SHOT 提案 | `AssetQuality`（`src/types/assetOptimization.ts:79`）与 `AssetQualityPanel` 未展示 `severity`；SHOT 提案 diff/apply/redo 复用已可用 |
| `2026-12-17-backend-reference-image-productization` | `capabilities.reference_images`、资产 `metadata.reference_images` 警告 | 后端明确不做前端管理界面；前端只读 capabilities，不写该字段；警告未展示 |
| `2026-12-10-backend-harness-run-lifecycle-hardening` | 等待态 409 `run_id`/`can_resume`/`can_resume_reason`；幂等重放 `retried` | 前端只展示 `detail`/`reason`；`can_resume=false` 已有真实后端断言（approval 79/79），未展示 `can_resume_reason` |
| `2026-11-29-backend-harness-event-journal` | `GET /assistant/runs/{run_id}` 运行摘要 | 未展示（见 §2.1） |

## 3. 阻塞已实现前端的后端缺口（需后端会话处理）

> 前端仓库对后端只读；以下 4 项需在后端仓库修复，前端只登记 blocked 与验收条件。

1. **`queued_on` 历史过滤**（realtime-trust 3.4）：后端选定 `AssistantSessionViewSet.retrieve` 过滤未消费排队消息，或序列化器暴露 `queued_on` 供前端过滤；随后把 `realtime_backend_smoke` 的 3 条 `KNOWN_GAP` 改成正向断言。
2. **工具列表序列化上下文**（tool-registry 3.3/4.2）：`mine` / `my_rating` / 作者可见 `review_note` 需在 list/retrieve 序列化器中按 request context 正确输出；随后收紧 `tool_registry_backend_smoke` 的 5 条 `KNOWN_GAP`。
3. **本地导入恢复 `PlayMember`**（local-workbench 4.3b）：`_restore_play` 创建 Play 后补 owner `PlayMember`（否则导入后跳详情 404/无权限）。
4. **服务费事件落流水**（user-credentials 6.3）：把 `consume_service_fee_events()` 接到真实计费触发点，事件幂等转 FEE 流水；补后端回归后用真实调用路径（fake adapter，不触发付费）验收。

## 4. 后端归档 68 项全量索引

> 验证证据默认引用 2026-12-18 全量真实后端运行（20/20）中的对应 suite；标记“无专门 suite”的项前端页面存在但不在 20 套件内，列于 §5 覆盖缺口。

| # | 后端已归档 change | 前端对应 | 状态 | 备注 |
|---|---|---|---|---|
| 1 | `2026-10-31-backend-ai-gateway` | 供应商 / 模型 / 协议 | 已对齐 | provider_management 27/27 + UI 5/5、discovery 23/23、cost 36/36 |
| 2 | `2026-10-31-backend-auth-permissions` | 登录 / 权限 / 成员 | 已对齐 | membership 45/45、credentials 61/61 |
| 3 | `2026-10-31-backend-data-model` | 核心数据模型 | 已对齐 | creator_flow 51/51、workbench 36/36 |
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
| 38 | `2026-11-16-backend-user-credentials` | `frontend-user-credentials-consumption` | 部分 | 22/23；6.3 blocked（§2.2）；61/61 |
| 39 | `2026-11-18-backend-local-creative-workbench` | `frontend-local-workbench-consumption` | 部分 | 15/17；4.3b/6.3 blocked（§2.2）；36/36 + shared 12/12 |
| 40 | `2026-11-20-backend-billing-wiring` | 计费派发闸 | 已对齐 | billing 48/48 |
| 41 | `2026-11-20-backend-layered-memory` | 无前端面 | 已对齐（无消费项） | 纯后端上下文能力 |
| 42 | `2026-11-20-backend-pipeline-awareness` | 无前端面 | 已对齐（无消费项） | 纯 agent 工具能力 |
| 43 | `2026-11-20-backend-realtime-events` | `frontend-assistant-realtime-trust-consumption` | 部分 | 13/14；3.4 queued_on blocked（§2.2）；48/48 含 KNOWN_GAP |
| 44 | `2026-11-20-backend-tool-registry-sandbox` | `frontend-assistant-tool-registry-consumption` | 部分 | 13/15；3.3/4.2 blocked（§2.2）；90/90 含 KNOWN_GAP |
| 45 | `2026-11-21-backend-agent-feedback-inspiration` | `frontend-assistant-feedback-inspiration-consumption` | 未消费 | 0/13（§2.1） |
| 46 | `2026-11-21-backend-tool-marketplace` | `frontend-assistant-tool-registry-consumption` | 部分 | 同上（marketplace my_rating/mine KNOWN_GAP） |
| 47 | `2026-11-22-backend-asset-generation-optimization` | `frontend-asset-generation-optimization-consumption`（archived） | 已对齐 | asset_optimization 52/52 |
| 48 | `2026-11-22-backend-cost-optimization` | `frontend-cost-optimization-consumption`（archived） | 已对齐 | cost_optimization 36/36 |
| 49 | `2026-11-22-backend-trust-autonomy` | realtime-trust（trust/config/auto_applied） | 已对齐（除 3.4 队列缺口） | realtime 48/48 |
| 50 | `2026-11-23-backend-novel-film-workbench` | `frontend-creative-workbench-expansion` | 未消费 | 0/26（§2.1） |
| 51 | `2026-11-24-backend-agentconfig-assistant-models-wiring` | `frontend-cost-optimization-consumption` 2.2 | 已对齐 | cost_optimization 36/36 |
| 52 | `2026-11-25-backend-assistant-compact-write-permission` | harness | 已对齐 | `compact-viewer-403` 通过；后端 3.2 记录滞后 |
| 53 | `2026-11-25-backend-billing-error-contract-alignment` | billing | 已对齐 | billing 48/48；后端 5.3 记录滞后 |
| 54 | `2026-11-25-backend-play-member-reaccept-unique` | membership | 已对齐 | membership 45/45；无前端改动 |
| 55 | `2026-11-25-backend-user-credentials-consumption-gaps` | `frontend-user-credentials-consumption` | 部分 | 6.3 blocked（同 38）；61/61 |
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

## 5. 验证覆盖缺口（不是已知契约漂移）

- **无专门真实后端 suite 的前端模块**：字幕（subtitles）、发布记录（publications）、分发渠道（distribution-channels）、成片输出（outputs / derivatives）等早期模块不在 20 个真实后端 smoke 套件内；前端有实现但只能记为“存量覆盖缺口”。
- **`gen_params_backend_smoke.mjs` 未纳入 runner**：`tests/smoke_gen_params.py` + `tests/gen_params_backend_smoke.mjs` 存在，但 `scripts/smoke_backend_runner.mjs` 的 `SUITES` 未注册；2026-12-18 的 20/20 不含它，历史记录为 2026-12-04 10/10。
- `contract:check` 仅静态核对 7 个模型（Play / Asset / LibraryAsset / TaskRecord / CreationModel / AIProvider / AssistantMessage），不替代真实后端 smoke。

## 6. 后端仍 active（未归档，不参与 68 项统计）

| 后端 active change | 前端关联 |
|---|---|
| `2026-11-11-agent-maturity-upgrade` | 主升级计划（umbrella），子项多数已归档 |
| `2026-11-27-backend-phone-sms-auth` | `frontend-phone-sms-auth` 5/6；1.6 待后端真实短信接口 |
| `2026-11-28-backend-play-editing-ux` | 前端设置抽屉已按约定对接，字段未支持时降级 |
| `2026-12-05-backend-creator-mvp-p1` | creator-mvp-p1 backlog（参考图/BGM 已另立并归档；多集向导后置） |
| `2026-12-18-backend-protocol-probe-url-normalization` | 新增 `probes[].base_url`；文档写明前端展示“按需另立 change” |

## 7. 建议的 D-036 对齐顺序（待确认）

1. **保留并对齐**：核心管线、静态分镜质量、素材库/BGM、审批、计费、凭证、供应商模型管理、learning 尾部 5.4；
2. **~~先清过时规划~~（2026-12-18 已完成）**：`frontend-canvas-runtime-consumption`、`frontend-observability-replay-consumption` 标 superseded 并归档（`--skip-specs`）；p1-p2 / harness 过时预算注记已修正；IA phase2/3 引用已同步；
3. **后端闭环 4 个阻塞缺口**（§3），再收口 realtime-trust 3.4、tool-registry 3.3/4.2、local-workbench 4.3b/6.3、user-credentials 6.3；
4. **重新裁决后置项**：公开区、多 Agent / 多方案对比、灵感库反馈、小说工作台、change-set UI、可选字段展示；不在 D-036 主线内的不要按旧 tasks 直接开工。
