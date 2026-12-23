# Design

## Context

承接已归档的 `frontend-code-standards-baseline`。其 `design.md` D2 / D7 把 `no-misused-promises` 的 `checksVoidReturn.attributes: false` 豁免（97 处 JSX 属性存量）登记为 P1。当前严格配置（`"typescript/no-misused-promises": "error"`）下 `npx oxlint src` 报 95 处，分布在 44 个 `.tsx` 文件。

## Decisions

### D1: 在 JSX 边界包装为返回 void 的处理器（Popconfirm 例外）

告警本质：React 与多数 antd 事件属性类型是返回 `void` 的回调，但传入的处理器（或内联箭头）返回 Promise。React 本身忽略返回值。

统一模式：

- 内联 `onClick={() => navigate(path)}` → `onClick={() => { void navigate(path) }}`（react-router v7 `navigate` 返回 Promise）。
- 命名异步处理器 `onClick={save}` / `onOk={save}` → `onClick={() => { void save() }}` / `onOk={() => { void save() }}`。
- 带参处理器 `onFinish={save}`（antd Form）→ `onFinish={(values) => { void save(values) }}`。
- 自定义组件属性（`onAction` / `onOpen` / `onTest` / `onToggle` / `onDelete` / `onCopy` 等）同样在调用处包装，不改子组件 prop 类型。
- 保持处理器内部的 `try/catch/finally`、loading 状态和返回值语义不变；不把 async 函数改成 sync（会丢失可读性并扩大 diff）。
- 对 `ConfirmDialog` 这类自己内部 `await onConfirm()` 的组件，包装其内部 antd `Modal` 的 `onOk`（`onOk={() => { void handleOk() }}`），保留 `loading` 协调。
- `onClick={() => (cond ? a() : b())}` 改为 `onClick={() => { void (cond ? a() : b()) }}`。
- 不用 `oxlint-disable` 抑制；不修改测试断言。

**Popconfirm 例外（review 发现，2026-12-23）**：antd 6 `Popconfirm` 的 `ActionButton` 对 `onConfirm` 返回值有语义——返回 thenable 时设置按钮 loading、等待 resolve 后关闭、reject 时保持打开；返回 undefined 则命中 `quitOnNullishReturnValue` 立即关闭。包成 `() => { void fn() }` 会丢失 loading/失败保持，且 `CharacterList.remove`、`ConsoleSections.cancel` 等无并发守卫的处理器可能重复提交。因此新增 `src/components/ui/AsyncPopconfirm.tsx`（受控 `open`/`loading`，props 的 `onConfirm` 接受 `Promise<unknown> | void`；`runningRef` 同步置位拦截重复确认；`ignoreSyncCloseRef` 只在同一同步调用栈内忽略 ActionButton 的内部 `onOpenChange(false)`，微任务清除，之后外部点击/Esc/取消仍可关闭；`handleConfirm` catch rejection 保持打开并避免 unhandled rejection，错误提示由调用方处理器负责），全部 Popconfirm 站点改用该组件：

| 文件 | 站点 | 处理函数 |
| --- | --- | --- |
| CharacterList | 删除角色 | remove |
| PlayAccessPage | 移除成员 | removeMember |
| ConsoleSections | 取消待恢复任务 / 取消任务 | cancel ×2 |
| EpisodeOutputsPage | 提交预览 / 生成衍生品 | dispatch ×2 |
| SubtitlePage | 审核通过 / 删除字幕轨 | act ×2 |
| ProviderModelDrawer（存量） | 删除单个模型 / 批量删除 / 删除旧模型 | applyBulk ×2、removeConflictOld |

`scripts/quality_gate.mjs` 增加 `checkPopconfirmUsage`：除 `AsyncPopconfirm.tsx` 外禁止直接使用 antd Popconfirm（类级断言，防止新增站点回退）。

**JSX spread 盲区（review nit）**：`no-misused-promises` 不检查展开的未注解对象属性。`AssetLibraryPage` 的 `handlers` 显式标注 `Omit<LibraryCardProps, 'asset' | 'editable'>`，并在 `onDelete` / `onCopy` 字段包装 `void`；其余 `{...field}` / `{...props}` 为 antd Form 字段或同步透传 props，不涉及异步回调。

### D2: 移除配置豁免并同步文档

`.oxlintrc.json` 中 `typescript/no-misused-promises` 改为 `"error"`（删除 `checksVoidReturn` 对象）。`.claude/rules/frontend-code-style.md` 删除「JSX 属性上的 async 回调已配置放行」的说明，改为「所有期望 `void` 的属性（含 JSX 属性与对象属性）都须返回 void；Promise 返回函数在事件边界用 `() => { void fn() }` 包装」，并记录 Popconfirm 走 `AsyncPopconfirm`、JSX spread 未注解对象不触发规则、gate 禁止直接使用 antd Popconfirm。

### D3: 验证

- `npx oxlint src`（0 error / 89 warnings）。
- `npx tsc -b --force`、`npm run gate`（含 `popconfirm: 0 direct`）、`npm run gate:full`、`npm run smoke`、`npm run contract:check`。
- `tests/local_workbench_smoke.mjs` 增加 AsyncPopconfirm 行为断言：延迟 cancel 响应期间确认按钮 loading、弹层保持打开、同一 tick 双击只发一次请求，resolve 后弹层关闭；并跑 `local_workbench` / `provider_management` / `asset_library` / `creator_flow` 等覆盖 Popconfirm 的 mock 套件。
- 独立只读 reviewer 审查后再完成；`evidence.md` 记录原始结果。
