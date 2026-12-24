# Proposal: 收口 only-export-components 存量并升级为 error

## Why

`frontend-code-standards-baseline`（已归档）开启 `react/only-export-components` 为 `warn`，隔离了 49 条存量（9 个文件）。该规则保护 Fast Refresh：组件文件同时导出常量/函数，或入口文件包含组件却没有导出时，热更新会退化为整页刷新或状态丢失。规则停留在 `warn` 时新文件仍可继续混出导出，而前三个 strict change（`frontend-no-misused-promises-strict`、`frontend-type-aware-strict`、`frontend-no-explicit-any-strict`）已建立“存量清零后升级 error”的收口模式。

当前 49 条分布（`npx oxlint src`，2026-12-24）：

| 文件 | 条数 | 非组件导出 / 原因 |
| --- | --- | --- |
| `src/router/index.tsx` | 36 | 导出 `router`（非组件）同时声明重定向组件与 lazy 页面组件 |
| `src/pages/console/ai-providers/ProviderFormModal.tsx` | 4 | `maskKey` / `normalizeProtocol` / `protocolSupportsType` / `fieldExtra` |
| `src/pages/admin/assets/LibraryCard.tsx` | 3 | `TYPE_META` / `typeMetaOf` / `typeLabelOf` |
| `src/pages/distribution/PublicationEditor.tsx` | 1 | `publicationSyncTargets` |
| `src/pages/console/ai-providers/ProviderModelDrawer.tsx` | 1 | `importProtocolFor` |
| `src/main.tsx` | 1 | 含 `FeedbackBridge` 组件但入口文件无导出 |
| `src/components/form/ModelSelector.tsx` | 1 | `modelLabel` |
| `src/components/billing/FailoverSourceTag.tsx` | 1 | `sourceOfProvider` |
| `src/components/asset/AssetQualityPanel.tsx` | 1 | `qualitySuggestions` |

## What Changes

- 按“组件文件只导出组件”拆分或去导出 49 处，不建 barrel、不迁移存量的默认导出/具名导出约定：
  - 路由：`src/router/index.tsx` 的路由表改为模块私有 `const router`，新增并仅导出 `AppRouter` 组件（内部渲染 `RouterProvider`）；`src/main.tsx` 改为 `<AppRouter />`。路由条目、重定向目标与 lazy 页面模块保持不变。
  - 入口：把 `FeedbackBridge` 抽到 `src/components/FeedbackBridge.tsx`，`src/main.tsx` 只保留应用 bootstrap，不再声明组件。
  - AI 供应商协议辅助：`ProviderFormModal.tsx` 的 `FALLBACK_PROTOCOLS` / `PROTOCOL_ALIASES` / `normalizeProtocol` / `protocolSupportsType` / `fieldExtra` 与 `ProviderModelDrawer.tsx` 的 `importProtocolFor` 拆到同目录 `protocols.ts`；`maskKey` 仅本文件使用，去掉 `export`。更新 `ProviderFormModal`、`ProviderModelDrawer` 与 `tests/provider_management_smoke.mjs` 的动态导入路径。
  - 素材类型视觉元数据：`TYPE_META` / `FALLBACK_META` / `typeMetaOf` / `typeLabelOf` 拆到同目录 `libraryMeta.tsx`，更新 `LibraryCard`、`AssetLibraryPage`、`LibraryDrawer`、`LibraryList` 的导入。
  - 发布状态同步目标：`SYNC_TARGETS` + `publicationSyncTargets` 拆到同目录 `publicationSync.ts`，更新 `PublicationEditor` 与 `PublicationPage` 导入。
  - 模型展示名：`modelLabel` 拆到同目录 `modelLabel.ts`，更新 `ModelSelector` 与 `FailoverChain` 导入。
  - 仅内部使用的 `sourceOfProvider`（`FailoverSourceTag.tsx`）与 `qualitySuggestions`（`AssetQualityPanel.tsx`）去掉 `export`，实现留在原文件。
- 静态检查：拆分/去导出后 `npx oxlint src` 0 error、0 warning；`.oxlintrc.json` 将 `react/only-export-components` 从 `warn` 升为 `error`，不配置 `allowExportNames`、不新增 `oxlint-disable`。
- 行为保持不变：不新增/删除/调整路由、不改变组件渲染树/DOM/CSS/图标/文案；移动的辅助函数逻辑逐行保持；不改 API/类型/mock/权限/错误码。
- 同步文档：更新 `.claude/rules/frontend-code-style.md` 的导出约定（规则为 error，共享常量/函数放独立模块），重新生成 `docs/engineering/codebase-index.json`。

## Non-goals

- 不处理 P2 的 `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes`。
- 不重构页面组件、不改视觉、不把默认导出统一成具名导出（或反向），不新建 barrel 文件。
- 不改路由表结构、懒加载策略、页面 URL 或重定向行为。
- 不改 API / 后端契约 / mock / 权限 / 计费 / 错误码。

## Capabilities

### New Capabilities

（无；lint 驱动的模块拆分，按惯例 `skip_specs: true`。）

### Modified Capabilities

（无）

## Impact

- 配置 / 规则 / 索引：`.oxlintrc.json`、`.claude/rules/frontend-code-style.md`、`docs/engineering/codebase-index.json`
- 入口 / 路由：`src/main.tsx`、`src/router/index.tsx`、新增 `src/components/FeedbackBridge.tsx`
- AI 供应商：`src/pages/console/ai-providers/{ProviderFormModal.tsx,ProviderModelDrawer.tsx}`、新增同目录 `protocols.ts`
- 素材库：`src/pages/admin/assets/{LibraryCard.tsx,AssetLibraryPage.tsx,LibraryDrawer.tsx,LibraryList.tsx}`、新增同目录 `libraryMeta.tsx`
- 分发 / 表单 / 组件：`src/pages/distribution/{PublicationEditor.tsx,PublicationPage.tsx}`、新增 `publicationSync.ts`；`src/components/form/{ModelSelector.tsx,FailoverChain.tsx}`、新增 `modelLabel.ts`；`src/components/billing/FailoverSourceTag.tsx`、`src/components/asset/AssetQualityPanel.tsx`
- 测试：`tests/provider_management_smoke.mjs`（动态导入路径）；相关 mock smoke 回归
- 验证：tsc / lint / gate / gate:full / index / smoke / contract:check / 独立 review

## 验收判据

- `.oxlintrc.json` 中 `react/only-export-components` 为 `error`；`npx oxlint src` 0 error、0 warning（无新增 `oxlint-disable`）。
- 49 条警告全部清零；组件文件只导出组件（类型导出除外），共享辅助函数位于独立非组件模块。
- 路由表条目、lazy 模块、重定向目标与改造前一致；受影响 mock smoke 与核心 smoke 通过；`npx tsc -b --force`、`npm run contract:check`、`npm run gate`、`npm run gate:full` 通过。
- 独立只读 reviewer 审查通过，`evidence.md` 落盘。
