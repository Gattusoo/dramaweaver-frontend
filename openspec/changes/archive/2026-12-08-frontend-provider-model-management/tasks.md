# Tasks: 供应商模型管理前端消费（第一期）

> 契约以 design.md D2 矩阵为准；mock 不是契约。完成定义：`npm run gate -- --change frontend-provider-model-management --require-complete` + `gate:full` + `contract:check` + mock smoke + 隔离真实后端 smoke；UI 改动补视觉截图。三态记录（mock 验证 / 真实后端验证 / 未验证）。

## 1. 类型与 API 扩展

- [x] 1.1 `src/types/api.ts`：`ProviderModelOption` 增加 `suggested_model_type / suggested_protocol / model_type_source / confidence`；`ProviderModelsResult` 增加 `existing_models / models_truncated`；`ImportModelsResult` 增加 `failed / conflicts / warnings`；`ConnectionTestResult` 增加 `model_id / model_name / model_type / api_protocol / requires_confirm`；新增 `AdapterProtocolOption` 与 `AdaptersResult`（`families[]` 五类协议家族，含每协议 `types`；`protocols` 按 LLM/IMAGE/TTS/VIDEO/CUSTOM 的兼容视图）。验证：`npm run contract:check` PASS（AIProvider 19/19，2026-12-07）。
- [x] 1.2 `src/types/models.ts`：`AIModel` 增加 `api_protocol?: string | null`；`AIProvider` 增加 `api_protocol?: string | null` 与 `protocol_config?: Record<string,unknown> | null`。验证：`npx tsc -b --force` exit 0（2026-12-07）。
- [x] 1.3 `src/api/resources.ts`：`gatewayApi.providerModels` 类型扩展；`importProviderModels(id, models: {model_name, model_type, api_protocol?}[])`（新契约首选路径）；`aiModelApi.bulk(ids, action)`；`aiProviderApi.test(id, {model_id?, mode?, confirm_cost?})`；`gatewayApi.adapters()` 读取 `{count, families, protocols}` 五类家族形状（兼容旧 `{count, protocols}`）。验证：mock smoke `adapters-shape-five-families` PASS；真实后端 `adapters: 200 + 五类家族` PASS。

## 2. 获取模型弹窗重做（ModelDiscoveryModal；首版，已被 §9 统一抽屉取代）

> 2026-12-07 设计调整：发现与管理合并为 `ProviderModelDrawer`（§9）。本节记录首版实现历史，其中发现/类型/导入契约的行为要求仍由 §9 继承；`ModelDiscoveryModal.tsx` 已删除。

- [x] 2.1 类型分组锚点 + 「类型」列下拉：`suggested_model_type` 预选；`confidence=low` 标「低置信」tag；`model_type=null`（unknown）默认空白占位「— 请选择 —」且 checkbox 禁用，用户选择类型后才可勾选；不默认 LLM。验证：mock smoke `discover-unknown-type-disabled-until-selected` + `discover-low-confidence-tagged` PASS（48/48）。
- [x] 2.2 「协议」列展示 `suggested_protocol`（只读 + tooltip 解释 label 来自 adapters 端点）；`models_truncated=true` 时顶部提示「列表被截断（已达 200 上限）」。验证：mock smoke `discover-protocol-column` + `discover-truncated-notice` PASS。
- [x] 2.3 底部摘要条「选中 N / 已存在 M / 冲突 K」；`existing_models` 用于置灰（替代旧 `existing: string[]`），展示已有模型的 `model_type/api_protocol/is_active`；导入按钮禁用条件：选中数为 0 或存在未选类型的勾选行。验证：mock smoke `discover-existing-grayed` + `discover-import-disabled-empty-selection` PASS。
- [x] 2.4 conflicts 行：标红默认取消勾选（不参与提交），行内可展开查看 `existing vs requested` 差异（model_type + api_protocol），附「去管理模型删除旧项」跳转链接（打开 ModelManagementModal）。验证：mock smoke `discover-conflicts-row-render` + `discover-conflict-diff-existing-vs-requested` + `discover-conflict-jump-button` PASS。
- [x] 2.5 结果区：导入后展示 `imported/skipped/failed/conflicts/warnings` 五段；`legacy_default_type` 警告顶部 Alert（仅当用旧 model_names 路径——本期前端只发新契约，Alert 作为防御性展示保留）。验证：mock smoke `discover-result-five-sections` PASS。
- [x] 2.6 custom 属主（`canManage && !isAdmin`）：「获取模型」按钮置灰 + tooltip「自助发现/导入待后端开放（后端 5.6 另立 change）」。验证：mock smoke `discover-custom-owner-disabled` + `custom-owner-tooltip` PASS。

