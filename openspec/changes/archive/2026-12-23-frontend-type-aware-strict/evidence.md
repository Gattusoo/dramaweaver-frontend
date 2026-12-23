# Gate 报告：frontend-type-aware-strict

**范围**：收口 P1 剩余 type-aware 规则——修复 5 条 `off` 规则下的 39 处存量（`no-base-to-string` 19、`no-redundant-type-constituents` 11、`restrict-template-expressions` 5、`no-misused-spread` 3、`no-meaningless-void-operator` 1），新增 `src/utils/text.ts` 安全文本化/字素工具，5 条规则升为 `error`；同步规则文档与 change 文档；补充安全格式化回归断言。
**验证状态**：mock 通过（核心 `npm run smoke` 8/8（172.8s）+ 受影响扩展 7/7（441.4s），含新增 `text-format-safe-unknown` 22/22 断言）；真实后端 N/A（不改端点 / 契约字段 / 权限 / 计费 / 错误码 / mock 业务分支；`npm run contract:check` 静态对照 PASS）；视觉 N/A（DOM 结构/样式无改动；哈希种子保持 code point 语义，头像首字对 ASCII/CJK 不变，组合 emoji 改善）。
**review**：两轮独立只读 reviewer——第 1 轮「可修后通过」（2 重要 + 4 nit：`Intl.Segmenter` 顶层构造风险、unknown `String()` 同类残留、首字切分不统一、文档计数/测试落点不一致、规则文档索引循环措辞、注释与边界行为），全部修复并复验后第 2 轮「通过」（新增 1 条文档 nit 已修，无剩余 findings）；详见 `test-results/review-frontend-type-aware-strict.md`。
**变更文件**：
- 配置 / 规则 / 索引：`.oxlintrc.json`、`.claude/rules/frontend-code-style.md`、`docs/engineering/codebase-index.json`
- 新增工具：`src/utils/text.ts`
- 类型收敛：`src/types/learning.ts`、`src/types/assetOptimization.ts`、`src/types/workbench.ts`
- Mock：`src/mock/assetLibrary.ts`、`src/mock/learning.ts`、`src/mock/tools.ts`
- 组件 / 页面 / hooks / utils：`src/components/asset/AssetCompareModal.tsx`、`src/components/asset/AudioWaveform.tsx`、`src/components/assistant/ProposalPreviewModal.tsx`、`src/components/assistant/labels.ts`、`src/components/creator-flow/CreatorFlowPanel.tsx`、`src/hooks/useAssistantSession.ts`、`src/pages/admin/assets/AssetLibraryPage.tsx`、`src/pages/admin/assets/LibraryCard.tsx`、`src/pages/admin/assets/VoiceCard.tsx`、`src/pages/admin/episodes/ShotEditDrawer.tsx`、`src/pages/console/ai-providers/ProviderModelDrawer.tsx`、`src/pages/distribution/ChannelPage.tsx`、`src/utils/labels.ts`
- 测试：`tests/correctness_smoke.mjs`（新增 `text-format-safe-unknown`）
- OpenSpec / review：`openspec/changes/frontend-type-aware-strict/{proposal,design,tasks,evidence}.md`、`.openspec.yaml`、`test-results/review-frontend-type-aware-strict.md`
**契约**：N/A（无端点 / 字段 / 权限 / 错误码变更；`MergeResolutions` 等仅删除被 `string` 覆盖的冗余字面量成员并在 JSDoc 保留已知值，参考后端 `apps/creation/assistant/script_versions.py` / `views.py`；`contract:check` PASS：Play 18/18、Asset 20/20、LibraryAsset 12/12、TaskRecord 20/20、CreationModel 4/4、AIProvider 19/19、AssistantMessage 7/7，后端只读）。
**测试**：
- `npx tsc -b --force`：exit 0（2026-12-23）
- `npm run lint`：exit 0，0 error / 89 warnings（与基线一致：49 `only-export-components` + 40 `no-explicit-any`；5 条新规则均为 `error`，39 处诊断清零，无新增 `oxlint-disable`）
- `npm run gate`：exit 0 → WARN；仅 2 条既有颜色 warning（hex 149 total / 91 bypass / 17 files、rgba 98 total / 89 bypass / 12 files，与基线相同）；import 分层 158 文件 / 0 违规；harness 完整性 18 项 / 0 missing；知识层路径 79 个全部存在；CLAUDE.md 71/100；代码索引与源码一致
- `npm run gate:full`：exit 0（类型检查 ✓ 7191ms、lint ✓ 893ms、build ✓ 7715ms、代码索引回归 ✓ 2942ms、openspec validate ✓ 1698ms，仅 3 条既有 overview Purpose warning）
- `node scripts/smoke_mock.mjs --test correctness_smoke.mjs --verbose`：PASS 22/22，`PASS text-format-safe-unknown — {...}`（含 `formatScalar(NaN/Infinity)`、`formatText(undefined/symbol/function/bigint/array/NaN/循环引用)`、`firstGrapheme('')`、无 `Intl.Segmenter` 回退 `👨`、`initialChar` 组合 emoji、`toolLabel` 数字/缺失/对象 `episode_number`）
- mock 核心：`npm run smoke` PASS 8/8（172.8s）；扩展：`node scripts/smoke_mock.mjs --test tool_registry_smoke.mjs --test learning_smoke.mjs --test asset_library_smoke.mjs --test asset_optimization_smoke.mjs --test creator_flow_smoke.mjs --test provider_management_smoke.mjs --test assistant_smoke.mjs` PASS 7/7（441.4s）
- 真实后端：N/A（理由见上）
- 视觉：N/A（理由见上）
- 专项：`grep -n "no-base-to-string\|no-redundant-type-constituents\|restrict-template-expressions\|no-misused-spread\|no-meaningless-void-operator" .oxlintrc.json` 5 条均 `"error"`；`git diff -- src | grep -c '^+.*oxlint-disable'` = 0；`git diff --check` 无输出
**同类扫描**：
- unknown 展示文本：`grep -rn "String(" src` 逐条复核；修复 lint 未报但可复现 `[object Object]` 的站点——`ChannelPage.tsx` 格式要求列、`VoiceCard.tsx` 参数值、`CreatorFlowPanel.tsx` refs、`mock/tools.ts` 校验错误/示例类型查找、`mock/learning.ts` `skillType`、`mock/assetLibrary.ts` `asset_type` 校验；其余 `String()` 为已收窄标量或路由/数值格式化。
- 首字 / 字符串切分：`ProviderModelDrawer.tsx` 头像改 `firstGrapheme`；`utils/labels.ts` `initialChar` 委托 `firstGrapheme`（`CharacterList` / `CoverGlyph` 复用）；哈希种子两处改为 `for (const c of str)` 保持 code point 语义；`grep` 无其它字符串展开。
- 类型联合：从 `no-redundant-type-constituents` 入口修复 3 个类型文件；无其它 `'literal' | string` 新告警。
- 文档同步：`.claude/rules/frontend-code-style.md` 规则说明与 `design.md` / `proposal.md` / `tasks.md` 计数、测试落点、同类扫描保持一致。
**未完成 / 风险**：
- 无阻塞项。
- **mock 核心 smoke 首次 flake（观察记录）**：review 修复前第一次 `npm run smoke` 在 `correctness_smoke.mjs` 等待「预览」按钮 45s 超时（7/8，203.5s）；该套件单独复跑 PASS（21.2s），全量复跑 PASS 8/8（173.4s），review 修复后最终全量 PASS 8/8（172.8s）。改动不涉及 mock 助手流（此前多次记录同类 mock 助手时序 flake）；若再现需抓取浏览器 console / network 日志定位，owner：下个触达 `tests/correctness_smoke.mjs` 的会话。
- 既有 89 条 lint warning（40 `no-explicit-any` + 49 `only-export-components`）与 2 条颜色 warning 为存量，按 non-goals 未处理；其余 P1/P2（`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes` 等）未处理。
**下一步**：按仓库纪律提交（message 含 `frontend-type-aware-strict`），随后 `npx openspec archive frontend-type-aware-strict --skip-specs --yes` 归档、打 tag `frontend-type-aware-strict-archived` 并更新 `openspec/PROGRESS.md` 快照。
