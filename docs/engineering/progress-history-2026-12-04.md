# 前端 OpenSpec 进度历史（截至 2026-12-04）

> 历史存档：这是 2026-12-04 的人工进度全文，仅用于追溯，不要当作当前状态。
> 当前状态运行 `npm run status`；当前快照见 `openspec/PROGRESS.md`。本文件不是 capability spec，也不参与 `openspec validate`。

## 0. 总览

| 指标 | 数值 |
| --- | --- |
| 主 specs（capability） | **20** |
| 主 spec 中的 requirement | **57** |
| 已归档变更 | **13**（未完成任务 2：public-landing；人工快照） |
| 待办变更 | **24**（tasks 251/404，open 153，真实联调未完成 18；`npm run status` 2026-12-04 快照，精确数字以脚本为准）。其中 complete 未归档 4：assistant-entry-consolidation、backend-error-localization、creator-mvp-flow-consumption、studio-home-card-redesign |
| `openspec validate --all` | **通过 / 0 failed**（2026-12-04，20 specs + 24 changes；仅既有 WARNING） |
| 11-24 起消费 change | 7 项中 **5 项完成 mock 消费**：learning-evaluation 16/18、asset-optimization 14/15、local-workbench 15/16、tool-registry 14/15、realtime-trust 13/14；待开工 feedback-inspiration 0/13、cost-optimization 0/10；另 `frontend-creative-workbench-expansion` 0/26、`frontend-policy-approvals-consumption` 0/17、`frontend-canvas-runtime-consumption` 0/19、`frontend-observability-replay-consumption` 0/15 |
| 后端对账 | **2026-12-03 重扫**：后端 11-29 harness 四项中 3 项已完成待前端消费（policy-approvals 已有前端 change 0/17；assistant-change-set 与 event-journal 无前端落点；tool-manifest 为内部契约）。`compact` 写权限后端已实现（`views.py:494` 有 `can_write_play`），harness 5.1 可复测。详见 §2.19 |
| 后端已完成待前端消费 | billing / membership / credentials 已完成主体（frontend 侧分别已归档 22/22、22/22、22/23）；learning-evaluation、asset-optimization、local-workbench、tool-registry、realtime-trust 已完成 mock 消费（余真实联调）；仍 0 实施：feedback-inspiration、cost-optimization、workbench-expansion、policy-approvals、p1-p2；**无前端落点：assistant-change-set、event-journal 运行摘要** |

20 个 capability：agent-config、api-client、app-infrastructure、asset-components、asset-voice-mgmt、auth-integration、cost-dashboard、**creation-params**、episode-editor、generation-console、play-management、**play-assistant**、provider-dashboard、**provider-model-discovery**、public-gallery、public-landing、publication-dashboard、review-redo、tree-timeline、ui-primitives。

## 1. 归档记录

### 1.1 此前归档

| 变更 | 归档目录 |
| --- | --- |
| frontend-public-landing | `changes/archive/2026-11-01-frontend-public-landing` |

### 1.2 第一轮批量归档（5 个，按依赖顺序）

先归档 `frontend-agent-console` 以生成 `frontend/agent-config` 主 spec，否则后续 delta 无处合并。

| 变更 | 归档目录 |
| --- | --- |
| frontend-foundation | `changes/archive/2026-11-14-frontend-foundation` |
| frontend-common-components | `changes/archive/2026-11-14-frontend-common-components` |
| frontend-admin-panel | `changes/archive/2026-11-14-frontend-admin-panel` |
| frontend-agent-console | `changes/archive/2026-11-14-frontend-agent-console` |
| frontend-data-dashboard | `changes/archive/2026-11-14-frontend-data-dashboard` |

结果：主 specs 从 3 个 capability 增至 17 个。

### 1.3 第二轮归档（4 个，本轮）

| 变更 | 归档目录 | 合并结果 |
| --- | --- | --- |
| frontend-error-envelope-consumption | `2026-11-14-frontend-error-envelope-consumption` | 见 §2.1 |
| frontend-play-gen-params | `2026-11-14-frontend-play-gen-params` | 新建 `frontend/creation-params`，+3 requirements |
| frontend-provider-model-discovery | `2026-11-14-frontend-provider-model-discovery` | 新建 `frontend/provider-model-discovery`，+3 requirements |
| frontend-correctness-fixes | `2026-11-14-frontend-correctness-fixes` | `api-client` / `generation-console` / `review-redo` 各 ~1 modified（+0 / ~3 / -0） |

结果：主 specs 从 17 增至 **19**（新增 `creation-params`、`provider-model-discovery`）。

### 1.4 第三轮归档（1 个，2026-11-25）

| 变更 | 归档目录 | 合并结果 |
| --- | --- | --- |
| frontend-play-assistant | `2026-11-25-frontend-play-assistant` | 新建 `frontend/play-assistant`，+3 requirements；`agent-config` 的「AgentConfig 编辑器」~1 modified、+1 added（助手模型与预算） |

结果：主 specs 从 19 增至 **20**，requirements 从 53 增至 **57**（归档合并 +4）。

### 1.5 第四轮归档（2 个，2026-12-01）

| 变更 | 归档目录 | 合并结果 |
| --- | --- | --- |
| frontend-billing-wallet-consumption | `2026-12-01-frontend-billing-wallet-consumption` | `skip-specs`，不改主 spec；mock 31/31、真实后端 48/48 |
| frontend-play-membership-consumption | `2026-12-01-frontend-play-membership-consumption` | `skip-specs`，不改主 spec；mock 19/19 + 45/45、真实后端 45/45 |

结果：已归档 **13**，待办 **12**；主 specs 仍 **20**。

## 2. 已完成的变更明细

### 2.1 frontend-error-envelope-consumption（7/7，已归档）

后端错误体开始携带信封顶层附加字段 `status` / `reason` / `content` / `revision`，前端从「读 data 字段」改为「响应体优先、回查兜底」。

- 1.1 `src/api/client.ts` 新增 `normalizeEnvelopeError`：`{code,msg,data,...extras}` → `{...data, ...extras, detail: msg}`，`detail` 最后写入保证不覆盖 `msg`；`data` 为 null 时不贡献字段。
- 1.4 `src/hooks/useAssistantSession.ts` 的 409 分流：优先 `body.reason === 'budget_exceeded'`，无 `reason` 的旧后端/mock 回落 `/费用|预算/` 文案正则。
- `MemoryPanel.tsx` / `ProposalCard.tsx` 逻辑本已是「响应体优先 + 回查兜底」，只更新了过时注释。

验证：
- 真实后端 9/9（`tests/smoke_error_envelope.py` + `tests/envelope_smoke.mjs`，预置提案 STALE / 记忆 revision 冲突 / 超预算会话三处 409，断言响应体字段优先且**回查请求次数不增**）
- mock 10/10（`tests/mock_409_smoke.mjs`，专门覆盖 mock 裸 `{detail}` 与无 `reason` 的预算 409 正则兜底）

### 2.2 frontend-play-gen-params（6/6，已归档）

- 2.1 创建 payload 携带 `gen_params`；后端 `Play.gen_params` 已就绪，读回一致，不带时缺省 `{}`。
- 3.1 / 3.2 类型检查与真实后端联调通过。
- 归档新建主 spec `frontend/creation-params`：模型驱动的创作参数选择、端点不可用降级、创作参数透传（共 3 条 requirement）。

**联调中发现并修复两个被 mock 掩盖的真实缺陷：**

1. **创作端点没有 `is_active`** —— `GET /ai-models/creation/` 的 `AIModelCreationSerializer` 只返 `id/display_name/model_type/capabilities`（服务端已过滤 `is_active=True`）。前端原先用 `m.is_active && …` 判活，真实后端下列表**永远为空**。已改为 `CreationModel` 轻量类型 + 只判 `capabilities.gen_params` 非空，并让 mock 路由同步只返这 4 个字段，避免再次被 mock 掩盖。
2. **`gen_params` 被 antd 表单静默丢弃** —— `PlayFormPage` 里 `gen_params` 没有对应 `Form.Item`，`onFinish` 只回传已注册字段。已改为独立 `useState` 承接 query 参数，仅在新建时并入 payload（编辑不回写，避免覆盖）。

验证：真实后端 10/10（`tests/smoke_gen_params.py` + `tests/gen_params_backend_smoke.mjs`）、mock 7/7（`tests/gen_params_smoke.mjs`）。

### 2.3 frontend-provider-model-discovery（18/18，已归档）

供应商「获取模型」：LLM 走 live 实时拉取、非 LLM 走 static 内置清单，勾选导入、幂等跳过，表单按适配器给字段提示。
归档新建主 spec `frontend/provider-model-discovery`：拉取供应商可用模型、勾选批量导入、按适配器给字段提示（共 3 条 requirement）。

验证：13/13（`tests/smoke_provider_discovery.py` + `tests/provider_discovery_smoke.mjs`）。隔离后端额外挂 `/fake-openai/v1/models` 假 OpenAI 端点验证 live，可灵供应商验证 static。

### 2.4 全量代码审查与修复（已归档为 `2026-11-14-frontend-correctness-fixes`）

`/code-review max` 对全部 `src/**` 做只读审查（本仓库非 git，审查目标 = 全量源码），产出 5 条经验证的 findings（2 CONFIRMED / 3 PLAUSIBLE），另有约 25 条候选逐条证伪。随后按 findings 修复；其中改变 spec 级行为的三条落成 change（10/10，含 mock 模式回归冒烟与负向对照），其余为纯实现修正或所属能力尚无主 spec。

| # | 位置 | 问题 | 修复 | 入 delta |
| --- | --- | --- | --- | --- |
| 1 | `src/components/assistant/ProposalPreviewModal.tsx` | CONFIRMED：预览失败后「重试」只 `setError(undefined)`，effect 依赖 `[proposal.id]` 不重跑 → 弹窗永久停在 Skeleton | 新增 `attempt` 计数并加入 effect 依赖；`retry()` 同时清 error 与触发重请求；键盘补 Space | 否（能力归属 `assistant-p0-consumption`，无主 spec） |
| 2 | `src/pages/distribution/ChannelPage.tsx` | CONFIRMED：操作列只有「编辑」，`setRemoving` 全文件从未以对象调用 → `channelApi.remove` 与删除确认框不可达 | 操作列补「删除」按钮（danger），点击清 `actionError` 后 `setRemoving(channel)` | 否（发布渠道管理无主 spec） |
| 3 | `src/api/client.ts` | PLAUSIBLE：`envelopeFulfilled` 对 2xx 业务错误 `Promise.reject`，不会回到同一拦截器的 rejected 分支；`__businessCode` 只写不读 | 就地调用 `normalizeEnvelopeError` 写回 `response.data` 再 reject；删除 `__businessCode` | 是：`api-client` MODIFIED「响应拦截器与错误处理」 |
| 4 | `src/pages/console/generation/GenerationConsolePage.tsx` | PLAUSIBLE：`console/:playId` 不重挂载，`promptedStatus`/`reviewOpen`/`redoOpen` 跨短剧泄漏 | 拆出 `GenerationConsoleWorkspace` 并以 `key={playId}` 挂载 | 是：`generation-console` MODIFIED「任务状态轮询」 |
| 5 | `src/pages/console/generation/ReviewModal.tsx` | PLAUSIBLE：状态被外部推进后 `reviewPoint` 变空，`footer` 得到 `undefined`，antd 渲染默认「确定/取消」页脚 | 改为 `!reviewPoint ? null : (…)`；`submit` 的 `!reviewPoint` 守卫保留 | 是：`review-redo` MODIFIED「审核检查点界面」 |

顺带清理的次要项：