## 3. 管理模型弹窗（ModelManagementModal，新增；首版，已被 §9 统一抽屉取代）

> 2026-12-07 设计调整：管理弹窗并入 `ProviderModelDrawer`（§9）；`ModelManagementModal.tsx` 已删除。

- [x] 3.1 新增 `src/pages/console/ai-providers/ModelManagementModal.tsx`：该 provider 全部模型表格（model_name/display_name/model_type/api_protocol（缺省「继承 provider」）/is_active/参数列）+ checkbox 多选 + 批量操作栏（启用/停用/删除）。验证：mock smoke `mgmt-modal-render` PASS。
- [x] 3.2 批量 enable/disable：调 `POST /api/ai-models/bulk/` `{ids, action}`；幂等（重复启用不报错；响应 `updated` 含请求中存在的全部 id，views.py:210-222）；成功后刷新 provider.models。验证：mock smoke `mgmt-bulk-enable-disable-idempotent` PASS；真实后端 `bulk: disable/enable 幂等` PASS。
- [x] 3.3 批量 delete：直接发 bulk delete；bulk 响应 200 的 `blocked[{id, references}]` 按行 Alert 展示 `references[{config_id, config_name, field}]` 清单（field 如 `llm_model`/`llm_failover`/`assistant_models.small`），config 链接到 `/agent-configs/:id`；单条 DELETE 被引用才返回 409 `model_in_use`；成功删除的行即时移除。验证：mock smoke `mgmt-delete-model-in-use-references` + `mgmt-delete-unreferenced-removed` PASS；真实后端 `single delete: 409 model_in_use + references` PASS。
- [x] 3.4 「参数」列：渲染 `capabilities.parameters.fields` 的 key 列表（如 `voice_id, response_format, speed`）；hover tooltip 展示逐字段 `{type, default, enum 数（如有 values）}`；无 parameters 的模型显示「—」。验证：mock smoke `mgmt-parameters-column-render` + `mgmt-parameters-tooltip` PASS。
- [x] 3.5 custom 属主：「管理模型」按钮置灰 + tooltip（同 2.6）。验证：mock smoke `mgmt-custom-owner-disabled` PASS。

## 4. provider test 选模型（ProviderCard）

- [x] 4.1 测试按钮旁紧凑下拉：选项 = 「自动（默认）」+ 该 provider 的 active 模型（`is_active=true`）；选择后 `aiProviderApi.test(id, {model_id})`；不选发空。验证：mock smoke `test-model-selector-options` PASS。
- [x] 4.2 结果 Modal：展示 `success/latency_ms/error` + 回显 `model_name/api_protocol/model_type`；`no_model_for_provider_type` 展示「没有与默认类型匹配的启用模型，请先导入/启用」+ 单一「模型管理」入口（§9 合并）。验证：mock smoke `test-result-echo-render` + `test-no-model-guide-single-entry` PASS。
- [x] 4.3 `requires_confirm:true`（IMAGE/VIDEO 无 confirm_cost）：确认弹窗「本次测试会产生真实调用费用，确认继续？」确认后带 `confirm_cost:true` 重发。验证：mock smoke `test-requires-confirm-retry-with-confirm-cost` PASS；真实后端 `test: IMAGE 无 confirm_cost → requires_confirm` PASS。
- [x] 4.4 custom 属主：「测试连接」置灰 + tooltip（同 2.6）。验证：mock smoke `test-custom-owner-disabled` PASS。

