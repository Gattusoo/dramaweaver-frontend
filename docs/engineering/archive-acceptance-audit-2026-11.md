# 第一代归档 change 验收回溯审计（2026-11-01 ~ 2026-12-05）

> 生成日期：2026-12-25
> 范围：第一代 14 个归档 change（331 条顶层任务）。本文件只补「事后验收标准 + 证据现状」，**不改归档 `tasks.md` 的原勾选与任务描述**；归档是历史快照，历史弱验收不追认成“已验收”。
> 状态缩写：`历史` = 历史记录（未重跑）；`复跑✓` = 2026-12-25 复跑通过；`复跑✗` = 2026-12-25 复跑失败；`未验证` = 历史未验证（证据缺失）；`下线` = 验收对象已下线（归档例外）。
> mock 复跑日志：`test-results/archive-audit-mock-batch1.log`（`correctness_smoke` 22.7s 通过后中断）、`test-results/archive-audit-mock-batch2.log`（7 套件中 6 通过，`creator_flow_smoke.mjs` 失败于 line 1128 旧路由断言）、`test-results/archive-audit-mock-creator-rerun.log`（修复该断言并登记 `ALL_MOCK_TESTS` 后 `creator_flow_smoke.mjs` 通过 153.6s）。
> 真实后端记录：`test-results/observability/smoke-backend.jsonl`；2026-12-25 新登记并复跑 `envelope_smoke`（9/9）与 `gen_params_backend_smoke`（12/12）通过（日志 `test-results/archive-audit-backend-registered.log`），其余真实后端套件与视觉审计 2026-12-25 未重跑。
> 当前路由基准：`src/router/index.tsx`（`frontend-ia-project-shell-phase1` 于 2026-12-25 重定向 21 条旧路由；下文涉及旧路由的标准已按当前形态标注）。

## 0. 总览

| change | 档 | 任务 | 现有证据 | 2026-12-25 mock 复跑 | 真实后端最近记录 | 结论 |
|---|---|---|---|---|---|---|
| [2026-11-01-frontend-public-landing](../../openspec/changes/archive/2026-11-01-frontend-public-landing/tasks.md) | B | 15 | 归档例外（5.2/5.3 无验收对象） | 不适用 | 不适用 | 验收对象已下线；恢复公开区时重验 |
| [2026-11-14-frontend-correctness-fixes](../../openspec/changes/archive/2026-11-14-frontend-correctness-fixes/tasks.md) | A | 12 | tasks 内联 + `tests/correctness_smoke.mjs` | `correctness_smoke` 通过（22.7s） | 不适用（mock） | mock 复跑通过 |
| [2026-11-14-frontend-error-envelope-consumption](../../openspec/changes/archive/2026-11-14-frontend-error-envelope-consumption/tasks.md) | A | 7 | tasks 内联 + `tests/envelope_smoke.mjs` + `tests/mock_409_smoke.mjs` | `mock_409_smoke` 通过（73.6s） | 2026-12-25 9/9（已登记 runner） | mock 复跑通过；真实后端 2026-12-25 9/9 |
| [2026-11-14-frontend-play-gen-params](../../openspec/changes/archive/2026-11-14-frontend-play-gen-params/tasks.md) | A | 6 | tasks 内联 + `tests/gen_params_smoke.mjs` + `tests/gen_params_backend_smoke.mjs` | `gen_params_smoke` 通过（8.3s） | 2026-12-25 12/12（已登记 runner） | mock 复跑通过；真实后端 2026-12-25 12/12 |
| [2026-11-14-frontend-provider-model-discovery](../../openspec/changes/archive/2026-11-14-frontend-provider-model-discovery/tasks.md) | A | 18 | `tests/provider_discovery_smoke.mjs`（真实后端） | 无专属 mock 套件 | 2026-12-24 23/23 | 真实后端最近记录通过 |
| [2026-11-25-frontend-play-assistant](../../openspec/changes/archive/2026-11-25-frontend-play-assistant/tasks.md) | A | 21 | tasks 内联 + `tests/assistant_smoke.mjs` + `tests/assistant_backend_smoke.mjs` | `assistant_smoke` 通过（40.6s） | 2026-12-19 24/24 | mock 复跑通过 |
| [2026-12-01-frontend-billing-wallet-consumption](../../openspec/changes/archive/2026-12-01-frontend-billing-wallet-consumption/tasks.md) | A | 22 | tasks 内联 + `tests/billing_smoke.mjs` + `tests/billing_backend_smoke.mjs` | `billing_smoke` 通过（14.0s） | 2026-12-24 48/48 | mock 复跑通过；7.3 仍为未验证 |
| [2026-12-01-frontend-play-membership-consumption](../../openspec/changes/archive/2026-12-01-frontend-play-membership-consumption/tasks.md) | A | 22 | tasks 内联 + `tests/membership_smoke.mjs` + `tests/membership_identities.mjs` + `tests/membership_backend_smoke.mjs` | 两套件通过（21.7s / 76.5s） | 2026-12-24 45/45 | mock 复跑通过 |
| [2026-12-05-frontend-creator-mvp-flow-consumption](../../openspec/changes/archive/2026-12-05-frontend-creator-mvp-flow-consumption/tasks.md) | A | 71 | tasks 逐条内联证据 + `tests/creator_flow_smoke.mjs` + `tests/creator_flow_backend_smoke.mjs` | `creator_flow_smoke` 通过（153.6s，修复 line 1128 旧路由断言后）；其余 6 套件通过 | 2026-12-19 51/51 | mock 复跑通过（已登记 `ALL_MOCK_TESTS`） |
| C 档 5 个（foundation / admin-panel / agent-console / data-dashboard / common-components） | C | 137 | 仅 2026-11-14 回填注记 + `tests/browser_smoke.mjs` 页面级 | 无专属 mock 套件 | — | 历史未验证（证据缺失） |

## 1. A 档 change 逐条回溯

### 1.1 2026-11-14-frontend-correctness-fixes（12 条）

| 任务 | 事后验收标准 | 现有证据 | 核实状态 |
|---|---|---|---|
| 1.1 | `envelopeFulfilled` 在 `code !== CODE_OK` 分支调用 `normalizeEnvelopeError` 并 reject；`npx tsc -b` 0 error（mock 适配器无法产出 2xx 业务错误，见 5.1 注记） | tasks 1.1 内联；`src/api/client.ts` | 历史 |
| 1.2 | 错误分支保留原有规整；`getErrorMessage` 仍按 detail → errors → 裸 msg 提取；`npx tsc -b` 通过 | tasks 1.2 内联 | 历史 |
| 2.1 | `/console/:playId` 切换时 `GenerationConsoleWorkspace` 以 `key={playId}` 重挂载；`npx tsc -b` 通过 | tasks 2.1 内联 | 历史 |
| 2.2 | `tests/correctness_smoke.mjs`：`spa-switch-applied`、`switch-same-status-auto-review` PASS | `tests/correctness_smoke.mjs` | 复跑✓（22.7s，exit 0） |
| 3.1 | `ReviewModal` 无检查点时 footer=null，保留 `submit` 的 `!reviewPoint` 守卫；`npx tsc -b` 通过 | tasks 3.1 内联 | 历史 |
| 3.2 | `tests/correctness_smoke.mjs`：`external-advance-empty-state`、`external-advance-no-default-footer` PASS | `tests/correctness_smoke.mjs` | 复跑✓（套件级） |
| 4.1 | `npx tsc -b --force` exit 0 | tasks 4.1 内联（2026-11-14） | 历史 |
| 4.2 | `npm run lint`（oxlint）0 error | tasks 4.2 内联 | 历史 |
| 4.3 | `npm run build` 通过 | tasks 4.3 内联 | 历史 |
| 4.4 | `openspec validate frontend-correctness-fixes` 通过 | tasks 4.4 内联 | 历史 |
| 5.1 | `node tests/correctness_smoke.mjs` 11/11 passed（Edge headless，mock） | tasks 5.1 内联 | 复跑✓（套件 exit 0；计数为历史 11/11） |
| 5.2 | 负向对照：回退 finding 1/2 修复 → 8/10（2 项 FAIL），恢复 → 11/11 | tasks 5.2 内联 | 历史 |