- 新增 `src/hooks/useLogout.ts`，`MainLayout` 与 `SettingsPage` 的重复登出实现合并（两处跳转目标/弹窗模式曾各写一份）。
- `ProviderCard` 页脚新增「删除供应商」入口并接 `modal.confirm`，启用此前从未被调用的 `aiProviderApi.remove`。
- `src/api/list.ts` 过时注释更正为「按 page 计数翻页、不依赖后端 next」。

验证：

- 静态门：`npx tsc -b --force` exit 0；`npm run lint` 0 error（保留既有 fast-refresh / exhaustive-deps / set-state-in-effect warning）；`npm run build` ✓ built。
- 运行时：新增 `tests/correctness_smoke.mjs`（mock 模式 + Playwright/Edge headless），**11/11 passed**，覆盖 finding 1/2/4/5 的交互路径（预览失败→重试、渠道删除、跨短剧切同状态、外部推进后无默认页脚）。
- 负向对照：回退 finding 1 + finding 2 的修复 → 8/10（对应两条断言 FAIL），恢复 → 11/11；finding 4/5 另行做过「回退两者 → 5/7」的对照，证明断言真能捕获回归。
- finding 3 无法用 mock 触发（mock 不产出「HTTP 2xx + code≠2000」响应），仅由类型检查与代码审查保证。

已知未修：mock `findSession` 缺 session↔play 归属校验（仅手改 URL 的演示路径可触发，改动会影响 mock 语义，故保留）。

### 2.5 2026-11-16 全量进度扫描与前后端对齐（无业务代码改动）

- **复验质量门**：build / lint / correctness_smoke / validate 全绿（数字见 §4），确认本文件记录与代码现状一致。
- **扫描结论**：前端主体功能已成型（约 25 个业务/工具路由）；默认运行为 mock 演示形态（`.env.development` `VITE_USE_MOCK=true`，内存数据库）；真实后端联调覆盖不均——已归档变更 ≠ 已上线验收，后五个基础大批量变更的任务勾选多为按现存代码回填。
- **对齐后端 harness 规划**：后端已归档 `2026-11-11-backend-assistant-harness-resilience`（trace/span、错误分类重试、参数修复、备用工具、硬终止）与 agent-maturity 的会话树/压缩/计划/评估接口，而前端 `span` / `tool_error` / `compaction` / `reflection` / `eval` 事件被忽略、相关端点零封装 → 新立 `frontend-assistant-harness-consumption`（0/19，见 §3.4）。
- **后端立项（只写文档，不动 .py）**：`2026-11-16-backend-assistant-harness-budget-wiring`——`AgentConfigSerializer` 白名单缺 `max_tool_attempts` / `max_total_tool_attempts` / `tool_retry_backoff_ms`（runner 已消费、API 拒写；与 phase2 发现的 `max_collab_cost` 缺口同构）。
- **P1/P2 前置修正**：多 Agent 协作 API 与提案树/对比/选择后端已交付（11-14 归档），前端可开工；实时协作仍占位（见 §3.3）。
- **登记联调前置**：后端 phase1（19 项）/ phase2（协作预算）两个**待实施**审查修复变更列为新变更 5.x 联调前置（见 §3.6）——后端 Phase 2 勾选不等于能力已验证生效。

### 2.6 2026-11-15 全量代码清理（2026-11-17 补记）

会话 `3fd6540d` 对 `src/**` 做了一轮复用 / 简化 / 效率清理，改动约 40 个文件。**该会话未写 openspec，本轮对账后补记**；清理不新增、不修改 capability requirement，故不新立 change。

- 复用：`assistant/gate.ts` 改为调用 `permissions.canWritePlay`；`assistant/labels.ts` 直引 `utils/labels`；新增 `utils/assets.ts`（`latestAsset` / `latestReadyAsset`）替换三处「取最新版本」；`formatDuration` / `formatTarget` 收编；`statusMap` 统一发布 / 转码 / 同步状态表；`PlayFormPage` 与 `CreateHomePage` 共用 `PLAY_DEFAULTS`。
- 简化：删除无引用的 `NavTile` / `SelectCard` 及约 259 行 CSS；删除死代码（`publicTheme.formatHours/formatCount`、`IDEA_PREVIEW_LEN`、notification 通道、`ChannelPayload` 再导出、`analyticsApi.playCost` / `PlayCostBreakdown`、`authApi.refresh/me`）；精简无人传入的 props（`StatusBadge.label`、`PromptEditor.variables`、`ModelSelector.allowNone`、`MeterBar.color/text`、`ImageViewer.width/height`）；表单组件 `id` 改由 `Form.Item` 注入。`useAssistantSession` 删除无人消费的 `loading` / `lastReflection` / `lastCompaction`，`compaction` / `reflection` 事件改为「忽略但继续消费事件流」。
- 效率：`ensureEpisodes` 改并发创建；`StudioWorkspace` / `MessageList` / `TextDiff` / `ConsoleIndexPage` / `ConsoleSections` 的派生计算加 memo；`TaskTable` 的供应商名与定位串改查表。
- 质量门（当时）：`tsc -b --force` exit 0、`npm run lint` exit 0、`npm run build` ✓。
- 对进度记录的影响：`frontend-assistant-p0-consumption` 2.1 的完成备注已按现码修正（compaction/reflection 的消费转由 `frontend-assistant-harness-consumption` 2.1 / 3.5 承接）；主 specs 未引用被删组件或接口，无新增漂移。

### 2.7 2026-11-17 会话 ↔ openspec 对账（无业务代码改动）

以 `C:\Users\11\.claude\projects\D--pythonproject-shortplayweb\*.jsonl` 的会话记录逐条核对落点：

| 日期 | 会话 | 内容 | openspec 落点 |
| --- | --- | --- | --- |
| 11-11 ~ 11-13 | `f7290a71` | 公开区下线、登录浮层、模型驱动创作参数、后端对齐 | 归档 change + §3.5 漂移清单（public/auth 主 spec 待同步） |
| 11-13 ~ 11-14 | `39bb2f4d` | openspec 梳理、前后端规划迁移、批量归档 | §1 归档记录 |
| 11-14 | `2f5cf0fa` | 进度扫描；gen_params / provider discovery | 归档 change、§2.2 / §2.3 |
| 11-14 | `fa86557e` | 全量 code-review + 修复 + 归档 | §2.4、`2026-11-14-frontend-correctness-fixes` |
| 11-15 | `3fd6540d` | 全量代码清理（约 40 文件） | **原未记录，本次补 §2.6** |
| 11-16 | `21725ab9` / `6c2144cf` | 进度扫描尝试，零编辑、无产出 | 无进度可记 |
| 11-16 | `657f9480` | 进度扫描、对齐后端 harness、新立变更 | §2.5、harness-consumption change |
| 11-17 | `6d65e229` / `832558bd` | 两条「扫进度」会话中止，零编辑 | 无进度可记 |
| 11-17 | `dc82463d` | 本次会话对账 + 后端已完成能力对照 | 本节 + §2.6 + §3.7 + 3 个消费 change |

对账结果：7 个待办 change 的任务计数与 `openspec list` 一致（17/21、10/11、0/3、0/19、0/22、0/22、0/23）；主 specs 19 个 / 53 条 requirement / 10 个归档 change；`openspec validate --all` 26 passed / 0 failed。本轮只补文档与变更规划，不改业务代码。

### 2.8 2026-11-24 后端对账 + 七项消费 change 规划（无业务代码改动）

**对账范围**：前端上次对账（11-17）后，后端新归档 13 个变更：`2026-11-18-backend-local-creative-workbench`、`2026-11-20`（billing-wiring / layered-memory / pipeline-awareness / realtime-events / tool-registry-sandbox 五个）、`2026-11-21`（agent-feedback-inspiration / tool-marketplace 两个）、`2026-11-22`（asset-generation-optimization / cost-optimization / trust-autonomy 三个）、`2026-11-23-backend-novel-film-workbench`。逐个读 proposal + 对照代码验证「实际实现」（不是只看归档状态）。

**旧前置全部解除**（已验证勾选数 + 代码）：

- phase1（35/35）/ phase2（15/15）/ budget-wiring（7/7）全归档——harness、P1 联调与 5.3 前置解除；预算白名单已含韧性三字段 + `max_collab_cost`（`serializers/agent.py:75-77`）
- §3.7-D-⑨ 预扣闸已接线：`dispatcher.py:119` 与 `assistant/views.py:513` 都调 `dispatch_gate`——**11-25 billing 真实验收修正**：402 可触发，但业务码 4001/4029 与 needed/balance 未发射（已立项 `2026-11-25-backend-billing-error-contract-alignment`）；billing 前端联调无阻塞
- novel-film-workbench 34/34 归档，`frontend-creative-workbench-expansion`（11-23 建，当前 tasks 0/26）已对齐
- p1-p2 3.1 的「后端 WebSocket 未开始」表述已过时——realtime-events 已归档，3.1 已改写并指向新 change

**后端新交付、前端已有落点**：novel 六组 API（workbench-expansion 变更，含两处漂移待修：proposal 里「助手 Drawer」表述过时已由该变更自身 design 承接；`ProposalKind` 将新增 `STORY_ASSET`，`labels.ts` 的 `PROPOSAL_KIND_LABEL`/`proposalShape` 需在实施时同步——已写进 tool-registry change 5.1 相邻条目与 workbench-expansion 任务）。

**后端新交付、前端本轮新建 7 个 change 消费**（全部 0 起步、`.openspec.yaml` skip_specs、validate 全绿）：

| 新前端 change | 消费的后端变更 | 主要页面/能力 |
| --- | --- | --- |
| `frontend-assistant-feedback-inspiration-consumption` | 11-21 agent-feedback-inspiration | 协作轮反馈表单、灵感库页、审查逐条反馈、反馈趋势 |
| `frontend-assistant-tool-registry-consumption` | 11-20 tool-registry-sandbox + 11-21 tool-marketplace | 我的工具（沙箱试运行）、市场安装/评分、审核工作台、toolLabel 补全（**14/15 已实施**，余 5.4 真联调，见 §2.17） |
| `frontend-assistant-realtime-trust-consumption` | 11-20 realtime-events + 11-22 trust-autonomy | WS 连接与降级、中断按钮、运行中指令队列、信任分级、auto_applied 角标（**13/14 已实施**，余 5.3 真联调，见 §2.18） |
| `frontend-assistant-learning-evaluation-consumption` | 11-14 learning + evaluation + script-versioning | 技能库页、A/B 实验、评估指标聚合页、剧本版本分支/对比/合并（**16/18 已实施**，余冲突路径与真联调） |
| `frontend-asset-generation-optimization-consumption` | 11-22 asset-generation-optimization + vision 质检 | 预览画面按钮、资产版本对比、批量生成三桶、metadata.quality 质检标记（**14/15 已实施**，余 6.3 真联调） |
| `frontend-local-workbench-consumption` | 11-18 local-creative-workbench | 运行健康面板、任务恢复流（取消/重派/恢复令牌）、项目导出导入、手动保存、缓存清理、成片下载（**15/16 已实施**，余 6.3 真联调） |
| `frontend-cost-optimization-consumption` | 11-22 cost-optimization | assistant_models 三档配置 UI（前置：后端新立项）、成本优化月度报告页 |

**纯后端能力（无前端消费项，不立 change）**：layered-memory（proposal 明示无前端消费）、pipeline-awareness（工具面）、billing-wiring（闸接线）、SmartCache/语义缓存（对前端透明）。

**后端立项 1 个**（按「后端改动落后端 openspec」惯例，只写文档）：`2026-11-24-backend-agentconfig-assistant-models-wiring`——`AgentConfig.assistant_models`（模型 `agent.py:34`、消费方 `select_model_for_task` 接线 runner.py:630/compaction.py:479）不在 `AgentConfigSerializer` fields，API 拒写静默丢失；与 `max_collab_cost`/韧性三字段缺口同构的第三次复发。proposal/design/tasks/spec delta 四件套齐，后端 validate 通过。

