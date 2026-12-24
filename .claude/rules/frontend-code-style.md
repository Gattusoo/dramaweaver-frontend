---
paths:
  - "src/**/*.ts"
  - "src/**/*.tsx"
---

# 前端代码风格与 TypeScript 基线（触达 src 源码时加载）

> 机械门禁：`npx tsc -b`（strict + exactOptionalPropertyTypes + noUncheckedIndexedAccess）、`npm run lint`（oxlint + type-aware，关键规则 error）。本文件只写工具查不出的约定；契约 / 视觉 / 生命周期分别见 `frontend-contracts.md` / `frontend-ui.md` / `frontend-lifecycle.md`。

## 类型与正确性

- `strict` 与 `exactOptionalPropertyTypes` 已开启；`no-explicit-any` 为 error：禁止显式 `any`，不可信输入用 `unknown` 或 `Record<string, unknown>` 并在使用处收窄，领域对象用具体类型；mock 请求边界统一复用 `src/mock/adapter.ts` 的 `MockBody` / `MockQuery` / `MockCtx`，请求体合并等动态写边界只允许用带注释的断言收敛到契约类型。禁止无依据的 `as` / 非空断言 `!`，确需时写明原因。
- `noUncheckedIndexedAccess` 已开启：数组、元组、索引签名与 `Record<string, T>` 的索引访问返回 `T | undefined`。循环 / 长度 / 路由已保证边界的访问先用局部变量取出并显式判空（或改用 `for...of` / 迭代器）；`find` / `findIndex` 后用存在性检查走原有 404 / `fail(...)` 分支；正则捕获组与解析结果用 `?? ''` 等与命中时等价的值；路由参数统一写 `Number(params[0])`（`Number(undefined)` 与 `+undefined` 同为 `NaN`）。不新增 `as` / 非空断言 `!` / `@ts-expect-error` / `oxlint-disable` 绕过索引检查。
- `exactOptionalPropertyTypes` 下 `prop?: T` 不允许显式传 `undefined`：自有类型若调用方/生产者确实会传/写 `undefined`，显式声明 `prop?: T | undefined`；第三方库 props（如 antd）在调用点用 `?? 默认值` 或条件展开 `{...(v !== undefined ? { prop: v } : {})}` 归一化，不用 `as` / 抑制注释绕过；条件展开前先确认组件没有属性存在性语义（如 antd Skeleton 缺省 `loading` 即渲染骨架屏，应传 `loading ?? false`，不能省略属性）；JSON 请求体仅在现有调用方会传 `undefined` 且序列化等价缺省时写 `| undefined`（或注明“undefined 与缺省等价”），不改变线格式字段集合。
- 异步调用不得悬空（`no-floating-promises` error）：`navigate()`（react-router v7 返回 Promise）、`.then()` 链、异步函数调用必须 `await` 或显式 `void`。
- Promise 返回函数不能直接放进期望 `void` 的位置（`no-misused-promises` error，全量严格检查，无 JSX 属性豁免）：JSX 事件属性（`onClick` / `onOk` / `onConfirm` / `onFinish` 等）与对象属性统一写成 `() => { void fn() }`；Form 的 `onFinish={(values) => { void save(values) }}`。**例外**：antd `Popconfirm` 的 `onConfirm` 会等待返回的 thenable 并据此控制 loading/关闭，包成 `void` 会立即关闭；统一使用 `@/components/ui/AsyncPopconfirm` 并直接传 Promise 返回函数（`npm run gate` 禁止直接使用 antd Popconfirm）。其 `onConfirm` 处理器内部仍须 try-catch 给用户错误提示（reject 时组件保持打开、不重复提示）。JSX spread 的未注解对象不会触发该规则：回调对象要显式标注 prop 类型（如 `Omit<LibraryCardProps, ...>`）并在字段处包装异步回调。保留处理函数内部的 async / try-catch / loading 状态，不在事件边界吞错。
- 联合类型 `switch` 必须覆盖全部成员（`switch-exhaustiveness-check` error，写 `default` 不能代替）；有意保留 `default` 兜底时，在 `switch` 上一行写 `// oxlint-disable-next-line typescript/switch-exhaustiveness-check -- 原因`。
- 5 条 type-aware 正确性规则为 error：`no-base-to-string`、`no-redundant-type-constituents`、`restrict-template-expressions`、`no-misused-spread`、`no-meaningless-void-operator`。
  - `unknown` 不要直接 `String(value)` 或塞进模板字符串：先 `typeof` 收窄；展示/日志文本统一用 `@/utils/text` 的 `formatScalar(value, fallback)`（只接受标量，其余回落）或 `formatText(value, fallback)`（string / 有限 number / boolean / bigint 直出，对象/数组 JSON 化，null/undefined/symbol/function/非有限 number/循环引用回落），避免产出 `[object Object]`。
  - 联合类型不要写 `'a' | string` / `'a' | string | Record<...>`：被 `string` 覆盖的字面量成员零贡献，改用 `string`（或 `unknown`）并用 JSDoc 注明已知取值；字面量联合能覆盖全部情况时直接收窄为字面量联合。
  - 不要用展开切分字符串（`[...str]` 拆字符）：哈希种子等非展示用途用 `for (const c of str)`（code point 语义与展开一致，索引循环会改变非 BMP 输入）；展示首字（如头像）用 `@/utils/text` 的 `firstGrapheme`（`Intl.Segmenter` 按字素，不可用时回退首个 code point），避免拆散 emoji/组合字符。
  - 不对返回 `void` 的函数写 `void fn()`（`no-meaningless-void-operator` error）；`void` 只用于明确丢弃 Promise 返回值。
