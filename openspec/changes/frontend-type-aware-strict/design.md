# Design

## Context

承接已归档的 `frontend-code-standards-baseline`（P1 剩余项）与 `frontend-no-misused-promises-strict`。当前 `.oxlintrc.json` 把 5 条 type-aware 规则设为 `off`；以 `-D` 临时启用测得 39 条 error / 18 文件：

| 规则 | 数量 | 分布 |
| --- | --- | --- |
| `typescript/no-base-to-string` | 19 | mock 4、组件/页面 10、助手标签 5 |
| `typescript/no-redundant-type-constituents` | 11 | `src/types` 3 文件 |
| `typescript/restrict-template-expressions` | 5 | `labels.ts` 4、`mock/learning.ts` 1 |
| `typescript/no-misused-spread` | 3 | 字符串展开（哈希种子 2、头像首字 1） |
| `typescript/no-meaningless-void-operator` | 1 | `useAssistantSession.ts` |

## Decisions

### D1: 5 条规则全部升为 error，不配置豁免、不加抑制

这些规则命中的都是真实风险点（`[object Object]`、冗余类型、Unicode 拆坏、无意义 `void`），不采用 `allow` 选项或行内禁用；修复后统一在 `.oxlintrc.json` 设 `"error"`。

### D2: 安全的 unknown → 文本转换（`src/utils/text.ts`）

新增共享工具，避免 18 个文件各写一套：

- `formatScalar(value, fallback)`：仅接受 `string | number | boolean | bigint` 直出，其余（对象/数组/null/undefined/symbol/function）返回 `fallback`。用于只应接受标量的场景（工具标签集数、校验器、mock 字段）。
- `formatText(value, fallback)`：原始值直出；`null/undefined` 返回 `fallback`；对象/数组 `JSON.stringify`；循环引用或不可序列化时返回 `fallback`。用于展示文本（`ProviderModelDrawer` 参数默认值、`ProposalPreviewModal` 字段值、`fieldText` 兜底、错误 `detail` 判断等）。
- `firstGrapheme(text)`：懒初始化并守卫 `Intl.Segmenter`（不可用时回退首个 code point，避免不支持该 API 的浏览器在模块导入期崩溃），按字素取首个用户可见字符（组合 emoji 不拆散）；用于声线头像首字、`ProviderModelDrawer` 头像与 `utils/labels.initialChar`（后者保留导出并委托）。

关键点：`formatText` 对 `null/undefined` 返回 `fallback`，保证 `ShotEditDrawer` 的 `detail` 判断（空串才视为未返回 detail）语义不变；`ProviderModelDrawer` 对 `null` 默认值显式传 fallback `'null'` 保留原展示；非有限 number（`NaN`/`Infinity`）按不可展示值返回 `fallback`。`formatScalar` / `formatText` 的注释与支持类型（string / 有限 number / boolean / bigint，其余回落）一致。

逐站点处理：

| 站点 | 处理 |
| --- | --- |
| `mock/assetLibrary.ts` `trimText` | `formatScalar(value, '').trim()`（字符串/数字/布尔/大整数保留，对象不再变 `[object Object]`） |
| `mock/learning.ts` `normalizeVariants` | key/name 用 `formatScalar(值 ?? 回退, 回退)`，保留 `??` 语义（空串不回落） |
| `mock/learning.ts` `episodeOf` | 404 文案用 `formatScalar(number, '?')`，`parsed` 查集逻辑不变 |
| `mock/tools.ts` 参数类型列 | 数组逐项 `formatScalar(item, '-')` 后 `\|` 连接；标量 `formatScalar(raw, '-')` |
| `CreatorFlowPanel.tsx` `itemLabel` | dialogue/scene_number 用 `formatScalar` 保留 `??` 回退；name/id 依次 `formatScalar(..., '')`，最后 `formatText(rec, '—')` 兜底 |
| `AssetCompareModal.tsx` `showValue` / `money` | 保留 pretty JSON；catch / 非有限数用 `formatText(v, '—')` |
| `ShotEditDrawer.tsx` detail | `formatText(detail, '')`：对象变非空 JSON 仍走普通错误分支，null/undefined 仍为空串走开关关闭分支 |
| `AssetLibraryPage.tsx` 授权校验 | `formatScalar(value, '').trim()` 判空 |
| `ChannelPage.tsx` resolution / ratio | 非空时要求 `typeof === 'string'` 且匹配正则（与后端 `str()` 校验对齐，数组/对象不再意外通过） |
| `assistant/labels.ts` `toolLabel` | `const ep = formatScalar(input.episode_number, '?')`，4 处模板直接用 `${ep}` |
| `assistant/labels.ts` `fieldText` | 数组/普通对象分支后 `const s = formatText(value, '')` |
| `ProviderModelDrawer.tsx` default | `formatText(f.default, f.default === null ? 'null' : '—')` |
| `ProposalPreviewModal.tsx` `show` | null/undefined → `'—'`，其余 `formatText(v, '—')` |