### 1.2 2026-11-14-frontend-error-envelope-consumption（7 条）

| 任务 | 事后验收标准 | 现有证据 | 核实状态 |
|---|---|---|---|
| 1.1 | `normalizeEnvelopeError()` 合并信封顶层附加键（除 code/msg/data），`data:null` 不贡献字段、`detail` 不被覆盖；断言 `{code:4090,msg:"x",data:null,status:"STALE"}` → `{detail:"x",status:"STALE"}` | tasks 1.1 内联；`tests/envelope_smoke.mjs`（真实后端）；`tests/mock_409_smoke.mjs` | 复跑✓（`mock_409_smoke` 73.6s）；真实后端 2026-12-25 9/9 |
| 1.2 | `MemoryPanel` 409 优先读响应体 `content`/`revision`，不触发回查 GET `/assistant/memories/` | `tests/envelope_smoke.mjs` 记忆冲突断言；`tests/mock_409_smoke.mjs` | 复跑✓（mock 套件级）；真实后端 2026-12-25 9/9 |
| 1.3 | `ProposalCard` 409 优先读响应体 `status`，不额外 GET `/assistant/proposals/` | `tests/envelope_smoke.mjs` 提案断言；`tests/mock_409_smoke.mjs` | 复跑✓（mock 套件级）；真实后端 2026-12-25 9/9 |
| 1.4 | `useAssistantSession.send` 优先按 `reason === "budget_exceeded"` 分流，缺失回落 `/费用|预算/`；预算 409 切 budget 提示，忙碌 409 仍提示上一轮进行中 | `tests/mock_409_smoke.mjs` budget 断言；`tests/envelope_smoke.mjs` | 复跑✓（mock 套件级）；真实后端 2026-12-25 9/9 |
| 2.1 | `npx tsc -b` 与 `npx oxlint src` 全通过 | tasks 2.1 内联 | 历史 |
| 2.2 | mock 模式：提案过期、记忆冲突、预算耗尽三处 409 行为不回退 | `tests/mock_409_smoke.mjs` | 复跑✓（73.6s，exit 0） |
| 2.3 | 真实后端：三处 409 优先走响应体字段、回查不再触发（断言附加字段与请求次数） | `tests/envelope_smoke.mjs` + `tests/smoke_error_envelope.py`（已登记 `smoke:backend` runner，`SUITES` 23 项） | 复跑✓（真实后端 2026-12-25 9/9，`test-results/archive-audit-backend-registered.log`） |

### 1.3 2026-11-14-frontend-play-gen-params（6 条）

| 任务 | 事后验收标准 | 现有证据 | 核实状态 |
|---|---|---|---|
| 1.1 | 创作首页按 `capabilities.gen_params` 渲染可选项、切模型收敛当前值、失效值回落首项；`aiModelApi.creationList()` 调 `GET /ai-models/creation/` | tasks 1.1 内联；`tests/gen_params_smoke.mjs` | 复跑✓（8.3s，套件级） |
| 1.2 | 模型列表未就绪（访客未认证 / 404 / 空列表）时选择器占位「登录后可选」、不渲染空参数胶囊、不报错；guest 打开 `/create` 无异常 | tasks 1.2 内联；`tests/gen_params_smoke.mjs` | 复跑✓（套件级） |
| 1.3 | 「更多设置」透传 `model/createType/style/aspect/duration/count` 到 `/plays/new`，完整表单按 query 预填（2026-11 改版后为「项目设置」折叠面板 + 内联参数条，`/plays/new` 重定向 `/create`；2026-12-25 复跑覆盖当前形态） | tasks 1.3 内联；`tests/gen_params_smoke.mjs` | 复跑✓（套件级） |
| 2.1 | `PlayPayload.gen_params` + 创建 payload 带 `{create_type,style,aspect_ratio,duration,count}`；创建后详情读回；不带 → `{}` | tasks 2.1 内联；`tests/gen_params_smoke.mjs` | 复跑✓（套件级） |
| 3.1 | `npx tsc -b` 与 `npx oxlint src` 全通过 | tasks 3.1 内联 | 历史 |
| 3.2 | 真实后端：创作首页列出模型、切模型选项收敛；创建 Play 读回 gen_params | `tests/gen_params_backend_smoke.mjs` + `tests/smoke_gen_params.py`（已登记 `smoke:backend` runner，`SUITES` 23 项） | 复跑✓（真实后端 2026-12-25 12/12，`test-results/archive-audit-backend-registered.log`） |

### 1.4 2026-11-14-frontend-provider-model-discovery（18 条）

| 任务 | 事后验收标准 | 现有证据 | 核实状态 |
|---|---|---|---|
| 1.1 | `gatewayApi.providerModels(id)` → GET `/ai-gateway/providers/${id}/models/` 返回 `{source, models, existing}` | `tests/provider_discovery_smoke.mjs`（真实后端） | 历史（最近真实后端 2026-12-24 23/23） |
| 1.2 | `importProviderModels(id, modelNames?)` → POST `.../models/import/`，body `{model_names}`（缺省导入全部未导入），返回 `{imported, skipped}` | 同上 | 同上 |
| 1.3 | 类型 `ProviderModelsResult`、`ProviderModelOption`、`ImportModelsResult` 与后端字段一致 | `src/types/api.ts`；`npx tsc -b` | 历史 |
| 2.1 | ProviderCard 操作区「获取模型」按钮（provider 已保存后可用） | `provider_discovery_smoke.mjs` 4.1/4.2 | 历史（最近 2026-12-24 23/23） |
| 2.2 | ModelDiscoveryModal 打开即调 `providerModels(id)`，列表展示 model_name/display_name/model_type，`existing` 置灰「已导入」 | 同上 | 同上 |
| 2.3 | 来源标签：`live`「实时拉取」绿 Tag、`static`「内置清单」灰 Tag | 同上 | 同上 |
| 2.4 | 勾选（antd Table rowSelection，默认全选未导入项）+「导入所选」 | 同上 4.3/4.4 | 同上 |
| 2.5 | 导入成功 `已导入 N 个，跳过 M 个（已存在）`，并刷新 provider.models | 同上 4.3/4.4 | 同上 |
| 3.1 | ProviderFormModal 按适配器动态显示 base_url/api_key extra 提示（`fieldExtra` 纯函数） | 同上 4.5 | 同上 |
| 3.2 | `kling`：api_key 提示「填 access_key:secret_key（冒号分隔），用于签 JWT」 | 同上 4.5 | 同上 |
| 3.3 | `hailuo` / `minimax_tts`：base_url 提示「需带 ?GroupId=xxx，如 https://api.minimax.chat?GroupId=123」 | 同上 4.5 | 同上 |
| 3.4 | `custom_openai_image` / `custom_openai_tts` / `custom_openai`：提示「任意 OpenAI 兼容端点，填 base_url + api_key 即可」 | 同上 4.5 | 同上 |
| 4.0 | mock 层补 `/ai-gateway/providers/{id}/models/` 与 `/models/import/`（离线可演示） | `src/mock/routes.ts:1329,1375`（当前存在）；无专属 mock 套件断言 | 历史（仅代码存在性核实） |
| 4.1 | LLM 供应商显示「实时拉取」并列出后端返回的模型 | `provider_discovery_smoke.mjs` 4.1 | 历史（最近 2026-12-24 23/23） |
| 4.2 | 非 LLM（可灵）显示「内置清单」并列出 kling-v1 等 | 同上 4.2 | 同上 |
| 4.3 | 勾选导入后模型出现在供应商卡片模型列表与 ModelSelector | 同上 4.3 | 同上 |
| 4.4 | 重复导入同一模型显示「跳过」，不产生重复 AIModel | 同上 4.4 | 同上 |
| 4.5 | 表单切到 kling / hailuo 时提示文案正确显示 | 同上 4.5 | 同上 |