## 5. 协议字段展示与编辑（ProviderFormModal）

- [x] 5.1 协议下拉数据源换成 `gatewayApi.adapters()` 的 `families`（五类协议家族，option label + 能力后缀，value 写 `api_protocol`；旧后端无 `families` 时兼容 `protocols` 分组）；字段 label 改为「协议」。验证：mock smoke `form-protocol-grouped-options` + `form-protocol-custom-family` PASS。
- [x] 5.2 编辑旧数据：`adapter_type` 值为 legacy alias（如 `kling/hailuo/gemini`）时，字段下显示「将归一为协议 xxx」迁移提示（前端保留本地 alias 映射兜底：后端 `to_representation` 只归一已存储 `api_protocol`，legacy provider `api_protocol=null` 时列表仍返回 null）；保存时只提交归一后的 `api_protocol`，不再提交 `adapter_type`。验证：mock smoke `form-alias-migration-hint` + `form-save-submits-normalized-protocol` + `form-edit-prefers-explicit-api-protocol` + `form-protocol-alias-map` PASS；真实后端 `provider write: 仅 api_protocol 创建（前端表单形态）` PASS。
- [x] 5.3 `protocol_config`：仅协议 = `openai_compat` 时显示 JSON 编辑框；其他协议隐藏且提交时清空。验证：mock smoke `form-protocol-config-openai-compat` + `form-protocol-config-hidden-other` PASS。
- [x] 5.4 前端按协议 `types` 预校验能力不匹配：`provider_type` 不在协议支持能力内时表单内报错不提交（如 `bfl_async` 仅 IMAGE 用于 LLM 供应商）；alias 归一一致性由单一字段保证（表单只提交归一后的 api_protocol，不再出现 protocol_conflict 组合）。验证：mock smoke `form-protocol-family-mismatch-prevalidate` PASS；真实后端 `protocol_capability_mismatch 400` PASS。
- [x] 5.5 模型行协议列（ProviderCard chip 或管理弹窗列）：`api_protocol` 有值展示，缺省显示「继承 provider」。验证：mock smoke `model-protocol-inherit-display` PASS。

## 6. mock 与 seed

- [x] 6.1 `src/mock/seed.ts`：补 unknown 类型模型（`model_type:null, confidence:none`）、低置信模型（`confidence:low`）、带 parameters 的 TTS 模型（`voice_id/response_format/speed` fields）、被引用模型（触发 model_in_use）、冲突模型种子（existing 类型 ≠ 导入请求类型）。验证：`npm run contract:check` PASS；mock 字段只含真实序列化器/视图字段。
- [x] 6.2 `src/mock/routes.ts`：发现响应带 suggested_* / existing_models / models_truncated 分支；导入响应带 imported/skipped/failed/conflicts/warnings；空 body 400 selection_required；bulk 端点；test 带 model_id 回显 + requires_confirm；adapters 分组端点；protocol_conflict 400。验证：mock smoke 48/48 PASS。

## 7. 测试与门禁

