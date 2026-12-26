# 归档 change 回溯验收标准与复验索引（2026-12 批次，29 个有 evidence.md 的归档）

> 生成日期：2026-12-25（2026-12-26 补齐 28 份附录并完成全量复验）
> 范围：有 `evidence.md` 的 29 个归档 change（433 条顶层任务；其中 canvas-runtime 19 条 `[-]`、observability-replay 15 条 `[-]` 不计完成但仍在附录逐条列出）。第一代 14 个无 `evidence.md` 的归档已单独审计，见 `docs/engineering/archive-acceptance-audit-2026-11.md`。
> 规则：**不改归档 `tasks.md` 与 `evidence.md` 原文**；事后验收标准写入各归档目录的 `acceptance-retro.md`（附录注明为事后补写），复验结果区分「归档时证据（历史）」与「2026-12-25/26 复跑（三态）」。
> 三态口径：mock 验证 / 真实后端验证 / 未验证；复跑✓ 只代表当前 HEAD 回归通过，不追认归档当时未留证的验证。

## 1. 批次计划与进度

| 批次 | change 数 | 方式 | 状态 |
|---|---|---|---|
| 样板（第 0 批） | 1（`frontend-ia-project-shell-phase1`） | 附录 `acceptance-retro.md` + 专属 mock / 隔离真实后端 / 视觉全量+diff / 普通用户视觉 / `gate:full` / `contract:check` | 已完成（见 §2 第 1 行） |
| 第 1 批 | 剩余 28 个 | 附录 `acceptance-retro.md`（逐条任务事后验收标准 + 归档时证据 + 复验三态）；superseded 3 个按归档例外口径 | **已完成**（28/28 附录落盘，2026-12-26；按 A 规范基线 9 / B 功能 7 / C 消费 6 / D 6 分组编写） |
| 全量复验 | 全量 mock（`smoke:all` 24 套件）+ 全量真实后端（`smoke:backend` 23 套件） | 跑当前 HEAD `d99291d`（+ 本次未提交的测试/文档改动；`src/` 无 diff） | **已完成**（见 §4；24/24 mock 与 23/23 真实后端均有 2026-12-25/26 通过记录，含 1 处 seeder 修复与 1 处 mock 偶发失败留痕） |

## 2. 逐 change 索引（29 个，按归档日期倒序）

> 「原 tasks 内验收行」统计为顶层任务块含 `验收：` 或 `验证：` 的条数（仅反映原归档文本写法，不表示验收质量）。

