# Proposal: 收口剩余 type-aware 规则存量并升级为 error

## Why

上一个 change `frontend-code-standards-baseline`（已归档）开启了 oxlint type-aware，但把 5 条剩余 type-aware 规则显式设为 `off`，以隔离 39 条存量（`no-base-to-string` 19、`no-redundant-type-constituents` 11、`restrict-template-expressions` 5、`no-misused-spread` 3、`no-meaningless-void-operator` 1），并登记为 P1。这些规则能直接拦截 `String(unknown)` 产出 `[object Object]`、冗余联合类型、字符串展开拆坏 Unicode 字符、对 void 返回值滥用 `void` 等真实缺陷；长期 `off` 会让新代码继续引入同类问题。

## What Changes

- 新增 `src/utils/text.ts` 提供 `formatScalar` / `formatText` / `firstGrapheme`，统一安全地把 `unknown` 转成展示或日志文本（原始值直出、对象 JSON 化、循环引用兜底），避免 `[object Object]`。
- 修复 19 处 `no-base-to-string` 与 5 处 `restrict-template-expressions`：mock 变体/工具类型/分集错误消息、助手工具标签与字段展示、素材对比、镜头预览错误详情、发布渠道校验、素材库校验、模型参数默认值等改用显式收窄或 `formatScalar` / `formatText`。
- 修复 11 处 `no-redundant-type-constituents`：`MergeResolutions`、对比字段 `change`、批量生成 `reason`、`deployment_mode`、`ArtifactKind` 去掉被 `string` 覆盖的字面量成员，保留已知取值注释。
- 修复 3 处 `no-misused-spread`：两处装饰波形种子改为 `for...of` 累加（保持原 code point 语义与视觉结果）；`VoiceCard` 头像首字改用 `Intl.Segmenter` 按字素取首字符。
- 修复 1 处 `no-meaningless-void-operator`：`useAssistantSession` 移除对 void 函数 `surfaceApproval` 的无意义 `void`。
- 同类扫描（review 发现）：修复 lint 未报的 unknown 展示点（`ChannelPage` 格式要求值、`VoiceCard` 参数值、`CreatorFlowPanel` refs 值、`mock/tools` 校验/示例类型、`mock/learning` skillType、`mock/assetLibrary` asset_type 校验）；首字切分统一到 `firstGrapheme`（`ProviderModelDrawer` 头像与 `utils/labels.initialChar`）。
- `.oxlintrc.json` 把上述 5 条规则从 `off` 升为 `error`；同步 `.claude/rules/frontend-code-style.md` 的规则说明与写法约定。

## Non-goals

- 不改动 API 端点、契约字段（仅去掉等价冗余的联合类型字面量成员并保留 JSDoc 说明）、权限、错误码或 mock 响应字段/业务分支。
- 不处理 `no-explicit-any`、`only-export-components`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes` 等其余 P1/P2 项。

## Capabilities

### New Capabilities

（无；纯 lint 驱动的等价收口与安全格式化，按惯例 `skip_specs: true`。）

### Modified Capabilities

（无）

## Impact

- 配置：`.oxlintrc.json`
- 规则文档：`.claude/rules/frontend-code-style.md`
- 新增工具：`src/utils/text.ts`
- 源码：`src/types/{learning,assetOptimization,workbench}.ts`、`src/mock/{assetLibrary,learning,tools}.ts`、`src/components/{creator-flow/CreatorFlowPanel,asset/AssetCompareModal,asset/AudioWaveform,assistant/labels,assistant/ProposalPreviewModal}.tsx|ts`、`src/pages/admin/episodes/ShotEditDrawer.tsx`、`src/pages/admin/assets/{AssetLibraryPage,LibraryCard,VoiceCard}.tsx`、`src/pages/distribution/ChannelPage.tsx`、`src/pages/console/ai-providers/ProviderModelDrawer.tsx`、`src/utils/labels.ts`、`src/hooks/useAssistantSession.ts`
- 测试：相关 mock smoke（工具注册表 / 学习 / 素材库 / 素材优化 / 创作流等）与全量核心 smoke
- 验证：tsc / lint / gate / gate:full / smoke / contract:check / 独立 review

## 验收判据

- `.oxlintrc.json` 中 5 条规则均为 `error`，`npx oxlint src` 0 error，无新增 `oxlint-disable` 抑制。
- 39 处 type-aware 诊断全部清零；`npm run lint` 不引入新 warning。
- `npx tsc -b --force`、`npm run gate`、`npm run gate:full`、`npm run smoke`、`npm run contract:check` 通过；受影响 mock 扩展套件通过。
- 独立只读 reviewer 审查通过，`evidence.md` 落盘。