### 2.9 2026-11-25 frontend-play-membership-consumption 实施（22/22，含真实后端验收）

身份/权限兼容性破坏与成员生命周期 UI 全部落地；mock 回归与隔离 Django 真实后端验收均完成。代码改动：

- **身份与权限**：`User.is_platform_admin` 替换全局四级角色；`permissions.ts` 改为 `canViewPlay=active 成员 / canWritePlay=owner|editor / canManagePlay=owner`；管理菜单、发布渠道、发布记录、设置页、助手门控（gate.ts 委托 `canWritePlay`）全部改用新判定；`USER_ROLE_LABEL` → `MEMBER_ROLE_LABEL`。发布页残留的「管理员或制片人可发布」旧文案改为「属主（owner 成员）」，明确平台管理员不参与剧内业务权限。
- **成员与邀请**：`playsApi` 新增 members/invite/removeMembers/myInvitations/acceptInvitation/transferOwnership，删除 authorize/revoke；`PlayAccessPage` 重写为成员表 + 邀请表单 + 移除确认 + 属主转让；`MyInvitationsCard` 常驻作品列表顶部，owner 角色邀请显示「接受转让」。
- **管理员审核与冻结**：新增 `/admin/review` 工作台（显式 play id 加载 GET 审核快照，展示分集/资产/最近任务，冻结需 reason、解冻、每次打开提示写审计）；`client.ts` 403 分支识别 4003/`play_frozen` 并导出 `isFrozenError`；mock 对 start/redo/publish 统一拦截并保留冻结原因。
- **mock**：`me`/register 带 `is_platform_admin`；seed play 带 `members`；新增 members/invitations/accept/transfer/freeze/unfreeze/review 路由；`frozen_reason` 与后端一致不在 Play 回显（审核快照与 4003 错误体可见）；旧 authorize/revoke 删除。

**实施中发现并修复一个被 mock 掩盖的真实缺陷**（与 §2.2 同类）：

- 后端 `members` / `my_invitations` 动作返回 `Response({"data": [...]})`（`apps/creation/views/play.py:156,269`），外层 dvadmin 信封解包后前端仍拿到 `{data: [...]}`；`playsApi.members` / `myInvitations` 原先按数组直返——真实后端下成员页渲染崩溃（`(members ?? []).filter is not a function`，首次由 `membership_identities` 回归暴露），邀请卡片因 `length` 恒 undefined 永不显示。已在 API 层加 `unwrapDataList` 同时兼容数组与 `{data: [...]}` 两种形态。

验证：

- `tests/membership_smoke.mjs`（mock + Playwright/Edge）**19/19 passed**：成员/邀请/移除/转让/上限 429/过期 409/冻结 4003 + toast/解冻/审核快照/旧端点 404。
- `tests/membership_identities.mjs`（mock + Playwright/Edge）**45/45 passed**：owner/editor/viewer/非成员/平台管理员五身份的权限矩阵、管理菜单、审核门、成员页、发布入口、分集产出写门、作品列表。
- **真实后端**（`tests/smoke_membership.py` 隔离 Django/临时 sqlite + `tests/membership_backend_smoke.mjs`）**40/40 passed**：5.1 邀请→接受→权限矩阵、移除后提案 STALE/会话拒绝/审计；5.2 转让发起不改 owner→接受后成员行互换/from-to 审计；5.3 管理员空业务列表、审核/冻结/解冻端点与 AuditLog、4003 + 前端 toast；UI 侧成员页真实数组渲染、邀请卡片接受、审核快照、冻结 toast。
- 质量门：`npx tsc -b --force` exit 0；`npm run lint` exit 0（38 条既有 warning）；`npm run build` ✓。

**真实后端验收中发现并修复（前端 3 项 + 后端 1 项）：**

1. `members` / `my_invitations` 内层 `{data:[...]}` 未解包（§2.9 前述）——真实后端下 UI 崩溃，已由 `unwrapDataList` 修复，验收中确认页面正常渲染。
2. `AdminReviewPage` 的 `useRequest(..., { manual: true })` 在 `playId` 变化时只清数据不发请求，「加载审核快照」点击无任何网络请求。已改为 `useEffect` 按 playId 触发 + 同 ID 重复提交显式 `refresh()`。
3. 普通用户打开作品详情时 `GET /voice-profiles/`（仅平台管理员）403 触发全局「无权限执行此操作」toast（`CharacterList` 的 `.catch(() => [])` 拦不住拦截器）。`voiceProfileApi.list` 已支持 `optionalEndpoint` 并在 `CharacterList` 静默降级。
4. **后端缺陷**：被移除成员重新受邀接受时 500（`accept_invitation` 对已有 `(play,user)` 行先 update(status=removed) 再 create，违反唯一约束）。前端不能改后端代码，已按惯例在后端仓库立项 `2026-11-25-backend-play-member-reaccept-unique`（proposal/design/tasks/spec delta，`openspec validate` 通过，待后端实现）。前端 `PlayAccessPage` 重新邀请同一 user ID 即可，修复落地后无需前端改动。

测试支撑：`vite.config.ts` 的 `/api` `/media` 代理目标支持 `VITE_PROXY_TARGET`，便于指向隔离后端（默认仍为 `localhost:8000`）。

### 2.10 2026-11-25 frontend-billing-wallet-consumption 实施（22/22，含真实后端验收）

积分钱包、管理员发放、计费错误提示与降级链来源标注全部落地；mock 回归与隔离 Django 真实后端验收均完成。代码改动：

- **钱包/流水**：新增 `/wallet`（`WalletPage`）与用户菜单入口：余额卡（分→¥ + 积分口径）、只追加流水表（时间/类型/金额/余额快照/引用备注）、>20 条分页、空态/刷新；负向流水减号 + 危险色；充值占位 Alert 明确「暂未接入在线充值」，无假按钮；未登录自动开登录浮层。
- **管理员钱包**：新增 `/admin/wallets`（`AdminWalletsPage`）+ 管理员菜单项：钱包列表（用户/余额/近期流水/最近变动）、可展开完整流水；adjust 弹窗整数分可正负、0 与缺 note 前端校验、提交提示写审计；成功刷新并展示新余额；普通用户直达显示「仅平台管理员可访问」，真实 403 单独提示而非空表。
- **计费错误识别**：`client.ts` 新增 `billingErrorOf`（先判 4029/每日额度，再判 409 并发，最后 402/4001/insufficient_points，保留顶层 `needed`/`balance`）、`billingErrorMessage`、`billingFailureHint`（失败任务中文前缀）；`normalizeEnvelopeError` 保留信封 `code`（4003/未来 4001/4029 依赖）；`getErrorMessage` 字段 `data.errors` 优先于笼统 detail。
- **错误提示接线**：`BillingErrorContent`（message 容器在 RouterProvider 外，用原生 `<a href="/wallet">`）+ `BillingFailureTag`；接入 PlayDetail start/publish、生成控制台 start + FAILED 任务横幅、任务表错误列、重做、分集产出/发布、助手发送（billing notice 优先于 409，无 typing/无重试、含钱包入口）。启动成功 toast 改为「已提交启动，请在生成控制台查看任务状态」，避免把已拒绝的派发说成成功。
- **降级链来源**：`FailoverSourceTag` 由 AIProvider `visibility` 推导「平台按量计价 / 我的渠道」，`price_points` 缺失显示「服务费率未提供」，不猜 0；接入 `FailoverChain` 与 `ProviderCard`。
- **mock**：新增 `src/mock/billing.ts`（两钱包 + 流水、`billingMock.setUser/setBalance/setDailyExhausted`、`billingReject` 注入 402/4001、402/4029、409）；路由覆盖 `/wallet/`、`/admin/wallets/`、`adjust/`（403/404/400 + `data.errors`）；登录/注册同步 mock 当前用户；seed 一个 custom 供应商演示「我的渠道」。

**真实后端验收发现并反馈的契约偏差（后端未改，已立项）：**

1. 402 未发业务码 4001 且无 `needed`/`balance`：信封为 `{code:4000,…,reason:"insufficient_points"}`（渲染器 `HTTP_TO_CODE` 无 402 映射）；前端按 `reason` 识别并展示 detail。
2. 每日额度无 4029 同步发射：只发生 pipeline 异步派发（202 + FAILED TaskRecord）；前端按 FAILED 任务前缀提示。
3. 余额不足的生成任务返回 202 + FAILED TaskRecord，且 Play 仍被置 OUTLINING（start 先迁移后派发）；启动响应无法承载 402。
4. `source`/`price_points` 未接消费端点（`annotate_chain_with_source` 仅测试调用），`price_points` 标未验证。
5. adjust 缺 note 的 DRF 文案为英文（`LANGUAGE_CODE=en-us`）。
6. AI 槽位满当前为 FAILED 而非 spec 的「排队」（已登记为非本次范围）。

**2026-11-25 后端修复后复测（§2.14）**：`2026-11-25-backend-billing-error-contract-alignment` 已实现，上述 1–5 全部关闭——start 预检 402/4001（needed/balance）、每日额度 402/4029、Play 保持 DRAFT 且不建 TaskRecord、adjust 中文文案、AIProvider `service_fee_per_call`；异步渲染仍按设计 202 + FAILED 前缀。`tests/billing_backend_smoke.mjs` 更新为 48/48。

已按惯例在后端仓库立项 `2026-11-25-backend-billing-error-contract-alignment`（proposal/design/tasks + 5 个 capability delta，`openspec validate --strict` 通过，待后端实现）：402 默认 4001 + needed/balance、4029 同步发射、start 预检不迁移、AIProvider 暴露 `service_fee_per_call`、adjust 中文校验。

验证：

- `tests/billing_smoke.mjs`（mock + Playwright/Edge）**31/31 passed**：钱包余额/流水/空态/充值占位/负向金额、用户菜单、管理员列表/adjust/校验/403、生成 402/4029 分流、助手 402 无运行态、来源标签、普通用户门禁。
- **真实后端**（`tests/smoke_billing.py` 隔离 Django：临时 sqlite、memory store、stub Celery、共享模式、hold 开启、注册赠金 1000、每日时长覆盖 1s + `tests/billing_backend_smoke.mjs`）**43/43 passed**：赠金、hold→settle/refund、余额不足无 hold、每日额度 FAILED、助手 402 形状、管理员列表/403/404/400/adjust/审计、UI 钱包/控制台横幅/助手 402/管理员 adjust/菜单可见性。
- 回归：`tests/membership_smoke.mjs` 19/19、`tests/membership_identities.mjs` 45/45（均 mock）。
- 质量门：`npx tsc -b --force` exit 0；`npm run lint` exit 0（含 `FailoverSourceTag` 新增 warning，属既有 fast-refresh 类别）；`npm run build` ✓；`openspec validate --all` 34 passed / 0 failed。

### 2.11 2026-11-25 frontend-user-credentials-consumption 实施（22/23，6.3 source/price_points 待后端）

“我的凭证”、自定义供应商接入、平台/自定义分流、来源标注与配方模型选择落地。代码改动：