- [x] 7.1 新增 `tests/provider_management_smoke.mjs`（mock）：覆盖 2.1–5.5 所有断言；加入 `scripts/smoke_mock.mjs` 套件。验证：`node scripts/smoke_mock.mjs --test provider_management_smoke.mjs` PASS（58/58，2026-12-07；含导入 payload 必带 api_protocol、五类协议家族表单、协议值命中特殊填写提示、模型删除后测试下拉回退自动等类级回归）。
- [x] 7.2 新增 `tests/provider_management_backend_smoke.mjs`（隔离真实后端 API）+ `tests/provider_management_ui_backend_smoke.mjs`（真实浏览器 + 非 mock Vite）。验证：`npm run smoke:backend -- --test provider_management_backend_smoke.mjs --test provider_management_ui_backend_smoke.mjs` PASS（27/27 + 5/5，2026-12-07；UI 套件实测跨能力模型导入 payload 带 `openai_compat`、导入后刷新为已导入、custom 属主三按钮置灰）。
- [x] 7.3 视觉：统一模型工作台抽屉桌面 1440×900 + 移动 390×844 截图，manifest 2/2 PASS；`npm run gate` 颜色统计不回升。验证：`test-results/visual-provider-workbench/manifest.json` 2/2 PASS、`desktop__drawer.png` / `mobile__drawer.png`（2026-12-07）。
- [x] 7.4 `npm run gate:full` PASS（tsc/lint/build/索引/openspec validate）；`npm run contract:check` PASS。证据：`npm run gate:full` 运行时步骤全 ✓（WARN 仅存量颜色/归档警告，2026-12-07 复核修复后复跑）；`npm run contract:check` PASS（AIProvider 19/19）。
- [x] 7.5 `npm run gate -- --change frontend-provider-model-management --require-complete --require-evidence`；归档前 `bash scripts/gate_check.sh frontend-provider-model-management`。验证：gate PASS（45/45，WARN 仅存量项）；`gate_check.sh` 通过（gate + contract:check + gate:full + smoke 8/8，161.2s，2026-12-07，见 `evidence.md`）。

## 8. 依赖与 drift 注记

- [x] 8.1 tasks/proposal 登记：custom 属主自助依赖后端 tasks 5.6 另立 change（解除 IsAdminOnly）；后端读侧只归一已存储 `api_protocol`，legacy `adapter_type`（api_protocol=null）仍需前端本地 alias 兜底（design D8）；probe 第二期 `frontend-provider-probe-consumption` 依赖本期协议字段。验证：四件套齐全 + `npx openspec validate frontend-provider-model-management --type change --strict` PASS（2026-12-07）。

## 9. 统一模型工作台（ProviderModelDrawer，2026-12-07 用户确认的 Magpie 式改造）

> 设计来源：`docs/engineering/design-proposals/provider-model-workbench-redesign/option-a.html`（用户选定 A：状态分组列表 + 逐行添加/全部添加 + 单一「模型管理」入口）。参考 Magpie（yetone/magpie）的供应商上下文内模型管理；不改造供应商预设卡与 ProviderCard 信息层级（范围外）。

