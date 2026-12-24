# Gate 报告：frontend-exact-optional-property-strict

**范围**：在 `tsconfig.app.json` 与 `tsconfig.node.json` 开启 `exactOptionalPropertyTypes`，按“自有类型显式 `| undefined` / 第三方 props 调用点归一化 / 不改运行时形状与序列化”清零 106 处存量（55 个源码文件 + 规则/索引/配置），不改端点、字段、权限、错误码、mock 业务语义与页面 DOM/视觉结构。
**验证状态**：mock 通过（最终代码核心 `npm run smoke` PASS 8/8（170.7s）+ 受影响定向 7 个套件最终隔离复跑 PASS 7/7（409.8s；首轮 `assistant_smoke` 5s 停止按钮等待窗口超时，单独复跑 1/1 与隔离复跑 7/7 通过，详见测试段）；`npm run contract:check` PASS）；真实后端 N/A（不改端点 / 序列化器 / 权限 / 计费 / 成员 / 凭证 / 信封；TypeScript 严格选项收口，由 `contract:check` 与 mock / 视觉回归覆盖）；视觉通过（全路由视觉审计 52/52 截图 + `manifest.json`；`visual:diff --subset` PASS，无基线更新）。
**review**：独立只读 reviewer（`.claude/agents/code-reviewer.md`）第 1 轮「可修后通过」→ 1 条重要 finding 经基线 `safeMediaUrl(url) &&` 反证后撤回、1 条 nit（poster 不可达 guard）改 `flatMap` 关闭，同时修复实现者自查 + visual diff 捕获的 `StatCard` antd Skeleton `loading` 存在性回归；第 2 轮复审「通过」（本轮无 findings，确认无其它 antd 属性存在性回归）。findings 文件 `test-results/review-frontend-exact-optional-property-strict.md`。
**变更文件**：
- 配置 / 规则 / 索引：`tsconfig.app.json`、`tsconfig.node.json`、`.claude/rules/frontend-code-style.md`、`docs/engineering/codebase-index.json`
- 类型：`src/types/{assistant,creatorFlow,models}.ts`
- API：`src/api/{assistant,client,flow,learning,plays,resources}.ts`
- Mock：`src/mock/{creatorFlow,routes,tools}.ts`
- 组件（21）：`src/components/asset/{AssetCompareModal,AssetPreview,AssetQualityPanel,AudioWaveform,ImageViewer}.tsx`、`src/components/assistant/{AssistantEntry,Composer,PlanProgressIndicator,QuestionCard,ToolCallChip}.tsx`、`src/components/billing/FailoverSourceTag.tsx`、`src/components/creator-flow/ScriptDraftModal.tsx`、`src/components/form/{FailoverChain,JSONEditor,ModelSelector}.tsx`、`src/components/tree/{TaskTree,Timeline}.tsx`、`src/components/ui/{ConfirmDialog,EmptyState,StatCard}.tsx`、`src/components/work/WorkCard.tsx`
- 页面（22）：`src/pages/admin/assets/{AssetLibraryPage,VoiceCard}.tsx`、`src/pages/admin/episodes/{BatchGenerateModal,ShotCards}.tsx`、`src/pages/admin/plays/EpisodeCards.tsx`、`src/pages/console/agent-configs/{AgentConfigEditorPage,ModelSections}.tsx`、`src/pages/console/ai-providers/{ProviderCard,ProviderFormModal,ProviderModelDrawer}.tsx`、`src/pages/console/assistant/ToolReviewPage.tsx`、`src/pages/console/generation/{ConsoleSections,HealthCard,ReviewAssetsGrid,ReviewModal,TaskRecoveryModal}.tsx`、`src/pages/dashboard/cost/CostDashboardPage.tsx`、`src/pages/dashboard/widgets.tsx`、`src/pages/distribution/{EpisodeOutputsPage,PublicationEditor}.tsx`、`src/pages/settings/SettingsPage.tsx`、`src/pages/wallet/WalletPage.tsx`
- OpenSpec：`openspec/changes/frontend-exact-optional-property-strict/{.openspec.yaml,proposal.md,design.md,tasks.md,evidence.md}`
- 本地证据（gitignore）：`test-results/review-frontend-exact-optional-property-strict.md`、基线 / gate / smoke / visual / contract 日志、`test-results/visual-frontend-exact-optional-property-strict/manifest.json`
**契约**：N/A（无端点 / 请求响应字段 / 权限 / 错误码 / 信封变更；55 个源码文件仅调整 TypeScript 可选属性声明与调用点归一化；`src/mock/routes.ts` 未触碰协议分支由 `old.api_protocol` 改为 `old.api_protocol ?? null`，stored provider 字段恒为 `null | string`，与 `AIProviderSerializer` 读侧字段一致，响应形状不变）。`npm run contract:check` PASS：Play 18/18、Asset 20/20、LibraryAsset 12/12、TaskRecord 20/20、CreationModel 4/4、AIProvider 19/19、AssistantMessage 7/7（后端只读）。
**测试**：
- `npx tsc -b --force`：exit 0；基线 106 errors / 60 文件（TS2375 87、TS2379 17、TS2322 2）清零，`tsconfig.node.json` 0 error
- `npm run lint`：exit 0，0 error / 0 warning
- `npm run index`：源码 214（入口可达 211）、路由配置 39（页面 33）、端点 177、未解析导入 0
- `npm run gate`：exit 0 → WARN；仅 2 条既有颜色 warning（hex 149 total / 91 bypass / 17 files、rgba 98 total / 89 bypass / 12 files）；import 分层 163 文件 / 0 违规；代码索引一致
- `npm run gate:full`：exit 0（类型检查 ✓ / lint ✓ / build ✓ / 代码索引回归 ✓ / openspec validate ✓；仅 3 条既有 overview Purpose warning）
- `npm run contract:check`：PASS（见上）
- `npm run smoke`（最终代码）：PASS 8/8（170.7s，日志 `test-results/smoke-core-final-exact-optional.log`；`mock_409_smoke` 本轮 83.3s 通过）
- 受影响定向 mock smoke（最终代码）：`provider_management` / `assistant` / `creator_flow` / `asset_library` / `cost_optimization` / `tool_registry` / `learning` 最终隔离复跑 PASS 7/7（409.8s，日志 `test-results/smoke-targeted-final-exact-optional.log`）。首轮定向运行在 `assistant_smoke.mjs` 的 `waitFor('停止')` 5s 窗口超时失败（6/7，7.1s，摘录 `test-results/smoke-targeted-first-run-failure-exact-optional.log`），立即单独复跑 `node scripts/smoke_mock.mjs --test assistant_smoke.mjs` PASS 1/1（41.2s，日志 `test-results/smoke-assistant-standalone-exact-optional.log`），再隔离重跑 7/7 通过；核查该断言等待的 `running` 仅由既有 `useAssistantSession.startPolling` 驱动，本 change 未修改该 hook / 轮询逻辑，`Composer` 本次唯一运行相关改动是 `stopping` 缺省时把 Button `loading` 归一为 `false`（显隐仍只由 `running` 决定），与旧 `loading={undefined}` 等价；按既有测试时序脆弱点留痕，非本 change 语义回归。
- 视觉：`node tests/visual_audit.mjs --full --serve --out test-results/visual-frontend-exact-optional-property-strict` PASS 52/52（manifest failed 0 / blank 0 / pageErrors 0；6 条 consoleErrors 为既有 antd deprecation warning）；`npm run visual:diff -- --current test-results/visual-frontend-exact-optional-property-strict --subset` PASS（仅 `desktop|/studio/1` MAD 0.06、`mobile|/admin/review` MAD 0.00 低于阈值渲染噪声；未改基线）
- 首轮 visual diff FAIL（`desktop|/dev/components` MAD 1.17 / max 43、`mobile|/voice-profiles` MAD 1.05 / max 44）定位到 `StatCard` 省略 antd Skeleton `loading` 属性会永久渲染骨架屏（`Skeleton.js:105` `if (loading || !('loading' in props))`），改为 `loading={loading ?? false}` 后重跑通过
- 归档前组合门禁 `bash scripts/gate_check.sh frontend-exact-optional-property-strict`：通过（1/4 gate change 13/13 未完成 0 + evidence 存在；2/4 contract:check PASS；3/4 gate:full exit 0（类型检查 7228ms / lint 927ms / build 7949ms / 索引回归 3166ms / openspec validate 1746ms）；4/4 `npm run smoke` PASS 8/8（174.8s）；日志 `test-results/gate-check-exact-optional.log`）
**同类扫描**：
- TypeScript 错误类别：106 处全部消除（TS2375 87、TS2379 17、TS2322 2）；`tsconfig.node.json` 独立开启 0 error。
- 第三方属性存在性：全仓 `Skeleton` 仅 `StatCard` 带 children + `loading`；逐项复核本次改动涉及的 `Modal onCancel`、`Select id/className`、`Tree height`、`Menu items`、`Button danger/loading/disabled`、`Tag color`、`Form.Item validateStatus`、`Input status`、`Dropdown disabled` 与 antd 实现，均与基线运行时行为等价；`StatCard` 已修复并由视觉基线覆盖。
- 零绕过：`git diff -U0 -- src` 新增行无 `oxlint-disable` / `@ts-` / `console.log` / `debugger` / `: any` / 非空断言；唯一命中的 `as const` / `as string[]` 为 `QuestionCard.tsx` 既有行（本次仅改 `disabled` 默认值）；`git diff --check` 无输出。
- 请求/响应/ mock 形状：JSON 请求字段仅在 `JSON.stringify` 会省略且既有线格式等价缺省处允许 `| undefined`（注释说明）；mock 未新增/隐藏字段；`EpisodeOutputsPage` 修改前后均以 `safeMediaUrl` 过滤衍生链接与封面候选，`flatMap` 产出的 `{ poster, src }` 渲染 DOM 等价。
- 活知识：`.claude/rules/frontend-code-style.md` 记录 strict + `exactOptionalPropertyTypes`、自有 props `| undefined`、第三方调用点归一化与属性存在性检查（Skeleton 示例）、JSON 请求体省略语义；`design.md` D2 同步；`npm run index` 刷新索引；无其它文档断言被推翻。
**未完成 / 风险**：
- 无阻塞项；tasks 13/13 完成，review 通过，证据已落盘。
- 既有 2 条颜色 warning（hex/rgba 绕过统计）与后续 P2 `noUncheckedIndexedAccess` 为存量，按 non-goals 未处理（`test-results/baseline-noUncheckedIndexedAccess.log` 基线 231 errors）。
- **既有测试时序脆弱点（非本 change 引入，未修）**：首轮定向运行中 `tests/assistant_smoke.mjs:102` 等待「停止」按钮出现 5s 超时（6/7，7.1s；摘录 `test-results/smoke-targeted-first-run-failure-exact-optional.log`），单独复跑 PASS 1/1（41.2s）且隔离重跑 7/7 PASS（409.8s），`gate_check` 核心 smoke 8/8 PASS（174.8s）；该等待由既有 `useAssistantSession.startPolling` 驱动，本 change 未改该 hook / 轮询 / 停止按钮显隐条件（`Composer` 仅将缺省 `stopping` 的 `loading` 归一为 `false`，与旧 `loading={undefined}` 等价），owner：后续测试加固会话。
- `test-results/` 下日志与 review 文件为 `.gitignore` 忽略的本地证据，不进版本库。
**下一步**：按仓库纪律提交（message 含 `frontend-exact-optional-property-strict`），`npx openspec archive frontend-exact-optional-property-strict --skip_specs --yes` 归档、打 tag `frontend-exact-optional-property-strict-archived` 并更新 `openspec/PROGRESS.md` 快照；下一项 P2 候选 `noUncheckedIndexedAccess`。