- **凭证 API/类型**：`UserProviderCredential` / `CredentialPayload` / `CredentialVerifyResult`；新增 `src/api/credentials.ts`（list/create/update/remove/verify，`fetchAll` 分页，沿用统一信封）；`AIProvider` 补 `visibility`/`created_by`/`has_key`，`api_key_encrypted` 改仅写。
- **我的凭证页**：`/settings/credentials`（设置页入口 + 导航）；列表展示供应商/label/`****last4`/启停/上次校验；新增/编辑（供应商锁定、Key 只写、留空不改）；verify 成功/失败分类文案；删除确认、停用前确认（提示引用模型将不可用）；关闭/保存清空表单，不在 DOM 留明文；空态引导先接入 custom 供应商。
- **自定义供应商**：供应商页按角色分流——管理员可建 platform/custom，普通用户只能建/管自己的 custom；platform 行普通用户只读且不请求 `/ai-gateway/status/`（mock/真实后端均验证 0 次）；custom 表单仅公网 HTTPS、无 Key 字段；后端 400 字段错误原样展示。
- **来源标注与无凭证禁用**：`FailoverSourceTag` 共用 billing 映射；新增 `useCredentialedProviderIds`（只认 `is_active` 凭证），custom 无启用凭证时供应商卡/配方降级链显示「未配置凭证 · 不可用」，模型下拉禁选；有凭证显示「我的渠道」。
- **配方模型来源修复**：`AgentConfigEditor` 不再请求管理员专属 `/ai-models/`（普通用户 403 → 空列表，配方无法选模型），改为从 `/ai-providers/` 嵌套 `models` 派生（platform + 自己的 custom），普通用户可完成配方选择并保存。
- **mock**：`src/mock/credentials.ts` CRUD+verify（只存 last4、bad0→鉴权失败、重复 400 文案）；provider 列表按 visibility+created_by 过滤；platform 写权限/HTTPS 校验/他人行 403/404 与真实后端同构。

**真实后端验收发现并反馈的缺口（后端未改，已立项）：**

1. **配方可引用他人私有 custom 模型**：`is_model_usable_for_user` 已实现但未接入 `AgentConfigSerializer`，实测创建返回 201。前端已从可见供应商派生模型，UI 不可选他人模型，但 API 可绕过。
2. **凭证可绑定他人 custom 供应商**：serializer 只校验 `visibility=custom`，实测 201；随后 `annotate_chain_with_source` 把他人私有节点对属主标为 `credential`（属主隔离被绕过）。
3. **重复凭证 500**：`UNIQUE(user, provider)` 无预校验/捕获，实测 `IntegrityError` → HTTP 500，期望 400 字段级「已存在」。
4. **platform 行普通用户 PATCH 返回 400 而非 403**：serializer 的 platform 校验先于 `_check_row_permission`；拒绝语义正确，但状态码与对象权限约定不符。
5. **消费端点仍无 `source`/`price_points`**：与 billing §2.10 第 4 条同源；前端按 visibility 推导来源，价格显示「服务费率未提供」。
6. 小问题：凭证 queryset 无排序，分页出现 `UnorderedObjectListWarning`。

已按惯例在后端仓库立项 `2026-11-25-backend-user-credentials-consumption-gaps`（proposal/design/tasks + 3 个 capability delta：credentials/provider-management/data-model ai-config，`openspec validate --strict` 通过，待后端实现）。修复后现有前端无需改动。

**2026-11-25 后端修复后复测（§2.14）**：缺口 1–4、6 已关闭（配方引用他人模型 400、越权凭证 400、重复凭证 400、platform PATCH 403、列表稳定排序）；缺口 5 部分关闭（`service_fee_per_call` 已读回，`source`/`price_points` 仍未暴露）。6.2 已勾选，6.3 保留未勾选；`tests/credentials_backend_smoke.mjs` 更新为 57/57（含 assistant_models 三档接线验收）。

验证：

- `tests/credentials_smoke.mjs`（mock + Playwright/Edge）**34/34 passed**：管理员凭证 CRUD/末 4 位/明文不外泄/verify 成败/停用确认；普通用户只见自己的凭证、平台只读不请求状态端点、custom HTTPS、来源标签与无凭证禁用、配方降级链「我的渠道」；API 过滤/403/400/重复。
- **真实后端**（`tests/smoke_credentials.py` 隔离 Django：临时 sqlite、memory store、`SAFE_FETCH_ALLOWED_HOSTS=127.0.0.1` + 本机 fake 200/401 端点 + `tests/credentials_backend_smoke.mjs`）**51/51 passed**：凭证 CRUD/他人 404/管理员不可见/verify 真实探测；custom 权限与可见性；annotate 来源/无凭证剔除；3 项缺口复现；UI 普通用户+管理员全流程与配方保存。
- 回归：`tests/billing_smoke.mjs` 31/31（mock）。
- 质量门：`npx tsc -b --force` exit 0；`npm run lint` exit 0（42 warning，均为既有类别）；`npm run build` ✓。
- 验收后端 8013 与非 mock Vite 5187 在验收后停止；未触碰用户 8000/5199。

### 2.12 2026-11-25 frontend-play-assistant 实施与归档（21/21）

创作助手工作台（`/studio/:playId` 三栏）、事件订阅与续接、提案审阅与应用全部完成，spec delta 归档阻塞一并修复，变更已归档为 `2026-11-25-frontend-play-assistant`。

- **spec delta 修复**：`agent-config` delta 的 `Prompt 模板编辑` 头（主 spec 中从未独立存在）改为对「AgentConfig 编辑器」的 MODIFIED 并带完整原文；`play-assistant` delta 按现行三栏 Studio 工作台重写（原描述仍是旧 Drawer）。`openspec validate --strict` 与 `openspec archive` 均通过。
- **归档合并**：新建 `frontend/play-assistant` 主 spec（创作助手工作台 / 事件订阅与续接 / 提案审阅与应用，+3 requirements）；`agent-config` 更新「AgentConfig 编辑器」（~1 modified）+「助手模型与预算」（+1 ADDED）。归档后手工消除主 spec 自相矛盾（首句仍写 `GET /api/ai-models/` → 改为「数据来源见下」），并为 play-assistant Purpose 补足长度以消除 strict warning。
- **任务闭合**：1.3 mock 浏览器走查通过；2.2 以 SPA 离站/回站复验续接（mock 硬刷新会重置内存态，属 mock 固有限制，已记入 tasks.md）；6.2 真实后端全链路通过；6.3 纯键盘完成打开/发送/应用/关闭。

验证：

- `tests/assistant_smoke.mjs`（mock + Playwright/Edge）**13/13 passed**（两次复跑）：studio 加载、发送/运行态、脚本化提案、diff、应用 toast/提示/已应用、v2 内容、SPA 续接、键盘路径、无页面错误。
- **真实后端**（`tests/smoke_assistant.py` 隔离 Django：临时 sqlite、memory store、脚本化 `AIGateway.chat`（第 1 次发 `propose_episode_script_edit`，第 2 次 end_turn）、仅就地执行助手轮次与 `generate_storyboard`、跳过付费媒体 + `tests/assistant_backend_smoke.mjs`）**12/12 passed**：PAUSED_AT_SCRIPT 对话 → 提案 → 应用（后端资产 v2 + 场景更新）→ 审核面板显示 v2 → 点通过 → STORYBOARD SUCCESS 落 2 镜头 → EpisodeEditor 显示新场景与新对白。
- 质量门：`npx tsc -b --force` exit 0；`npm run lint` exit 0（仅既有类别 warning）；`npm run build` ✓（589ms）；`openspec validate --all` 34 passed / 0 failed。
- 验收后端 8014、mock Vite 5188 与非 mock Vite 5189 在验收后停止；未触碰用户 8000/5199。

### 2.13 2026-11-25 frontend-assistant-harness-consumption 实施（17/19，含真实后端验收）

工作台消费 harness 事件与接口：执行摘要、轮次 trace、会话树/fork/navigate、手动压缩、计划恢复/取消、AgentConfig 韧性预算。代码改动：

- **类型/API**：`span` / `tool_error` / `compaction` / `reflection` / `eval` 由占位类型改为显式契约；新增 `TurnTrace` / `SessionTree` / `PlanSnapshot` 等类型与 `getTurnTrace` / `getSessionTree` / `navigateTree` / `forkTree` / `compactSession` / `getPlan` / `cancelPlan` 封装，路径与后端 `assistant/views.py` 一致。
- **事件与摘要**：`useAssistantSession` 按 `trace_id` / `span_id` 归并 span（重复 span 幂等），记录终止型 `tool_error`、压缩、反思与 eval；切换会话/新会话清空；`task_record_id` 跟随用户消息（历史 `task_record` 优先、发送响应兜底）。`HarnessSummary` 只展示已完成的重试/修复/降级/终止，明确「整轮仍可能按降级结果完成」，eval 标注为诊断而非质量评分。
- **轮次 trace**：用户消息旁的「轨迹」入口按需拉取 `GET turns/{record_id}/trace/`；空 trace 显示轮次状态（不误报错误）、失败可重试；展示 span 时序、耗时、token/费用 totals 与 eval 诊断。刷新/切换会话后仍按历史消息的 `task_record` 查询，不依赖易失事件流。
- **会话树与操作**：`HarnessDrawer` 三个页签——历史树（活动条目标记、键盘可浏览）、压缩与摘要（聚焦说明 + 真实压缩摘要/反思/eval）、计划（`GET /plan/` 恢复活跃计划、`放弃计划`）。navigate 运行中/无写权限禁用，失败不乐观改本地分支；fork 只展示路径预览并声明不创建会话；手动压缩成功后刷新树与摘要。
- **AgentConfig**：预算表单新增 `max_tool_attempts`（1..10）、`max_total_tool_attempts`（0..200，0=推导）、`tool_retry_backoff_ms`（1..10000），与后端白名单一致。
- **mock**：补齐 trace/tree/navigate/fork/compact/plan 端点与 span/tool_error/reflection/compaction/eval 事件；保留 `__spHarnessMock` 一次性故障注入（trace 为持续注入，避免 StrictMode 双请求吃掉一次性故障）。

**真实后端验收发现（已立项）**：`POST /assistant/sessions/{id}/compact/` 对已被降级为 viewer 的会话归属者返回 200 并真实执行摘要/写树——`compact` 未校验 `can_write_play`（主 spec `assistant/session`「会话与轮次」已要求手动压缩校验写权限）。已按惯例在后端仓库立项 `2026-11-25-backend-assistant-compact-write-permission`（proposal/design/tasks/spec delta，后端 `openspec validate --all` 82 passed）；前端 UI 原本按 `canWrite` 禁用压缩，修复后仅补齐服务端强制。

验证：

- `tests/harness_smoke.mjs`（mock + Playwright/Edge）**23/23 passed**：运行中 pending trace、重试/终止/评估摘要、trace 失败重试、span 幂等、跨会话隔离、活跃计划恢复/取消、树键盘浏览、fork 预览、导航失败 409 不改分支、导航成功摘要、手动压缩与树刷新、历史轮次 trace。
- **真实后端**（`tests/smoke_harness.py` 隔离 Django/临时 sqlite + `tests/harness_backend_smoke.mjs`）**25/25 passed**：真实规划 4 步、`get_play_overview` 永久错误终止 + `get_episode_script` 首次瞬时错误重试成功、trace 8 spans（4 model / 3 tool，retries=1）、outcome=done、刷新后 trace 与计划恢复、计划取消落库 ABANDONED、真实手动压缩与树 compaction 条目、fork 预览、navigate 分支摘要、viewer 403、运行中 409；compact 对 viewer 仍 200（已知缺口，见上）。
- AgentConfig 韧性三字段真实后端 PATCH/GET 读回一致（4 / 21 / 120ms）。
- 质量门：`npx tsc -b --force` exit 0；`npm run lint` exit 0（新增 1 条 `TurnTraceModal` 的 `set-state-in-effect` warning，与既有 `ProposalPreviewModal` 同类）；`npm run build` ✓；`openspec validate --all` 34 passed / 0 failed。
- 验收后端 8015 与非 mock Vite 5190 已停止；用户 8000/5199 未触碰。

