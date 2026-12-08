# Tasks: 创作流程默认配方与一键模型配置

## 1. 共享配方写侧口径

- [x] 1.1 新增 `src/api/agentConfigDefaults.ts`：默认 payload、读→写转换、默认模型挑选（平台优先 / custom 属主 + 启用凭证）、`ensureDefaultRecipeForNewPlay`、`saveDefaultRecipeModels`
  - 证据：`src/api/agentConfigDefaults.ts`；`npx tsc -b --force` exit 0；mock `default-recipe-created-with-llm-image-tts` / `default-recipe-reused-not-duplicated` / `default-recipe-fills-only-missing` / `default-pick-model-usability-branches` 通过（creator 113/113）
- [x] 1.2 `AgentConfigEditorPage` 改为复用共享默认值与转换，删除本地副本
  - 证据：`src/pages/console/agent-configs/AgentConfigEditorPage.tsx:6` 导入 `AGENT_CONFIG_DEFAULTS` / `agentConfigToPayload`；`npm run smoke` 8/8（credentials_smoke 覆盖 `/agent-configs/1` 与失败切换）

## 2. 建剧自动默认配方

- [x] 2.1 `CreateHomePage`：五步向导未选配方时准备默认配方并写入 `agent_config_id`；无模型/失败不阻断建剧
  - 证据：mock `ui-create-auto-default-recipe-bound`（configId 5000）、`ui-create-no-models-still-creates`（`agent_config_id=null` + 无模型提示）、`create-creator-flow-defaults-single-episode`
- [x] 2.2 自动推进模式行为不变（不自动准备配方）
  - 证据：`ui-auto-flow-still-goes-console`、`ui-auto-flow-skips-default-recipe`（defaults 0）

## 3. 流程内一键配置

- [x] 3.1 `QuickModelConfigModal`：模型候选来自可见供应商嵌套 models；预填默认配方 → 当前配方 → 自动挑选；LLM 必选
  - 证据：mock `ui-quick-config-modal-opens-prefilled`、`ui-quick-config-prefill-waits-credentials`、`ui-quick-config-manual-pick-not-overridden`；真实后端 `backend-custom-owner-prefill-keeps-source-model`
- [x] 3.2 保存写回个人默认配方（保留其它字段）+ `PATCH /plays/{id}` 绑定 + 刷新短剧与 flow
  - 证据：mock `ui-quick-config-binds-default-recipe`（页头配方 chip 绑定）、`ui-quick-config-manual-pick-save-preserves-other-models`；真实后端 `backend-quick-config-reuses-single-default-recipe`、`backend-quick-config-preserves-recipe-fields`
- [x] 3.3 `CreatorFlowPanel` 模型类 blocker 增加「配置模型」主操作；保留「选择配方 / 管理配方」
  - 证据：mock `ui-no-llm-model-config-actions`（quick/choose/manage 各 1，consoleCta 0）、`ui-editor-warning-entry-disabled-with-note`
- [x] 3.4 边界：无模型提示与跳转、模板/他人配方切换提示、frozen/只读禁用、保存失败不关闭
  - 证据：mock `ui-quick-config-no-models-guidance`、`ui-quick-config-load-failure-retry`、`ui-quick-config-credentials-failure-blocks-save`、`ui-quick-config-save-failure-keeps-modal`；真实后端 `backend-viewer-ui-gating`、`backend-editor-cannot-bind-recipe`；代码走查 frozen/模板切换提示

## 4. 验证

- [x] 4.1 `npx tsc -b --force` 通过
  - 证据：exit 0（2026-12-08，R9 修复后）
- [x] 4.2 mock 套件：`node scripts/smoke_mock.mjs --test creator_flow_smoke.mjs` 通过
  - 证据：`node scripts/smoke_mock.mjs --test creator_flow_smoke.mjs --verbose` 113/113（153.1s，2026-12-08）
- [x] 4.3 真实后端：`npm run smoke:backend -- --test model_quick_config_backend_smoke.mjs` 通过（隔离 Django、临时 sqlite、stub Celery、无付费生成）
  - 证据：19/19（0.4min；隔离 Django 8011 + 临时 sqlite + stub Celery；记录 `test-results/observability/smoke-backend.jsonl`）
- [x] 4.4 视觉：桌面 1440×900 + 移动 390×844 截图（含配置弹窗），manifest 落盘
  - 证据：`test-results/visual-creator-quick-config/`（desktop/mobile + manifest）、`test-results/visual-round6/`（/plays/1、/console/4 4/4 与基线一致）
- [x] 4.5 `npm run gate -- --change frontend-creator-recipe-quick-config --require-complete --require-evidence` 通过
  - 证据：见 `evidence.md`（勾选全部任务并落盘 evidence 后执行，结果记录于 evidence.md）
- [x] 4.6 `npm run gate:full` 通过；`npm run index` 刷新代码索引
  - 证据：`npm run gate:full` WARN（仅既有 4 条：归档未完成任务 2、已完成未归档 4、raw colors 150/92、rgba 98/89；本 change 无新增 FAIL/WARN）；`npm run index`/`index:check` 200/39/170 一致（2026-12-08，R9 后）
- [x] 4.7 独立 reviewer（只读）复核 findings 落文件并处理
  - 证据：`test-results/review-frontend-creator-recipe-quick-config.md` R1–R10；第十轮结论「通过」；R10 两条 nit 记录为可接受残留

## 5. 收口

- [x] 5.1 evidence.md 落盘（Gate 报告格式），session note 更新
  - 证据：`openspec/changes/frontend-creator-recipe-quick-config/evidence.md`；`docs/engineering/session-notes/2026-12-08-frontend-creator-recipe-quick-config.md`
