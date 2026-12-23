# Tasks

## 1. 基线、变更准备与工具

- [x] 1.1 记录 5 条 type-aware 规则启用后的基线（39 处 / 18 文件）并创建 change 四件套。
  - 证据（2026-12-23）：`npx oxlint src -D typescript/no-base-to-string -D typescript/no-redundant-type-constituents -D typescript/restrict-template-expressions -D typescript/no-misused-spread -D typescript/no-meaningless-void-operator` exit 1，共 39 error / 18 文件（`no-base-to-string` 19、`no-redundant-type-constituents` 11、`restrict-template-expressions` 5、`no-misused-spread` 3、`no-meaningless-void-operator` 1）；无其他 error；开工 `npm run gate` WARN-only（2 条既有颜色 warning）。
- [x] 1.2 新增 `src/utils/text.ts`（`formatScalar` / `formatText` / `firstGrapheme`），集中处理 unknown 文本化与字素首字。
  - 证据：`src/utils/text.ts` 定义三个导出；`formatScalar` 接受 string / 有限 number / boolean / bigint，其余回落；`formatText` 额外把对象/数组 JSON 化，循环引用/不可序列化回落；`firstGrapheme` 懒初始化并守卫 `Intl.Segmenter`，不可用时回退首个 code point。

## 2. 修复 39 处 type-aware 诊断

- [x] 2.1 修复 11 处 `no-redundant-type-constituents`（`types/learning.ts`、`types/assetOptimization.ts`、`types/workbench.ts`），收敛冗余字面量成员并在 JSDoc 保留已知取值。
  - 证据：`MergeResolutions = Record<string, unknown>`（JSDoc 记录 `ours | theirs | 任意 JSON 值`，对齐后端 `script_versions.py`）；`AssetCompareFieldDiff.change: string`、`BatchGenerateEntry.reason?: string`、`SystemHealth.deployment_mode: string`、`ArtifactKind = string` 均在 JSDoc 保留已知取值；运行时分支/响应字段未变。
- [x] 2.2 修复 19 处 `no-base-to-string` 与 5 处 `restrict-template-expressions`：`mock/assetLibrary.ts`、`mock/learning.ts`、`mock/tools.ts`、`CreatorFlowPanel.tsx`、`AssetCompareModal.tsx`、`ShotEditDrawer.tsx`、`AssetLibraryPage.tsx`、`ChannelPage.tsx`、`assistant/labels.ts`、`ProviderModelDrawer.tsx`、`ProposalPreviewModal.tsx`。
  - 证据：上述文件改为显式类型收窄或 `formatScalar` / `formatText`；`ChannelPage` resolution/ratio 要求字符串（对齐后端 `str()` 校验）；`ShotEditDrawer` 用 `formatText(detail, '')` 保留空串分支；`npx oxlint src` 0 error。
- [x] 2.3 修复 3 处 `no-misused-spread`（`LibraryCard.tsx` / `AudioWaveform.tsx` 哈希种子改 `for...of`；`VoiceCard.tsx` 首字改 `firstGrapheme`）与 1 处 `no-meaningless-void-operator`（`useAssistantSession.ts` 移除 `void surfaceApproval`）。
  - 证据：`LibraryCard.tsx` / `AudioWaveform.tsx` 仅把 `[...key].reduce` 改为等价的 `for (const c of key)` 累加；`VoiceCard.tsx` 使用 `firstGrapheme(v.name)`；`useAssistantSession.ts` 直接调用 `surfaceApproval(ev.data.approval_id)`（`surfaceApproval` 返回 void，`no-floating-promises` 无报错）。
- [x] 2.4 `npx oxlint src` 复核 39 处清零、无新增 warning、无新增 `oxlint-disable`。
  - 证据：`npm run lint` exit 0，0 error / 89 warnings（与基线一致：49 `only-export-components` + 40 `no-explicit-any`）；`git diff -- src | grep -c '^+.*oxlint-disable'` = 0。
- [x] 2.5 同类扫描（review 修复）：修复 lint 未报的 unknown 展示点（`ChannelPage` 格式要求值、`VoiceCard` 参数值、`CreatorFlowPanel` refs、`mock/tools`、`mock/learning` skillType、`mock/assetLibrary` asset_type）；`ProviderModelDrawer` 头像与 `utils/labels.initialChar` 统一使用 `firstGrapheme`；`formatScalar`/`formatText` 对非有限 number 回落、`Intl.Segmenter` 懒初始化守卫。
  - 证据：review 第 1 轮 2 重要 + 4 nit 全部处理（见 `test-results/review-frontend-type-aware-strict.md`）；`grep -rn "String(" src` 逐条复核并修复所列站点；`ProviderModelDrawer.tsx` 与 `utils/labels.ts` 使用 `firstGrapheme`；`text.ts` 懒初始化守卫 + 非有限 number 回落；`correctness_smoke` `text-format-safe-unknown` 覆盖无 Segmenter 回退与边界值。

