# Proposal: 启用 exactOptionalPropertyTypes 并收口存量

## Why

`frontend-code-standards-baseline`（已归档）开启 `strict`，把 `noUncheckedIndexedAccess`（227）与 `exactOptionalPropertyTypes`（104）登记为 P2 候选。前四个 strict change（`no-misused-promises` / type-aware / `no-explicit-any` / `only-export-components`）已完成 P0/P1 收口，P2 仍未启用：当前可选属性无法区分“字段缺省”与“显式传入 undefined”，组件 props、API 请求体和 mock 对象里大量 `prop: maybeUndefined` 依赖旧的非精确语义，类型契约与实际对象形状不一致。

当前 `exactOptionalPropertyTypes` 基线（`npx tsc -p tsconfig.app.json --noEmit --exactOptionalPropertyTypes`，2026-12-24）：**106 errors / 60 files**（TS2375 87、TS2379 17、TS2322 2）；`tsconfig.node.json` 单独开启为 0 error。主要分布：`src/pages/console` 35、`src/pages/admin` 13、`src/components/assistant` 9、`src/components/creator-flow` 8、`src/pages/dashboard` 6、`src/pages/distribution` 5，以及 API / hooks / mock / 其余页面组件。

## What Changes

- `tsconfig.app.json` 与 `tsconfig.node.json` 增加 `"exactOptionalPropertyTypes": true`。
- 按错误类型修复 106 处，保持运行时行为与序列化结果不变：
  - 自有组件/函数类型：确实会被调用方显式传入 `undefined` 的可选属性，显式声明为 `prop?: T | undefined`（如实反映契约）；组件内部按既有默认值/条件渲染处理。
  - 第三方 antd 类型（`Button` / `Select` / `Modal` / `Table` / `Tag` / `Image` 等）：在调用处以语义等价的默认值或条件展开消除 `T | undefined`，不使用 `as` / `!` / 抑制注释。
  - 结果/错误信息类型（`BinaryResponse` / `FlowErrorInfo` / `BillingErrorInfo` / `ApprovalResume` 等）：把生产者当前会写入的 `undefined` 显式纳入可选属性类型，保留既有对象形状。
  - JSON 请求体（`FlowRunPayload` / `ScriptImportPayload` / `ScriptDraftSavePayload` / `PlayPayload` 等）：仅在现有调用方会传入 `undefined` 且 `JSON.stringify` 会丢弃该键的字段上显式允许 `| undefined`；不改变已发出的 JSON 字段集合。
  - mock 数据：让类型与现有 mock 对象一致，避免改变响应字段/对象 spread 行为。
- 同步 `.claude/rules/frontend-code-style.md`：记录 `exactOptionalPropertyTypes` 已开启，以及“可选属性需要显式 undefined 时写 `?: T | undefined`、第三方 props 在调用点归一化、不靠断言/抑制”的约定。
- 重跑 `npm run index` 刷新源码行号与 sha256（无新增源码文件，源码/路由/端点结构计数不变）。

## Non-goals

- 不启用 `noUncheckedIndexedAccess`（留待下一个 P2 change）。
- 不改变 API 端点、请求/响应字段、权限、错误码、mock 业务语义或页面/视觉结构。
- 不清理既有颜色警告、`mock_409` 时序 flake、`membership_identities` 既有失败或 `learning.mergeContents` 既有差异。
- 不引入新依赖、格式化器，不做全仓重排。

## Capabilities

### New Capabilities

（无；TypeScript 编译器严格选项收口，按惯例 `skip_specs: true`。）

### Modified Capabilities

（无）

## Impact

- 配置 / 规则：`tsconfig.app.json`、`tsconfig.node.json`、`.claude/rules/frontend-code-style.md`
- 源码：55 个文件（`src/types` 3、`src/api` 6、`src/mock` 3、`src/components` 21、`src/pages` 22；`src/hooks` 通过请求 payload 类型收窄无需改动；不改端点/字段契约）
- 测试：`npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full`、`npm run contract:check`、核心 + 受影响 mock smoke、视觉审计、独立 review

## 验收判据

- `tsconfig.app.json` / `tsconfig.node.json` 均开启 `exactOptionalPropertyTypes`；`npx tsc -b --force` exit 0；不再有 TS2375/TS2379/TS2322。
- `npx oxlint src` 0 error / 0 warning，无新增 `oxlint-disable`、无新增 `as` / 非空断言 / `any`。
- 运行时行为与序列化结果不变：API 端点/字段、mock 返回形状、页面 DOM/视觉无变化；`npm run contract:check`、核心与受影响 mock smoke、视觉审计通过。
- 独立只读 reviewer 审查通过，`evidence.md` 落盘。
