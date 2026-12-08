# Gate 报告：frontend-creator-recipe-quick-config

**范围**：五步创作流程建剧自动准备/绑定个人「默认配方」，流程阻塞项一键配置 LLM/IMAGE/TTS 并绑定本剧；不改后端协议与权限模型。

**验证状态**：mock 通过 / 真实后端通过（隔离 Django + 临时 sqlite + stub Celery）

**review**：通过（第十轮，2026-12-08）+ `test-results/review-frontend-creator-recipe-quick-config.md`（R1–R10；R10 两条 nit 记录为可接受残留）

**变更文件**：
- 新增：`src/api/agentConfigDefaults.ts`、`src/components/creator-flow/QuickModelConfigModal.tsx`
- 修改：`src/pages/create/CreateHomePage.tsx`、`src/pages/admin/plays/PlayDetailPage.tsx`、`src/pages/admin/plays/PlaySettingsDrawer.tsx`、`src/pages/admin/plays/CharacterList.tsx`、`src/components/creator-flow/CreatorFlowPanel.tsx`、`src/pages/console/agent-configs/AgentConfigEditorPage.tsx`、`src/pages/console/generation/GenerationConsolePage.tsx`、`src/pages/console/generation/ReviewModal.tsx`、`src/pages/console/generation/RedoModal.tsx`、`src/api/resources.ts`、`src/hooks/useCredentialedProviderIds.ts`
- mock / 权限口径：`src/mock/routes.ts`、`src/mock/billing.ts`、`src/mock/creatorFlow.ts`、`src/mock/credentials.ts`、`src/mock/learning.ts`、`src/mock/tools.ts`
- 测试：`tests/creator_flow_smoke.mjs`、`tests/model_quick_config_backend_smoke.mjs`（新）、`tests/smoke_model_quick_config.py`（新）、`scripts/smoke_backend_runner.mjs`
- 文档 / 规则：`openspec/changes/frontend-creator-recipe-quick-config/**`、`.claude/rules/frontend-contracts.md`、`docs/engineering/session-notes/2026-12-08-frontend-creator-recipe-quick-config.md`、代码索引

**契约**：
- `GET /ai-providers/`（view 层，嵌套 models，`has_key` 过滤平台 Key）→ 快捷配置候选；custom 供应商需属主 + 启用凭证（`is_model_usable_for_user` 同口径）。
- `GET /agent-configs/`（当前用户可见配方；默认配方按名称复用）；`GET /agent-configs/{id}/`（可选端点，403 静默降级）；`POST /agent-configs/`（创建个人配方，`created_by` 为当前用户）；`PATCH /agent-configs/{id}/`（只提交 `*_model_id`，保留降级链/Prompt/行为默认）。
- `PATCH /plays/{id}/`：`agent_config_id` allow_null；走 `manage_actions`，仅 owner（editor/viewer 403）。
- 权限矩阵：owner / editor / viewer / 非成员 / 平台管理员；平台管理员不绕过成员表。
- 错误：dvadmin 双层信封；HTTP 2xx + 4001/4029/4003 按错误处理；403/404 与后端一致。

**测试**：
- `npm run gate -- --change frontend-creator-recipe-quick-config --require-complete --require-evidence`：PASS（16/16，未完成 0；无 FAIL，WARN 仅既有条目与「已完成未归档」）
- `npm run gate:full`：WARN（仅既有 4 条 warning；tsc / lint / build / index 回归 / openspec validate 通过）
- mock smoke：`node scripts/smoke_mock.mjs --test creator_flow_smoke.mjs --verbose` 113/113（153.1s）；`npm run smoke` 8/8（164.4s）
- 真实后端：`npm run smoke:backend -- --test model_quick_config_backend_smoke.mjs` 19/19（0.4min；隔离 Django + 临时 sqlite + stub Celery；记录 `test-results/observability/smoke-backend.jsonl`）
- 视觉：`test-results/visual-creator-quick-config/`（desktop 1440×900 + mobile 390×844 + manifest，配置弹窗）；`test-results/visual-round6/`（/plays/1、/console/4 4/4 与基线一致）
- 契约：`npm run contract:check` PASS
- 索引：`npm run index` / `index:check` 200 源码 / 39 路由 / 170 端点一致

**同类扫描**：
- 权限分层：review/redo 弹窗、控制台、详情页、角色列表按 `canWrite`/`canManage` gating；mock manage/edit 层 403 与真实后端一致。
- 生命周期：路由切剧重置弹窗/结果/busy；`isCurrentPlay`（含 `aliveRef`）覆盖页面级 start/publish/addEpisode/remove/save/export/clearCache 与设置抽屉/快捷配置/重做/角色列表/流程面板晚到回调；同剧重叠动作用 token 防误清 busy。
- 契约：默认配方只写当前用户；PATCH 只提交已确定字段，避免清空共享配方 IMAGE/TTS。
- 计费/冻结：mock 权限 → 冻结 → 校验 → 计费的顺序与真实后端对齐（redo/publish 计费时机为同步近似，注释已标注）。

**未完成 / 风险**：
- R10-1（nit，已记录）：`aliveRef` 使用 passive effect cleanup，commit 后、cleanup 前的极快旧请求微任务窗口仍可能看到 alive=true；常规离页用例已覆盖，未再改动。
- R10-2（nit，已记录）：`ScriptDraftModal` 保存/导入成功回调未接 `isCurrentPlay`；无导航、父级卸载 setState 被忽略，属低危同类遗漏。
- `src/pages/admin/plays/PlayDetailPage.tsx` 工作区为 CRLF（提交时 `.gitattributes` 归一）。
- 未 commit / 未 archive：等待用户批准；与 `frontend-provider-model-management` 分开提交。

**下一步**：勾选 tasks 后运行 `npm run gate -- --change frontend-creator-recipe-quick-config --require-complete --require-evidence`，通过后按 change 分开提交。

## 归档门禁

- 命令：`npm run gate -- --change frontend-creator-recipe-quick-config --require-complete --require-evidence`
- 结果：PASS（2026-12-08）；`change frontend-creator-recipe-quick-config: 16/16（未完成 0）`；无 FAIL，WARN 仅既有 4 条与「已完成未归档」。
- 未 commit / 未 archive：等待用户批准。