### 2.14 2026-11-25 后端已完成变更复测（4 项通过；compact 仍未实现）

后端工作区已实现并勾选 4 个变更，按双端分工由前端跑隔离验收（不修改后端代码；后端仓库只执行测试）：

| 后端变更 | 验证 | 结果 |
| --- | --- | --- |
| `2026-11-24-backend-agentconfig-assistant-models-wiring` | `tests/credentials_backend_smoke.mjs` 新增三档接线检查 | PATCH/GET 回读一致、PATCH 其他字段不丢失、未知档位 `mid` 400、他人私有模型 400、null 清档成功 |
| `2026-11-25-backend-play-member-reaccept-unique` | `tests/membership_backend_smoke.mjs` 新增重新加入生命周期 | 移除→再邀请→接受 200（修复前 500）；成员行单行就地激活、role 随最新邀请（editor→viewer）、两次接受独立审计；45/45 |
| `2026-11-25-backend-billing-error-contract-alignment` | `tests/billing_backend_smoke.mjs` 翻转旧契约断言 | start 402/4001（needed/balance、Play DRAFT、无 TaskRecord/hold）、每日额度 402/4029、异步 202+FAILED 前缀、助手 402/4001、adjust 中文文案、`service_fee_per_call`；48/48 |
| `2026-11-25-backend-user-credentials-consumption-gaps` | `tests/credentials_backend_smoke.mjs` 断言正确拒绝 | platform PATCH 403、跨用户模型 400、越权凭证 400、重复凭证 400、稳定排序；57/57（含 UI） |
| `2026-11-25-backend-assistant-compact-write-permission` | 源码与任务复核 | **未实现**：tasks 全部未勾选，`assistant/views.py::compact` 仍无 `can_write_play`；harness 5.1 保持未勾选（17/19） |

- 后端目标回归：`manage.py test apps.creation.tests.test_agent_config_model_refs apps.ai_gateway.tests.test_credentials apps.creation.tests.test_membership apps.creation.tests.test_billing_wiring apps.billing.tests.test_billing_error_contract` → **Ran 129 tests, OK**。
- 验收脚本同步更新：`tests/smoke_credentials.py` 三档模型补 `supports_tools`；`tests/smoke_billing.py` 每日额度起始 3600s + `POST /__smoke__/quota` 动态降到 1s（避免 start 预检误伤 settle/refund 场景）；三份 `.mjs` 断言改为「正确拒绝/新契约」。
- 质量门：`npx tsc -b --force` exit 0；`npm run lint` exit 0（43 warning，均既有类别）；`npm run build` ✓；`npx openspec validate --all` 34 passed / 0 failed。`src/api/client.ts` 与 `BillingFailureTag` 的契约注释同步为后端已实现版本（行为未变）。
- 验收后端 8011/8012/8013 与非 mock Vite 5187 已停止；用户 8000/5199 未触碰。后端仓库未改动（`git status` 仅显示后端自己的实现改动）。

### 2.15 2026-11-25 learning-evaluation 与 asset-optimization 前端消费（mock 全绿，真联调待做）

按 §2.8 的优先顺序先消化两个「REST 无开关、可立即开工」的消费 change，全部前端侧改动（后端仓库未改）：

- **`frontend-assistant-learning-evaluation-consumption`（16/18）**
  - 新增 `types/learning.ts`、`api/learning.ts`；技能库页（全局/短剧作用域、置信度、归档恢复、GLOBAL 仅管理员可写）、策略实验页（普通成功率 + cost_comparison 双报告、outcome 记录）、评估指标页（7/30/90 天、KPI、指标表、自绘 SVG 按日趋势）、分集编辑器「版本」抽屉（分支分组、快照、建分支、结构化 diff、三方合并）。
  - 对齐后端实际契约：`/assistant/evaluation/` 路径以 urls.py 为准；skill 置信度/成功失败计数只读；实验 variants 为 JSON 数组。
  - **已知后端缺口**：`merge_to_new_version` 409 只返回 `{detail: "存在 N 处未解决冲突"}`，不带冲突路径，逐冲突选择 UI 无法驱动。前端已实现 `resolutions` JSON 显式输入兜底并在 409 文案说明；5.4 保持部分完成，待后端补冲突明细。
  - 证据：`tests/learning_smoke.mjs` mock 17/17 passed（技能库/实验/评估/版本全流程）。
- **`frontend-asset-generation-optimization-consumption`（14/15）**
  - 新增 `types/assetOptimization.ts`；`assetApi.previewGenerate/compare`、`playsApi.batchGenerate`；镜头抽屉「预览画面」（201 提示、409 去重、404 后本会话收起）、预览草稿按 `metadata.preview_of_shot` 关联并轮询发现、版本对比 Modal（先列版本再选 against，字段 diff、费用差额、状态单列）、视觉质检面板（建议重做/通过/跳过不渲染/预算中止 + 问题与建议 + 去重做引导）、场景/分集批量生成三桶（派发/复用/跳过，含 billing_gate 与冻结 4003）。
  - 质检 `suggestions` 实际形状为 `{suggestions, prompt_patch}`（proposal 只写「列表」），组件已兼容数组与对象两种形态。
  - 证据：`tests/asset_optimization_smoke.mjs` mock 24/24 passed，含跨剧/跨位置 400、计费闸、viewer 入口隐藏。
- **质量门**：`npx tsc -b` exit 0；`npm run lint` 仅既有类别 warning；`npm run build` ✓；测试用 Vite 5198 已停止（孤儿进程已清理）。
- **待办**：两个 change 的 6.3 真实后端隔离联调；learning 5.4 待后端返回冲突路径；asset 的预览 201 需后端 `ENABLE_ASSET_PREVIEW=True`。

### 2.16 2026-11-25 local-workbench 前端消费（mock 全绿，真联调待做）

- **`frontend-local-workbench-consumption`（15/16）**，全部前端侧改动（后端仓库未改）：
  - 类型/API：新增 `types/workbench.ts`、`api/workbench.ts`。`healthApi`、`taskActionApi`（cancel / retry-failed / issue-recovery-token / confirm-recovery）、`workbenchApi`（save / export / import precheck+confirm / clear-cache）、`assetDownloadApi`。`api/client.ts` 新增 `httpBinary`：保留响应头、解析 Content-Disposition（含 UTF-8）、把 blob 错误体解成 JSON 以便复用 `getErrorMessage`。
  - 健康面板：生成控制台新增 `HealthCard`，60s 轮询 + 手动刷新，展示 deployment_mode、worker 活跃/过期租约、队列、媒体目录、ffmpeg/ffprobe；`recovery_required>0` 告警并可一键筛待恢复任务；worker 停止时 PENDING 任务改显「排队中」。
  - 任务动作：`TaskTable` 增加操作列。PENDING/RUNNING/RETRYING/RECOVERY_REQUIRED 可取消（RUNNING 明确「已产生费用不退」）；FAILED 重试并展示 `input_summary.retry_of` Tag、成功行高亮；RECOVERY_REQUIRED 走恢复向导：签发一次性令牌（明文仅展示一次 + expires_at + disclosure）、勾选知情、确认创建关联新执行，`recovery_of` Tag。已有未过期令牌时降级为手动粘贴。`TaskStatus` 增补 `RECOVERY_REQUIRED`。
  - 项目级：Play 详情新增「保存版本」（清单摘要 + 逐集版本 Tag，连续保存显示未变化）、「导出项目」（ZIP 下载 + `X-Export-Excluded` / 打包资产 / 跳过远程的持久摘要弹窗）、「清理缓存」（仅 owner，确认后展示移除文件数与释放空间）。导入入口同时放在「我的作品」与「生成控制台」页头：先预检（零写入）再确认；坏 ZIP / 路径穿越 400 不进入确认步；同 UUID 409 明示不覆盖；成功后跳转 DRAFT 详情，展示「导入项目从头开始」与远程资产 PENDING 占位提示。
  - 下载：分集产出页的成片 / 预览新增鉴权下载；VIDEO 有历史版本时按版本清单下拉，PREVIEW 文件名带 `preview-` 并提示预览；410（未就绪 / REMOTE 无受控对象）原样明示，不静默换版本。
  - Mock：health（`sp-mock-deployment-mode` 切 local/shared、`sp-mock-worker-down` 停 worker）、任务四动作与令牌一次性语义、save 判重、export 响应头与 Blob、import 两端点、clear-cache、download。`mockAdapter` 支持 `S.mockResponse(data, headers)` 自定义响应头；种子补 PENDING/RECOVERY_REQUIRED 任务、历史 VIDEO v1/v2 与 PREVIEW 资产。
  - 契约注意：后端下载只允许 VIDEO/PREVIEW 指定历史版本；PREVIEW 以 `asset_type=PREVIEW` 存在（资产预览派生的低清草稿仍是 IMAGE + `metadata.preview_of_shot`，两者不要混淆）。
- **证据**：`tests/local_workbench_smoke.mjs` mock **31/31 passed**（健康卡双模式/worker 停机、取消、重试、恢复令牌全流程与 4 类 400、保存判重、导出摘要、缓存权限与释放空间、VIDEO 当前/历史 + PREVIEW 下载、410、导入坏包/路径穿越/DRAFT/远程标注/409、控制台入口）；回归 `asset_optimization_smoke.mjs` **24/24**（顺带修复测试中 Vite `?t=` 导致 mock 模块双实例的问题）。`npx tsc -b`、`npm run build` 通过；`npm run lint` 0 error。
- **待办**：6.3 真实 local/shared 后端联调——DEPLOYMENT_MODE=local + run_local_worker 双进程读健康数据、kill worker 制造 RECOVERY_REQUIRED、export→删 play→import 往返；shared 模式回归。

### 2.17 2026-11-25 tool-registry 前端消费（mock 全绿，真联调待做）

- **`frontend-assistant-tool-registry-consumption`（14/15）**，全部前端侧改动（后端仓库仅读源码核对，未改）：
  - 类型/API：`types/assistant.ts` 增 ToolRegistryEntry / MarketplaceTool / 审核队列 / try_run / install / rate / docs 等类型；`api/assistant.ts` 增 `toolApi`（list/create/update（带 expected_version）/remove/activate/deactivate/tryRun/marketplace/install/rate/docs/reviews/submit/verify/reject/revoke）。
  - 我的工具 `/assistant/tools`：列表按可见性（普通用户=自己的 CUSTOM + verified OFFICIAL；管理员全部）、创建/编辑（JSON schema 与 Python handler 编辑器；客户端 JSON 预检 + 服务端静态检查 400 逐字段 Alert；编辑乐观锁 409 回填最新值；管理员编辑他人条目源码留空=保留）、启停（≤60s 生效提示）、试运行（成功 result / 沙箱失败确定性错误）、送审、删除、作者/管理员可见最新审核意见。
  - 工具市场 `/assistant/tools/marketplace`：服务端分类/关键词过滤、avg_rating/rating_count/install_count/has_docs、docs Markdown（新增安全 `Markdown` 组件，无 `dangerouslySetInnerHTML`）、复制式安装（幂等 `installed=false`；409 提示改名）、评分 upsert（自评禁用 + 400、不可见 404、`my_rating` 回显）。
  - 审核工作台 `/assistant/tools/reviews`（仅管理员）：队列（送审时间/附注）、验证（note 可选）/驳回（原因必填）/已上架下架（原因必填），全部审计提示；非管理员渲染 403 且不请求队列。
  - Mock `src/mock/tools.ts`：8 条种子（官方/自定义/待审/已驳回/不可见/安装副本）、CRUD 与静态检查、try_run、市场聚合/安装/评分/文档、审核流转、`sp-mock-tool-registry=off` 空态；列表只回作者源码，审核意见按作者/管理员回显。
  - `toolLabel` 补 chain_tools/web_fetch/pipeline_*/inspiration_*/memory_record_*/list_skills/load_skill/analyze_generated_image/story_asset_*/propose_multiple；未知名按登记分类给「调用{分类}工具」，`__u` 副本回落「调用已安装工具」。
  - 路由/导航：`/assistant/tools`、`/assistant/tools/marketplace`、`/assistant/tools/reviews`（adminOnly），管理菜单按最长匹配高亮。
  - **后端契约差异（未改后端）**：试运行路径是 `/try_run/`（proposal 写 `/try/`）；沙箱失败为 HTTP 200 `{ok:false,error}`；**后端无 `GET /tools/{id}/` 详情、list 不传 `show_review_note`，作者无法经 REST 读取历史驳回原因**（API.md「详情」与实现不符）；list 的 `is_admin=False` 使管理员也只对本人条目拿到 `handler_code`；市场 `avg_rating` 为两位小数字符串或 null。
