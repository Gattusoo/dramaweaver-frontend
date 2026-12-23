# Design

## Context

见 proposal.md。2026-12-23 调研 GitHub 主流规范后，结合本仓现状确定 P0 范围。开工基线（2026-12-23）：

- `npx tsc -p tsconfig.app.json --noEmit --strict --incremental false`：0 error；`tsconfig.node.json` 同样 0 error。
- `npx oxlint src`：0 error / 68 warnings（49 `only-export-components`、13 `set-state-in-effect`、4 `exhaustive-deps`、2 `refs`）。
- 加 `--type-aware` 试跑：额外 24 `no-floating-promises`（绝大多数为 react-router v7 `navigate()` 返回 Promise 未 `void`）、19 `no-base-to-string`、11 `no-redundant-type-constituents`、5 `restrict-template-expressions`、3 `no-misused-spread`、1 `no-meaningless-void-operator`；`no-misused-promises` / `switch-exhaustiveness-check` / `await-thenable` 为 0。
- `npm run gate`：仅 2 条存量颜色 WARN（hex 149/91 bypass、rgba 98/89 bypass）。

## Goals / Non-Goals

- **Goals**：把可机械验证的代码正确性底线变成 `error`；让 `npm run lint` 退出码有意义；提交信息可校验；规范文档精简、按路径门控、可审查。
- **Non-Goals**：不做全仓格式化；不引入新格式化器/死代码工具；不迁移默认导出；不扩大 strict 选项到 `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes`；不处理 49 条 `only-export-components` 与 out-of-scope type-aware 规则存量。

## Decisions

### D1: strict 直接开启（app + node）

两个 tsconfig 都加 `"strict": true`，预验证 0 error，无需改业务代码。`noUncheckedIndexedAccess`（227 errors）与 `exactOptionalPropertyTypes`（104 errors）改动面过大，登记为 P2 候选，不在本 change 启用。

### D2: oxlint 规则分层

- 在 `.oxlintrc.json` 设置 `"options": { "typeAware": true }`，并新增 devDependency `oxlint-tsgolint`（`7.1.2000`，与本机 `oxlint@1.88.0` 试跑通过）。
- React 正确性规则设 `error`：`react/rules-of-hooks`、`react-hooks/exhaustive-deps`、`react/set-state-in-effect`、`react/refs`。
- type-aware 正确性规则设 `error`：`typescript/no-floating-promises`、`typescript/no-misused-promises`、`typescript/switch-exhaustiveness-check`、`typescript/await-thenable`。
  - `no-misused-promises` 仅配置 `checksVoidReturn: { attributes: false }`：默认配置命中 104 处存量（97 处 JSX 属性 + 7 处对象属性传入 async 事件处理器，React 忽略返回值）；本 change 修复 7 处对象属性（`MainLayout` 登出、`PlayDetailPage` 4 个菜单跳转、`ConsoleIndexPage` 的 `go` 改为 void 返回、`useAssistantSession` 的 `onInterruptError` 用 `void toast.error(...)`），`properties` 保持检查；JSX 属性豁免（97 处存量）登记为 P1 清理项。条件判断 / spread / 函数参数 / 返回值 / 变量等上下文仍保持检查。
  - `switch-exhaustiveness-check` 使用默认严格配置（不启用 `considerDefaultExhaustiveForUnions`）：3 处存量 switch（`gate.ts` 快捷提示、`ApprovalInbox.tsx` 非待审批提示、`mock/assistant.ts` 提案落库）有意以 `default` 兜底其余成员，逐处加 `// oxlint-disable-next-line typescript/switch-exhaustiveness-check -- 原因`。
- `typescript/no-explicit-any` 设 `warn`（存量 40 条）；`react/only-export-components` 保持 `warn`（存量 49 条）。
- 其余 type-aware 默认告警显式设 `off`（`typescript/no-base-to-string`、`typescript/no-redundant-type-constituents`、`typescript/restrict-template-expressions`、`typescript/no-misused-spread`、`typescript/no-meaningless-void-operator`），避免把 39 条非本 change 范围的存量混进基线；P1/P2 再评估是否修复并升级。
- 不启用 `--deny-warnings` / `denyWarnings`：存量 `only-export-components`（49）与 `no-explicit-any`（40）仍是 warn，强制 `denyWarnings` 会立刻失败；关键正确性规则已是 `error`，`oxlint` 退出码即可阻断 `gate:full`、CI 与 PostToolUse hook。

### D3: 存量 warning 收口策略

