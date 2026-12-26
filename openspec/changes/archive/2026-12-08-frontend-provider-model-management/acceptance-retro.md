# 回溯验收附录：2026-12-08-frontend-provider-model-management

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `5cff0e1`（tag `frontend-provider-model-management-archived`，feat commit `b8c274a`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动——`/ai-providers` 路由已由 phase1 迁移、`protocols.ts` 已由 `only-export-components-strict` 拆出，见 §4）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：46/46（`[x]`）。归档时 `tasks.md` 多数任务带 `验证：` 行，本次统一为可判定验收标准。
- 本次实际重跑：`provider_management_smoke`（mock，79.7s）、`provider_badges_smoke`（mock，5.3s）、`provider_management_backend_smoke`（真实后端 27/27）、`provider_management_ui_backend_smoke`（真实后端 5/5）、`provider_discovery_smoke`（23/23）、全量视觉 `--full` 62/62 + 基线 diff、`gate:full`、`contract:check`、`openspec validate --all` 38/0。
- 本次未重跑：review 原文复核、归档时 `gate_check.sh`、抽屉专属视觉截图重拍、`visual:diff` 逐条断言（归档时 52 条，当前 62 条基线通过）。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | `src/types/api.ts` `ProviderModelOption` 增 `suggested_model_type / suggested_protocol / model_type_source / confidence`；`ProviderModelsResult` 增 `existing_models / models_truncated`；tsc 通过 | 类型文件改动、tsc exit 0 | `gate:full` PASS（tsc）；`provider_management_smoke` PASS（79.7s，覆盖建议类型/已有模型/截断断言） | 复跑✓ |
| 1.2 | `src/types/models.ts` `AIModel` 增 `api_protocol?: string | null`；`AIProvider` 增 `api_protocol` 与 `protocol_config` | 类型文件改动、tsc exit 0 | `gate:full` PASS（tsc）；`provider_badges_smoke` PASS（5.3s） | 复跑✓ |
| 1.3 | `src/api/resources.ts`：`gatewayApi.providerModels` 类型扩展；`importProviderModels(id, models: {model_name, model_type, api_protocol?}[])` 新契约首选路径；`aiModelApi.bulk(ids, action)` | `resources.ts` 改动 | `provider_management_smoke` / `provider_management_backend_smoke`（27/27）/ `provider_management_ui_backend_smoke`（5/5）本次均 PASS | 复跑✓ |
| 2.1 | 类型分组锚点 + 「类型」列下拉：`suggested_model_type` 预选、`confidence=low` 标「低置信」、`model_type=null` 默认「— 请选择 —」 | mock `discover-*` 断言 | `provider_management_smoke` PASS | 复跑✓ |
| 2.2 | 「协议」列展示 `suggested_protocol`（只读 + tooltip）；`models_truncated=true` 顶部提示截断（200 上限） | mock 断言 | `provider_management_smoke` PASS | 复跑✓ |
| 2.3 | 底部摘要条「选中 N / 已存在 M / 冲突 K」；`existing_models` 置灰（含 `model_type/api_protocol/is_active`） | mock 断言 | `provider_management_smoke` PASS | 复跑✓ |
| 2.4 | conflicts 行标红默认取消勾选，行内展开 existing vs requested 差异，附「去管理模型删除旧项」跳转 | mock 断言 | `provider_management_smoke` PASS | 复跑✓ |
| 2.5 | 结果区展示 `imported/skipped/failed/conflicts/warnings` 五段；`legacy_default_type` Alert | mock 断言 | `provider_management_smoke` PASS | 复跑✓ |
| 2.6 | custom 属主（`canManage && !isAdmin`）「获取模型」置灰 + tooltip「自助发现/导入待后端开放」 | mock `discover-custom-owner-disabled` | `provider_management_smoke` PASS | 复跑✓ |
| 3.1 | 新增 `ModelManagementModal.tsx`：该 provider 全部模型表格（含 `api_protocol` 缺省「继承 provider」、`is_active` 等） | 新文件、mock 断言 | 该组件后续已被 `ProviderModelDrawer` 整合取代（见 9.6）；`provider_management_smoke` 重写后 PASS；只读核对当前无 `ModelManagementModal.tsx` | 复跑✓（对象已整合）/历史（原组件） |
| 3.2 | 批量 enable/disable 调 `POST /api/ai-models/bulk/` `{ids, action}`，幂等，成功后刷新 | mock 断言 | `provider_management_smoke` PASS（抽屉批量条）；`provider_management_backend_smoke` 27/27 | 复跑✓ |
| 3.3 | 批量 delete 直接发 bulk delete；200 的 `blocked[{id, references}]` 按行 Alert 展示 `references[{config_id, config_name, field}]` | mock 断言 | `provider_management_smoke` PASS；`provider_management_backend_smoke` 27/27 | 复跑✓ |
| 3.4 | 「参数」列渲染 `capabilities.parameters.fields` key 列表 + tooltip 逐字段 `{type, default, enum}` | mock 断言 | `provider_management_smoke` PASS（抽屉「参数」分组） | 复跑✓ |
| 3.5 | custom 属主「管理模型」置灰 + tooltip | mock `mgmt-custom-owner-disabled` | `provider_management_smoke` PASS（9.5/9.9 标准化后语义保留） | 复跑✓ |
| 4.1 | 测试按钮旁紧凑下拉：「自动（默认）」+ active 模型；选择后 `aiProviderApi.test(id, {model_id})`；不选发空 | mock 断言 | `provider_management_smoke` PASS；`provider_management_ui_backend_smoke` 5/5 | 复跑✓ |
| 4.2 | 结果 Modal 展示 `success/latency_ms/error` + 回显 `model_name/api_protocol/model_type`；`no_model_for_provider_type` 展示引导 | mock 断言 | `provider_management_smoke` PASS | 复跑✓ |
| 4.3 | `requires_confirm:true`（IMAGE/VIDEO 无 confirm_cost）确认弹窗后带 `confirm_cost:true` 重发 | mock 断言 | `provider_management_smoke` PASS | 复跑✓ |
| 4.4 | custom 属主「测试连接」置灰 + tooltip | mock `test-custom-owner-disabled` | `provider_management_smoke` PASS | 复跑✓ |
| 5.1 | 协议下拉数据源换 `gatewayApi.adapters()` 的 `families`（五类协议家族，label + 能力后缀，value 写 `api_protocol`；旧后端兼容 `protocols`） | mock 断言 | 只读核对 `protocols.ts` 承载 `FALLBACK_PROTOCOLS`/`PROTOCOL_ALIASES`/`normalizeProtocol`；`provider_management_smoke` PASS（含动态导入 `protocols.ts` 断言） | 复跑✓ |
| 5.2 | 编辑旧数据：legacy alias 显示「将归一为协议 xxx」迁移提示（保留本地 alias 兜底映射） | mock 断言 | `provider_management_smoke` PASS | 复跑✓ |
| 5.3 | `protocol_config`：仅 `openai_compat` 显示 JSON 编辑框，其他协议隐藏且提交清空 | mock `form-protocol-config-openai-compat` / `form-protocol-config-*` | `provider_management_smoke` PASS | 复跑✓ |
| 5.4 | 按协议 `types` 预校验能力不匹配（如 `bfl_async` 仅 IMAGE 用于 LLM 供应商时表单内报错不提交） | mock 断言 | `provider_management_smoke` PASS | 复跑✓ |
| 5.5 | 模型行协议列：`api_protocol` 有值展示，缺省显示「继承 provider」 | mock `model-protocol-inherit-display` | `provider_management_smoke` PASS | 复跑✓ |
| 6.1 | `src/mock/seed.ts` 补 unknown 类型模型、低置信模型、带 parameters 的 TTS 模型等种子 | seed 改动 | `provider_management_smoke` / `provider_badges_smoke` PASS（依赖这些种子） | 复跑✓（间接） |
| 6.2 | `src/mock/routes.ts` 发现响应带 suggested_* / existing_models / models_truncated；导入响应带 imported/skipped/failed/conflicts/warnings；空 body 400 `selection_required`；bulk 等 | `routes.ts` 改动 | `provider_management_smoke` PASS；`provider_management_backend_smoke` 27/27（真实后端同契约） | 复跑✓ |
| 7.1 | 新增 `tests/provider_management_smoke.mjs`（mock）覆盖 2.1–5.5 并按 9.7 重写为抽屉交互；加入 `scripts/smoke_mock.mjs` 套件 | mock 套件 PASS | `provider_management_smoke` 本次 PASS（79.7s，`retro-smoke-all.log`）；已在 `ALL_MOCK_TESTS` 注册 | 复跑✓ |
| 7.2 | 新增 `tests/provider_management_backend_smoke.mjs` + `tests/provider_management_ui_backend_smoke.mjs`（隔离真实后端） | 真实后端套件通过 | `smoke:backend` 全量：`provider_management_backend_smoke` 27/27 PASS、`provider_management_ui_backend_smoke` 5/5 PASS（`retro-smoke-backend-all.log`） | 复跑✓ |
| 7.3 | 视觉：统一模型工作台抽屉桌面 1440×900 + 移动 390×844 截图，manifest 2/2 PASS；`npm run gate` 颜色统计不回升 | `visual-provider-workbench/manifest` 2/2 | 全量视觉 `--full` 62/62 + 基线 diff PASS（`retro-ia-visual-full.log`）；抽屉专属截图未重拍；`npm run gate` 原始颜色 0 绕过 | 复跑✓（全路由） |
| 7.4 | `npm run gate:full` PASS；`npm run contract:check` PASS | gate:full 步骤全 ✓、contract PASS | 2026-12-25 `npm run gate:full` PASS、`npm run contract:check` PASS（`retro-ia-gate-full.log`、`retro-ia-contract.log`） | 复跑✓ |
| 7.5 | `gate --change ... --require-complete --require-evidence` 与 `bash scripts/gate_check.sh` 通过 | gate PASS、gate_check 通过 | 已归档 change 不再跑该门禁；`gate_check.sh` 未重跑 | 历史 |
| 8.1 | tasks/proposal 登记：custom 属主自助依赖后端 tasks 5.6 另立 change；后端读侧只归一已存储 `api_protocol` 等边界 | change 文档登记 | 文档文本未逐字复核（只读核对归档目录存在） | 历史 |
| 9.1 | 新增 `ProviderModelDrawer.tsx`：桌面 820px / 移动 100%，身份头 + 统计卡（已启用/已停用等） | 新文件 + mock 断言 | 只读核对 `src/pages/console/ai-providers/ProviderModelDrawer.tsx` 存在；`provider_management_smoke` PASS；`provider_management_ui_backend_smoke` 5/5 | 复跑✓ |
| 9.2 | 可添加模型：类型下拉（suggested 预选、low confidence 标「低置信」、unknown 空白且添加禁用、不默认 LLM）+ 逐行「+ 添加」+ 分组「全部添加」 | mock 断言 | `provider_management_smoke` PASS | 复跑✓ |
| 9.3 | 已有模型：已启用/已停用分组、行内 Switch 启停、行内删除、checkbox 批量条；删除 409 `references` 清单链接 `/agent-configs/:id`（现为 `/settings?tab=assistant&sub=agent-configs`） | mock 断言 | `provider_management_smoke` PASS；`/agent-configs` 链接已由 phase1 重定向保留（见 §4） | 复跑✓ |
| 9.4 | 冲突：导入响应 conflicts 在「冲突」分组标红展示 existing vs requested；`legacy_default_type` Alert；「删除旧模型」bulk delete 展示 references | mock 断言 | `provider_management_smoke` PASS | 复跑✓ |
| 9.5 | `ProviderCard.tsx` 删除「获取模型」按钮合并为「模型管理」；测试下拉与 `requires_confirm` 保留；custom 属主置灰 + tooltip 更新 | 组件改动 + mock 断言 | `provider_management_smoke` PASS（覆盖卡片按钮与下拉） | 复跑✓ |
| 9.6 | 删除 `ModelDiscoveryModal.tsx` / `ModelManagementModal.tsx`；`providers.css` 以 `sp-prov-models-*` 替换旧类，无新增原始色值，移动端单列 | 文件删除 + 样式改动 | 只读核对两旧组件不存在；`npm run gate` 原始颜色 0 绕过、import 分层 0 违规 | 复跑✓ |
| 9.7 | 测试迁移：重写 `provider_management_smoke.mjs` 为抽屉选择器与交互（统计卡筛选、搜索、类型筛选、逐行添加、全部添加、冲突删除、批量、参数摘要等） | 测试重写 | `provider_management_smoke` 本次 PASS（79.7s） | 复跑✓ |
| 9.8 | 验证与证据：tsc / gate:full / contract:check（AIProvider 19/19）/ visual 16/16 + visual:diff 52/52 / 隔离真实后端 | 各项证据 | 2026-12-25/26：`gate:full` PASS、`contract:check` PASS（AIProvider 19/19 在列）、视觉 62/62 + diff PASS、`smoke:backend` 全量含相关套件 PASS | 复跑✓ |
| 10.1 | `src/types/api.ts`：`AdaptersResult` 增 `families: AdapterFamily[]`，`protocols` 降为可选兼容视图；tsc 通过 | 类型文件改动 | `gate:full` PASS（tsc） | 复跑✓ |
| 10.2 | `ProviderFormModal.tsx`：`FALLBACK_PROTOCOLS`（12 实现含 family label 与 types）、`PROTOCOL_ALIASES`、`normalizeProtocol`、`protocolSupportsType`、`fieldExtra`、`importProtocolFor`（后于 `only-export-components-strict` 拆至 `protocols.ts`） | 组件改动 | 只读核对 `protocols.ts` 存在导出这些符号；`provider_management_smoke` 动态导入 `protocols.ts` 的断言 PASS | 复跑✓ |
| 10.3 | `ProviderModelDrawer.tsx`：`importProtocolFor` 跨能力导入回退 `openai_compat`；`onChanged` 返回 Promise 且 `reloadAll` 等待双请求 | 组件改动 | `provider_management_smoke` PASS（跨能力导入断言） | 复跑✓ |
| 10.4 | `src/mock/routes.ts`：协议注册表重写（`PROTOCOLS`/`PROTOCOL_FAMILY_LABELS`/`adaptersPayload`）、`PROTOCOL_ALIASES` 与后端一致、`normalizeProtocolName`/`resolveProviderProtocol` | routes 改动 | `provider_management_smoke` / `provider_badges_smoke` PASS；与后端一致性由 `provider_discovery_smoke` 23/23 佐证 | 复跑✓ |
| 10.5 | 测试对齐：`provider_management_smoke.mjs`（58 检查）、`provider_management_backend_smoke.mjs`（27 检查）、`provider_management_ui_backend_smoke.mjs`（5 检查）等 | 套件通过记录 | `provider_management_smoke` PASS；真实后端 27/27 + 5/5 PASS（`smoke-backend.jsonl`） | 复跑✓ |
| 10.6 | 文档同步：change 四件套移除旧协议名描述，`docs/engineering/codebase-index.md` 指向 `ProviderModelDrawer.tsx`；`npx openspec validate` 通过 | 文档改动、validate | `npx openspec validate --all` 38 passed / 0 failed；`docs/engineering/codebase-index.md` 为后续索引重建当前态，未逐字复核 | 历史（validate 复跑✓） |
| 10.7 | D-034 最终落地复验（2026-12-08）：后端发现实时拉取放开到 `openai_compat` 家族全部能力；mock routes 对齐 | 复验记录 | 未重跑 D-034 专项；以 `provider_discovery_smoke` 23/23 与 `provider_management_backend_smoke` 27/27 间接覆盖 | 历史 |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke:all`（含 `provider_management_smoke`） | `provider_management_smoke` PASS（79.7s）、`provider_badges_smoke` PASS（5.3s）；24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `npm run smoke:backend`（全量 23 套件） | `provider_management_backend_smoke` 27/27、`provider_management_ui_backend_smoke` 5/5、`provider_discovery_smoke` 23/23 均 PASS（`approval_backend_smoke` 首跑失败、修 seeder 后单跑 79/79，见 §4） | `test-results/retro-smoke-backend-all.log`、`test-results/observability/smoke-backend.jsonl` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + `visual:diff` PASS | `test-results/retro-ia-visual-full.log`、`retro-ia-visual-diff.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **抽屉内「链接 `/agent-configs/:id`」已随路由迁移**：`frontend-ia-project-shell-phase1` 将 `/agent-configs` 列表重定向至 `/settings?tab=assistant&sub=agent-configs`（编辑页 `/agent-configs/new|:id` 保留）。当前 `provider_management_smoke` PASS，链接功能未回归（具体断言 URL 未逐条重读）。
2. **`ProviderFormModal` 辅助函数已拆出**：`frontend-only-export-components-strict`（feat `132329e`）把 `FALLBACK_PROTOCOLS` / `PROTOCOL_ALIASES` / `normalizeProtocol` / `fieldExtra` / `importProtocolFor` / `protocolSupportsType`（私有）迁至 `src/pages/console/ai-providers/protocols.ts`；`provider_management_smoke.mjs` 的动态导入断言已同步（本次 PASS）。
3. **部分组件已被后续整合**：任务 3.1 新增的 `ModelManagementModal.tsx` 与 9.6 删除的 `ModelDiscoveryModal.tsx` 当前均不存在（由 9.1 的 `ProviderModelDrawer.tsx` 统一工作台取代）；3.1 状态记「复跑✓（对象已整合）」。
4. **弹窗/抽屉专属截图未重拍**：归档时抽屉桌面/移动 2/2 截图；本次仅全量 62/62 与基线 diff；`provider_management_ui_backend_smoke` 5/5 在真实后端+浏览器中覆盖抽屉交互。
5. **历史 `membership_identities` 失败间接关联**：`shot-status-derivation` 归档 evidence 提到本 change（feat `587b1a3` 属 `creator-recipe-quick-config`，同批）使邀请成员要求 owner 权限；本次 `membership_identities` PASS（79.4s），仅记当前状态。