| # | 归档 change | 任务数 | 原 tasks 内验收行 | 附录 `acceptance-retro.md` | 2026-12-25/26 复验结论 |
|---|---|---|---|---|---|
| 1 | `2026-12-25-frontend-ia-project-shell-phase1` | 16 | 12/16 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-25-frontend-ia-project-shell-phase1/acceptance-retro.md) | **复跑✓（主体）**：mock `ia_shell_smoke` PASS、隔离真实后端 30/30、视觉 62/62 + diff PASS + user 12/12、`gate:full` PASS、`contract:check` PASS；少量子项仍为历史（详见附录 §4） |
| 2 | `2026-12-24-frontend-only-export-components-strict` | 13 | 0/13 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-24-frontend-only-export-components-strict/acceptance-retro.md) | **复跑✓**：`npm run lint` 0/0；`gate` PASS（import 分层 169/0 违规、索引一致）；`gate:full` PASS（含 `tests/index_smoke` 索引回归）；`smoke:all` 24 套件全通过（含补跑）；视觉 62/62 + diff |
| 3 | `2026-12-24-frontend-no-unchecked-indexed-access-strict` | 13 | 0/13 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-24-frontend-no-unchecked-indexed-access-strict/acceptance-retro.md) | **复跑✓**：`gate:full` PASS（tsc 在 `noUncheckedIndexedAccess: true` 下 exit 0）；lint 0/0；smoke:all 24 套件全通过；视觉 62/62 + diff；边界输入语义变化未逐条重测（历史） |
| 4 | `2026-12-24-frontend-no-explicit-any-strict` | 15 | 0/15 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-24-frontend-no-explicit-any-strict/acceptance-retro.md) | **复跑✓**：lint 0/0（`no-explicit-any: error`）；smoke:all 24 套件全通过（归档时失败的 `membership_identities` 本次 79.4s PASS）；视觉 62/62 + diff |
| 5 | `2026-12-24-frontend-exact-optional-property-strict` | 13 | 0/13 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-24-frontend-exact-optional-property-strict/acceptance-retro.md) | **复跑✓**：`gate:full` PASS（tsc 在 `exactOptionalPropertyTypes: true` 下 exit 0）；lint 0/0；smoke:all 24 套件全通过；视觉 62/62 + diff |
| 6 | `2026-12-24-frontend-color-token-cleanup` | 13 | 0/13 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-24-frontend-color-token-cleanup/acceptance-retro.md) | **复跑✓**：`gate`（`--strict-colors`）PASS（raw colors 115 total / 0 bypass / 0 files；raw rgba 63 / 0 bypass；token mismatches 0）；`gate:full` PASS；smoke:all 24 套件全通过；视觉 62/62 + diff |
| 7 | `2026-12-24-frontend-brand-asset-color-cleanup` | 12 | 0/12 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-24-frontend-brand-asset-color-cleanup/acceptance-retro.md) | **复跑✓**：`gate` PASS 含 note「静态品牌资产：theme-color 与 --sp-color-bg 一致，静态 SVG 仅用核心调色板 6 位 hex 且无渐变/滤镜」；负向回归 8 组 / 浏览器校验为历史 |
| 8 | `2026-12-23-frontend-type-aware-strict` | 14 | 0/14 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-23-frontend-type-aware-strict/acceptance-retro.md) | **复跑✓**：lint 0/0（5 条 type-aware 规则 error）；`correctness_smoke` PASS（22.3s，含 `text-format-safe-unknown`）；smoke:all 24 套件全通过；视觉 62/62 + diff |
| 9 | `2026-12-23-frontend-no-misused-promises-strict` | 15 | 0/15 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-23-frontend-no-misused-promises-strict/acceptance-retro.md) | **复跑✓**：lint 0/0；`gate` PASS 输出 `popconfirm: 0 direct / 6 files via AsyncPopconfirm`；`local_workbench_smoke` PASS（48.8s）；smoke:all 24 套件全通过；视觉 62/62 + diff |
| 10 | `2026-12-23-frontend-code-standards-baseline` | 16 | 0/16 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-23-frontend-code-standards-baseline/acceptance-retro.md) | **复跑✓**：lint 0/0（归档时 89 warnings 已由后续 change 收口）；`gate` PASS（harness 18 项 / 0 missing、CLAUDE.md 71/100）；`gate:full` PASS；commit-msg hook 样例未重测（历史） |
| 11 | `2026-12-19-frontend-user-credentials-consumption` | 23 | 2/23 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-19-frontend-user-credentials-consumption/acceptance-retro.md) | **复跑✓**：`credentials_smoke` PASS（21.0s）；`credentials_backend_smoke` 63/63；`contract:check` PASS；视觉 62/62 + diff；`/settings/credentials` 等路由已由 phase1 迁移（模拟/真实后端均通过） |
| 12 | `2026-12-19-frontend-assistant-tool-registry-consumption` | 15 | 13/15 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-19-frontend-assistant-tool-registry-consumption/acceptance-retro.md) | **复跑✓**：`tool_registry_smoke` PASS（40.7s）；`tool_registry_backend_smoke` 90/90；视觉 62/62；开关关闭路径 / 真实模型历史未验证 |
| 13 | `2026-12-19-frontend-assistant-realtime-trust-consumption` | 14 | 12/14 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-19-frontend-assistant-realtime-trust-consumption/acceptance-retro.md) | **复跑✓**：`realtime_trust_smoke` PASS（21.4s）；`realtime_backend_smoke` 49/49；assistant/harness/correctness 套件 PASS；真实模型供应商未验证（历史） |
| 14 | `2026-12-18-frontend-policy-approvals-consumption` | 17 | 0/17 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-18-frontend-policy-approvals-consumption/acceptance-retro.md) | **复跑✓（含修复）**：`approval_smoke` 全量首跑 65/66 失败 1 条（`approve-past-expiry-409-expired` 时序），单套件复跑 PASS（84.3s）；`approval_backend_smoke` 全量首跑失败（D-037 `ENABLE_MEMORY_SYSTEM` 门控），修 `tests/smoke_approvals.py` 后单跑 **79/79**；真实模型供应商历史未验证 |
| 15 | `2026-12-18-frontend-observability-replay-consumption` | 15（`[-]`） | 0/15 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-18-frontend-observability-replay-consumption/acceptance-retro.md) | **下线（superseded，未实施）**：后端 D-036 废弃依赖；`openspec validate --all` 38/0、`gate` archived 未完成任务 0、`grep observability src` 0 命中；无归档 tag |
| 16 | `2026-12-18-frontend-canvas-runtime-consumption` | 19（`[-]`） | 0/19 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-18-frontend-canvas-runtime-consumption/acceptance-retro.md) | **下线（superseded，未实施）**：后端 D-036 废弃依赖；`openspec validate --all` 38/0、`gate` archived 未完成任务 0、`grep canvasRuntime src` 0 命中；无归档 tag |
| 17 | `2026-12-18-frontend-asset-library-mock-preview-followup` | 9 | 0/9 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-18-frontend-asset-library-mock-preview-followup/acceptance-retro.md) | **复跑✓**：`asset_library_smoke` 补跑 PASS（58.3s）；`bgm_library_backend_smoke` 34/34；`gate:full`（含索引回归）PASS；视觉 62/62 + diff |
| 18 | `2026-12-18-frontend-asset-library-bgm-license-consumption` | 14 | 0/14 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-18-frontend-asset-library-bgm-license-consumption/acceptance-retro.md) | **复跑✓**：`asset_library_smoke` 补跑 PASS（58.3s）；`bgm_library_backend_smoke` 34/34（归档时 33/33，+1 由 #17 补）；`contract:check` PASS；视觉 62/62 + diff；两条非阻断 nit 已由 #17 收口 |
| 19 | `2026-12-17-frontend-cost-optimization-consumption` | 11 | 10/11 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-17-frontend-cost-optimization-consumption/acceptance-retro.md) | **复跑✓**：`cost_optimization_smoke` PASS（23.2s）；`cost_optimization_backend_smoke` 36/36；视觉 62/62 + diff；`/dashboard/cost` 路由已由 phase1 迁移 |
| 20 | `2026-12-17-frontend-assistant-p0-consumption` | 11 | 9/11 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-17-frontend-assistant-p0-consumption/acceptance-retro.md) | **复跑✓**：`assistant_smoke` PASS（40.8s）、`harness_smoke` PASS（37.4s）、`correctness_smoke` PASS；`assistant_backend_smoke` 24/24；真实后端 `stale_reason` / `plan_finished` 分支历史未覆盖 |
| 21 | `2026-12-17-frontend-asset-generation-optimization-consumption` | 15 | 13/15 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-17-frontend-asset-generation-optimization-consumption/acceptance-retro.md) | **复跑✓**：`asset_optimization_smoke` PASS（60.9s）；`asset_optimization_backend_smoke` 52/52（归档时 6.3 于 2026-12-16 补齐后为 51/51）；质检其余三形态靠 mock（真实后端不运行视觉质检任务，历史说明） |
| 22 | `2026-12-11-frontend-studio-home-card-redesign` | 13 | 0/13 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-11-frontend-studio-home-card-redesign/acceptance-retro.md) | **下线（superseded，已上线后被取代）**：对象 `/studio` 列表页已由 entry-consolidation 删除，`grep StudioIndexPage/sp-studio-home src` 0 命中；当前 `gate` / `gate:full` / 视觉 62/62 通过；无归档 tag、无 `.openspec.yaml` |
| 23 | `2026-12-11-frontend-backend-smoke-debt` | 9 | 0/9 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-11-frontend-backend-smoke-debt/acceptance-retro.md) | **复跑✓**：`billing_backend_smoke` 48/48、`credentials_backend_smoke` 63/63、`billing_smoke` PASS（14.5s）、`credentials_smoke` PASS（21.0s）；`gate` PASS |
| 24 | `2026-12-11-frontend-backend-error-localization` | 7 | 1/7 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-11-frontend-backend-error-localization/acceptance-retro.md) | **复跑✓**：`error_message_smoke` PASS（1.5s）；`creator_flow_backend_smoke` 51/51；`gate:full` PASS；登录真实 HTTP 截图历史未重拍；无归档 tag |
| 25 | `2026-12-11-frontend-assistant-entry-consolidation` | 11 | 0/11 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-11-frontend-assistant-entry-consolidation/acceptance-retro.md) | **复跑✓**：`correctness_smoke` PASS（22.3s，含 owner hover「去审核」/ viewer 不显示 / `/studio/999` 回退断言）；`gate:full` PASS；视觉 62/62 + diff；hover 专项截图历史；无归档 tag |
| 26 | `2026-12-09-frontend-shot-status-derivation` | 14 | 0/14 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-09-frontend-shot-status-derivation/acceptance-retro.md) | **复跑✓**：`shot_status_smoke` PASS（26.4s）；`shot_status_backend_smoke` 13/13；分集编辑器 / `/dev/components` 专属截图历史 |
| 27 | `2026-12-09-frontend-provider-model-badges` | 14 | 0/14 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-09-frontend-provider-model-badges/acceptance-retro.md) | **复跑✓**：`model_badges_smoke` PASS（1.5s）；`provider_badges_smoke` PASS（5.3s）；`provider_discovery_smoke` 23/23；`/ai-providers` 路由已由 phase1 迁移 |
| 28 | `2026-12-08-frontend-provider-model-management` | 46 | 44/46 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-08-frontend-provider-model-management/acceptance-retro.md) | **复跑✓**：`provider_management_smoke` PASS（79.7s）；`provider_management_backend_smoke` 27/27；`provider_management_ui_backend_smoke` 5/5；`provider_discovery_smoke` 23/23；抽屉专属截图历史；`ModelManagementModal` 已整合进 `ProviderModelDrawer` |
| 29 | `2026-12-08-frontend-creator-recipe-quick-config` | 16 | 0/16 | [acceptance-retro.md](../../openspec/changes/archive/2026-12-08-frontend-creator-recipe-quick-config/acceptance-retro.md) | **复跑✓**：`creator_flow_smoke` PASS（155.3s）；`model_quick_config_backend_smoke` 19/19；`credentials_smoke` PASS；视觉 62/62 + diff |

