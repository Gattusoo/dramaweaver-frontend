# Proposal: 收紧 no-misused-promises（移除 JSX 属性豁免）

## Why

上一个 change `frontend-code-standards-baseline`（已归档）把 `typescript/no-misused-promises` 设为 error，但为存量 97 处 JSX 事件处理器保留了 `checksVoidReturn: { attributes: false }` 豁免（登记为 P1）。豁免会让新代码继续把返回 Promise 的函数直接传给 `onClick` 等期望 `void` 的属性，规则无法真正拦截误用。

## What Changes

- 修复全仓 95 处 `no-misused-promises` JSX 属性告警（44 个文件）：在 JSX 边界把异步调用包装为返回 `void` 的处理器（`() => { void fn() }` / `(values) => { void save(values) }`），保留原处理函数内部逻辑与 `loading` / `confirmLoading` 状态。
- 新增 `src/components/ui/AsyncPopconfirm.tsx`：antd 6 Popconfirm 会等待 `onConfirm` 返回的 thenable 来控制 loading 与关闭时机，包装为 `void` 会立即关闭；全部 11 处 Popconfirm（8 处本次改动 + 3 处 ProviderModelDrawer 存量）统一迁移到受控的 `AsyncPopconfirm`，保留异步确认语义。
- `.oxlintrc.json` 移除 `typescript/no-misused-promises` 的 `checksVoidReturn.attributes: false` 配置，恢复默认严格检查。
- 同步 `.claude/rules/frontend-code-style.md`（不再豁免、Popconfirm 例外、JSX spread 盲区）；`scripts/quality_gate.mjs` 增加禁止直接使用 antd Popconfirm 的静态断言。

## Non-goals

- 不改动接口调用、错误提示、路由或视觉样式；Popconfirm 异步确认保持 antd 原有的 loading/关闭语义。
- 不处理其他 P1/P2 项（out-of-scope type-aware 规则存量、`no-explicit-any`、`only-export-components`、`noUncheckedIndexedAccess` 等）。

## Capabilities

### New Capabilities

（无；纯 lint 驱动的等价重构，按惯例 `skip_specs: true`。）

### Modified Capabilities

（无）

## Impact

- 配置：`.oxlintrc.json`
- 规则文档：`.claude/rules/frontend-code-style.md`
- 门禁：`scripts/quality_gate.mjs`（`checkPopconfirmUsage`）
- 新增组件：`src/components/ui/AsyncPopconfirm.tsx`
- 源码：约 44 个 `src/**/*.tsx` 文件的 JSX 事件处理器包装 + 全部 Popconfirm 站点迁移
- 验证：tsc / lint / gate / gate:full / smoke / contract:check / 独立 review

## 验收判据

- `npx oxlint src` 0 error，且 `.oxlintrc.json` 不再配置 `checksVoidReturn` 豁免。
- 95 处 `no-misused-promises` 全部清零；无新增 `oxlint-disable` 抑制。
- 全部 Popconfirm 经 `AsyncPopconfirm`（`npm run gate` 输出 `popconfirm: 0 direct`）。
- `npx tsc -b --force`、`npm run gate`、`npm run gate:full`、`npm run smoke`（核心 mock）通过；覆盖 Popconfirm 的扩展 mock（`local_workbench` / `asset_library` / `provider_management` / `creator_flow`）通过，且含 AsyncPopconfirm loading / 保持打开 / 防重复 / resolve 后关闭行为断言。
- 独立只读 reviewer 审查通过，`evidence.md` 落盘。