- **证据**：`tests/tool_registry_smoke.mjs` **41/41 passed**（mock + Edge headless）；回归 local-workbench 31/31、asset 24/24、learning 17/17、correctness 11/11、mock_409 10/10、assistant 13/13、harness 23/23；`npx tsc -b` / `npm run lint` / `npm run build` / `openspec validate --all` 全绿。顺带修复 correctness 测试的 Vite `?t=` 双实例问题。
- **待办**：5.4 真实后端（开 `ENABLE_TOOL_REGISTRY`）创建→试运行→送审→verify→市场→安装→评分→对话调用全链路；驳回原因读取缺口建议后端补 retrieve 或 list `show_review_note`。

### 2.18 2026-11-25 realtime-trust 前端消费（mock 全绿，真联调待做）

- **`frontend-assistant-realtime-trust-consumption`（13/14）**，全部前端侧改动（后端仅读源码核对）：
  - 类型/API：`RealtimeConfig` / `TrustLevelInfo` / `queued` 事件 / `SendMessageResponse.queued`；`assistantApi.getRealtimeConfig()`、`getTrustLevel()`。
  - `useAssistantRealtime`：挂载探测 config（模块级缓存，StrictMode 只发一次）；enabled=true 建 WS（token query + cursor），事件 `{id,type,data,ts}` 归一为 `{seq:id}` 复用 `applyEvent`；断线按 1/2/5/10/30s 退避、用最后事件 id 续订；首次失败/4403/4404/退避耗尽回退长轮询；会话切换/卸载关闭 socket 与定时器。`vite.config.ts` 的 `/api` 代理补 `ws: true`。
  - 中断：WS 已连接时发 `{"type":"interrupt"}` 并置「停止中」，`interrupt_ack` 维持、`cancelled`/`done` 收尾；未连接沿用 HTTP cancel；`error {code:409}` 复位并 toast。
  - 指令队列：实时开关开启时运行中输入框可提交，`202 {queued:true}` 显示「已排队」Tag（不并入消息流），`queued` 事件按 seq 去重，`409 reason=queue_full` 提示每轮最多 3 条；done/cancelled/error 清空；被取消轮次的排队文本不进入历史。
  - 信任分级：工作台左栏显示百分比 + 谨慎/标准/可信标签与「由提案采纳自动累积」说明，GET 失败静默隐藏；`ProposalCard` 对 APPLIED 且 `payload.auto_applied=true` 显示「已自动应用」（手动应用维持「已应用」），并把 `auto_applied` 加入隐藏字段。
  - Mock：`sp-mock-realtime` 切 config、`sp-mock-trust` 三档、`sp-mock-turn-step-ms` 放慢轮次、`sp-mock-autonomy` 演示自动应用；运行中消息 202/queued/409 queue_full，cancel 补发 `cancelled`（修复原 mock 只有 done 导致取消无提示）。
  - **契约观察**：WS cursor 为不透明 `ms-seq`；后端无记录时 `/assistant/trust/` 返回 0（API.md 写初始 0.5），前端按返回值展示；WS 鉴权/开关关闭的 close code 一律按降级处理。
- **证据**：`tests/realtime_trust_smoke.mjs` **15/15 passed**；回归 assistant 13/13、correctness 11/11、harness 23/23、tool-registry 41/41、local-workbench 31/31、asset 24/24、learning 17/17、mock_409 10/10；tsc/lint/build/openspec validate 全绿。
- **待办**：5.3 真实后端（`ENABLE_REALTIME_EVENTS` + ASGI、`ENABLE_PROGRESSIVE_AUTONOMY`）联调 WS 建连/续订/重连、中断、队列与 auto_applied；核对 trust 初值口径。

### 2.19 2026-12-03 后端完成 vs 前端对齐扫描

**口径**：后端 change 的 tasks 全勾（或已归档）视为完成；逐项对照前端 `src/types` / `src/api` / `src/mock` / `src/pages` 与前端 `openspec/changes/`。本轮后端新完成集中在 11-29 harness 四项与 12-03 归档的 compact 写权限。

**A. 后端已完成、前端零覆盖（无 change、无代码）——最高优先级**

| 后端变更 | 完成度 | 后端交付 | 前端现状 | 缺口 |
| --- | --- | --- | --- | --- |
| `2026-11-29-backend-assistant-change-set` | 59/59 | `/api/assistant/change-sets/` list/detail/preview/apply/discard/inverse/rollback；`AssistantProposal.change_set / position / applied_snapshot`；`ROLLED_BACK` 状态 | 无 change、无类型/API/mock 引用（grep `change-sets`、`change_set` 零命中） | 变更集审阅单位、整体预览/审批/回滚 UI；提案卡片需按 `change_set` 分组 |
| `2026-11-29-backend-harness-event-journal` | 54/54 | `GET /api/assistant/runs/{id}` 用户可读摘要（模型/工具/技能/耗时/费用/恢复，owner/admin 额外 diagnostics）、`/runs/{id}/events/`、`/runs/{id}/stream/` | 无 `AssistantRun` 类型、无 `/assistant/runs/` 调用、无运行摘要页面；`observability-replay` 只规划了尚未实施的 `/replay` | 按 run 的运行摘要与持久事件重放；刷新/断线后「这一轮发生了什么」 |
| `2026-11-29-backend-harness-tool-manifest` | 18/18 | 内部 `ToolManifest` 契约（category/risk/effect/confirmation_stage 等） | 无独立 API 面 | **无需单独对齐**；risk/effect 经审批 payload 展示，归 policy-approvals |

**B. 后端已完成、前端 change 已立但 0 实施**

| 后端变更 | 完成度 | 前端 change | 状态 / 缺口 |
| --- | --- | --- | --- |
| `2026-11-29-backend-harness-policy-approvals` | 54/54 | `frontend-policy-approvals-consumption` | 0/17；前端类型缺 `pending_approval` / `waiting_task_id` / `WAITING_APPROVAL` |
| `2026-11-22-backend-cost-optimization` + `2026-11-24-...assistant-models-wiring` | 13/13 + 4/4 | `frontend-cost-optimization-consumption` | 0/10；2.2 提交接线后端前置已解除 |
| `2026-11-21-backend-agent-feedback-inspiration` | 16/16 | `frontend-assistant-feedback-inspiration-consumption` | 0/13 |
| `2026-11-23-backend-novel-film-workbench` | 34/34 | `frontend-creative-workbench-expansion` | 0/26 |
| `2026-11-14-backend-multi-agent` / `...proposal-tree-versions` | 16/16 / 18/18 | `frontend-assistant-p1-p2-consumption` | 0/3（1.1 多 Agent、2.1 多方案 compare；版本分支/对比已在 learning-evaluation mock 覆盖） |
| `2026-11-20-backend-realtime-events` | 13/13（已归档） | `frontend-assistant-realtime-trust-consumption` + `p1-p2 3.1` | 传输层 mock 13/14；协作 UI 3.1 仍 0/3 |

**C. 后端已完成、前端 mock 已消费、真实联调未做（契约已对齐，验证未对齐）**

- `learning` 15/15 ↔ learning-evaluation 16/18；`asset-generation-optimization` + multimodal ↔ asset 14/15；`local-creative-workbench` 46/46 ↔ local-workbench 15/16；`tool-registry-sandbox` 17/17 + `tool-marketplace` 20/20 ↔ tool-registry 14/15；`trust-autonomy` 11/11 ↔ realtime-trust 13/14；`user-credentials` + consumption-gaps ↔ credentials 22/23（余 `source`/`price_points`）。

**D. 后端尚未完成 → 前端 blocked（不计入「未对齐」缺陷）**

- canvas-protocol 0/42、canvas-web-runtime 0/36（对应前端 canvas-runtime 0/19）；observability 0/35（前端 observability-replay 0/15）；plan-ir 0/83、extension-hub 0/39、learning-governance 0/36；phone-sms 0/9；play-editing-ux 0/13；creator-mvp-flow 70/76（余 8.1–8.6 增强项）；provider-model-capability 0/46、provider-model-metadata 0/10。

**E. 本轮状态更新**

- `compact` 写权限：后端已归档，`apps/creation/assistant/views.py:494` 已有 `can_write_play` 校验；前端 harness 5.1 从「等后端」转为「待真实后端复测 403」。
- 供应商模型标签：mock 正例 8/8 套件通过；真实后端缺省不误标 15/15；正例仍 blocked（后端 metadata 0/10）。
- 错误文案中文化：新增 `frontend-backend-error-localization`（6/6），提交 `1fc6cd2`。

## 3. 未完成 / 阻塞

> `frontend-play-assistant` 已于 2026-11-25 完成并归档（21/21：mock 13/13、真实后端 12/12、键盘 13/13），原 3.1 的 delta 头阻塞与 1.3/2.2/6.2/6.3 待办全部关闭，见 §2.12。

### 3.2 frontend-assistant-p0-consumption（10/11）

- [ ] **4.2** 真实后端：提案卡片「预览」显示成本 breakdown 与 diff；触发规划时显示进度条与 ToT 徽标。
  - 前端已就绪，**卡在后端开关**：需 `ENABLE_PLANNING` / `ENABLE_PLANNING_TOT` 开启（触发条件：复杂度 > 0.5 走计划、> 0.7 且开关开走 ToT）。

### 3.3 frontend-assistant-p1-p2-consumption（0/3）

2026-11-16 对齐后端进度后：多 Agent 与多方案的后端前置**已满足**（对应后端变更已归档），可开工；实时协作仍等后端 WebSocket。

- 1.1 多 Agent 协作可视化 ← 后端 `POST /api/assistant/sessions/{id}/collaborate/` 与 `AgentCommunication` **已交付**（联调需后端开 `ENABLE_MULTI_AGENT` / `ENABLE_AGENT_COLLABORATION`；协作预算缺陷待后端 `2026-11-15-phase2-multi-agent-budget-remediation` 实施后再宣称生效）
- 2.1 多方案对比面板 ← 后端提案树 / `POST /api/assistant/proposals/compare/` 与 `apply_selected` **已交付**，前端可开工
- 3.1 实时协作 UI（WebSocket + 降级长轮询 + 人工介入）← 后端 realtime-events 已归档交付；传输层由 `frontend-assistant-realtime-trust-consumption` 承接，mock 已完成（13/14，见 §2.18），真联调需开 `ENABLE_REALTIME_EVENTS` 并以 ASGI 启动

### 3.4 frontend-assistant-harness-consumption（17/19，2026-11-25 实施）

前端已完成 harness 消费层（1.1–4.3 + 5.2 + 5.3，见 §2.13）：span 摘要、轮次 trace、会话树/fork/navigate、手动压缩、计划恢复/取消、韧性预算表单；mock 23/23、真实后端 25/25。

