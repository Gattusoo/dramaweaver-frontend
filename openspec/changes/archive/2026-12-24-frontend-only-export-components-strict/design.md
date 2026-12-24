# Design

## Context

承接已归档的 `frontend-code-standards-baseline` 与三个 strict 清理 change（`frontend-no-misused-promises-strict`、`frontend-type-aware-strict`、`frontend-no-explicit-any-strict`）。当前 `.oxlintrc.json` 的 `react/only-export-components` 为 `["warn", { "allowConstantExport": true }]`；`npx oxlint src` 剩余 49 条 warning 全部来自该规则，分布 9 个文件：

| 文件 | 条数 | 触发行 / 符号 |
| --- | --- | --- |
| `src/router/index.tsx` | 36 | 7 `RootRedirect`、12 `PlayEditRedirect`、18–55 共 34 个 `lazy()` 页面常量（根因：文件导出非组件 `router`） |
| `src/pages/console/ai-providers/ProviderFormModal.tsx` | 4 | 27 `maskKey`、70 `normalizeProtocol`、79 `protocolSupportsType`、94 `fieldExtra` |
| `src/pages/admin/assets/LibraryCard.tsx` | 3 | 14 `TYPE_META`、24 `typeMetaOf`、25 `typeLabelOf` |
| `src/pages/distribution/PublicationEditor.tsx` | 1 | 24 `publicationSyncTargets` |
| `src/pages/console/ai-providers/ProviderModelDrawer.tsx` | 1 | 38 `importProtocolFor` |
| `src/main.tsx` | 1 | 18 `FeedbackBridge`（入口文件含组件但无导出） |
| `src/components/form/ModelSelector.tsx` | 1 | 5 `modelLabel` |
| `src/components/billing/FailoverSourceTag.tsx` | 1 | 14 `sourceOfProvider` |
| `src/components/asset/AssetQualityPanel.tsx` | 1 | 6 `qualitySuggestions` |

开工基线（2026-12-24）：`npm run lint` 0 error / 49 warnings（全部 `react/only-export-components`）；`npm run gate` exit 0（WARN-only：既有 2 条颜色 warning；active changes 10、archived 37、tasks 69/152；代码索引一致）；工作区干净（`5a52336`）。

## Decisions

### D1: 规则升为 error，不使用 allow / 抑制

49 条全部清零后把 `.oxlintrc.json` 的 `"react/only-export-components"` 改为 `"error"`，保留 `allowConstantExport: true`（允许组件文件导出原始字面量常量是 Fast Refresh 的既定约定），不新增 `allowExportNames`、不新增 `oxlint-disable`；与前三轮 strict 收口一致。

### D2: 拆分与去导出策略

规则的目标是 Fast Refresh 边界（组件文件只导出组件；类型导出不触发规则）。按符号是否跨文件使用选择最小改法，不建 barrel、不迁移存量导出风格：

- **路由 `src/router/index.tsx`（36 → 0）**：保留文件内 `RootRedirect` / `PlayEditRedirect` 与 34 个 `lazy(() => import('@/pages/...'))` 页面常量，路由表从 `export const router` 改为模块私有 `const router = createBrowserRouter([...])`；新增并仅导出 `AppRouter` 组件：
  ```tsx
  export function AppRouter() {
    return <RouterProvider router={router} />
  }
  ```
  `src/main.tsx` 从 `import { router } from '@/router'` / `<RouterProvider router={router} />` 改为 `import { AppRouter } from '@/router'` / `<AppRouter />`（仍在 `Suspense` 内）。文件仅导出组件后，内部组件/常量不再触发规则。路由表条目、`path`/`index`、`element`、重定向目标、lazy 导入项逐项保持不变；`scripts/index_codebase.mjs` 依赖的 `const X = lazy(() => import('...'))` 与 `{ path|index, element: <X .../> }` 形态保持不变，路由解析结果（39 条 / 页面 33）不变。
- **入口 `src/main.tsx`（1 → 0）**：`FeedbackBridge` 抽到 `src/components/FeedbackBridge.tsx`（仅导出组件 `FeedbackBridge`，内部 `AntdApp.useApp()` + `useEffect` 注入 `feedback.message` 不变）；`main.tsx` 只保留 antd/dayjs/React bootstrap 代码与 `createRoot(...)`，不再声明组件。`src/utils/feedback.ts` 注释同步指向新文件。
- **AI 供应商协议辅助（`ProviderFormModal.tsx` 4 + `ProviderModelDrawer.tsx` 1 → 0）**：新增同目录 `src/pages/console/ai-providers/protocols.ts`，承载与原实现逐行一致的：
  - `FALLBACK_PROTOCOLS`（导出，供 `ProviderFormModal` 的协议下拉/能力表读取）
  - `PROTOCOL_ALIASES`（导出，供 `ProviderFormModal` 计算 `isAlias`）
  - `KNOWN_PROTOCOLS`、`ADAPTER_FIELD_EXTRA`（模块私有）
  - `normalizeProtocol`、`fieldExtra`、`importProtocolFor`（导出）；`protocolSupportsType` 仅 `protocols.ts` 内的 `importProtocolFor` 使用，模块私有
  `ProviderFormModal.tsx` 改为从 `./protocols` 导入所需符号；`maskKey` 仅本文件使用，去掉 `export` 保留在文件内。`ProviderModelDrawer.tsx` 改为从 `./protocols` 导入 `normalizeProtocol` / `importProtocolFor`，删除本地 `importProtocolFor` 与 `./ProviderFormModal` 导入（`protocolSupportsType` 已仅由 `protocols.ts` 内的 `importProtocolFor` 使用，抽屉不再导入）。`tests/provider_management_smoke.mjs` 两处动态导入（`normalizeProtocol`、`importProtocolFor`）从组件文件路径改为 `/src/pages/console/ai-providers/protocols.ts`，断言内容不变。
