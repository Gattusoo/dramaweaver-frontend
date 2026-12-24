# Design: exactOptionalPropertyTypes 收口

## Goals / Non-Goals

- **Goals**：开启 `exactOptionalPropertyTypes`，让 `prop?: T` 与 `prop: T | undefined` 的差异由编译器强制；清零 106 处存量；建立可复用的修复约定（自有类型显式包含 `undefined`、第三方 props 在调用点归一化、零断言/零抑制）。
- **Non-Goals**：不启用 `noUncheckedIndexedAccess`；不改业务契约/行为/视觉；不做类型重构或页面重构。

## Decisions

### D1: 配置范围与顺序

- `tsconfig.app.json` 开启 `"exactOptionalPropertyTypes": true`；`tsconfig.node.json` 同步开启（隔离预验证 0 error，保持两个 tsconfig 的 strict 选项一致）。
- 选 `exactOptionalPropertyTypes` 先于 `noUncheckedIndexedAccess`：错误量 106 vs 231，且主要暴露“可选属性与显式 undefined”语义不一致，改动集中在类型声明与调用点，适合作为独立可回滚 change。

### D2: 修复策略（先保运行时行为，再精确类型）

按错误来源分四类处理，优先级如下：

1. **自有组件 / 函数 / 领域类型**：如果当前调用方确实把 `T | undefined` 传给可选属性，且组件/函数已按 undefined 处理，则把属性声明改为 `prop?: T | undefined`。这是对现有契约的如实描述，不改变运行时对象。
2. **第三方库 props（antd / React）**：不修改库类型。调用点用语义等价的方式消除 `undefined`：
   - 可安全默认化的布尔/样式 props 用 `?? false` / `?? ''`（如 `loading`、`disabled`、`danger`、`status`、`validateStatus`、`className`），前提是渲染与行为逐项等价。
   - 需要保持“未传”语义的 props（如 `items`、`src`、`href`、`height`、`onCancel`、`color`、`activeId`）用条件展开 `{...(value !== undefined ? { prop: value } : {})}` 或按组件类型允许的默认值处理。
   - 条件展开前必须确认第三方组件不依赖属性存在性（`'prop' in props`）：antd Skeleton 缺省 `loading` 属性会渲染骨架屏，`StatCard` 必须显式传 `loading ?? false`，不能省略属性。
   - 禁止 `as`、非空断言 `!`、`@ts-expect-error`、`oxlint-disable`。
3. **API 结果 / 错误信息对象**：生产者当前对象字面量总会写入 `key: undefined`（如 `filename`、`code`、`needed`、`balance`、`task_record_id`）。优先把该属性声明改为 `key?: T | undefined`，保持运行时自有属性集合不变（不改对象键/`in` 语义）。
4. **JSON 请求体与 mock**：对现有调用方天然产生的 `undefined` 可选字段，若 `JSON.stringify` 会丢弃该键且既有线格式就是缺省，则在请求类型上显式允许 `| undefined`；若显式 undefined 会影响对象 spread/mock 形状，优先扩类型而非条件展开，确保运行时形状不变。mock 仅修正类型/构造表达，不新增或隐藏字段。

### D3: 验证边界

- 静态：`npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full`、`npm run index` / `index:check`、`npm run contract:check`。
- 运行时：`npm run smoke` 核心 8/8；受影响的 provider / asset / creator-flow / assistant / distribution / dashboard 相关 mock smoke 定向复跑；视觉审计 52/52 截图，确认 DOM/CSS 无变化。
- 真实后端：本 change 不改端点/序列化器/权限/错误码，真实后端契约验证 N/A（由 `contract:check` 与既有 mock 契约覆盖）；若有测试脚本依赖运行时对象键，复用 `contract:check` 与定向 smoke 核验。

### D4: 文档与负向断言

- `.claude/rules/frontend-code-style.md` 增加 `exactOptionalPropertyTypes` 约定：需要显式 undefined 的自有可选属性写 `?: T | undefined`；第三方 props 在调用点归一化；不得用断言/抑制绕过。
- 该规则持续有效，无日期衰减项；不改写已归档 baseline 文档的历史事实。