## 3. 配置、文档与回归

- [x] 3.1 `.oxlintrc.json` 将 5 条规则从 `off` 升为 `error`；同步 `.claude/rules/frontend-code-style.md` 规则说明与写法约定。
  - 证据：`.oxlintrc.json` 第 18-22 行 5 条规则均为 `"error"`；规则文档补充 unknown 统一走 `@/utils/text`、联合类型不得写 `'a' | string`、字符串不展开（哈希用 `for...of`、首字用 `firstGrapheme`）、不对 void 函数加 `void`，并按 review nit 写明 `formatText` 直出类型与回落范围。
- [x] 3.2 补类级回归：`tests/correctness_smoke.mjs` 新增 `text-format-safe-unknown`，断言 `formatScalar` / `formatText` / `firstGrapheme`（含空串、组合 emoji、无 Segmenter 回退）与 `toolLabel` 对非标量/缺失 `episode_number` 回落 `?` 且不出现 `[object Object]`。
  - 证据：`node scripts/smoke_mock.mjs --test correctness_smoke.mjs --verbose` PASS 22/22，`PASS text-format-safe-unknown — {"scalarNumber":"3","scalarObject":"?","scalarNaN":"?","scalarInfinity":"?","textObject":"{\"a\":1}","textArray":"[1,2]","textBigint":"10","textCircular":"—","textNull":"","textUndefined":"—","textSymbol":"—","textFunction":"—","textNaN":"—","grapheme":"👨‍👩‍👧‍👦","graphemeEmpty":"","graphemeFallback":"👨","initialChar":"👨‍👩‍👧‍👦","epNumber":"读取第 3 集剧本","epMissing":"读取第 ? 集剧本","epObject":"读取第 ? 集剧本"}`（缺失 `episode_number` 的 `epMissing` 与对象 `epObject` 均回退 `?`）。

## 4. 验证与收口

- [x] 4.1 `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full` 通过。
  - 证据（2026-12-23，review 修复后）：`npx tsc -b --force` exit 0；`npm run lint` exit 0（0 error / 89 warnings）；`npm run index` 后 `npm run gate` exit 0（WARN 仅 2 条既有颜色 warning）；`npm run gate:full` exit 0（类型检查 ✓ 7191ms / lint ✓ 893ms / build ✓ 7715ms / 索引回归 ✓ 2942ms / openspec validate ✓ 1698ms，仅 3 条既有 overview Purpose warning）。
- [x] 4.2 `npm run smoke`、受影响扩展 mock 套件、`npm run contract:check` 通过。
  - 证据（2026-12-23，review 修复后）：`npm run smoke` PASS 8/8（172.8s）；`node scripts/smoke_mock.mjs --test tool_registry_smoke.mjs --test learning_smoke.mjs --test asset_library_smoke.mjs --test asset_optimization_smoke.mjs --test creator_flow_smoke.mjs --test provider_management_smoke.mjs --test assistant_smoke.mjs` PASS 7/7（441.4s）；`npm run contract:check` PASS（Play 18/18、Asset 20/20、LibraryAsset 12/12、TaskRecord 20/20、CreationModel 4/4、AIProvider 19/19、AssistantMessage 7/7，后端只读）。首次全量 attempt 的 `correctness_smoke` 预览按钮 45s 超时 flake 详见 `evidence.md` 风险记录。
- [x] 4.3 独立只读 reviewer 审查，findings 落 `test-results/review-frontend-type-aware-strict.md` 并处理。
  - 证据：第 1 轮「可修后通过」（2 重要 + 4 nit）；全部修复并补回归后第 2 轮「通过」（新增 1 条文档 nit 已修，无剩余 findings），见 findings 文件。
- [x] 4.4 写 `evidence.md`，跑 `npm run gate -- --change frontend-type-aware-strict --require-complete --require-evidence`。
  - 证据：`evidence.md` 已落盘；`bash scripts/gate_check.sh frontend-type-aware-strict` 通过（含 `npm run gate -- --change frontend-type-aware-strict --require-complete --require-evidence`、contract:check、gate:full、smoke，见最终 Gate 报告）。
- [x] 4.5 按仓库纪律提交（message 含 change 名）并归档（skip_specs），更新 `openspec/PROGRESS.md` 快照。
  - 证据：提交信息含 `frontend-type-aware-strict`（`git log`）；执行 `npx openspec archive frontend-type-aware-strict --skip-specs --yes` 归档并打 tag `frontend-type-aware-strict-archived`；`openspec/PROGRESS.md` 已更新归档数与说明。