## 3. 样板暴露的方法论要点（批量复制时遵守）

1. **先写附录，不改归档原文**：每条任务给出可判定标准（优先映射到主 spec / delta 的 Scenario 与具体测试断言 ID），再标「归档时证据」「本次复跑（三态）」「状态」。
2. **三态不混**：权限 403/404/信封类子项必须标真实后端验证或「未在本次重跑（历史）」，不能用 mock 断言顶格。
3. **superseded 归档单独口径**：#15、#16、#22 为 D-036 / 改版取代而归档，验收标准是「归档例外原因/owner/截止日期记录完整 + 未残留半套 UI」，不做原功能复跑（不以本索引里的 `skip_specs` 推断 superseded，须查 proposal/tasks 原文）。
4. **纯规范基线 change（#2、#3、#4、#5、#8、#9、#10）与色值/品牌清理（#6、#7）**：验收标准以 lint/tsc 规则配置、门禁机械检查、`gate:full` 与对应 smoke/视觉证据为主，不写多余浏览器路由断言。
5. **复跑输出到新路径**：视觉重跑用独立 `--out` 目录避免覆盖归档时截图；`tests/index_smoke.mjs` 等写死套件数量的断言在增删测试后必须同步（本次已修 `ALL_MOCK_TESTS` 23→24 的漏改）。