### 1.5 2026-11-25-frontend-play-assistant（21 条）

| 任务 | 事后验收标准 | 现有证据 | 核实状态 |
|---|---|---|---|
| 0.1 | prompt 键名 `outline_system` / `episode_script_system` / `storyboard_system`；`toPayload` 合并 `prompt_templates` 保留未注册键、留空删除；切换配方 resetFields；JSONEditor 外部值变化清错误 | tasks 0.1 内联；`tests/assistant_smoke.mjs` | 历史（套件级复跑✓ 40.6s） |
| 0.2 | `useRequest` 请求序号（只有最新请求写 data/error/loading）+ 卸载保护 | tasks 0.2 内联 | 历史 |
| 0.3 | GenerationConsolePage 轮询失败只显示可重试 Alert；首次加载区分 404 与其他错误并提供重试 | tasks 0.3 内联 | 历史 |
| 1.1 | `AssistantSession`、`AssistantMessage`（content blocks）、`AssistantProposal`、`AssistantEvent` 联合类型 | `src/types/assistant.ts`；`npx tsc -b` | 历史 |
| 1.2 | `src/api/assistant.ts`：sessions(create/list/get)、sendMessage、pollEvents(cursor, wait, signal)、cancel、proposals(list/apply/discard)；pollEvents timeout 35s | tasks 1.2 内联 | 历史 |
| 1.3 | mock 路由与脚本化事件序列；apply 更新 seed 资产版本；`tests/assistant_smoke.mjs` 13/13（2026-11-25） | tasks 1.3 内联 + `tests/assistant_smoke.mjs` | 复跑✓（40.6s；计数为历史 13/13） |
| 2.1 | `useAssistantSession`：加载会话、发送、cursor 轮询、事件归并、指数退避、AbortController、卸载清理 | tasks 2.1 内联 | 历史 |
| 2.2 | 运行中 `?session=` 续接并补收离开期间事件/提案/done；`assistant_smoke` 断言 | tasks 2.2 内联 | 复跑✓（套件级） |
| 3.1 | 会话工作台 `/studio/:playId` 三栏（结构导航/会话切换/新建/状态提示条/窄屏 tab）；路由仍保留 | `src/router/index.tsx` `studio/:playId`；tasks 3.1 内联 | 历史 |
| 3.2 | MessageList + ToolCallChip：纯文本渲染、工具调用默认折叠、aria-live | tasks 3.2 内联 | 历史 |
| 3.3 | TextDiff 行级 LCS，+/- 前缀 | tasks 3.3 内联 | 历史 |
| 3.4 | ProposalCard 按状态显示（PENDING/APPLIED/DISCARDED/STALE）；写入门禁；「应用并重做」二次确认；STALE 快捷重做 | tasks 3.4 内联 | 历史 |
| 3.5 | Composer Enter 发送 / Shift+Enter 换行；运行中显示「停止」调 cancel；409 提示上一轮还在进行 | tasks 3.5 内联 | 历史 |
| 4.1 | PlayDetail / GenerationConsole / 审核弹窗「创作助手」入口（`/studio/:playId`）；应用后刷新宿主数据 | tasks 4.1 内联 | 历史 |
| 4.2 | PAUSED_AT_* 应用成功后提示需在审核面板点「通过」 | tasks 4.2 内联 | 历史 |
| 5.1 | 助手模型 Select（只列 supports_tools 为真的 LLM）+ 助手降级链 | tasks 5.1 内联 | 历史 |
| 5.2 | 助手预算表单 max_cost / max_iterations / max_tool_calls | tasks 5.2 内联 | 历史 |
| 5.3 | Prompt Tab 新增 `assistant_system` | tasks 5.3 内联 | 历史 |
| 6.1 | `npx tsc -b` 与 oxlint 通过 | tasks 6.1 内联 | 历史 |
| 6.2 | 真实后端：`tests/smoke_assistant.py` + `tests/assistant_backend_smoke.mjs` 12/12（2026-11-25） | tasks 6.2 内联；最近 `smoke-backend.jsonl` 2026-12-19 24/24 | 历史（最近真实后端 2026-12-19 24/24；2026-12-25 未重跑） |
| 6.3 | 键盘可完成全部操作；`tests/assistant_smoke.mjs` 13/13 | tasks 6.3 内联 | 复跑✓（套件级） |

### 1.6 2026-12-01-frontend-billing-wallet-consumption（22 条）