同类扫描补充（review）：`ChannelPage` 格式要求列显示 `formatText(value, '')`；`VoiceCard` 参数值 `formatText(val, '—')`；`CreatorFlowPanel` refs 的 scenes/scene/其它值改用 `formatScalar`/`formatText`；`mock/tools.ts` 的 required 错误与 `sampleFor` 查找改用 `formatScalar`；`mock/learning.ts` `skillType` 先 `formatScalar` 再匹配；`mock/assetLibrary.ts` `asset_type` 校验用 `formatScalar(v, '')`。

### D3: 冗余联合类型收敛（保留已知取值注释）

被 `string` 覆盖的字面量成员对类型检查零贡献，直接收敛并保留 JSDoc 已知值，避免丢失契约信息：

- `MergeResolutions = Record<string, unknown>`：后端 `resolutions` 值可为 `"ours" | "theirs" | 任意 JSON 值`（参考 `script_versions.py:162` 与 `views.py:1699`），JSDoc 写明约定。
- `AssetCompareFieldDiff.change: string`：当前后端返回 `'modified'`，JSDoc 注明。
- `BatchGenerateEntry.reason?: string`：JSDoc 列出已知值 `already_ready | in_progress | no_dialogue | billing_gate | tts_disabled`。
- `SystemHealth.deployment_mode: string`：JSDoc 注明 `local | shared`。
- `ArtifactKind = string`：JSDoc 注明已知 `preview`。

不改运行时分支与 mock 返回字段。

### D4: 字符串展开（`no-misused-spread`）

- `LibraryCard.tsx` `bars` 与 `AudioWaveform.tsx` `buildBars`：`[...key].reduce(...)` 改为 `for (const c of key) seed += c.charCodeAt(0)`——仅作稳定装饰性哈希种子，不用于展示切分；`for...of` 与展开对字符串的 code point 迭代完全一致，视觉结果不变。
- `VoiceCard.tsx` 头像首字：`{[...v.name][0]}` 改为 `{firstGrapheme(v.name)}`，用 `Intl.Segmenter` 按字素取首字符，组合 emoji/ZWJ 序列不再被拆成半个。
- 同类扫描（review）：`ProviderModelDrawer.tsx` 头像由 `name.slice(0, 1)` 改为 `firstGrapheme`（避免非 BMP 半个代理对）；`utils/labels.ts` 的 `initialChar` 委托 `firstGrapheme`（`CharacterList` / `CoverGlyph` 复用，移除重复的 `Array.from(s)[0]` 实现）。

### D5: `no-meaningless-void-operator`

`surfaceApproval` 是返回 `void` 的 `useCallback`（内部 fire-and-forget 写回 `assistantApi.getApproval`，`.catch` 已处理），调用处 `void surfaceApproval(...)` 的 `void` 无意义，直接调用 `surfaceApproval(ev.data.approval_id)`；不触发 `no-floating-promises`。

### D6: 文档与验证

- `.claude/rules/frontend-code-style.md` 增加这 5 条规则说明：unknown 统一走 `src/utils/text.ts`（禁止对 unknown 直接 `String()` / 模板插值）；联合类型不要写 `'a' | string`（已知值写 JSDoc 或收窄为字面量联合）；字符串切分/取首字用 `firstGrapheme`（`Intl.Segmenter` 不可用时回退 code point），哈希等非展示循环用 `for (const c of str)` 保持 code point 语义，不展开字符串；不对 void 函数加 `void`。
- 验证：`npx oxlint src`（0 error）、`npx tsc -b --force`、`npm run gate`、`npm run gate:full`、`npm run smoke`、受影响扩展 mock 套件、`npm run contract:check`、独立只读 reviewer、`evidence.md`。
- 回归：lint 规则本身作为机械类级回归；`tests/correctness_smoke.mjs` 新增 `text-format-safe-unknown` 断言组，覆盖 `formatScalar`（数字/对象/NaN/Infinity）、`formatText`（对象/数组/bigint/循环引用/null/undefined/symbol/function/NaN）、`firstGrapheme`（组合 emoji/空串/无 `Intl.Segmenter` 回退首个 code point）、`initialChar` 委托与 `toolLabel` 缺失/非标量 `episode_number` 回落 `?`；其余涉及范围由现有学习 / 素材库 / 素材优化 / 创作流 / 助手 mock 套件覆盖。
