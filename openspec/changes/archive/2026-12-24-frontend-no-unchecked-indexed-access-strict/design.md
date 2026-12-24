# Design: noUncheckedIndexedAccess 收口

## Goals / Non-Goals

- **Goals**：开启 `noUncheckedIndexedAccess`，让数组/索引签名访问结果显式带 `undefined`；清零 235 处存量；建立“先判空收窄，不用断言/抑制”的修复约定。
- **Non-Goals**：不改业务契约/行为/视觉；不做类型重构或页面重构；不处理既有颜色 warning 与测试时序脆弱点。

## Decisions

### D1: 配置范围与顺序

- `tsconfig.app.json` 开启 `"noUncheckedIndexedAccess": true`；`tsconfig.node.json` 同步开启（预验证 0 error，保持两个 tsconfig 的严格选项一致）。
- 作为最后一个 P2 严格选项收口：当前基线 235 errors / 27 文件，主要集中在 mock 数据构造、文本 diff/Markdown 解析与少数组件/页面索引访问；适合作为独立可回滚 change。

### D2: 修复策略（先保运行时行为，再收窄类型）

按错误来源分五类处理，优先级如下：

1. **边界已由循环/长度保证的数组访问**：先用局部变量取出元素并显式判空，再使用；或改用 `for...of` / `Array.from` 迭代。判空分支在正常输入下不触发，保持输出顺序与数量不变（如 `lineDiff` 的 DP 表与回溯、`Markdown` 的逐行解析、`ScriptDraftModal` 的场景/节拍更新）。
2. **可选记录/查找结果**：`find` / `findIndex` / `Record` 索引后显式检查 `undefined`，缺失时走原有 `fail(...)` / 404 / 空态分支，不把缺失值静默替换为其它业务值。
3. **正则捕获组**：使用 `match[1] ?? ''` 等与正则命中时等价的值，或显式判断捕获组存在，保持解析结果一致。
4. **路由参数与固定字面量**：
   - 正则路由参数以 `Number(params[0] ?? NaN)` 收窄，缺失时与 `+undefined` 同为 `NaN`，不改变路由匹配结果。
   - 固定非空字面量数组（`GENRES`、`PROVIDER_TYPES` 等）用元组类型或首项兜底，保持初始值与渲染一致。
5. **禁止捷径**：不新增 `as`、非空断言 `!`、`@ts-expect-error`、`oxlint-disable`；不使用会改变运行时行为/打印结果的兜底（例如把必填值替换成空对象导致后续校验分支变化）。

### D3: 验证边界

- 静态：`npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full`、`npm run index` / `index:check`、`npm run contract:check`。
- 运行时：`npm run smoke` 核心 8/8；受影响的 provider / assistant / asset / creator-flow / learning / cost / tool 定向 mock smoke；视觉审计 52/52 截图与 `visual:diff` 确认 DOM/CSS 无变化。
- 真实后端：本 change 不改端点/序列化器/权限/错误码，真实后端契约验证 N/A（由 `contract:check` 与既有 mock 契约覆盖）。

### D4: 文档与负向断言

- `.claude/rules/frontend-code-style.md` 记录 `noUncheckedIndexedAccess` 已开启与判空/迭代约定；不新增需要日期衰减的行为断言。
- 不改写已归档 baseline / `exactOptionalPropertyTypes` 文档的历史事实。
