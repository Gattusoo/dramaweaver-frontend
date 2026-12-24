# Gate 报告：frontend-no-unchecked-indexed-access-strict

**范围**：在 `tsconfig.app.json` 与 `tsconfig.node.json` 开启 `noUncheckedIndexedAccess`，清零 235 处存量类型错误（27 个源码文件 + 规则/索引/配置），不改端点、字段、权限、错误码、mock 业务语义与页面 DOM/视觉结构。
**验证状态**：mock 通过（最终代码核心 `npm run smoke` PASS 8/8（159.5s）+ 受影响定向 14/14（4 批：5/5 + 3/3 + 4/4 + 2/2）；`npm run contract:check` PASS）；真实后端 N/A（不改端点 / 序列化器 / 权限 / 计费 / 成员 / 凭证 / 信封；TypeScript 严格选项收口，由 `contract:check` 与 mock / 视觉回归覆盖）；视觉通过（全路由视觉审计 52/52 截图 + `manifest.json`；`visual:diff --subset` PASS，无基线更新）。
**review**：独立只读 reviewer（`.claude/agents/code-reviewer.md`）判断「通过」（0 阻断 / 0 重要 / 0 nit）；核对基线、日志、mock 等价性、组件/页面 DOM 等价性与配置/规则/索引；非 finding 边界差异备注（非法或边界输入由旧异常/崩溃改为 fail/空态/null，正常路径不变）已注明。findings 文件 `test-results/review-frontend-no-unchecked-indexed-access-strict.md`。
**变更文件**：
- 配置 / 规则 / 索引：`tsconfig.app.json`、`tsconfig.node.json`、`.claude/rules/frontend-code-style.md`、`docs/engineering/codebase-index.json`
- API（1）：`src/api/client.ts`
- Hooks（1）：`src/hooks/useAssistantSession.ts`
- 组件（6）：`src/components/assistant/{MessageList,QuestionCard}.tsx`、`src/components/assistant/lineDiff.ts`、`src/components/creator-flow/ScriptDraftModal.tsx`、`src/components/form/FailoverChain.tsx`、`src/components/ui/Markdown.tsx`
- Mock（8）：`src/mock/{adapter,assistant,creatorFlow,distribution,learning,routes,seed,tools}.ts`
- 页面（11）：`src/pages/admin/assets/{AssetLibraryPage,VoiceProfilePage}.tsx`、`src/pages/admin/episodes/{EpisodeEditorPage,ScriptVersionsDrawer}.tsx`、`src/pages/console/ai-providers/{AIProviderPage,ProviderModelDrawer}.tsx`、`src/pages/console/assistant/EvaluationPage.tsx`、`src/pages/create/CreateHomePage.tsx`、`src/pages/dev/ComponentsPreviewPage.tsx`、`src/pages/distribution/{PublicationPage,SubtitleEditor}.tsx`
- OpenSpec：`openspec/changes/frontend-no-unchecked-indexed-access-strict/{.openspec.yaml,proposal.md,design.md,tasks.md,evidence.md}`
- 本地证据（gitignore）：`test-results/review-frontend-no-unchecked-indexed-access-strict.md`、基线 / gate / smoke / visual / contract 日志、`test-results/visual-no-unchecked-indexed-access/manifest.json`
**契约**：N/A（无端点 / 请求响应字段 / 权限 / 错误码 / 信封变更；27 个源码文件仅以局部变量判空、存在性检查、`Number(params[i])` 与等价兜底消除索引访问未检查错误，mock 输出字段集合不变）。边界输入与真实后端对齐：`src/mock/learning.ts` 成本样本不足 2 个变体返回 `cost_conclusion: null`（对齐后端 `learning.py:444-477`）；`src/mock/distribution.ts` 无 READY 视频返回 400（对齐后端 `distribution/views.py:78-100`）；`src/mock/assistant.ts` 缺集/场景/角色时跳过该提案；`EpisodeEditorPage` 无已越线段落回落首段；`EvaluationPage` 空趋势显示 Empty。`npm run contract:check` PASS：Play 18/18、Asset 20/20、LibraryAsset 12/12、TaskRecord 20/20、CreationModel 4/4、AIProvider 19/19、AssistantMessage 7/7（后端只读）。
**测试**：
- `npx tsc -b --force`：exit 0；基线 235 errors / 27 文件（TS2532 130、TS18048 58、TS2345 26、TS2322 16、TS2375 2、TS2379 2、TS2769 1）清零，`tsconfig.node.json` 0 error
- `npm run lint`：exit 0，0 error / 0 warning
- `npm run index`：源码 214（入口可达 211）、路由配置 39（页面 33）、端点调用 177、未解析导入 0
- `npm run gate`：exit 0 → WARN；仅 2 条既有颜色 warning（hex 149 total / 91 bypass / 17 files、rgba 98 total / 89 bypass / 12 files）；import 分层 163 文件 / 0 违规；代码索引一致
- `npm run gate:full`：exit 0（类型检查 ✓ 6936ms / lint ✓ 860ms / build ✓ 7569ms / 代码索引回归 ✓ 2918ms / openspec validate ✓ 1950ms；仅 3 条既有 overview Purpose warning）
- `npm run contract:check`：PASS（见上）
- `npm run smoke`：PASS 8/8（159.5s，日志 `test-results/smoke-core-noUnchecked-impl.log`）
- 受影响定向 mock smoke：`provider_badges` / `provider_management` / `creator_flow` / `asset_library` / `learning` PASS 5/5（309.5s，`test-results/smoke-targeted1-noUnchecked-impl.log`）；`assistant` / `harness` / `tool_registry` PASS 3/3（113.1s，`test-results/smoke-targeted2a-noUnchecked-impl.log`）；`cost_optimization` / `asset_optimization` / `local_workbench` / `shot_status` PASS 4/4（157.2s，`test-results/smoke-targeted2b-noUnchecked-impl.log`）；`approval` / `realtime_trust` PASS 2/2（104.5s，`test-results/smoke-targeted3-noUnchecked-impl.log`）；合计 14/14
- 视觉：`node tests/visual_audit.mjs --full --serve --out test-results/visual-no-unchecked-indexed-access` PASS 52/52（manifest total 52 / failed 0 / blank 0 / pageErrors 0；6 条 consoleErrors 为既有 antd deprecation warning）；`npm run visual:diff -- --current test-results/visual-no-unchecked-indexed-access --subset` PASS（仅 `desktop|/studio/1` MAD 0.06 / max 21、`mobile|/admin/review` MAD 0.00 / max 0 低于阈值渲染噪声；未改基线）；日志 `test-results/visual-noUnchecked-audit.log`、`test-results/visual-noUnchecked-diff.log`
- 归档前组合门禁 `bash scripts/gate_check.sh frontend-no-unchecked-indexed-access-strict`：通过（1/4 gate change 13/13 未完成 0 + evidence 存在；2/4 contract:check PASS；3/4 gate:full exit 0（类型检查 7672ms / lint 1017ms / build 7984ms / 索引回归 3025ms / openspec validate 1648ms）；4/4 `npm run smoke` PASS 8/8（171.3s）；日志 `test-results/gate-check-noUnchecked.log`）
**同类扫描**：
- TypeScript 错误类别：235 处全部消除（TS2532 130、TS18048 58、TS2345 26、TS2322 16、TS2375 2、TS2379 2、TS2769 1）；`tsconfig.node.json` 独立开启 0 error。
- 零绕过：`git diff -U0 -- src` 新增行无 `oxlint-disable` / `@ts-` / `console.log` / `debugger` / 新增 `: any` / 新增非空断言；扫描命中的 `as ScriptBeat`、`params[1] as 'srt' | 'vtt'`、`name as keyof FormValues` 均为既有断言；`git diff --check` 无输出。
- 索引访问模式：`+params[i]` / `+ctx.params[0]` 统一改 `Number(...)`（`Number(undefined)` 与 `+undefined` 同为 `NaN`）；循环/DP/解析循环改用局部变量 + 判空或 `break`；`find/findIndex` 后走原有 404 / `fail(...)` 分支；正则捕获组与固定字面量索引用 `?? ''` / `?? 0` / `?? 2` / `?? 'WIDE'` 等与命中时等价的值；`Record` 读取用可选链或条件展开；无新增 `as` / `!` / `@ts-expect-error` / `oxlint-disable`。
- 请求/响应/mock 形状：未新增或隐藏任何 serializer 字段；`CreateHomePage` / `VoiceProfilePage` / `PublicationPage` 条件展开与旧 `undefined` 传参在 JSON / antd 渲染上等价；`groups` 改为闭合 `Record<ProviderType | 'CUSTOM', ...>` 保持五键与输出顺序；mock 边界 guard 与真实后端行为对齐。
- 活知识：`.claude/rules/frontend-code-style.md` 记录 `noUncheckedIndexedAccess` 判空/迭代/路由参数约定与禁止新增断言抑制；`design.md` D2 同步；`npm run index` 刷新索引；无其它文档断言被推翻。
**未完成 / 风险**：
- 无阻塞项；tasks 13/13 完成，review 通过，证据已落盘。
- 既有 2 条颜色 warning（hex/rgba 绕过统计）为存量，按 non-goals 未处理。
- 边界输入语义变化（与真实后端对齐或修复旧崩溃，正常路径不变）：`src/mock/learning.ts` 成本样本不足 2 个变体返回 `cost_conclusion: null`；`src/mock/distribution.ts` 无 READY 视频返回 400；`src/mock/assistant.ts` 缺集/场景/角色时跳过提案；`EpisodeEditorPage` 无已越线段落回落首段；`EvaluationPage` 空趋势显示 Empty。
- `test-results/` 下日志与 review 文件为 `.gitignore` 忽略的本地证据，不进版本库。
**下一步**：按仓库纪律提交（message 含 `frontend-no-unchecked-indexed-access-strict`），`npx openspec archive frontend-no-unchecked-indexed-access-strict --skip-specs --yes` 归档、打 tag `frontend-no-unchecked-indexed-access-strict-archived` 并更新 `openspec/PROGRESS.md` 快照。