## 4. 2026-12-25/26 全量复验结果与回溯发现

> 复跑对象：当前 HEAD `d99291d` + 本次未提交的测试/文档改动（`src/` 无 diff）。日志均在本地 `test-results/retro-*.log`（`test-results/` 不入库），下会话如需复核请以本表命令重跑。

### 4.1 全量 mock（`npm run smoke:all`，24 套件）

- **结果：24/24 套件均有通过记录**，但并非一次连续跑完——首轮 21 个直接 PASS；3 个需补跑，过程如实记录如下：
  - `approval_smoke` 首轮 **65/66**：`FAIL approve-past-expiry-409-expired — HTTP 409 reason=approval_not_pending status=EXPIRED`。同套件的 `approve-already-expired-409`（已 EXPIRED 再批准：409 approval_not_pending，后端 decide 非 PENDING 口径）PASS。单套件复跑 **✓ 84.3s**（`retro-smoke-all-rest.log`）。根因未定位、**未改测试**，记为 mock 时序偶发债务（复跑✓ 不代表首轮缺陷已消除）。
  - `asset_library_smoke` 首轮跑到 `[23/24]` 时被会话结束中断（无结果）→ 补跑 **✓ 58.3s**。
  - `creator_flow_smoke` 首轮随同一后台任务中断 → 单跑 **✓ 155.3s**（`retro-smoke-all-creator.log`，`PASS 1/1 套件通过（157.5s）`）。