剩余：

- [ ] **5.1** 真实后端 `compact` 对只读成员仍返回 200（未校验 `can_write_play`），已立项后端 `2026-11-25-backend-assistant-compact-write-permission`；**2026-12-03 复核：后端已归档，`views.py:494` 已有 `can_write_play` 校验**，待前端真实后端复测 403 后勾选。其余 trace 刷新、计划恢复/取消、手动压缩、树导航、navigate 403/409、compact 409 均已通过。
- [ ] **5.4** 多 Agent 协作轮次的 harness 摘要未联调（需开 `ENABLE_MULTI_AGENT`），不宣称协作预算已可靠生效。

关键边界保持不变：后端只推送**终止型** `tool_error`，成功重试/修复经最终 span/trace 展示；轮次 id 跟随 `task_record`，不以 `tool_use_id` 冒充；导航失败不做本地乐观切换；fork 只预览。

### 3.5 规格与实现漂移（2026-11-16 扫描发现，待同步）

主 specs 与现行实现不一致，归档相关变更前须同步（不阻塞当前助手线，但影响 openspec 可信度）：

- `public-landing` / `public-gallery`：spec 仍要求 `/` 公开首页、`/explore`、`/watch/:playId` 与独立公开客户端——公开区已于 11-11 整体下线，`/` 现重定向 `/create`，相关页面/API/mock 均已删除（归档变更 `frontend-public-landing` 还留有 2 个未勾选验证项）。
- `app-infrastructure` / `auth-integration`：spec 仍要求未登录跳 `/login?redirect=`、独立登录/注册页——现行实现为全站可浏览 + 受限操作按需弹 `AuthModal`（`scan` 模式），401 原地弹窗不跳转。

### 3.6 后端联动变更（在后端仓库跟踪，前端只读）

> **2026-12-03 复核：** 11-24/25 立项的四个变更（assistant_models 接线、成员重新加入、计费错误契约、凭证消费缺口）均已归档；`2026-11-25-backend-assistant-compact-write-permission` 也已归档并在 `views.py:494` 落地 `can_write_play`，harness 5.1 转为待前端复测。新完成待消费项见 §2.19。

| 变更 | 位置 | 与前端的关系 |
| --- | --- | --- |
| ~~`2026-11-15-phase1-max-review-remediation`~~ | 后端 changes（**已归档**） | ✅ harness 消费真实联调前置解除 |
| ~~`2026-11-15-phase2-multi-agent-budget-remediation`~~ | 后端 changes（**已归档**） | ✅ P1 多 Agent 协作预算联调前置解除 |
| ~~`2026-11-16-backend-assistant-harness-budget-wiring`~~ | 后端 changes（**已归档**） | ✅ harness 5.3 预算表单前置解除（韧性三字段 + max_collab_cost 已进白名单） |
| `2026-11-24-backend-agentconfig-assistant-models-wiring` | 后端 changes（未归档，前端会话 11-24 立项） | **✅ 已实现（2026-11-25 前端复测通过）**：PATCH/GET 回读、未知档位/他人模型 400、null 清档；`frontend-cost-optimization-consumption` 2.2 的前置已解除，前端提交接线待实施 |
| `2026-11-25-backend-play-member-reaccept-unique` | 后端 changes（未归档，前端会话 11-25 立项） | **✅ 已实现（2026-11-25 复测 45/45）**：移除→再邀请→接受 200、成员行单行就地激活、role 随最新邀请；前端无需改动 |
| `2026-11-25-backend-billing-error-contract-alignment` | 后端 changes（未归档，前端会话 11-25 立项） | **✅ 已实现（2026-11-25 复测 48/48）**：start 402/4001（needed/balance、DRAFT、无 TaskRecord）、每日额度 402/4029、助手 402/4001、adjust 中文、`service_fee_per_call`；`source`/`price_points` 仍未暴露 |
| `2026-11-25-backend-user-credentials-consumption-gaps` | 后端 changes（未归档，前端会话 11-25 立项） | **✅ 已实现（2026-11-25 复测 57/57）**：platform PATCH 403、跨用户模型/越权凭证 400、重复凭证 400、稳定排序；credentials 6.2 已勾选，6.3 仅剩 `source`/`price_points` |
| `2026-11-25-backend-assistant-compact-write-permission` | 后端 changes（**已归档**） | **✅ 已实现（2026-12-03 复核）**：`apps/creation/assistant/views.py:494` 已有 `can_write_play` 校验；harness 5.1 转为「待前端真实后端复测 403」 |

> 后端 Phase 2 功能任务虽全勾并归档，2026-11-15 的两轮 max 审查确认的部分能力未验证生效问题已由 phase1/phase2 修复变更闭环。

### 3.7 后端已完成、前端未消费（2026-11-17 对照）

后端 `openspec list` 中已完成：`2026-11-16-backend-billing-wallet` ✓ Complete、`2026-11-16-backend-user-credentials` ✓ Complete、`2026-11-16-backend-play-membership` 22/23（7.4 即等前端消费清单）；另有 11-14 已归档的 learning / multimodal / proposal-tree-versions。逐项对照如下。

**A. 兼容性破坏（真实后端下现有页面会坏，优先修）**

| 后端事实 | 前端现状 | 处置 |
| --- | --- | --- |
| 全局四级角色退役，登录/注册返回 `is_platform_admin` | `User.role`、`permissions.ts`、管理菜单、Settings、发布权限仍按旧 `role` 判断 | `frontend-play-membership-consumption` 1.x |
| `authorized_users` 与 `authorize/revoke` 已删除，改 PlayMember/邀请 | `Play.authorized_users`、`PlayAccessPage` 仍调旧端点 | 同上 2.x |
| Play 新增 `members[]` / `frozen_reason` | 前端 Play 类型缺失 | 同上 1.4 |
| 错误码 4001 / 4029 / 4003 | 前端只有通用错误处理 | billing 3.x + membership 3.4 |
| AIProvider 新增 `visibility` / `created_by` / `has_key`，平台 Key 与用户凭证分离 | 前端类型/表单只有 `api_key_encrypted` | `frontend-user-credentials-consumption` 1.x / 3.x |
| 管理员跨剧只读审核/冻结走 `/admin/plays/{id}/...` | 无审核工作台、无 4003 提示 | membership 3.x |

**B. 已完成后端能力，本轮已建前端 change 的三项**

| 后端变更 | 前端 change | 主要缺口 |
| --- | --- | --- |
| billing-wallet | `frontend-billing-wallet-consumption`（**22/22 ✓，11-25 完成**） | 钱包/流水、充值占位、402 提示、管理员发放、降级链单价；mock 31/31，真实后端 43/43（见 §2.10） |
| play-membership | `frontend-play-membership-consumption`（**22/22 ✓，11-25 完成**） | 身份/权限、成员/邀请/转让、管理员审核/冻结、4003；mock 19/19 + 45/45，真实后端 40/40（见 §2.9） |
| user-credentials | `frontend-user-credentials-consumption`（**22/23，11-25 完成前端；6.3 `source`/`price_points` 待后端暴露**） | 我的凭证、自定义供应商、provider visibility、source 标注；mock 34/34，真实后端 57/57（见 §2.11 / §2.14） |

**C. 已完成后端能力，前端尚无 change（2026-11-24 更新：全部已建 change，原清单清空）**

- ~~assistant/learning、assistant/evaluation、assistant/script-versioning~~ → `frontend-assistant-learning-evaluation-consumption`（11-24）
- ~~production/asset-vision-review 质检展示~~ → 并入 `frontend-asset-generation-optimization-consumption` 5.x（11-24）
- ~~distribution/cost-analytics 按 Play 聚合 / CostRecord 明细~~ → 仍未立 change（低优先级；`analyticsApi.playCost` 已删，单剧费用视图待后端确认口径后另立）
- ~~助手工具标签（list_skills / load_skill / analyze_generated_image / propose_multiple 等）~~ → `frontend-assistant-tool-registry-consumption` 5.1（11-24，含全部新工具名）
- ~~public-api~~ → 有意不消费（公开区已下线），维持原判

**D. 已规划未实现 / 后端阻塞（2026-11-24 复查）**

- `frontend-assistant-harness-consumption` **17/19 完成**（2026-11-25，见 §2.13）：mock 23/23、真实后端 25/25；5.1 仅剩 compact 对只读成员未 403（后端 `2026-11-25-backend-assistant-compact-write-permission` 经 2026-11-25 复核仍未实现），5.4 需开 `ENABLE_MULTI_AGENT` 联调。`frontend-assistant-p1-p2-consumption` 0/3、`frontend-assistant-p0-consumption` 4.2——**后端代码前置已全部解除**，仅剩联调开关（`ENABLE_PLANNING`/`ENABLE_PLANNING_TOT`/`ENABLE_MULTI_AGENT`/`ENABLE_REALTIME_EVENTS`/`ENABLE_TOOL_REGISTRY` 等，均默认 false，联调时后端改 env 即可，无代码阻塞）。
- `frontend-play-membership-consumption` **22/22 完成**（2026-11-25）：mock 与真实后端验收全绿。后端 `2026-11-25-backend-play-member-reaccept-unique` 已实现并复测（移除→再邀请→接受 200、单行就地激活、role 随最新邀请；45/45，见 §2.14）。
- `frontend-billing-wallet-consumption` **22/22 完成**（2026-11-25）：mock 31/31；真实后端后端修复后复测 **48/48**（见 §2.14）。契约偏差（402/4001、needed/balance、同步 4029、start 保持 DRAFT、adjust 中文、`service_fee_per_call`）已由 `2026-11-25-backend-billing-error-contract-alignment` 关闭；`source`/`price_points` 仍未暴露。
- `frontend-user-credentials-consumption` **22/23 完成**（2026-11-25）：mock 34/34、真实后端修复后复测 **57/57**（见 §2.14）。6.2「配方引用他人私有供应商被拒」已关闭（跨用户模型/越权凭证 400、platform PATCH 403、重复凭证 400）；6.3 仅剩「`source`/`price_points` 消费、服务费事件落流水」未验证（`service_fee_per_call` 已读回）。
- **后端缺口（2026-11-24 复核，⑦ 项中已修 2 项半）**：
  - ✅ 旧-⑨ 预扣闸零调用 → 已修（`dispatcher.py:119`、`assistant/views.py:513` 接 `dispatch_gate`）
  - ✅ 旧-⑥ admin review 文档已改 GET，与实现一致
  - ❌ 旧-③ 部分修复：`2026-11-25-backend-billing-error-contract-alignment` 3.1 已让 AIProvider 读回 `service_fee_per_call`（platform=null/custom=费率，2026-11-25 复测通过）；但 `annotate_chain_with_source`（`router.py:233`）与 `filter_cross_route_fallback`（`router.py:260`）仍未接入消费 serializer/view，`source`/`price_points` 仍缺，credentials 6.3 保持未勾选。
  - ✅ 旧-④ 部分：`PlaySerializer` 已回显 `members`（`serializers/play.py:159`），但 `frozen_reason` 仍未进 `PlaySerializer` fields（仅 admin review 端点回显）——membership 前端可先从审核快照取 frozen_reason
  - 仍存（2026-11-24 复核）：① 管理员无「列出全部剧」端点；② 邀请只收 `user_ids` 无用户搜索；③ `annotate_chain_with_source`/`price_points` 未接 serializer/view（见上）；⑤ `Shot.sound_effects` 未进 `ShotSerializer`（`serializers/play.py:100-104` 确认）；⑦ `approve_modified` 已实现仍无视图调用（approve 端点仍只收 comment，`views/play.py:371-386` 确认，前端「PATCH 资产再 approve」兜底继续）；⑧ `max_vision_cost` 仍不在 assistant_budget 白名单
  - **新发现（11-24 立项，11-25 已实现）**：⑩ `AgentConfig.assistant_models` 不在 `AgentConfigSerializer` fields（API 拒写静默丢失）→ 后端 `2026-11-24-backend-agentconfig-assistant-models-wiring` 已实现三档序列化/校验，2026-11-25 前端复测 PATCH/GET 回读一致；待后端归档。
  - **新发现（11-25，tool-registry 消费时核对）**：⑪ `AssistantToolViewSet` 无 `retrieve`（无 `GET /tools/{id}/`），list 也未传 `show_review_note`，作者提交送审被驳回后**无法经 REST 读取驳回原因**（API.md 的「详情」表述与实现不符）。前端在字段出现时已展示，mock 按作者/管理员回显；建议后端补 retrieve 或在 list 传 `show_review_note`（尚未立后端 change）。
  - **新发现（11-25，realtime-trust 消费时核对）**：⑫ `GET /assistant/trust/` 在无 `TrustLevel` 行时返回 `trust_score: 0`（`views.py:1642`），与 API.md「初始 0.5」不一致；前端按返回值展示、不本地假设初值，联调时需后端确认口径（尚未立 change）。