- [x] 9.1 新增 `src/pages/console/ai-providers/ProviderModelDrawer.tsx`：antd Drawer（桌面 820px / 移动 100%）身份头（名称/类型/归一协议/可见性/发现来源）+ 统计卡（已启用/已停用/可添加/冲突，点击筛选）+ 搜索 + 类型分段筛选 + 已启用/已停用/可添加/冲突分组 + 空态/加载/错误/截断提示。验证：mock smoke `drawer-identity-and-source`、`drawer-stats-initial`、`drawer-sections-active-available`、`drawer-search-filter`、`drawer-type-filter`、`drawer-stat-card-filter`、`drawer-truncated-notice` PASS（2026-12-07，套件 58/58）；桌面/移动截图 `test-results/visual-provider-workbench/{desktop,mobile}__drawer.png`。
- [x] 9.2 可添加模型：类型下拉（suggested 预选、low confidence 标「低置信」、unknown 空白且添加禁用、不默认 LLM）+ 逐行「+ 添加」+ 分组「全部添加」（跳过未选类型 unknown 并提示）；每项显式提交 `api_protocol`；导入结果五段（imported/skipped/failed/conflicts/warnings）；成功后刷新发现 + 父级 provider。验证：mock smoke `drawer-low-confidence-tagged`、`drawer-unknown-type-disabled-until-selected`、`drawer-unknown-type-enabled-after-select`、`drawer-add-one-payload-protocol`、`drawer-add-one-refreshes`、`drawer-add-all-count-excludes-unknown`、`drawer-add-all-skips-unknown`、`drawer-add-all-refresh-available`、`drawer-result-five-sections` PASS（2026-12-07）；真实后端 UI 套件 `ui-import-payload-includes-protocol` + `ui-import-cross-family-model-real-backend` PASS（fake-image-1 → IMAGE + openai_compat 落库）。
- [x] 9.3 已有模型：已启用/已停用分组、行内 Switch 启停、行内删除、checkbox 批量（底部批量条启用/停用/删除）、删除 409 `references` 清单链接 `/agent-configs/:id`、参数摘要 chip + tooltip。验证：mock smoke `drawer-bulk-disable`、`drawer-bulk-enable-idempotent`、`drawer-row-switch-toggle`、`drawer-delete-references`、`drawer-delete-unreferenced-removed`、`drawer-parameters-chip`、`drawer-parameters-tooltip` PASS（2026-12-07）。
- [x] 9.4 冲突：导入响应 conflicts 在「冲突」分组标红展示 existing vs requested；`legacy_default_type` Alert；「删除旧模型」执行 bulk delete（被引用展示 references；成功后冲突消失、模型回到可添加）。验证：mock smoke `drawer-conflict-diff` + `drawer-conflict-delete-old` PASS（2026-12-07）。
- [x] 9.5 `ProviderCard.tsx`：删除「获取模型」按钮，合并为单一「模型管理」；测试下拉与 `requires_confirm` 流程保留；custom 属主按钮置灰 + tooltip 更新为「自助管理待后端开放」。`AIProviderPage.tsx`：删除 `discovering` 状态与两弹窗渲染，改为单一抽屉；`no_model_for_provider_type` 引导只留「模型管理」入口。验证：mock smoke `drawer-entry-single-button`、`test-no-model-guide-single-entry`、`test-no-model-guide-opens-drawer`、`test-custom-owner-disabled`、`custom-owner-tooltip` PASS；真实后端 UI 套件 `ui-custom-owner-self-service-disabled` PASS（2026-12-07）。
- [x] 9.6 删除 `ModelDiscoveryModal.tsx` / `ModelManagementModal.tsx`；`providers.css` 以 `sp-prov-models-*` 替换 `sp-prov-disc-*` / `sp-prov-mgmt-*`，令牌不新增原始 hex/rgba，移动端单列。验证：`npm run gate` 颜色统计不回升（2026-12-07 WARN 仅存量 150 hex / 98 rgba）；桌面 1440×900 + 移动 390×844 抽屉截图见 `test-results/visual-provider-workbench/manifest.json`。
- [x] 9.7 测试迁移：重写 `tests/provider_management_smoke.mjs` 为抽屉选择器与交互（统计卡筛选、搜索、类型筛选、逐行添加、全部添加、冲突删除、批量、参数、test、协议表单、custom 属主）；`tests/provider_discovery_smoke.mjs` 注册进 `scripts/smoke_backend_runner.mjs`（`smoke_provider_discovery.py`，15/15 PASS）；`tests/provider_badges_smoke.mjs`、`tests/provider_management_ui_backend_smoke.mjs` 已迁移到「模型管理」入口与 Drawer。验证：`node scripts/smoke_mock.mjs --test provider_management_smoke.mjs` 61/61 PASS（2026-12-08 复跑 77.1s，新增发现来源回归）；`npm run smoke:all` 18/18 套件 PASS（529.6s，2026-12-07）。
- [x] 9.8 验证与证据：`npx tsc -b --force` exit 0；`npm run gate:full` PASS；`npm run contract:check` PASS（AIProvider 19/19）；`npm run visual` 16/16 + `npm run visual:diff` 52/52；隔离真实后端 API 27/27 + UI 5/5 + discovery 15/15；`npm run gate -- --change frontend-provider-model-management --require-complete --require-evidence` PASS（45/45）；`bash scripts/gate_check.sh frontend-provider-model-management` 通过（smoke 8/8）；`evidence.md` 已按三态口径更新；独立 reviewer 复核已执行并通过（findings 与处置见 `test-results/review-frontend-provider-model-management.md`）。

