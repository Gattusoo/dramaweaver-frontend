# Proposal: 启用 noUncheckedIndexedAccess 并收口存量

## Why

`frontend-code-standards-baseline`（已归档）开启 `strict`，将 `noUncheckedIndexedAccess` 与 `exactOptionalPropertyTypes` 登记为 P2 候选。`exactOptionalPropertyTypes` 已在 `frontend-exact-optional-property-strict` 收口（106 errors）；当前仅剩 `noUncheckedIndexedAccess` 未启用：数组/对象索引访问结果仍被当作必然存在，拆分字符串、正则分组、DP 表、列表首项/前一项与 `params[0]` 等场景缺少类型层保护，运行时若边界不成立会静默得到 `undefined`。

当前 `noUncheckedIndexedAccess` 基线（`npx tsc -p tsconfig.app.json --noEmit --noUncheckedIndexedAccess`，2026-12-24，HEAD `8905604`，含 `exactOptionalPropertyTypes`）：**235 errors / 27 files**（TS2532 130、TS18048 58、TS2345 26、TS2322 16、TS2375 2、TS2379 2、TS2769 1）；`tsconfig.node.json` 单独开启为 0 error。主要分布：`src/mock` 5 文件（routes 53、assistant 38、distribution 19、learning 14、adapter/creatorFlow/seed/tools 共 16）、`src/components` 3 文件（lineDiff 22、Markdown 20、ScriptDraftModal 5、其余 5）、`src/pages` 10 文件（EvaluationPage 10、ProviderModelDrawer 8 等）、`src/hooks` 1 文件 4、`src/api` 1 文件 1。

## What Changes

- `tsconfig.app.json` 与 `tsconfig.node.json` 增加 `"noUncheckedIndexedAccess": true`。
- 按错误来源修复 235 处，保持运行时行为、DOM/视觉与序列化结果不变：
  - 边界已由循环/长度/正则/路由保证的索引：改为先取出元素并显式判空/收窄（局部变量 `const item = arr[i]` + `if (item === undefined) ...`），或用等价的 `for...of` / 迭代器，不新增非空断言 `!` / `as` / 抑制注释。
  - 可选对象/记录索引（`Record<string, T>[key]`、`find` / `?? fail(...)` 结果等）：显式判断存在性，缺少时沿用原有错误/兜底分支。
  - 正则捕获组：使用 `match[1] ?? ''` 等既有语义等价默认值，或显式检查。
  - 路由参数：`params[0]` 在正则路由下必存在，用不改变 NaN/缺失语义的取值方式显式收窄（如 `Number(params[0] ?? NaN)`）。
  - 字面量集合（`GENRES[0]`、`PROVIDER_TYPES[0]` 等）与静态种子数据：在源头把数组声明为可证明非空的 `readonly [T, ...T[]]` 或使用带兜底的 `??`，保持渲染值不变。
- 同步 `.claude/rules/frontend-code-style.md`：记录 `noUncheckedIndexedAccess` 已开启，以及“先判空收窄、不新增断言/抑制”的约定。
- 重跑 `npm run index` 刷新源码行号与 sha256（无新增源码文件，源码/路由/端点结构计数不变）。

## Non-goals

- 不改变 API 端点、请求/响应字段、权限、错误码、mock 业务语义或页面/视觉结构。
- 不清理既有颜色 warning 与既有测试时序脆弱点（如 `assistant_smoke` 停止按钮等待、`mock_409` 既有 flake）。
- 不引入新依赖、格式化器或大规模重构。

## Capabilities

### New Capabilities

（无；TypeScript 编译器严格选项收口，按惯例 `skip_specs: true`。）

### Modified Capabilities

（无）

## Impact

- 配置 / 规则 / 索引：`tsconfig.app.json`、`tsconfig.node.json`、`.claude/rules/frontend-code-style.md`、`docs/engineering/codebase-index.json`
- 源码：27 个文件（`src/mock` 8、`src/components` 6、`src/pages` 10、`src/hooks` 1、`src/api` 1 等；不改端点/字段契约）
- 测试：`npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full`、`npm run contract:check`、核心 + 受影响 mock smoke、视觉审计、独立 review

## 验收判据

- `tsconfig.app.json` / `tsconfig.node.json` 均开启 `noUncheckedIndexedAccess`；`npx tsc -b --force` exit 0；235 处 TS2532/TS18048/TS2345/TS2322/TS2375/TS2379/TS2769 清零。
- `npx oxlint src` 0 error / 0 warning，无新增 `oxlint-disable`、`as` / 非空断言 / `any`。
- 运行时行为与序列化结果不变：API 端点/字段、mock 返回形状、页面 DOM/视觉无变化；`npm run contract:check`、核心与受影响 mock smoke、视觉审计通过。
- 独立只读 reviewer 审查通过，`evidence.md` 落盘。