## 4. 质量门

- `openspec validate --all`：**34 passed / 0 failed**（20 specs + 14 待办 changes，2026-11-25 play-assistant 归档后复跑）。
- 后端仓库：`2026-11-24-backend-agentconfig-assistant-models-wiring`、`2026-11-25-backend-play-member-reaccept-unique`、`2026-11-25-backend-billing-error-contract-alignment`、`2026-11-25-backend-user-credentials-consumption-gaps` 四个立项 validate 通过；2026-11-25 后端目标回归 `manage.py test`（上述四个变更的测试模块）**129 passed**；`compact` 写权限变更仍未实现。
- **2026-11-25（membership 实施）**：`npx tsc -b --force` exit 0；`npm run lint` exit 0（38 条既有 warning）；`npm run build` ✓；`tests/membership_smoke.mjs` 19/19；`tests/membership_identities.mjs` 45/45（均 mock + Playwright/Edge）；真实后端 `tests/smoke_membership.py` + `tests/membership_backend_smoke.mjs` 40/40（隔离 Django/临时 sqlite，stub Celery，不碰真实库）。
- **2026-11-25（billing 实施）**：`npx tsc -b --force` exit 0；`npm run lint` exit 0（新增 `FailoverSourceTag` fast-refresh warning，同既有类别）；`npm run build` ✓；`tests/billing_smoke.mjs` 31/31（mock）；真实后端 `tests/smoke_billing.py` + `tests/billing_backend_smoke.mjs` 43/43（隔离 Django/临时 sqlite、memory store、stub Celery、`ENABLE_BILLING_HOLD=true`）；membership 两条回归复跑 19/19 + 45/45。验收后端实例（8012）与非 mock Vite（5187）在验收后已停止。
- **2026-11-25（credentials 实施）**：`npx tsc -b --force` exit 0；`npm run lint` exit 0（42 warning，均既有类别）；`npm run build` ✓；`tests/credentials_smoke.mjs` 34/34（mock）；真实后端 `tests/smoke_credentials.py` + `tests/credentials_backend_smoke.mjs` 51/51（隔离 Django/临时 sqlite、本机 fake 200/401 供应商端点、`SAFE_FETCH_ALLOWED_HOSTS=127.0.0.1`）；billing 回归 31/31。验收后端 8013 与 Vite 5187 已停止；用户 8000/5199 未触碰。后端缺口立项 `2026-11-25-backend-user-credentials-consumption-gaps` validate 通过。
- **2026-11-25（play-assistant 实施与归档）**：`npx tsc -b --force` exit 0；`npm run lint` exit 0（仅既有类别 warning）；`npm run build` ✓（589ms）；`tests/assistant_smoke.mjs` 13/13（mock + Playwright/Edge，含 1.3 走查、2.2 SPA 续接、6.3 键盘）；真实后端 `tests/smoke_assistant.py` + `tests/assistant_backend_smoke.mjs` 12/12（隔离 Django/临时 sqlite、memory store、脚本化模型响应、仅就地执行助手/分镜任务、跳过付费媒体）。归档后 `openspec validate --all` 34 passed / 0 failed。验收后端 8014、mock Vite 5188 与非 mock Vite 5189 已停止；用户 8000/5199 未触碰。
- **2026-11-25（harness 实施）**：`npx tsc -b --force` exit 0；`npm run lint` exit 0（43 warning，新增 1 条 `TurnTraceModal` 的 `set-state-in-effect`，与既有 `ProposalPreviewModal` 同类）；`npm run build` ✓；`tests/harness_smoke.mjs` 23/23（mock + Playwright/Edge）；真实后端 `tests/smoke_harness.py` + `tests/harness_backend_smoke.mjs` 25/25（隔离 Django/临时 sqlite、memory store、脚本化规划/摘要、真实韧性重试与终止、`ENABLE_PLANNING=true`/`ENABLE_CONTEXT_COMPACTION=true`）；`openspec validate --all` 34 passed / 0 failed；后端新立项 change 的 `openspec validate --all` 82 passed。验收后端 8015 与非 mock Vite 5190 已停止；用户 8000/5199 未触碰。
- **2026-11-25（realtime-trust 实施）**：`npx tsc -b --force` exit 0；`npm run lint` 0 error（无新增文件告警）；`npm run build` ✓；`tests/realtime_trust_smoke.mjs` **15/15**（mock + Playwright/Edge）；回归 assistant 13/13、correctness 11/11、harness 23/23、tool-registry 41/41、local-workbench 31/31、asset 24/24、learning 17/17、mock_409 10/10；`openspec validate --all` 34 passed / 0 failed。验收用 mock Vite 5198 在验收后已停止；用户 8000/5199 未触碰。后端仓库未改动。
- **2026-11-25（tool-registry 实施）**：`npx tsc -b` exit 0；`npm run lint` 0 error（仅既有类别 warning）；`npm run build` ✓；`tests/tool_registry_smoke.mjs` **41/41**（mock + Playwright/Edge）；回归 local-workbench 31/31、asset 24/24、learning 17/17、correctness 11/11、mock_409 10/10、assistant 13/13、harness 23/23；`openspec validate --all` 34 passed / 0 failed。验收用 mock Vite 5198 在验收后已停止；用户 8000/5199 未触碰。后端仓库未改动。
- **2026-11-25（后端已完成变更复测）**：`tests/credentials_backend_smoke.mjs` **57/57**、`tests/billing_backend_smoke.mjs` **48/48**、`tests/membership_backend_smoke.mjs` **45/45**（均隔离 Django + 非 mock Vite/Edge）；后端目标回归 129 passed；`compact` 写权限变更未实现。详见 §2.14。
- 2026-11-24 本轮未改业务代码（src/ 零改动），build/lint/smoke 维持 11-17 记录（build ✓ 12.40s / lint 0 error 37 warning / correctness_smoke 11/11）。

## 5. 下一步建议（按顺序）

> 2026-12-03 修订：后端 11-29 harness 已完成项改变优先级——先补 **A 类零覆盖**（assistant-change-set、event-journal 运行摘要），再做 **B 类 0 实施**（policy-approvals 已立 change，优先；feedback-inspiration / cost-optimization / workbench-expansion 次之）；C 类五项真实联调与 playwright/p1-p2 联调并行。本轮另完成错误文案中文化（6/6）与供应商模型标签（13/14，正例 blocked 在后端 metadata）。
>
> 2026-11-25 修订优先级：**membership 与 billing 均已完成（各 22/22，含真实后端验收）**；credentials 前端完成（22/23，余项等后端修复）；**play-assistant 已完成并归档（21/21）**；learning-evaluation、asset-optimization、local-workbench、tool-registry、realtime-trust 的 mock 消费也已完成（16/18、14/15、15/16、14/15、13/14）。主线转到 harness / p1-p2（联调开关就绪）与五项真联调；再按 §2.8 的 7 个新 change 依次消化剩余项：**feedback-inspiration（联调需开 `ENABLE_INSPIRATION_LIBRARY`）→ cost-optimization（2.2 后端接线已就绪，前端待实施）**。workbench-expansion（六模块）体量最大，与上述并行按期推进。

1. `frontend-play-membership-consumption` **已完成（22/22）**：mock 19/19 + 45/45、真实后端 **45/45**（含重新加入生命周期）。后端 `2026-11-25-backend-play-member-reaccept-unique` 已实现并复测；后端侧可同步其 7.4。
2. `frontend-billing-wallet-consumption` **已完成（22/22）**：mock 31/31、真实后端 **48/48**；`2026-11-25-backend-billing-error-contract-alignment` 已实现，4001/4029/needed/balance、start 不迁移、adjust 中文与 `service_fee_per_call` 均通过。
   `frontend-user-credentials-consumption` **22/23**：mock 34/34、真实后端 **57/57**；6.2 已关闭，6.3 仅剩 `source`/`price_points` 未暴露（`service_fee_per_call` 已读回）。三项兼容性破坏（membership/billing/credentials）至此全部完成主体。
3. ~~修 `frontend-play-assistant` 的 spec delta 头（连同 Drawer→Studio 描述），补 6.2 / 6.3，然后归档~~ **已完成并归档（2026-11-25，21/21）**：delta 头改为对「AgentConfig 编辑器」的 MODIFIED、play-assistant delta 重写为三栏 Studio；mock 13/13（含 1.3 / 2.2 / 6.3）、真实后端 12/12（6.2 PAUSED_AT_SCRIPT 全链路）；归档合并 +3 requirements（另 agent-config +1），见 §2.12。
4. ~~开工 `frontend-assistant-harness-consumption`~~ **已完成 mock 与真实后端验收（17/19，见 §2.13）**：mock 23/23、真实后端 25/25；剩余 5.1「compact 对只读成员 403」——2026-11-25 复核后端 change 仍未实现（tasks 全未勾选、源码无 `can_write_play`），待实现后复测；5.4 待开 `ENABLE_MULTI_AGENT` 联调协作轮次。
5. **开工 p1-p2 两条**：多 Agent 可视化（开 `ENABLE_MULTI_AGENT` + `ENABLE_AGENT_COMPETITION`）与多方案对比面板；实时协作的传输层落 `frontend-assistant-realtime-trust-consumption`（开 `ENABLE_REALTIME_EVENTS`）。
6. `frontend-assistant-p0-consumption` 4.2 联调（后端开 `ENABLE_PLANNING` / `ENABLE_PLANNING_TOT`）。
7. **同步 §3.5 规格漂移**（public/auth 四个主 spec 按现行实现改写，`public-landing` 归档遗留项一并处理）。
8. §2.8 的 7 个新 change 已有 5 个完成 mock 消费（learning-evaluation、asset-optimization、local-workbench、tool-registry、realtime-trust，13/14–16/18），统一剩余真实后端联调（tool-registry 需开 `ENABLE_TOOL_REGISTRY`，realtime-trust 需 `ENABLE_REALTIME_EVENTS` + ASGI）；下一批开工 feedback-inspiration（开 `ENABLE_INSPIRATION_LIBRARY`），随后 cost-optimization。
9. 若要把预览重试、发布渠道删除、供应商删除也纳入 spec，需先为 `assistant-p0-consumption`、发布渠道管理、供应商管理建主 spec。
10. 把 `tests/correctness_smoke.mjs` 接入 CI/提交前钩子（当前需手动起 mock dev server）。
11. 清理 `openspec validate` 的既有 WARNING：11 个主 spec 的 Purpose 段不足 50 字符（不影响通过，但归档时噪音较大）。