| 任务 | 事后验收标准 | 现有证据 | 核实状态 |
|---|---|---|---|
| 1.1 | `Wallet`、`WalletEntry`、`WalletEntryType`、`WalletEntryStatus`、`WalletAdjustPayload`、`WalletAdjustResult`、`ProviderSource`、`FailoverNodePricing` 类型 | `src/types/models.ts`；`npx tsc -b` | 历史 |
| 1.2 | `src/api/wallet.ts`：`my()` → GET `/wallet/`；`adminList()` → GET `/admin/wallets/`（fetchAll 翻页）；`adjust(user,{amount,note})` → POST `/admin/wallets/{user}/adjust/`；管理员入口仅 `is_platform_admin` 渲染 | tasks 1.2 内联；`tests/billing_smoke.mjs` | 复跑✓（套件级 14.0s） |
| 1.3 | `client.ts` 计费错误识别：`reason="insufficient_points"`、`code 4001`、HTTP 402（保留顶层 needed/balance）；4029/daily_render_* 先于通用 402；409+quota_exceeded 独立；`normalizeEnvelopeError` 保留 code | tasks 1.3 内联；`billing_smoke` + `billing_backend_smoke` | mock 复跑✓；真实后端最近 2026-12-24 48/48 |
| 2.1 | 钱包页：余额卡 + 流水表（时间/类型/金额/余额快照/引用备注）、>20 条分页、空态、刷新/重试、用户菜单入口；当前 `/wallet` 重定向到 `/settings?tab=wallet` | `src/router/index.tsx:79`；`tests/billing_smoke.mjs` | 复跑✓（套件级） |
| 2.2 | 金额 分 → ¥（÷100，两位小数）并标「积分为分」；hold/fee/负 adjust 减号危险色，grant/settle/refund 成功色；整数分换算无浮点误差 | `tests/billing_smoke.mjs` | 复跑✓（套件级） |
| 2.3 | 充值占位 Alert「暂未接入在线充值，请联系平台管理员发放」，无假充值按钮（按钮数 0） | `tests/billing_smoke.mjs` | 复跑✓（套件级） |
| 2.4 | 未登录访问 `/wallet` 自动打开登录浮层 `openAuth('scan','/wallet')` 并提供登录按钮；全局 401 拦截不变 | `tests/billing_smoke.mjs` | 复跑✓（套件级） |
| 3.1 | 同步写操作捕获计费错误：`BillingErrorContent` 展示「积分不足，需要 X 分，当前余额 Y 分，请充值后重试」+「查看钱包」；不自动重试；真实后端 402 code=4000 按 reason 识别 | `billing_smoke` + `billing_backend_smoke` | mock 复跑✓；真实后端最近 2026-12-24 48/48 |
| 3.2 | 每日额度 4029 / `daily_render_*` 展示「今日渲染时长额度已用完…」；真实后端 202+FAILED TaskRecord 路径 + `BillingFailureTag` | 同上 | 同上 |
| 3.3 | 计费拒绝不进入假运行态：助手 402 后无 typing/无自动重试；生成拒绝以 FAILED 任务呈现；启动 toast「已提交启动，请在生成控制台查看任务状态」 | 同上 | 同上 |
| 4.1 | 管理员钱包页（当前 `/admin?tab=wallets`，原 `/admin/wallets` 重定向）仅 `is_platform_admin` 可见；普通用户直达提示「仅平台管理员可访问」；403 单独提示「无权限」 | `tests/billing_smoke.mjs` | 复跑✓（套件级） |
| 4.2 | adjust 表单 `InputNumber` 整数分、可正负、`precision={0}`；amount=0 与缺 note 校验；提交前提示写 adjust 流水与审计；成功刷新（mock 6800→7300、真实 1000→1500） | `billing_smoke` + `billing_backend_smoke` | mock 复跑✓；真实后端最近 2026-12-24 48/48 |
| 4.3 | 错误按后端文案：`data.errors` 优先于信封 detail；403/404/400 分别验证 | 同上 | 同上 |
| 5.1 | `FailoverSourceTag` 由 AIProvider `visibility` 推导：platform「平台按量计价」/ custom「我的渠道」；有 price_points 显示费率，缺失显示「服务费率未提供」，不猜 0 | `tests/billing_smoke.mjs` | 复跑✓（套件级） |
| 5.2 | `FailoverChain` 与 `ProviderCard` 标注来源；`price_points` 未当作已确认扣费 | tasks 5.2 内联 | 历史；未验证项（source/price_points 未进消费端点） |
| 5.3 | 来源映射收敛在 `FailoverSourceTag.sourceOfProvider` 单点，供 credentials 复用，无第二套 | tasks 5.3 内联 | 历史 |
| 6.1 | `src/mock/billing.ts` 覆盖 `/wallet/`、`/admin/wallets/`、adjust；`billingReject` 402/4001、402/4029、409 quota；403/404/400 + `data.errors`；`setUser/setBalance/setDailyExhausted` | `tests/billing_smoke.mjs` | 复跑✓（套件级） |
| 6.2 | `tests/billing_smoke.mjs` 31/31（2026-11-25）；`npx tsc -b --force`、`npm run lint`、`npm run build` 通过；membership 既有回归 19/19 + 45/45 | tasks 6.2 内联 | 复跑✓（套件 exit 0；31/31 为历史计数） |
| 7.1 | 真实后端：注册赠金 1000 分；hold → settle 差额退回/整额退回；余额不足不产生 hold；每日额度落 FAILED；助手 402 无用户消息/running；复测 402/code=4001、4029、异步 202+FAILED、adjust 文案 | `tests/billing_backend_smoke.mjs` + `tests/smoke_billing.py` | 历史（最近 2026-12-24 48/48；2026-12-25 未重跑） |
| 7.2 | 真实后端：管理员钱包列表（分页）与 adjust 落 adjust 流水 + `wallet_adjust` 审计；普通用户 adjust 403、未知用户 404、amount=0/缺 note 400；UI 门禁/菜单隐藏 | 同上 | 同上 |
| 7.3 | `price_points` / `source` 未由消费端点暴露 → 标未验证，不用 mock 冒充 | tasks 7.3 内联 | 未验证（原记录；2026-12-25 未复核） |
| 8.1 | 更新 `PROGRESS.md`；`skip_specs`；后端两件套 validate 通过 | tasks 8.1 内联 | 历史 |

### 1.7 2026-12-01-frontend-play-membership-consumption（22 条）

| 任务 | 事后验收标准 | 现有证据 | 核实状态 |
|---|---|---|---|
| 1.1 | `User.is_platform_admin: boolean`；移除/停用 `UserRole` 全局读取；登录/注册响应与 mock 用户同步 | tasks 1.1 内联；`tests/membership_identities.mjs` | 复跑✓（套件级） |
| 1.2 | `src/utils/permissions.ts` 重写：`canViewPlay`（active 成员）、`canWritePlay`（owner/editor）、`canManagePlay`（owner）；唯一来源 `Play.members`；平台管理员不绕过 | `membership_identities` | 复跑✓（76.5s，套件级） |
| 1.3 | 全量替换 `user.role === 'admin'` 为 `is_platform_admin`；`USER_ROLE_LABEL` → `MEMBER_ROLE_LABEL` | tasks 1.3 内联 | 复跑✓（套件级） |
| 1.4 | 清除 `authorized_users`；`Play.members[]`；`frozen_reason` 以 4003 / 审核快照展示 | tasks 1.4 内联 | 历史 |
| 1.5 | `grep -rn "authorized_users\|user.role\|UserRole" src` 无业务残留 | tasks 1.5 内联（2026-11-25 复跑零命中） | 历史 |
| 2.1 | `src/api/plays.ts`：members/invite/removeMembers/myInvitations/acceptInvitation/transferOwnership；删除 authorize/revoke；`unwrapDataList` 兼容双层信封 | `membership_smoke` + `membership_backend_smoke` | mock 复跑✓；真实后端最近 2026-12-24 45/45 |
| 2.2 | `PlayAccessPage` 重写：成员表、邀请表单（角色仅 editor/viewer）、移除确认（owner 不可移除）、错误展示（429/409/403） | `membership_smoke` + `membership_identities` | 复跑✓（套件级） |
| 2.3 | 我的待接受邀请列表 + 接受动作；接受后刷新可访问作品列表与状态；owner 邀请显示「接受转让」 | 同上 | 复跑✓（套件级） |
| 2.4 | 转让：owner 从 active editor 选择；界面明确「对方接受后才生效」；发起时不改本地 owner | 同上 | 复跑✓（套件级） |
| 2.5 | 邀请按 user ID 输入并说明后端暂无用户搜索端点 | 同上 | 复跑✓（套件级） |
| 3.1 | 管理员审核工作台：GET `/admin/plays/{id}/review/` 只读快照（当前经 `/admin?tab=review`）；每次打开提示写审计；不用业务详情代替 | `membership_smoke` + `membership_backend_smoke` | mock 复跑✓；真实后端最近 2026-12-24 45/45 |
| 3.2 | 冻结/解冻 POST `.../freeze/`、`.../unfreeze/`，reason 必填；成功后刷新并展示 `frozen_reason` | 同上 | 同上 |
| 3.3 | 后端无管理员列全部剧端点 → 显式 play id 输入；不把空列表当无数据 | tasks 3.3 内联 | 历史 |
| 3.4 | 冻结提示：识别 403 + 业务码 4003 + `reason=play_frozen`；展示冻结原因并禁用重复提交 | `membership_smoke` | 复跑✓（套件级） |
| 4.1 | mock 用户 `is_platform_admin`；seed 带 members；members/invitations/transfer/freeze/review 路由；删除 authorize/revoke 与 `authorized_users` | `membership_smoke` | 复跑✓（套件级） |
| 4.2 | mock 覆盖：邀请未接受无权限、接受生效、移除、过期 409、上限 429、冻结 4003；`membership_smoke.mjs` 19/19 | tasks 4.2 内联 | 复跑✓（21.7s，套件 exit 0；19/19 为历史计数） |
| 4.3 | 五身份浏览器回归；`membership_identities.mjs` 45/45；`npm run build` / `npm run lint` 通过 | tasks 4.3 内联 | 复跑✓（76.5s，套件 exit 0；45/45 为历史计数） |
| 5.1 | 真实后端：owner 邀请 editor/viewer → 接受 → 权限矩阵；移除后成员行 removed、提案 STALE、读写拒绝、审计 member_remove；reaccept 修复后 200 | `tests/membership_backend_smoke.mjs` + `tests/smoke_membership.py` | 历史（最近 2026-12-24 45/45；2026-12-25 未重跑） |
| 5.2 | 真实后端：转让发起后 `created_by` 不变 + `ownership_transfer_request` 审计；接受后 owner 变更、审计、旧 owner 降 editor 仍可写 | 同上 | 同上 |
| 5.3 | 真实后端：管理员 `/plays/` 为空、业务详情 404；审核/冻结/解冻可用并写审计；冻结后 start/publish 403+4003；前端提示正确 | 同上 | 同上 |
| 5.4 | 回写本变更与 `PROGRESS.md`；证据 `tests/smoke_membership.py` + `tests/membership_backend_smoke.mjs` 45/45（2026-11-25） | tasks 5.4 内联 | 历史 |
| 6.1 | 更新 `PROGRESS.md`；`skip_specs` 暂保留 | tasks 6.1 内联 | 历史 |

