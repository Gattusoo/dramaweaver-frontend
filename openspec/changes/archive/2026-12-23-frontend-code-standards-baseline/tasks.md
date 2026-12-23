# Tasks

## 1. 基线与配置

- [x] 1.1 记录开工基线（gate / lint / tsc / openspec validate）并创建 change 四件套。
  - 证据（2026-12-23）：`npm run gate` WARN（仅 2 条存量颜色 warning，hex 149/91、rgba 98/89）；`npx oxlint src` 0 error / 68 warnings（49 `only-export-components`、13 `set-state-in-effect`、4 `exhaustive-deps`、2 `refs`）；`npx tsc -b --force` 0 error（strict 前）；`npx openspec validate --all` 37 passed / 0 failed；`npx openspec validate frontend-code-standards-baseline --strict` valid。
- [x] 1.2 `tsconfig.app.json` 与 `tsconfig.node.json` 开启 `"strict": true`，`npx tsc -b --force` 通过。
  - 证据：`npx tsc -b --force` exit 0（2026-12-23）。
- [x] 1.3 安装 `oxlint-tsgolint` devDependency，扩充 `.oxlintrc.json`（typeAware + React 正确性规则 error + 4 条 type-aware 规则 error + `no-explicit-any` warn + out-of-scope type-aware 规则 off），`npm run lint` 0 error。
  - 证据：`npm install -D oxlint-tsgolint@7.1.2000` exit 0；`npm run lint` exit 0（0 error；warning 仅存量 `only-export-components` 49 + `no-explicit-any` 40）。
  - 说明：`no-misused-promises` 仅配置 `checksVoidReturn.attributes=false`（97 处 JSX async 属性存量，登记 P1）；`properties` 保持检查并修复 7 处；`switch-exhaustiveness-check` 使用严格默认配置，3 处 default 兜底 switch 逐处注记抑制，详见 design.md D2 / D7。

## 2. 存量 warning 收口

- [x] 2.1 修复 4 条 `exhaustive-deps`（`QuickModelConfigModal` 用 `useMemo` 稳定 `providers`；`useRequest` 块级注记抑制；旧式 `eslint-disable` 统一改为带原因的 `oxlint-disable-next-line`）。
  - 证据：`QuickModelConfigModal.tsx` 使用 `useMemo(() => providersReq.data ?? [], [providersReq.data])`；`useRequest.ts` 用 `/* oxlint-disable react-hooks/exhaustive-deps */` … `/* oxlint-enable ... */` 包裹并写明原因；`ScriptDraftModal.tsx` / `useCreatorFlow.ts` / `ProviderModelDrawer.tsx` 的 3 处旧式 `eslint-disable` 改为 `oxlint-disable-next-line react-hooks/exhaustive-deps -- 原因`；`grep -rn "eslint-disable" src` 0 条；`npm run lint` 中 `exhaustive-deps` 0 条。
- [x] 2.2 修复 2 条 `react/refs`（`PlayDetailPage`、`ProposalCard` 的 ref 同步移入 `useLayoutEffect`），并补齐 `.ts` hook 渲染期 ref 写入（`useRequest`、`useCreatorFlow`）。
  - 证据：`PlayDetailPage.tsx` 的 `playIdRef`、`ProposalCard.tsx` 的 `statusRef`、`useRequest.ts` 的 `fetcherRef`/`shouldPollRef`、`useCreatorFlow.ts` 的 `flowRef`/`ctxRef` 均在 `useLayoutEffect` 中同步；`PlayDetailPage` 的 `moreItems` 对象字面量 `onClick` 2 处误报逐行注记抑制并写明最小复现；`npm run lint` 中 `refs` 0 条；`grep -rn "Ref\.current =" src` 复核其余写入均在 effect/回调内。
- [x] 2.3 为 13 条 `set-state-in-effect` 逐处加注记抑制（保留规则为 error），并补 `ScriptDraftModal` 与 `useCreatorFlow` 2 处工具未捕获的同步 setState。
  - 证据：共 15 处 `// oxlint-disable-next-line react/set-state-in-effect -- 原因`；`npm run lint` 中 `set-state-in-effect` 0 条。
- [x] 2.4 修复 24 条 `no-floating-promises`（`navigate` / 异步事件处理器 `void`，`probeRealtimeConfig` 直接 `void`）。
  - 证据：24 处 `navigate`/`generate`/`go` 加 `void` 或调整 `go` 返回 void；`useAssistantSession.ts` 改为 `void probeRealtimeConfig().then(...)`（`probeRealtimeConfig` 内部已 catch，删除不可达的 `.catch`）；`npm run lint` 中 `no-floating-promises` 0 条。