- **素材类型视觉元数据（`LibraryCard.tsx` 3 → 0）**：新增同目录 `src/pages/admin/assets/libraryMeta.tsx`，承载原 `TYPE_META`、`FALLBACK_META`、`typeMetaOf`、`typeLabelOf`（图标实例、颜色、文案逐字一致）；导出 `typeMetaOf`、`typeLabelOf`，`TYPE_META`（原导出无外部消费者，随迁移收为模块私有）与 `FALLBACK_META` 私有。`LibraryCard.tsx` 改为从 `./libraryMeta` 导入 `typeMetaOf` / `typeLabelOf`，移除已不用的 meta 图标导入、`AssetType` 类型导入与 `LIBRARY_TYPE_LABEL` 导入。`AssetLibraryPage.tsx`、`LibraryDrawer.tsx`、`LibraryList.tsx` 中 `typeMetaOf` / `typeLabelOf` 改从 `./libraryMeta` 导入，组件导入仍来自 `./LibraryCard`。
- **发布同步目标（`PublicationEditor.tsx` 1 → 0）**：新增同目录 `src/pages/distribution/publicationSync.ts`，承载原 `SYNC_TARGETS`（私有）与 `publicationSyncTargets`（导出），逻辑逐行一致；`PublicationEditor.tsx` 与 `PublicationPage.tsx` 改从 `./publicationSync` 导入 `publicationSyncTargets`（`PublicationEditor` 的内部两处调用也继续使用同一导入符号）。
- **模型展示名（`ModelSelector.tsx` 1 → 0）**：新增同目录 `src/components/form/modelLabel.ts`，承载原 `modelLabel`；`ModelSelector.tsx` 与 `FailoverChain.tsx` 改从 `./modelLabel` 导入。
- **仅内部使用的辅助函数去导出**：`FailoverSourceTag.tsx` 的 `sourceOfProvider`、`AssetQualityPanel.tsx` 的 `qualitySuggestions` 去掉 `export`（grep 确认无跨文件引用；实现留在原文件，仍为单点映射/建议归一）。

拆分文件均为非组件模块（`.ts` 或只导出非组件的 `.tsx`），不触发 `only-export-components`；组件文件保留类型/接口导出（规则不报告类型导出），不新增 barrel。所有移动符号保持原名、原参数/返回类型、原 JSDoc 约束说明；跨目录依赖方向不变（`types ← api ← mock ← pages/components`）。

### D3: 行为与验证边界

- 本 change 是模块组织调整：不新增/删除/修改路由条目与重定向目标、不改变懒加载模块映射、不改变任何 JSX 输出/DOM/样式/图标/文案；不触碰 `src/api`、`src/types`、`src/mock`。
- 静态回归：`npx oxlint src` 0 error / 0 warning；`.oxlintrc.json` 规则为 `error`；无新增 `oxlint-disable`；`npx tsc -b --force` exit 0；`npm run index` 后 `npm run index:check` / `npm run gate` / `npm run gate:full` 通过；`npm run contract:check` PASS。
- 运行时回归：`npm run smoke`（核心 8 套件）；受影响定向 `provider_management_smoke.mjs`（动态导入 `protocols.ts` 的两个回归点 + 协议表单/抽屉流程）与 `asset_library_smoke.mjs`（`LibraryCard`/`LibraryMeta` 导入链路）；如需要加跑 `provider_badges_smoke.mjs` / `model_badges_smoke.mjs`（`ModelSelector` 链路）与 `correctness_smoke.mjs`（核心已含，覆盖路由与分发页面基本流程）。
- 真实后端 N/A：不改端点 / 契约字段 / 权限 / 计费 / 错误码 / mock；`npm run contract:check` 仍执行。视觉 N/A：无 DOM / 样式 / 渲染内容改动（拆分符号逐行搬移，组件树不变）；如 smoke 暴露渲染差异再补视觉审计。
- 独立只读 reviewer 审查后落 `test-results/review-frontend-only-export-components-strict.md`，再写 `evidence.md`、跑 `bash scripts/gate_check.sh frontend-only-export-components-strict` 并归档。