- 配套修复：`tests/creator_flow_smoke.mjs:1128` 失败断言（第一代审计已修）+ `ALL_MOCK_TESTS` 23→24，`tests/index_smoke.mjs` 套件计数断言同步为 24 并补 `creator_flow_smoke.mjs` 包含断言（否则 `gate:full` 索引回归 `24 !== 23` 失败）。
- 已登记进 runner：`scripts/smoke_mock.mjs` 的 `ALL_MOCK_TESTS` 24；`scripts/smoke_backend_runner.mjs` 的 `SUITES` 23（`envelope`、`gen_params` 为新登记）。

### 4.2 全量真实后端（`npm run smoke:backend`，23 套件，隔离 Django）

- **结果：首跑 22/23 通过（8.5min），唯一失败 `approval_backend_smoke` 修复后单跑 79/79 通过（0.9min）** → 23/23 均有通过记录。
  - 失败原因（**后端行为已变更，前端 seeder 未同步**）：后端 D-037（`803e933`，2026-12-20）起 `memory_save` 由 `ENABLE_MEMORY_SYSTEM` 门控且默认 false，`ToolExecutor` 审批前 fail-closed；`tests/smoke_approvals.py` 隔离环境仍设 `"ENABLE_MEMORY_SYSTEM": "false"`，导致「审批→恢复→写记忆」链无法产生待审批。
  - 修复：`tests/smoke_approvals.py:74-76` 改为 `"ENABLE_MEMORY_SYSTEM": "true"` 并加注释说明 D-037 依据；单跑 `approval_backend_smoke` **79/79 passed**（`test-results/retro-approval-backend-rerun.log`）。
- 各套件通过数（首跑，取自 `retro-smoke-backend-all.log`）：membership 45/45、ia_shell 30/30、billing 48/48、creator_flow 51/51、credentials 63/63、learning 52/52、tool_registry 90/90、realtime 49/49、workbench 37/37、workbench_shared 12/12、provider_management 27/27、provider_management_ui 5/5、model_quick_config 19/19、shot_status 13/13、provider_discovery 23/23、envelope 9/9、gen_params 12/12、assistant 24/24、harness 26/26、asset_optimization 52/52、cost_optimization 36/36、bgm_library 34/34；approval 79/79（修复后复跑）。
- 未覆盖项（历史，不计入通过）：真实模型供应商调用（realtime / tool-registry / approvals 相关）、开关关闭路径、视觉质检其余三形态真实后端运行。

### 4.3 静态门禁与视觉

- `npm run gate` **PASS**（2026-12-26，`retro-gate-2026-12-26.log`）：active 10 / tasks 65/148；archived 43 未完成任务 0；raw colors 115 total / 0 bypass / 0 files；raw rgba 63 / 0 bypass；token mismatches 0；import layering 169 files / 0 violations（whitelist 4）；popconfirm 0 direct / 6 files via AsyncPopconfirm；harness 18 / 0 missing；CLAUDE.md 71/100；doc links 16 / 0 missing；索引一致；含 note「静态品牌资产：theme-color 与 --sp-color-bg 一致，静态 SVG 仅用核心调色板 6 位 hex 且无渐变/滤镜」。
- `npm run lint` **exit 0，0 error / 0 warning**（2026-12-26，`retro-lint-2026-12-26.log`）。
- 样板专属（2026-12-25）：`npm run gate:full` PASS（`retro-ia-gate-full.log`，含 tsc -b + lint + build + 索引回归 + `openspec validate --all`）；`npm run contract:check` PASS；`visual --full` 62/62 + `visual:diff` PASS + 普通用户视觉 12/12（`retro-ia-visual-*.log`）。
- `npx openspec validate --all`：38 passed / 0 failed。