### 1.8 2026-12-05-frontend-creator-mvp-flow-consumption（71 条）

> 2026-12-25 复跑：首次在 20e 段 `ui-model-blocker-manage-recipes-navigates`（line 1128）失败——断言 `waitForURL(/\/agent-configs/)` 是 phase1 前旧路由，现 `PlayDetailPage.tsx:501` 的 `onOpenRecipes` 跳 `/settings?tab=assistant&sub=agent-configs`。已把断言改为校验 `pathname === '/settings'` 且 `tab=assistant`、`sub=agent-configs`，并把 `creator_flow_smoke.mjs` 登记进 `scripts/smoke_mock.mjs` 的 `ALL_MOCK_TESTS`（`npm run smoke` 仍只跑 `CORE_TESTS`；`smoke:all` 覆盖）。修复后 `node scripts/smoke_mock.mjs --test creator_flow_smoke.mjs` 通过（153.6s，日志 `test-results/archive-audit-mock-creator-rerun.log`）。
> 真实后端最近记录：`creator_flow_backend_smoke` 2026-12-19 51/51（`test-results/observability/smoke-backend.jsonl`）；2026-12-25 未重跑。视觉：历史 `test-results/visual-creator-flow*`（2026-12-02/12-03）；2026-12-25 未重跑。

