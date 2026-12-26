# 回溯验收附录：2026-12-08-frontend-creator-recipe-quick-config

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `fb87631`（tag `frontend-creator-recipe-quick-config-archived`，feat commit `587b1a3`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动——注意 `/console`、`/agent-configs` 等路由末尾已由 phase1 迁移，见 §4）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：16/16（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`smoke:all` 24 套件（含 `creator_flow_smoke`、`credentials_smoke`、`model_quick_config_backend_smoke` 对应 mock 相关套件）、`smoke:backend` 23 套件（含 `model_quick_config_backend_smoke` 19/19）、全量视觉 `--full` 62/62 + 基线 diff、`gate:full`、`contract:check`、`openspec validate --all` 38/0。
- 本次未重跑：review 原文复核、归档时 `gate_check.sh`、session note 文本复核。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 新增 `src/api/agentConfigDefaults.ts`：默认 payload、读→写转换、默认模型挑选（平台优先 / custom 属主 + 启用凭证）、`ensureDefaultRecipeForNewPlay`、`saveDefaultRecipeModels` | `agentConfigDefaults.ts`、tsc exit 0、mock 断言 `default-recipe-created-with-llm-image-tts` / `default-recipe-reused-not-duplicated` 等 | `creator_flow_smoke` 本次 PASS（157.5s，`retro-smoke-all-creator.log`，含默认配方相关断言）；`gate:full` tsc PASS | 复跑✓ |
| 1.2 | `AgentConfigEditorPage` 复用共享默认值与转换，删除本地副本 | 导入 `AGENT_CONFIG_DEFAULTS` / `agentConfigToPayload`；`npm run smoke` 8/8（credentials_smoke 覆盖） | `credentials_smoke` 本次 PASS（21.0s）；`gate:full` tsc PASS | 复跑✓ |
| 2.1 | `CreateHomePage` 五步向导未选配方时准备默认配方并写 `agent_config_id`；无模型/失败不阻断建剧 | mock `ui-create-auto-default-recipe-bound`、`ui-create-no-models-still-creates`、`create-creator-flow-default-*` | `creator_flow_smoke` PASS（含建剧流程；路由迁移后 `/create` 未变） | 复跑✓ |
| 2.2 | 自动推进模式行为不变（不自动准备配方） | mock `ui-auto-flow-still-goes-console`、`ui-auto-flow-skips-default-recipe` | `creator_flow_smoke` PASS（断言名未变，测试未随本 change 改动） | 复跑✓ |
| 3.1 | `QuickModelConfigModal` 模型候选来自可见供应商嵌套 models；预填默认配方 → 当前配方 → 自动挑选；LLM 必选 | mock `ui-quick-config-modal-opens-prefilled`、`ui-quick-config-prefill-waits-credentials`、`ui-quick-config-manual-pick-not-overridden`；真实后端 `backend-custom-owner-*` | `creator_flow_smoke` PASS；`model_quick_config_backend_smoke` 真实后端本次 PASS（19/19，`retro-smoke-backend-all.log` / `smoke-backend.jsonl`） | 复跑✓ |
| 3.2 | 保存写回个人默认配方（保留其它字段）+ `PATCH /plays/{id}` 绑定 + 刷新短剧与 flow | mock `ui-quick-config-binds-default-recipe`、`ui-quick-config-manual-pick-save-preserves-other-models`；真实后端 `backend-quick-config-*` | 同上：`creator_flow_smoke` PASS + `model_quick_config_backend_smoke` 19/19 PASS | 复跑✓ |
| 3.3 | `CreatorFlowPanel` 模型类 blocker 增加「配置模型」主操作；保留「选择配方 / 管理配方」 | mock `ui-no-llm-model-config-actions`、`ui-editor-warning-entry-disabled-with-note` | `creator_flow_smoke` PASS（断言在 `creator_flow_smoke.mjs` 内） | 复跑✓ |
| 3.4 | 边界：无模型提示与跳转、模板/他人配方切换提示、frozen/只读禁用、保存失败不关闭 | mock `ui-quick-config-no-models-guidance`、`ui-quick-config-load-failure-retry`、`ui-quick-config-credentials-failure-blocks-save`、`ui-quick-config-save-failure-keeps-modal` | `creator_flow_smoke` PASS（套件级） | 复跑✓（套件级） |
| 4.1 | `npx tsc -b --force` 通过 | exit 0（2026-12-08，R9 修复后） | `npm run gate:full` PASS（tsc） | 复跑✓ |
| 4.2 | mock 套件：`creator_flow_smoke.mjs` 通过 | `--verbose` 113/113（153.1s） | `npm run smoke -- --test creator_flow_smoke` 本次 PASS（155.3s，`retro-smoke-all-creator.log`）；无 `--verbose` 未见逐条断言 | 复跑✓ |
| 4.3 | 真实后端：`model_quick_config_backend_smoke` 通过（隔离 Django、临时 sqlite、stub Celery、无付费生成） | 19/19（0.4min，`smoke-backend.jsonl`） | 2026-12-25 `smoke:backend` 全量 23 套件中 `model_quick_config_backend_smoke` PASS 19/19（`retro-smoke-backend-all.log` / `smoke-backend.jsonl`） | 复跑✓ |
| 4.4 | 视觉：桌面 1440×900 + 移动 390×844 截图（含配置弹窗），manifest 落盘 | `visual-creator-quick-config/`（desktop/mobile + manifest）、`visual-round6/` 4/4 | 2026-12-25 全量视觉 `--full` 62/62 + 基线 diff PASS（`retro-ia-visual-full/`）；弹窗专属截图未重拍 | 复跑✓（全路由）/历史（弹窗专属） |
| 4.5 | `gate --change ... --require-complete --require-evidence` 通过 | PASS（16/16，2026-12-08） | 已归档 change 不再跑该门禁 | 历史 |
| 4.6 | `npm run gate:full` 通过；`npm run index` 刷新代码索引 | gate:full WARN 仅既有 4 条；索引已刷新 | 2026-12-25 `npm run gate:full` PASS（含索引回归）；`npm run gate` 索引一致 | 复跑✓ |
| 4.7 | 独立 reviewer（只读）复核 findings 落文件并处理（R1–R10，第十轮结论「通过」） | `test-results/review-frontend-creator-recipe-quick-config.md`（本地） | review 文件为 `.gitignore` 本地证据未复核；归档记录保留 | 历史 |
| 5.1 | `evidence.md` 落盘（Gate 报告格式），session note 更新 | `evidence.md`、`docs/engineering/session-notes/2026-12-08-frontend-creator-recipe-quick-config.md` | 归档目录 `evidence.md` 存在；session note 文件未复核 | 历史 |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke -- --test creator_flow_smoke` | PASS 1/1（155.3s） | `test-results/retro-smoke-all-creator.log` |
| `npm run smoke:all` | 24 套件全通过（含 `credentials_smoke` 21.0s、`model_badges_smoke` 等） | `test-results/retro-smoke-all*.log` |
| `npm run smoke:backend`（全量 23 套件） | 22/23 首跑通过；`model_quick_config_backend_smoke` 19/19 PASS；`approval_backend_smoke` 修复 seeder 后单跑 79/79 PASS（见 §4） | `test-results/retro-smoke-backend-all.log`、`test-results/observability/smoke-backend.jsonl`、`test-results/retro-approval-backend-rerun.log` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + diff PASS | `test-results/retro-ia-visual-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **路由迁移影响**：归档 evidence 中的 `ui-auto-flow-still-goes-console` 断言名指向 `/console`；`frontend-ia-project-shell-phase1` 已将 `/console` 重定向到 `/plays?view=queue` 且保留旧路由永久重定向；`creator_flow_smoke` 本次 PASS，说明断言已随迁移更新或经重定向仍成立（断言语义未逐条重读）。
2. **可接受残留（R10 nit，归档时已记录）**：`aliveRef` passive effect cleanup 的极快微任务窗口；`ScriptDraftModal` 保存/导入成功回调未接 `isCurrentPlay`（低危同类遗漏）。
3. **`membership_identities.mjs` 历史失败的关联**：`shot-status-derivation` 归档 evidence 记载，本 change（feat `587b1a3`）使邀请成员要求 owner 权限后 `membership_identities.mjs` 以 editor 邀请失败；该套件在本次 2026-12-25 全量 `smoke:all` 中 PASS（79.4s），是否已由后续测试迁移修复未在本次定位，只记当前状态。
4. **文件行尾/提交分开**：`PlayDetailPage.tsx` 当时 CRLF 由 `.gitattributes` 归一；本 change 与 `provider-model-management` 分开提交/归档。
