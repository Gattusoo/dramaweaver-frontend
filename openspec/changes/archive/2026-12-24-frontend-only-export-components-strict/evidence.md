# Gate 报告：frontend-only-export-components-strict

**范围**：收口 49 条 `react/only-export-components` 存量（9 文件：路由/入口/协议辅助/素材类型元数据/发布同步目标/模型展示名/两处内部辅助去导出），将规则从 warn 升为 error；不改变路由表、lazy 模块、重定向、DOM/样式/文案、API/契约/mock/权限/错误码。
**验证状态**：mock 通过（最终代码核心 `npm run smoke` 8/8（168.0s）+ 定向最终 2/2（81.3s）/ nit 前 3/3；`contract:check` PASS）；真实后端 N/A（不改端点 / 契约字段 / 权限 / 计费 / 错误码 / mock；`provider_discovery_smoke.mjs` 为真实后端套件不在 mock 套件，本次未跑）；视觉通过（全路由视觉审计 52/52 截图 + manifest：`test-results/visual-frontend-only-export-components-strict/manifest.json`；无 DOM/样式/渲染内容改动，仅验证路由/页面可正常渲染）。
**review**：独立只读 reviewer（`.claude/agents/code-reviewer.md`）第 1 轮判断「通过」，2 条 nit：① `protocolSupportsType` / `TYPE_META` 无外部消费者且 design 表述不一致 → 二者收为模块私有并同步 design/tasks；② tasks 3.2 文本含运行时而证据仅静态 → 3.2 限定为静态回归与文档扫描、运行时 smoke 归入 4.2；详见 `test-results/review-frontend-only-export-components-strict.md`、diff 快照 `test-results/review-scope-frontend-only-export-components-strict.patch`（ignored 本地证据）。nit 修复后复跑 tsc / lint / gate / gate:full / 核心 smoke / 定向 smoke / 视觉。
**变更文件**：
- 配置 / 规则 / 索引：`.oxlintrc.json`（`react/only-export-components` warn → error，保留 `allowConstantExport: true`，无 `allowExportNames`）、`.claude/rules/frontend-code-style.md`、`docs/engineering/codebase-index.json`
- 入口 / 路由：`src/main.tsx`、`src/router/index.tsx`、新增 `src/components/FeedbackBridge.tsx`
- AI 供应商：`src/pages/console/ai-providers/{ProviderFormModal.tsx,ProviderModelDrawer.tsx}`、新增 `src/pages/console/ai-providers/protocols.ts`
- 素材库：`src/pages/admin/assets/{LibraryCard.tsx,AssetLibraryPage.tsx,LibraryDrawer.tsx,LibraryList.tsx}`、新增 `src/pages/admin/assets/libraryMeta.tsx`
- 分发 / 表单 / 组件：`src/pages/distribution/{PublicationEditor.tsx,PublicationPage.tsx}`、新增 `src/pages/distribution/publicationSync.ts`；`src/components/form/{ModelSelector.tsx,FailoverChain.tsx}`、新增 `src/components/form/modelLabel.ts`；`src/components/billing/FailoverSourceTag.tsx`；`src/components/asset/AssetQualityPanel.tsx`；`src/utils/feedback.ts`（注释路径）
- 测试：`tests/provider_management_smoke.mjs`（两处动态导入指向 `protocols.ts`）
- OpenSpec / review：`openspec/changes/frontend-only-export-components-strict/{.openspec.yaml,proposal.md,design.md,tasks.md,evidence.md}`、`test-results/review-frontend-only-export-components-strict.md`、`test-results/review-scope-frontend-only-export-components-strict.patch`
**契约**：N/A（无端点 / 字段 / 权限 / 错误码变更；`npm run contract:check` PASS：Play 18/18、Asset 20/20、LibraryAsset 12/12、TaskRecord 20/20、CreationModel 4/4、AIProvider 19/19、AssistantMessage 7/7，后端只读）。行为口径：路由条目（39 配置 / 33 页面 / 4 重定向）、lazy 模块映射、ProtectedRoute/MainLayout 层级、重定向目标逐项不变；搬移的函数/常量逐行等价；`FeedbackBridge` 注入 `feedback.message` 语义不变；`LibraryCard` / `LibraryDrawer` / `LibraryList` 图标/颜色/文案不变。
**测试**：
- `npx tsc -b --force`：exit 0
- `npm run lint`：exit 0，0 error / 0 warning（`npx oxlint src` 无诊断；49 条 `only-export-components` 清零）
- `npx oxlint src -A all -D react/only-export-components`：exit 0
- `npm run index`：源码 214（入口可达 211）、路由配置 39（页面 33）、端点 177、未解析导入 0；`npm run index:check`（gate/gate:full 内）一致
- `npm run gate`：exit 0 → WARN；仅 2 条既有颜色 warning（hex 149 total / 91 bypass / 17 files、rgba 98 total / 89 bypass / 12 files）；import 分层 163 文件 / 0 违规；harness 18 项 / 0 missing；代码索引一致（绕过文件名 `LibraryCard.tsx` → `libraryMeta.tsx`，计数不变）
- `npm run gate:full`：exit 0（类型检查 ✓、lint ✓、build ✓、代码索引回归 ✓、openspec validate ✓；仅 3 条既有 overview Purpose warning）
- `npm run smoke`（最终代码）：PASS 8/8（168.0s；日志 `test-results/smoke-core-final-frontend-only-export-components-strict.log`）。期间 `mock_409_smoke.mjs` 两次既有 flake 留痕：①核心首轮 7/8，25s 等提案按钮超时（与归档 `2026-12-09-frontend-shot-status-derivation`、`2026-12-17-frontend-assistant-p0-consumption`、`2026-12-18-frontend-policy-approvals-consumption` 记录的同一现象一致），单独复跑 `node scripts/smoke_mock.mjs --test mock_409_smoke.mjs` PASS 1/1（82.1s），随后最终核心 8/8 通过；②首轮 `gate_check.sh` 4/4 中该套件在预算循环第 13 轮 `fill` 超时（上一轮预算提示 400ms 内未感知、下一轮输入框已禁用），单独复跑 PASS 1/1（73.2s，`test-results/mock409-standalone-final.log`），重跑 `gate_check.sh` 4/4 核心 8/8 通过（172.6s）
- 受影响定向（nit 前代码）：`node scripts/smoke_mock.mjs --test provider_management_smoke.mjs --test asset_library_smoke.mjs --test asset_optimization_smoke.mjs` PASS 3/3（77.1s / 57.6s / 56.1s；`provider_discovery_smoke.mjs` 为真实后端套件，非 mock 套件，本次不适用）
- 受影响定向（最终代码）：`node scripts/smoke_mock.mjs --test provider_management_smoke.mjs --test provider_badges_smoke.mjs` PASS 2/2（75.6s / 5.2s；日志 `test-results/smoke-targeted-final-frontend-only-export-components-strict.log`）
- `node tests/index_smoke.mjs`：9/9 checks passed（路由懒加载解析、重定向、索引新鲜度/重建）
- `npm run contract:check`：PASS（后端只读）
- 视觉：`node tests/visual_audit.mjs --full --serve --out test-results/visual-frontend-only-export-components-strict` PASS 52/52 张截图；manifest：`test-results/visual-frontend-only-export-components-strict/manifest.json`
- 归档前组合门禁 `bash scripts/gate_check.sh frontend-only-export-components-strict`：通过（1/4 gate change 13/13 未完成 0 + evidence 存在；2/4 contract:check PASS；3/4 gate:full exit 0（类型检查 ✓ 7574ms / lint ✓ 893ms / build ✓ 7586ms / 代码索引回归 ✓ 3138ms / openspec validate ✓ 1660ms）；4/4 `npm run smoke` PASS 8/8（172.6s）；首轮 4/4 因既有 `mock_409_smoke.mjs` flake 7/8，见上）
- 真实后端：N/A（理由见上）
- 专项：`git diff --check` 无输出；`git diff -- src | grep -c '^+.*oxlint-disable'` = 0；`npx oxlint src` 与 `npm run lint` 无任何诊断
**同类扫描**：
- `only-export-components`：9 个警告文件全部清零；`npx oxlint src -A all -D react/only-export-components` exit 0 确认规则升级后无告警；无新增 `oxlint-disable` / `allowExportNames`。
- 组件文件导出面：`router/index.tsx` 仅导出 `AppRouter`（路由表私有）；`main.tsx` 不再声明组件；`ProviderFormModal.tsx` 仅导出组件 + props 类型；`ProviderModelDrawer.tsx` 仅导出组件 + props 类型；`LibraryCard.tsx` 仅导出组件 + props 类型；`PublicationEditor.tsx` 仅导出组件 + props 类型；`ModelSelector.tsx` / `FailoverSourceTag.tsx` / `AssetQualityPanel.tsx` 内部 helper 已去导出；新模块 `FeedbackBridge.tsx` 仅导出单组件。
- 引用完整性：全仓 grep 旧导出名（`maskKey` / `normalizeProtocol` / `protocolSupportsType` / `fieldExtra` / `importProtocolFor` / `TYPE_META` / `typeMetaOf` / `typeLabelOf` / `publicationSyncTargets` / `modelLabel` / `sourceOfProvider` / `qualitySuggestions` / `FeedbackBridge` / `AppRouter`）确认仅保留在新模块/实际消费者；`tests/provider_management_smoke.mjs` 动态导入路径更新；无 barrel 新增。
- 活知识文档：`.claude/rules/frontend-code-style.md` 导出段更新为 error 级并固化拆分/入口组件约定；`docs/engineering/codebase-index.json` 重新生成；`CLAUDE.md` / `README.md` / `docs/engineering` / 活跃 openspec 无其它过时断言（`docs/engineering/codebase-index.md` 对 `src/router/index.tsx` 的 `createBrowserRouter`/懒加载描述仍成立）。
- 搬移等价性：协议清单/别名/归一/能力校验/提示、素材类型图标/颜色/文案、发布同步目标、`modelLabel` 与旧实现逐行比对一致（仅去除多余空行/改为模块归属）；`FeedbackBridge` 行为不变。
**未完成 / 风险**：
- 无阻塞项。
- **既有测试时序 flake（非本 change 引入，未修）**：`tests/mock_409_smoke.mjs` 在核心 smoke 首轮出现既有 25s 等提案按钮超时，`gate_check` 首轮出现预算循环第 13 轮输入框已禁用时仍 `fill` 超时（均为既有套件时序脆弱点，历史已在 `2026-12-09` / `2026-12-17` / `2026-12-18` 归档 evidence 留痕；两次单独复跑 PASS 1/1，最终核心 8/8 与 `gate_check` 复跑 8/8 通过），owner：后续测试加固会话。
- 既有 2 条颜色 warning 与 P2 `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes` 为存量，按 non-goals 未处理。
- `test-results/` 下 review/smoke 日志为 `.gitignore` 忽略的本地证据，不进版本库。
**下一步**：按仓库纪律提交（message 含 `frontend-only-export-components-strict`），执行 `npx openspec archive frontend-only-export-components-strict --skip-specs --yes` 归档、打 tag `frontend-only-export-components-strict-archived` 并更新 `openspec/PROGRESS.md` 快照；下一项评估 P2 `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes`。