| 任务 | 事后验收标准 | 现有证据 | 核实状态 |
|---|---|---|---|
| 0.1 | 六项决策确认记录写入 design D1 决策门 / Open Questions | tasks 0.1 内联 | 历史 |
| 0.2 | 契约矩阵写入 design D2（12 端点请求/响应/信封/错误码/权限） | tasks 0.2 内联 | 历史 |
| 0.3 | 后端序列化器/views/tests 核对记录写入 design D2.5；确认无 mock 专属字段 | tasks 0.3 内联 | 历史 |
| 1.1 | `src/types/creatorFlow.ts` 字段对齐 design D2.5；`npx tsc -b` 通过 | tasks 1.1 内联 | 历史 |
| 1.2 | `src/api/flow.ts`：get/run/importScript/getDraft/saveDraft；episode 为主键 id；`npx tsc -b` 通过 | tasks 1.2 内联 | 历史 |
| 1.3 | `flowErrorOf`/`flowErrorMessage` 保留顶层 reason/blockers/code；不吞 4001/4029/4003 | tasks 1.3 内联 | 历史 |
| 1.4 | `useCreatorFlow`：加载/运行/导入/保存/轮询/取消；切 play/episode 清旧状态；隐藏/卸载清理定时器 | tasks 1.4 内联 | 历史 |
| 1.5 | `PlayPayload.creator_flow` 透传；不写入 `gen_params` | tasks 1.5 内联 | 历史 |
| 1.6 | `npx tsc -b`、`npm run lint` 通过 | tasks 1.6 内联 | 历史 |
| 2.1 | mock flow 状态机：五步初始、202→running→done、failed→retry、stale、分集隔离；`creator_flow_smoke.mjs` 覆盖 | tasks 2.1 内联 | 复跑✓（2026-12-25） |
| 2.2 | mock 覆盖 11 个错误分支（D-020 后 `no_tts_model`/`no_voice` 按 12.6 改为 warning 语义） | tasks 2.2 内联 | 复跑✓（同上） |
| 2.3 | mock 覆盖权限与计费：viewer 403、非成员 404、匿名 401、冻结 4003、4001/4029/quota 409 | tasks 2.3 内联 | 复跑✓（同上） |
| 2.4 | mock 覆盖 auto_advance true/false、成本有价/无价、BGM 缺失 warning | tasks 2.4 内联 | 复跑✓（同上） |
| 3.1 | 新建页「创作方式」Radio（默认五步向导）；桌面 + 移动截图 | tasks 3.1 内联；`test-results/visual-creator-flow/` | 历史（视觉未重跑） |
| 3.2 | 五步向导创建发 `creator_flow=true`；旧自动流程不发/发 false；显式值不被覆盖；真实后端验证 | `creator_flow_smoke.mjs` + `creator_flow_backend_smoke.mjs` | 复跑✓（mock 2026-12-25）；真实后端最近 2026-12-19 51/51 |
| 3.3 | 创建成功后进入流程视图（`/plays/{id}` 流程 Tab）；不依赖前端 `ensureEpisodes` | 同上 | 复跑✓（mock 2026-12-25） |
| 3.4 | 旧自动流程回归：请求形状/跳转/既有流水线入口不变 | `gen_params_smoke.mjs` 等 | 复跑✓（`gen_params_smoke` 2026-12-25；`creator_flow_smoke` 2026-12-25） |
| 4.1 | PlayDetailPage「创作流程」Tab + `?tab=flow` 深链；截图 | tasks 4.1 内联 | 历史 |
| 4.2 | 五步步骤条（script/cast/storyboard/assets/compose）状态、stale、当前步骤；`flow-five-steps-order` | tasks 4.2 内联 | 历史 |
| 4.3 | 步骤面板渲染 `status/stale/ready/blockers/warnings/next_action/artifacts/estimate`；CTA 映射 next_action | tasks 4.3 内联 | 历史 |
| 4.4 | 存在 running 时 2.5s 轮询、无 running 停止；run 202 后启动；卸载/切集取消；`ui-run-polls-to-done` | tasks 4.4 内联 | 历史（2026-12-25 日志可见该断言 PASS） |
| 4.5 | 分集选择默认第一集；切换后重新 GET flow；旧响应不写入新视图；`episode-switch-state-isolated` | tasks 4.5 内联 | 历史 |
| 4.6 | `auto_advance=true` 只读提示与运行按钮禁用；`false` 才启用逐步运行 | tasks 4.6 内联 | 历史 |
| 5.1 | 剧本面板展示当前版本/来源/场数/角色数/文本长度；无剧本显示生成/导入入口 | tasks 5.1 内联 | 历史 |
| 5.2 | 生成大纲/生成剧本/重新生成/失败重试按 next_action 调 run，202 后轮询；force 仅 stale | tasks 5.2 内联 | 历史 |
| 5.3 | 导入剧本 textarea 提交 import，201 展示 draft/scenes/version；`invalid_script` 逐条展示且保留输入 | tasks 5.3 内联 | 历史 |
| 5.4 | 结构化剧本编辑器（场景/节拍/角色映射）；保存带 `expected_version`；`ui-script-editor-opens-structured` | tasks 5.4 内联 | 历史（2026-12-25 日志可见该断言 PASS） |
| 5.5 | 409 `version_conflict` 提示并重新 GET draft；不覆盖本地输入，确认后基于新版本保存 | tasks 5.5 内联 | 历史 |
| 5.6 | 409 `scene_removal_conflict` 展示场号与删除影响，确认后 `confirm_remove=true` 重提；取消保留原稿 | tasks 5.6 内联 | 历史 |
| 5.7 | `invalid_draft`/`invalid_script` 只读展示原文与 blockers，不保存非法 draft | tasks 5.7 内联 | 历史 |
| 5.8 | 保存成功后 storyboard/assets/compose 显示 `stale=true` 与重新运行提示，不删除旧镜头/素材/成片 | tasks 5.8 内联 | 历史 |
| 6.1 | cast 面板展示角色、role、声线名、定妆图 id；显示 `no_script`/`no_characters`/`no_voice` blockers | tasks 6.1 内联 | 历史 |
| 6.2 | `no_characters` 手动补角色复用 CharacterList；成功后重新 cast，不重复建同名角色；`ui-cast-blocker-opens-character-list` | tasks 6.2 内联 | 历史（2026-12-25 日志可见该断言 PASS） |
| 6.3 | 声线选择 GET `/voice-profiles/` 只读；`voice_profile_id` 保存；`UNKNOWN` 不自动匹配；真实后端 voice-profiles 200 / 写 403 | tasks 6.3 内联 | 历史（真实后端 2026-12-19 51/51） |
| 6.4 | （D-020 后按 12.x 更新）`no_voice` 只 warning 不阻塞；逐角色展示缺失声线，补齐后重跑 cast/assets | tasks 6.4 内联 + 12.2/12.3 | 历史 |
| 6.5 | `reference_not_supported` warning 可重试，不把 cast 标 failed | tasks 6.5 内联 | 历史 |
| 7.1 | storyboard 面板场景数/镜头数/每场景镜头数 + `unassigned_dialogue`/`missing_dialogue_beats`/`shot_count_warning`/`duration_warning` | tasks 7.1 内联 | 历史 |
| 7.2 | warning refs 可点击跳转 EpisodeEditor 对应位置；`ui-warning-chip-deep-links-shot` | tasks 7.2 内联 | 历史（2026-12-25 日志可见该断言 PASS） |
| 7.3 | 「打开分镜编辑」深链 `/plays/:id/episodes/:episodeId`；返回后刷新 flow | tasks 7.3 内联 | 历史 |
| 7.4 | 单镜重做复用 `redo`(SHOT)/`batch-generate`/`retry-failed`；`ui-single-shot-redo-reuses-modal` | tasks 7.4 内联 | 历史（2026-12-25 日志可见该断言 PASS） |
| 7.5 | 重派任务展示 `input_summary.retry_of` 审计链；刷新后新任务高亮；`local_workbench_smoke` `retry-failed-marked-highlighted` | tasks 7.5 内联 | 历史 |
| 8.1 | assets 面板 image_count/audio_count/subtitle_ready/bgm_ready 与缺失 refs | tasks 8.1 内联 | 历史 |
| 8.2 | 缺失图片/配音按镜头号列出，点击跳转对应镜头；补齐后重跑 assets | tasks 8.2 内联 | 历史 |
| 8.3 | 成本估算 `image_calls/tts_seconds/llm_calls/cost_min/cost_max/currency/confidence`；`cost_min=null` 显示「暂无定价」不显示 0 | tasks 8.3 内联 | 历史 |
| 8.4 | `no_bgm` warning 只提示不阻塞；有 BGM 后重新运行 | tasks 8.4 内联 | 历史 |
| 8.5 | 失败子任务重派展示失败任务与重试入口；重复 run 不重复派发；`retry_of` 关联 | tasks 8.5 内联 | 历史 |
| 9.1 | compose 面板前置检查结果、`compose_incomplete` blockers 按类型分组 | tasks 9.1 内联 | 历史 |
| 9.2 | 运行 compose 202 后轮询；`active_task` 409 展示运行中；不重复派发 | tasks 9.2 内联 | 历史 |
| 9.3 | 成片预览与下载复用 asset download；`X-Artifact-Kind` 预览标注 | tasks 9.3 内联 | 历史 |
| 9.4 | `stale=true` 时「重新合成」带 force；旧成片保留到新版本 READY | tasks 9.4 内联 | 历史 |
| 10.1 | viewer 只读 flow，隐藏/禁用 run/import/draft 保存；直接 403 有明确提示 | tasks 10.1 内联 | 历史 |
| 10.2 | 非成员/移除用户 404、匿名 401；不泄露短剧内容 | tasks 10.2 内联 | 历史 |
| 10.3 | 冻结 403/4003：全流程写按钮禁用，展示冻结原因；不反复 toast | tasks 10.3 内联 | 历史 |
| 10.4 | `active_task` 409 展示运行中并轮询，不显示失败、不重复派发 | tasks 10.4 内联 | 历史 |
| 10.5 | 计费 402/4001、402/4029、409/quota_exceeded 展示 needed/balance、当日额度、并发上限；不自动重试 | tasks 10.5 内联 | 历史 |
| 10.6 | 错误统一读取顶层 `reason/blockers`；未知 reason 回退 msg；blocker 提供可执行 CTA | tasks 10.6 内联 | 历史 |
| 11.1 | `tests/creator_flow_smoke.mjs` 通过（历史 73/73，2026-12-03） | tasks 11.1 内联；`test-results/archive-audit-mock-creator-rerun.log` | 复跑✓（2026-12-25，修复 line 1128 旧路由断言后 153.6s 通过） |
| 11.2 | `tests/creator_flow_backend_smoke.mjs` 通过（历史 42/42 → 51/51）；契约差异记入 design D2.6 | tasks 11.2 内联；最近 2026-12-19 51/51 | 历史（2026-12-25 未重跑） |
| 11.3 | 视觉审计桌面 1440×900 + 移动 390×844 + manifest（`test-results/visual-creator-flow*`） | tasks 11.3 内联 | 历史（2026-12-25 未重跑） |
| 11.4 | `npm run smoke` 相关套件通过（历史 6/6） | tasks 11.4 内联；`creator_flow_smoke.mjs` 已登记 `ALL_MOCK_TESTS` | 历史（2026-12-25 未重跑全量；`creator_flow_smoke` 单套件复跑✓） |
| 11.5 | `npm run gate -- --change frontend-creator-mvp-flow-consumption --require-complete` 通过（历史 63/63） | tasks 11.5 内联 | 历史 |
| 11.6 | `npm run gate:full` 通过（tsc/lint/build/openspec validate） | tasks 11.6 内联 | 历史 |
| 11.7 | 三态记录：mock 验证 / 真实后端验证（42/42→51/51）/ 未验证（真实 local worker、真实 LLM/图像/TTS/FFmpeg，owner 后端属主） | tasks 11.7 内联 | 历史 |
| 12.1 | 契约同步 `tts_enabled` 等；`openspec validate --all` 通过 | tasks 12.1 内联 | 历史 |
| 12.2 | 类型与 mock TTS 可选化：cast 无声线→done + `no_voice` warning；TTS 关闭 `tts_seconds=0`；`tts_failed` 可恢复 | tasks 12.2 内联 | 历史 |
| 12.3 | UI blocker/warning 分流：`no_voice`/`no_tts_model`/`unassigned_dialogue` warning chip；`missing_audio` 显示静音合成；截图 | tasks 12.3 内联；`test-results/visual-tts-*` | 历史（视觉未重跑） |
| 12.4 | `tts_enabled` 展示与开关（PlaySettingsDrawer「启用配音」）；PATCH 合并完整 `gen_params` 保留 `auto_advance` | tasks 12.4 内联 | 历史 |
| 12.5 | 成本与恢复：`tts_seconds` 关闭为 0；`tts_failed` warning 与重试/关闭 TTS 两条恢复路径 | tasks 12.5 内联 | 历史 |
| 12.6 | 既有 smoke 更新：`no-voice-warns-after-cast`、`no-tts-model-warning-assets-proceed`、`tts-disabled-silent-compose` 等 | tasks 12.6 内联 | 复跑✓（2026-12-25） |
| 12.7 | 真实后端 smoke：`smoke_creator_flow.py` + `creator_flow_backend_smoke.mjs` 51/51；三态记录 | tasks 12.7 内联；最近 2026-12-19 51/51 | 历史（2026-12-25 未重跑） |
| 12.8 | 门禁与台账：`gate:full`、`gate --require-complete`、视觉 6 张（desktop/mobile manifest 2/2） | tasks 12.8 内联 | 历史 |