- **exhaustive-deps（4）**：`QuickModelConfigModal.tsx` 的 `providers = providersReq.data ?? []` 每次渲染新建数组，导致 3 条 warning——用 `useMemo(() => providersReq.data ?? [], [providersReq.data])` 稳定引用，不改语义；`useRequest.ts` 的 `useEffect(..., deps)` 是动态依赖数组的刻意设计（调用方传入依赖），用块级 `/* oxlint-disable react-hooks/exhaustive-deps */` … `/* oxlint-enable ... */` 包裹并写明原因，保留原行为。旧式 `eslint-disable` 注释（`ScriptDraftModal` / `useCreatorFlow` / `ProviderModelDrawer`）统一改为带原因的 `oxlint-disable-next-line`。
- **refs（2 + 覆盖盲区）**：`PlayDetailPage.tsx` 的 `playIdRef.current = playId`、`ProposalCard.tsx` 的 `statusRef.current = p.status`，以及 reviewer 指出的 `.ts` hook 渲染期 ref 写入（`useRequest.ts` 的 `fetcherRef` / `shouldPollRef`、`useCreatorFlow.ts` 的 `flowRef` / `ctxRef`）全部移入 `useLayoutEffect`：提交阶段同步执行，早于事件、异步回调与 passive effect，消除「渲染 → passive effect」之间读到旧 ref 的守卫窗口（切剧旧请求写回、提案过期确认）。`PlayDetailPage` 的 `moreItems` 对象字面量 `onClick` 回调在点击时调用 `save` / `exportProject`，oxlint 仍误判为渲染期访问 ref（2 行），逐行 `oxlint-disable-next-line react/refs` 并注明「对象字面量误报」；最小复现：`{ onClick: () => { void save() } }`（`save` 内读取 `aliveRef`/`playIdRef`）即使包成具名回调仍被 `react/refs` 报错。
- **set-state-in-effect（13 + 2）**：均为「弹窗打开 / 切换 id / 拉取数据前重置本地状态」的既有模式。强行改成 `key` 重挂载或渲染期派生会扩大改动面并引入回归风险；本 change 逐处加 `// oxlint-disable-next-line react/set-state-in-effect -- 原因`（共 15 处，含 reviewer 指出的 `ScriptDraftModal.tsx` 与 `.ts` hook `useCreatorFlow.ts` 中工具未捕获的两处），规则本身保持 `error`，新代码不得无理由复制该模式。
- **no-floating-promises（24）**：react-router v7 `navigate()` 返回 Promise，统一加 `void`（明确忽略导航 Promise）；`CreateHomePage` 的 `generate(e)`、`ConsoleIndexPage` 的 `go(r)` 改为 `void` 调用或让 `go` 不返回 Promise；`useAssistantSession.ts` 的 `probeRealtimeConfig()` 内部已 catch 并返回降级配置，只需 `void probeRealtimeConfig().then(...)`（reviewer 指出原先补的 `.catch` 不可达，已删除）。

### D4: Conventional Commits 提交门禁

`.githooks/commit-msg` 校验首行格式：

```
<type>(<scope>): <description>
```

- 允许类型：`feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert|archive`（保留 `archive` 以兼容既有归档提交习惯）；scope 可省略，支持逗号分隔多 scope。
- 放行 `Merge `、`Revert "`、`fixup! `、`squash! ` 前缀；忽略注释行与空消息；去掉 CRLF 的 `\r`；描述必须含非空白字符（`': [^[:space:]].*'`）；描述允许中文。
- `scripts/install_hooks.mjs` 同时检查并 `chmod` `.githooks/pre-commit` 与 `.githooks/commit-msg`；失败信息给出格式示例。
- 规则文档同步写明类型列表与示例。

### D5: 规范文档与指针

新增 `.claude/rules/frontend-code-style.md`，frontmatter `paths: ["src/**/*.ts", "src/**/*.tsx"]`，控制在 60 行内（当前 44 行）。只写本仓可执行的约定：命名、类型、导出、导入分层与 `@/` 别名、React 规则（hooks / effect / ref / 异步）、错误处理、注释与文件体量、提交规范、验证命令；契约/视觉/生命周期细节只放指针，不复制第二份事实。文档内容与仓库现状对齐：导出沿用文件现状（不虚构“一律默认导出”）、JSX 属性豁免与对象属性受检的区别、import 分层检查的实际覆盖范围、300 行是新增代码指引而非强制。`CLAUDE.md` §4 增加一行规则指针（保持 <100 行）；`scripts/quality_gate.mjs` 的 `checkHarnessIntegrity` 注册规则文档与 `commit-msg` hook（16 → 18 项）；`SKILL.md` §0b 规则清单与 `docs/engineering/harness-engineering.md` hooks 说明同步。

### D7: 延后项（P1 / P2）

- **P1**：移除 `no-misused-promises` 的 `attributes: false` 豁免并修复 97 处 JSX async 事件处理器；处理 out-of-scope type-aware 存量（39 条：`no-base-to-string` 19、`no-redundant-type-constituents` 11、`restrict-template-expressions` 5、`no-misused-spread` 3、`no-meaningless-void-operator` 1）后把对应规则从 `off` 升级；收敛 `no-explicit-any` 40 条与 `only-export-components` 49 条；评估对 `react/refs` 对象字面量误报的上游反馈。
- **P2**：`noUncheckedIndexedAccess`（227 errors）、`exactOptionalPropertyTypes`（104 errors）。

### D6: 验证口径

- 静态：`npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full`、`npx openspec validate --all`。
- 运行时：`npm run smoke`（核心 mock 冒烟）；`npm run contract:check` 作为常规回归。
- 系统级：本 change 不改契约、路由、DOM 结构与视觉样式，真实后端 smoke 与视觉截图 N/A（在 evidence.md 注明理由）；如源码改动触发行为疑问再补跑对应套件。
- 独立只读 reviewer 审查后再勾完成、写 evidence.md。