### 4.4 本次回溯发现（不追认、不掩盖）

1. **归档流程偏差：5 个归档 change 无归档 tag**——`assistant-entry-consolidation`（feat `d970420`）、`backend-error-localization`（feat `1fc6cd2`）、`studio-home-card-redesign`（feat 见 git log，且归档目录缺 `.openspec.yaml`）、`canvas-runtime-consumption`（`ba08459`）、`observability-replay-consumption`。按「不改归档原文 / 不补造历史」原则**不补打 tag**，仅在本索引与各自附录记录偏差。（2026-12-26 补记：第一代 13 个同类缺口登记在 `archive-acceptance-audit-2026-11.md` §4 第 5 条，与本节 5 个合计 18 个，白名单以 `scripts/quality_gate.mjs` 的 `LEGACY_ARCHIVE_TAG_MISSING` 为唯一事实源；新归档由 `frontend-acceptance-guardrails` 的 gate 机械检查。）
2. **历史缺陷的当前状态**：`no-explicit-any-strict` 归档时 `membership_identities_smoke` 曾失败，本次 `smoke:all` 该项 **PASS（79.4s）**；失败原因是否已由后续 change 修复本次未定位，只记当前状态。
3. **偶发失败留痕**：`approval_smoke` 首轮 65/66 → 复跑 84.3s PASS，未改测试；下次 `smoke:all` 若再出现 `approve-past-expiry-409-expired` 说明是复现性时序问题，需另起 change 定位。（2026-12-26：已由 `frontend-acceptance-guardrails` change 修复 mock 时序并同步修 `approval_backend_smoke` §6 同源竞态。）
4. **后端行为漂移**：D-037 导致 `approval_backend_smoke` 失效，已通过前端测试 seeder 修复；说明真实后端套件会随后端默认开关漂移，后端 D 决策变更时需回扫前端 backend smoke seeder。
5. **归档时专属证据无法回溯重拍**：如 hover 专项截图、抽屉/分集编辑器/`/dev/components` 截图、真实登录 HTTP 截图、负向回归人工校验、commit-msg hook 样例、`gate_check.sh` 归档门禁命令——统一标「历史」，不作复跑✓。
6. **路由迁移导致的旧断言对象变化**：phase1 把 `/settings/credentials`、`/ai-providers`、`/dashboard*`、`/assistant/tools*`、`/asset-library`、`/voice-profiles` 等重定向到新 tab 路由；`/studio/:playId`（router:94）、`/console/:playId`（router:93）、`/dev/components`（router:99）仍保留（`assistant-entry-consolidation` 附录初稿曾误写已移除，已按 router 现状更正）。
7. **被取代/未实施归档（#15、#16、#22）**：`observability`、`canvasRuntime`、`StudioIndexPage/sp-studio-home` 在 `src/` 均 0 命中，`openspec validate --all` 与 `gate` archived 检查通过；不视为功能复跑。

### 4.5 本次新增/修改的测试与文档文件（2026-12-26 分 5 个 commit 提交）

- 新建：29 份 `openspec/changes/archive/*/acceptance-retro.md`、`docs/engineering/archive-acceptance-audit-2026-11.md`、`docs/engineering/archive-acceptance-audit-2026-12.md`。
- 测试/脚本：`tests/smoke_approvals.py`（D-037 seeder 修复）、`tests/index_smoke.mjs`（24 套件断言）、`tests/creator_flow_smoke.mjs`、`tests/envelope_smoke.mjs`、`tests/gen_params_backend_smoke.mjs`、`tests/smoke_error_envelope.py`、`scripts/smoke_mock.mjs`、`scripts/smoke_backend_runner.mjs`、`scripts/quality_gate.mjs`（`验收：`/`验证：` 检查）。
- 文档/规划：`.claude/skills/frontend-delivery-quality-gate/SKILL.md`、`docs/engineering/reference/backend-frontend-alignment.md`、`docs/engineering/codebase-index.{json,md}`、`openspec/PROGRESS.md`、若干活跃 change 的 `tasks.md`/`evidence.md`。