## 2. B 档：2026-11-01-frontend-public-landing（15 条，归档例外）

> 归档例外原文见 [tasks.md](../../openspec/changes/archive/2026-11-01-frontend-public-landing/tasks.md#L33-L40)：公开区实现已从当前代码下线（`src/router/index.tsx` 无 `/explore`、`/watch/:playId`；`src/api/public.ts`、`src/types/public.ts`、`src/mock/public.ts` 不存在；`src/pages/public/` 仅余样式/主题工具）。5.2/5.3 无验收对象，不勾选为通过。

| 任务 | 事后验收标准 | 现有证据 | 核实状态 |
|---|---|---|---|
| 1.1 | `src/types/public.ts`：PublicPlay、PublicPlayDetail、PublicStats、分页结果 | 归档例外（对象已下线） | 下线 |
| 1.2 | `src/api/public.ts`：独立 axios 实例（无 token、401 不跳转、mock 走 mockAdapter）；plays.list/get/stats | 归档例外 | 下线 |
| 1.3 | `src/mock/public.ts`：PUBLISHED 短剧公开数据，支持 genre/search/ordering/page，未发布 404 | 归档例外 | 下线 |
| 1.4 | `publicTheme.ts`：题材 → 渐变色映射；海报占位 | 归档例外 | 下线 |
| 2.1 | PublicLayout：顶部导航（透明→滚动白底、已登录「进入工作台」）、页脚、跳到主要内容 | 归档例外 | 下线 |
| 2.2 | router 新增 `/`、`/explore`、`/watch/:playId`；删除 index → /plays 重定向 | 归档例外 | 下线 |
| 2.3 | safeRedirect 默认 `/plays`；后台 Logo 链接到 `/` | 归档例外 | 下线 |
| 3.1 | 首屏：价值主张、CTA（登录态区分）、题材 chip、精选轮播（悬停/聚焦暂停，减少动效不自动播放） | 归档例外 | 下线 |
| 3.2 | 数据条（失败或为 0 时隐藏） | 归档例外 | 下线 |
| 3.3 | 作品精选：题材 tab + 海报网格（≤10）+ 查看全部；空态 | 归档例外 | 下线 |
| 3.4 | 平台能力 6 卡、生产流程 7 步时间线（标注审核点）、创作助手示意、底部 CTA | 归档例外 | 下线 |
| 4.1 | PosterCard：9:16、集数角标、播放量（>0 时）、键盘可访问 | 归档例外 | 下线 |
| 4.2 | `/explore`：搜索（防抖）、题材 chip、排序、URL 同步、加载更多、空态/无结果/错误态 | 归档例外 | 下线 |
| 4.3 | `/watch/:playId`：播放器、选集（`?ep=`、aria-current）、简介、角色、同题材推荐、404 | 归档例外 | 下线 |
| 5.1 | `npx tsc -b`、oxlint、vite build 通过 | tasks 5.1 内联（历史） | 下线（当时静态门记录；当前无验收对象） |

## 3. C 档：5 个基建 change（历史债登记，137 条）

> 这 5 个 change 只有统一的 2026-11-14 回填注记（“手测项经 mock 模式与 `tests/browser_smoke.mjs` 验证；对接真实后端的项在 2026-11-03/2026-11-11 联调中验证（见 shortplayweb 前端记忆：信封解封、start 链路 6/6）”）。`test-results/` 无 2026-11 日志，且注记引用的“shortplayweb 前端记忆”已在 2026-12-06 清空（见 `MEMORY.md`）——**证据不可追溯**。以下只登记关键页面/路由任务的事后标准与当前形态，其余 UI 实现细项统一标 `未验证`，不逐条硬凑。

| change | 任务 | 关键任务事后验收标准（当前形态） | 现有证据 | 核实状态 |
|---|---|---|---|---|
| [foundation](../../openspec/changes/archive/2026-11-14-frontend-foundation/tasks.md) | 28 | 1.1–1.3 依赖/`@` 别名/proxy；2.1–2.4 `src/api/client.ts`+`auth.ts` 存在；3.1–3.3 `src/stores/authStore.ts` 存在；4.1–4.5 路由表 + ProtectedRoute；5.1–5.3 登录/注册（当前为 auth 浮层，路由表无 `/login`、`/register`）；6.1–6.4 `src/layouts/MainLayout.tsx`（phase1 已改导航）；7.1–7.2 类型文件；8.1–8.4 手测 | 2026-11-14 回填注记；`tests/browser_smoke.mjs`（真实后端页面级）；文件存在性 | 未验证（历史证据缺失）；当前文件/路由存在性已核对 |
| [admin-panel](../../openspec/changes/archive/2026-11-14-frontend-admin-panel/tasks.md) | 34 | 1.1–1.4 `/plays` 列表/搜索/筛选；2.1–2.6 创建（`/plays/new` → `/create`）、编辑；3.1–3.5 `/plays/:id` 详情 + TaskTree；4.1–4.6 `/plays/:id/episodes/:episodeId` 编辑；5.1–5.4 `/asset-library` → `/assets?tab=public`；6.1–6.4 `/voice-profiles` → `/assets?tab=voices`；7.1–7.5 手测 | 2026-11-14 回填注记；`browser_smoke.mjs`；phase1 路由迁移 | 未验证（历史证据缺失）；当前路由/页面存在（重定向后） |
| [agent-console](../../openspec/changes/archive/2026-11-14-frontend-agent-console/tasks.md) | 33 | 1.1–1.7 `/agent-configs` → `/settings?tab=assistant&sub=agent-configs`（`/agent-configs/:id` 保留）；2.1–2.6 `/ai-providers` → 管理员 `/admin?tab=ai-providers`、普通用户 `/settings?tab=providers`；3.1–3.6 `/console/:playId` 保留；4.1–4.5 审核弹窗（ReviewModal）；5.1–5.4 重做弹窗（RedoModal）；6.1–6.5 手测 | 2026-11-14 回填注记；`tests/correctness_smoke.mjs` 部分覆盖（审核/重做） | 未验证（历史证据缺失）；当前路由存在（重定向后） |
| [data-dashboard](../../openspec/changes/archive/2026-11-14-frontend-data-dashboard/tasks.md) | 25 | 1.x 供应商看板 → `/admin?tab=dashboard&view=provider`；2.x 费用看板 → `view=cost`；3.x 生产统计 → `view=production`；4.x 发布汇总 → `view=publication`；5.x 轮询/手测 | 2026-11-14 回填注记；phase1 `ia_shell_smoke` 覆盖看板嵌入 | 未验证（历史证据缺失）；当前由 admin hub 承载 |
| [common-components](../../openspec/changes/archive/2026-11-14-frontend-common-components/tasks.md) | 17 | 1.x `src/components/ui/` 基础组件（StatusBadge/EmptyState/ConfirmDialog/StatCard/ProgressRing）；2.x `src/components/asset/`（AssetPreview/ImageViewer/AudioWaveform）；3.x `src/components/tree/`（TaskTree/Timeline）；4.x Props 类型（`src/types/components.ts` 当前已不存在，类型随组件内联/迁移）；5.x `/dev/components` 路由保留 | 2026-11-14 回填注记；当前文件/路由存在性 | 未验证（历史证据缺失）；4.2 验收对象已演进 |

> 其余未列出的 C 档任务（共 137 条中的 UI 实现细项）：`未验证`（2026-11-14 回填注记，无逐条验收标准、无落盘证据）。不修改归档 tasks。

## 4. 本次审计发现（含已处置）

1. **`tests/creator_flow_smoke.mjs:1128` 旧路由断言失效（phase1 迁移遗漏）——已修复（2026-12-25）**：`waitForURL(/\/agent-configs/)` 期望旧路由，现 `onOpenRecipes` 跳 `/settings?tab=assistant&sub=agent-configs`（`src/pages/admin/plays/PlayDetailPage.tsx:501`）。该套件原先不在 `CORE_TESTS`/`ALL_MOCK_TESTS`，`npm run smoke` 不覆盖它，所以 phase1 的“旧路由断言迁移”未扫到。已把断言改为校验 `pathname === '/settings'` 且 `tab=assistant`、`sub=agent-configs`，并把 `creator_flow_smoke.mjs` 追加进 `scripts/smoke_mock.mjs` 的 `ALL_MOCK_TESTS`（`smoke:all` 覆盖；`smoke` 仍只跑 `CORE_TESTS`）。修复后 `node scripts/smoke_mock.mjs --test creator_flow_smoke.mjs` 通过（153.6s，日志 `test-results/archive-audit-mock-creator-rerun.log`）。
2. **`tests/envelope_smoke.mjs`、`tests/gen_params_backend_smoke.mjs` 未注册进 `scripts/smoke_backend_runner.mjs` 的 `SUITES`——已修复（2026-12-25）**：runner 的 `args` 第三参新增 seeder 打印的 `<NAME>_SEED {json}` 原文，`SUITES` 21 → 23 项，登记 `envelope_smoke`（seeder `smoke_error_envelope.py`，args `[fe, seed]`）与 `gen_params_backend_smoke`（seeder `smoke_gen_params.py`，args `[fe, user, password]`）。配套修复：① `tests/smoke_error_envelope.py` 补 owner 的 active `PlayMember` 行（2026-11-16 成员体系后必需，否则 `GET /plays/{id}/` 404）；② `tests/gen_params_backend_smoke.mjs` 同步当前创作页（内联参数条 + 项目设置折叠；旧 `.cr-composer`/`#cr-idea`/「更多设置」/`/plays/new` 已失效），新增「首页创建的 gen_params 采用所选模型参数」断言；③ `tests/envelope_smoke.mjs` 补 pageerror / HTTP≥400 诊断输出与失败时页面摘要。复跑结果：`envelope_smoke` 9/9、`gen_params_backend_smoke` 12/12（合并 `PASS 2/2`，0.6min，日志 `test-results/archive-audit-backend-registered.log`，`smoke-backend.jsonl` 已落盘）。
3. **11-14 回填注记引用的“shortplayweb 前端记忆”已失效**：2026-12-06 按“仓库是唯一事实来源”清空 memory，`2026-11-03/11-11 联调（信封解封、start 链路 6/6）` 无仓库内记录。
4. **第一代 14 个 change 全部没有 `evidence.md`**，`test-results/` 无 2026-11 日志；本审计不补造证据，只登记现状。
5. **归档 tag 缺口（2026-12-26 登记）**：第一代 14 个归档中 13 个没有 `<change-name>-archived` tag（仅 `2026-12-05-frontend-creator-mvp-flow-consumption` 有）：`2026-11-01-frontend-public-landing`、`2026-11-14-frontend-admin-panel`、`2026-11-14-frontend-agent-console`、`2026-11-14-frontend-common-components`、`2026-11-14-frontend-correctness-fixes`、`2026-11-14-frontend-data-dashboard`、`2026-11-14-frontend-error-envelope-consumption`、`2026-11-14-frontend-foundation`、`2026-11-14-frontend-play-gen-params`、`2026-11-14-frontend-provider-model-discovery`、`2026-11-25-frontend-play-assistant`、`2026-12-01-frontend-billing-wallet-consumption`、`2026-12-01-frontend-play-membership-consumption`。与 `archive-acceptance-audit-2026-12.md` §4.4 的 5 个合计 **18 个存量缺口**；白名单以 `scripts/quality_gate.mjs` 的 `LEGACY_ARCHIVE_TAG_MISSING` 为唯一事实源，不追溯补打；2026-12-26 起新归档由 `npm run gate` 检查「tag 存在且指向归档 commit」（见 `frontend-acceptance-guardrails`）。

## 5. 三态与未做事项

- **mock 验证**：A 档 8 个套件复跑全部通过——`correctness_smoke`（22.7s）、`mock_409_smoke`（73.6s）、`gen_params_smoke`（8.3s）、`billing_smoke`（14.0s）、`membership_smoke`（21.7s）、`membership_identities`（76.5s）、`assistant_smoke`（40.6s）、`creator_flow_smoke`（153.6s，修复 line 1128 旧路由断言后复跑）。日志：`test-results/archive-audit-mock-batch1.log`、`test-results/archive-audit-mock-batch2.log`、`test-results/archive-audit-mock-creator-rerun.log`。`provider_discovery_smoke` 无 mock 套件，仅真实后端。
- **真实后端验证**：2026-12-25 新登记并复跑 `envelope_smoke` 9/9、`gen_params_backend_smoke` 12/12（`test-results/archive-audit-backend-registered.log`）；其余真实后端套件 2026-12-25 未重跑，总览引用 `test-results/observability/smoke-backend.jsonl` 最近记录（membership 45/45 2026-12-24、billing 48/48 2026-12-24、provider_discovery 23/23 2026-12-24、creator_flow 51/51 2026-12-19、assistant 24/24 2026-12-19）。
- **视觉**：2026-12-25 未重跑；历史截图路径见 creator-mvp-flow 的 `test-results/visual-creator-flow*`、`test-results/visual-tts-*`。
- **归档 `tasks.md`**：未修改（原勾选与描述保持历史原样）。
- **C 档**：只做历史债登记与关键任务标准，未逐条补验收行。
- **归档 tag**：第一代 13 个无 tag 归档未补打（登记见 §4 第 5 条）。