## 10. 五类协议家族适配（2026-12-07 后端契约核实后）

> 后端已把协议从「按能力拆分」统一为五类家族（`openai_compat/openai_responses/anthropic_messages/gemini_generate/custom`），`openai_compat` 一个协议覆盖 LLM/IMAGE/TTS/VIDEO；adapters 端点新增 `families[].protocols[].types`；读写两侧旧名统一归一。前端、mock、测试全部对齐。

- [x] 10.1 `src/types/api.ts`：`AdaptersResult` 增加 `families: AdapterFamily[]`（family/label/types/protocols[protocol,label,types]），`protocols` 降为可选兼容视图。验证：`npx tsc -b --force` exit 0（2026-12-07）。
- [x] 10.2 `ProviderFormModal.tsx`：`FALLBACK_PROTOCOLS`（12 实现，含 family label 与 types）、`PROTOCOL_ALIASES`（旧名/厂商名 → 五类）、`normalizeProtocol`（未知返回 undefined）、协议下拉优先 `families`、按 `protocolTypes` 预校验能力、`protocol_config` 仅 `openai_compat` 显示。验证：mock smoke `form-protocol-grouped-options`、`form-protocol-custom-family`、`form-protocol-image-selected`、`form-protocol-family-mismatch-prevalidate`、`form-protocol-config-openai-compat`、`form-protocol-config-hidden-other` PASS。
- [x] 10.3 `ProviderModelDrawer.tsx`：`importProtocolFor` 对跨能力导入回退 `openai_compat`（不依赖 provider 默认单能力协议）；`onChanged` 返回 Promise 且 `reloadAll` 等待双请求成功再提示；变更串行化防并发；批量仅作用于可见选中行。验证：mock smoke `drawer-add-one-payload-protocol`、`drawer-bulk-visible-only`、`drawer-refresh-awaits-reload` PASS；真实后端 `ui-import-cross-family-model-real-backend` PASS。
- [x] 10.4 `src/mock/routes.ts`：协议注册表重写（`PROTOCOLS`/`PROTOCOL_FAMILY_LABELS`/`adaptersPayload`）、`PROTOCOL_ALIASES` 与后端一致、`normalizeProtocolName`/`resolveProviderProtocol`/`protocolMatchesType`/`validateProviderProtocol`；PATCH 不再注入旧 `adapter_type`；引用清单补 `assistant_models.*`；bulk 启停替换对象而非原地修改。验证：mock smoke 58/58 PASS；真实后端 smoke 27/27 对照通过。
- [x] 10.5 测试对齐：`tests/provider_management_smoke.mjs`（58 检查）、`tests/provider_management_backend_smoke.mjs`（27 检查）、`tests/provider_management_ui_backend_smoke.mjs`（5 检查）全部改为五类家族断言。验证：三套件 PASS（2026-12-07）。
- [x] 10.6 文档同步：change 四件套（proposal/design/spec/tasks）移除旧协议名描述，`docs/engineering/codebase-index.md` 指向 `ProviderModelDrawer.tsx`。验证：`npx openspec validate frontend-provider-model-management --type change --strict` PASS（2026-12-07）。
- [x] 10.7 D-034 最终落地复验（2026-12-08）：后端发现实时拉取放开到 `openai_compat` 家族全部能力（responses/anthropic/gemini 仅 LLM；custom 家族静态）；`src/mock/routes.ts` 按协议家族判定 `source`（不再按 `provider_type === 'LLM'` 近似）；`tests/provider_management_smoke.mjs` 新增 `discover-source-openai-compat-image-live` / `discover-source-custom-family-static` 回归。验证：mock 套件 61/61 PASS（77.1s）；真实后端 `--test provider_discovery_smoke --test provider_management_ui_backend_smoke` 2/2 套件 PASS（5/5 + 15/15，1.0min）；`npx tsc -b --force` exit 0；`npm run index` 后 `npm run gate -- --change ... --require-complete --require-evidence` PASS（45/45）。