- 错误处理：捕获后必须给用户可见反馈或明确降级；用 `getErrorMessage(e, fallback)`，不吞错、不把 403 可选端点放大成 toast。

## React

- Hooks 只在组件/自定义 hook 顶层调用（`rules-of-hooks` error）；依赖数组写全（`exhaustive-deps` error），不要把每次渲染新建的对象/数组放进依赖。
- Effect 只用于与外部系统同步；不在 effect 里同步 `setState` 做派生状态（`set-state-in-effect` error）——优先渲染期派生、`key` 重挂载、或在事件处理器里更新。确属“外部数据变化时初始化本地状态”的存量例外，才加抑制注释。
- 不在渲染期读写 `ref.current`（`refs` error）。需要把最新 props/state 同步进 ref 时用 `useLayoutEffect`（提交时同步执行，早于异步回调），不要用渲染期赋值，也不要用 passive `useEffect`（存在提交到 effect 之间的守卫窗口）。注意 `react/refs` 只在 `.tsx` 生效，`.ts` 自定义 hook 里的渲染期 ref 写入不会被拦截，必须自觉遵守。
- 同理，`.ts` 自定义 hook 中 effect 内的同步 `setState` 不会被 `set-state-in-effect` 拦截；改写此类 hook 时按同一规则自查，确属例外加抑制注释。
- `react/refs` 对“对象字面量里的 `onClick` 回调引用含 ref 访问的具名函数”存在误报（回调只在点击时执行，不在渲染期）；确认为误报时加抑制注释并写明“对象字面量误报”。

## 导出与命名

- 导出沿用所在文件现状：页面组件多用默认导出，子组件、工具函数、API、类型多用具名导出；不为了统一而迁移存量导出。新增组件文件只导出一个组件；组件文件只导出组件（允许导出类型/接口，`only-export-components` error，关注 Fast Refresh），共享常量/函数拆到同目录非组件模块（`.ts` 或只导出非组件的模块），不得把组件文件当工具模块；入口/路由文件需要导出组件（如 `AppRouter`）而不是路由表实例；新增代码不要建 barrel 文件。
- 组件/页面文件 PascalCase（`.tsx`）；hook `useXxx.ts`；工具/类型/API 文件 camelCase；类型/接口 PascalCase；常量 UPPER_SNAKE_CASE；布尔值用 `is/has/can/should` 前缀。
- 导入顺序：第三方包 → `@/` 别名 → 同目录相对路径；类型用 `import type`（`verbatimModuleSyntax`）。
- 跨目录优先 `@/` 别名；依赖方向 `types ← api ← mock ← 页面/组件`。`npm run gate` 的 import 分层检查覆盖 `src/types|api|mock|pages|components`（存量白名单见 `scripts/quality_gate.mjs`）；`hooks/stores/utils/layouts` 目前不在扫描范围，仍按同一方向遵守。
- 样式颜色只用 token（见 `frontend-ui.md`）；不要在组件里写死 hex/rgba。

## 文件与注释

- 新增文件尽量 ≤300 行；存量超长文件不强制拆分，修改时优先把新逻辑抽成子组件或 hook，不靠嵌套压行。
- 注释写「为什么」和约束（中文为主），不复述代码；不提交 `console.log` / `debugger`。
- 不为了过 lint 盲目抑制：确属有意例外时写 `// oxlint-disable-next-line <rule> -- 原因`；一段代码共用同一原因时用 `/* oxlint-disable <rule> */` … `/* oxlint-enable <rule> */` 包裹。不要用旧式 `eslint-disable` 注释（oxlint 仍会识别，但原因和规则名容易失配）。

## 提交与验证

- 提交信息：Conventional Commits `<type>(<scope>): <描述>`，scope 用 change 名；类型 `feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert|archive`（`.githooks/commit-msg` 校验）。
- 交付前：`npx tsc -b --force`、`npm run lint`（0 error）、`npm run gate`；涉及行为改动按 `frontend-delivery-quality-gate` skill 跑对应验证。