- [x] 2.4b 收紧 `no-misused-promises`（`properties` 保持检查）与 `switch-exhaustiveness-check`（默认严格配置），修复 7 处对象属性并注记 3 处 switch。
  - 证据：`MainLayout.tsx` 登出、`PlayDetailPage.tsx` 4 处菜单跳转、`useAssistantSession.ts` `onInterruptError` 改为返回 void；`ConsoleIndexPage.tsx` 的 `go` 改为返回 void；`gate.ts` / `ApprovalInbox.tsx` / `mock/assistant.ts` 3 处 `switch` 加 `// oxlint-disable-next-line typescript/switch-exhaustiveness-check -- 原因`；`npm run lint` 0 error。
- [x] 2.5 复核 `npm run lint`：19 条 React 正确性 warning 与 24 条 `no-floating-promises` 清零；剩余仅存量 `only-export-components` 与 `no-explicit-any`。
  - 证据：`npm run lint` exit 0；0 error / 89 warnings（49 `only-export-components` + 40 `no-explicit-any`）。

## 3. 提交门禁与规范文档

- [x] 3.1 新增 `.githooks/commit-msg` 校验 Conventional Commits；更新 `scripts/install_hooks.mjs` 同时启用 `pre-commit` 与 `commit-msg`；验证合法/非法提交信息。
  - 证据：`.githooks/commit-msg` 测试：feat / fix 无 scope / 多 scope / archive / CRLF / 注释后首行 全部放行；`bad message`、`feat(UPPER): bad scope`、空白描述（`feat(x):   `）被拒绝（exit 1）；`npm run hooks:install` 输出已启用两个 hook。
- [x] 3.2 新增 `.claude/rules/frontend-code-style.md`（路径门控、<60 行）；在 `CLAUDE.md` 规则指针、`README.md`、`docs/engineering/reference/env-setup.md` 同步 hook 与规范入口；注册进 `checkHarnessIntegrity`、`SKILL.md`、`harness-engineering.md`。
  - 证据：规则文档 44 行（内容按仓库现状重写：导出沿用现状、JSX 属性豁免、import 分层实际范围、300 行指引、`.ts` hook 覆盖盲区）；`CLAUDE.md` 71/100 行；`scripts/quality_gate.mjs` harness 零件 18 项 / 0 missing；`npm run gate` 知识层路径引用 79 个全部存在。

## 4. 验证与收口

- [x] 4.1 `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full`、`npx openspec validate --all` 通过。
  - 证据（2026-12-23，reviewer 修复后复跑）：`npx tsc -b --force` exit 0；`npm run lint` exit 0（0 error / 89 warnings）；`npm run gate` exit 0（WARN 仅 2 条存量颜色，harness 18 项 / 0 missing，import 分层 157 文件 / 0 违规，索引一致）；`npm run gate:full` exit 0（类型检查 ✓ / lint ✓ / build ✓ / 代码索引回归 ✓ / openspec validate ✓）；`npx openspec validate --all` 38 passed / 0 failed。
- [x] 4.2 `npm run smoke`（核心 mock 冒烟）通过；`npm run contract:check` 结果记录。
  - 证据：`npm run contract:check` PASS（7 个模型字段对照 ok，后端只读）；`npm run smoke` 首轮 7/8（`credentials_smoke.mjs` 删除 toast 8s 超时，整轮 714.1s 异常缓慢），复跑 `node scripts/smoke_mock.mjs` PASS 8/8（162.7s），`credentials_smoke.mjs` 三连跑 3/3 PASS（69.2s）；失败分析与观察项见 `evidence.md`。
- [x] 4.3 独立只读 reviewer（`.claude/agents/code-reviewer.md`）审查，findings 落 `test-results/review-frontend-code-standards-baseline.md` 并处理。
  - 证据：reviewer 结论「可修后通过」（4 重要 + 6 nit）；全部修复并复验，见 findings 文件与 `evidence.md`。
- [x] 4.4 写 `evidence.md`（Gate 报告格式），跑 `npm run gate -- --change frontend-code-standards-baseline --require-complete --require-evidence`。
  - 证据：`evidence.md` 已落盘；`npm run gate -- --change frontend-code-standards-baseline --require-complete --require-evidence` 结果见 `evidence.md` 与最终 Gate 报告。
- [x] 4.5 按仓库纪律提交（message 含 change 名）；归档按 skip_specs 处理。
  - 证据：提交 `feat(frontend-code-standards-baseline): ...`（`git log`）；归档执行 `npx openspec archive frontend-code-standards-baseline --skip-specs` 并打 tag。
