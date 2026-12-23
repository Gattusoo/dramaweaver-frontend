# Proposal: 前端代码规范基线与机械门禁（P0）

## Why

仓库目前只有「契约 / 视觉 / 生命周期」三类按路径加载的规则，缺少通用的代码风格与 TypeScript 正确性基线：

- `CLAUDE.md` 声称 TypeScript strict，但 `tsconfig.app.json` / `tsconfig.node.json` 实际未开启 `strict`。
- `.oxlintrc.json` 只启用了 2 条规则（`rules-of-hooks` error、`only-export-components` warn）；`react/set-state-in-effect`、`react/refs`、`react-hooks/exhaustive-deps` 等 React 正确性规则与 type-aware 规则均未启用，`npm run lint` 退出码不构成有效门禁。
- 提交信息没有格式校验，历史提交中已有 `archive(...)` 等非标准类型，长期不利于回溯与自动生成 changelog。
- 2026-12-23 调研 GitHub 主流规范（Airbnb React、Google TypeScript Style Guide、Bulletproof React、typescript-eslint strictTypeChecked、React Rules of React、Conventional Commits）后，确认可低成本落地一组 P0 基线，不需要引入新框架或大规模重构。

## What Changes

- **TypeScript strict**：`tsconfig.app.json`、`tsconfig.node.json` 开启 `strict: true`（已预验证 0 error）。
- **Oxlint 扩充**：引入 `oxlint-tsgolint`，在 `.oxlintrc.json` 开启 `options.typeAware`；React 正确性规则与 4 条 type-aware 正确性规则升为 `error`；`typescript/no-explicit-any` 设为 `warn`；`react/only-export-components` 保持 `warn`。
- **清存量 warning**：收口 19 条 React 正确性 warning（4 exhaustive-deps、2 refs、13 set-state-in-effect）与 24 条 `no-floating-promises`；按「能安全修复则修复，语义确属外部同步/重置则逐处注记抑制」处理。
- **提交信息门禁**：新增 `.githooks/commit-msg` 校验 Conventional Commits（兼容既有 `archive` 类型与 merge/revert/fixup/squash），`npm run hooks:install` 同时启用两个 hook。
- **代码风格规则文档**：新增 `.claude/rules/frontend-code-style.md`（路径门控 `src/**/*.{ts,tsx}`），固化命名、类型、导出、导入、React、错误处理与提交约定，并挂到 `CLAUDE.md` 规则指针。

## Non-goals

- 不引入 Prettier / oxfmt / knip 等新工具链，不做全仓格式化。
- 不迁移现有默认导出，不新增 barrel 文件，不做 49 条 `only-export-components` 的目录拆分。
- 不启用 `noUncheckedIndexedAccess`（227 errors）、`exactOptionalPropertyTypes`（104 errors）等会引发大规模改动的严格选项；记录为 P2 候选项。
- 不处理 `no-base-to-string` / `no-redundant-type-constituents` / `restrict-template-expressions` / `no-misused-spread` / `no-meaningless-void-operator` 等默认 type-aware 规则存量（显式 `off`，留待 P1/P2 评估）。
- 不改业务契约、mock、路由或视觉结构。

## Capabilities

### New Capabilities

（无；纯工具链 / 规则 / 文档基线，按惯例 skip_specs，不伪造 spec delta。）

### Modified Capabilities

（无）

## Impact

- 配置与脚本：`tsconfig.app.json`、`tsconfig.node.json`、`.oxlintrc.json`、`package.json`、`package-lock.json`、`.githooks/commit-msg`、`scripts/install_hooks.mjs`
- 规则与文档：`.claude/rules/frontend-code-style.md`、`CLAUDE.md`、`README.md`、`docs/engineering/reference/env-setup.md`
- 源码：仅 lint 驱动的等价重构 / 显式 `void` / 逐处注记抑制，涉及 `src/hooks/useRequest.ts`、`src/components/creator-flow/QuickModelConfigModal.tsx`、`src/components/assistant/ProposalCard.tsx`、`src/pages/admin/plays/PlayDetailPage.tsx` 等约 20 个文件（详见 tasks.md 与最终 diff）
- 依赖：新增 devDependency `oxlint-tsgolint`（本机 oxlint 1.88.0 配套 7.1.2000）

## 验收判据

- `npx tsc -b --force` 0 error；`npm run lint` 0 error（关键规则为 error，退出码 0）。
- `npm run gate` 无本 change 新增 FAIL/WARN；`npm run gate:full` 全通过（tsc / lint / build / 索引回归 / openspec validate）。
- 19 条 React 正确性 warning 与 24 条 `no-floating-promises` 清零；剩余 warning 仅为存量 `only-export-components` 与 `no-explicit-any`。
- `.githooks/commit-msg` 对非法信息返回非 0，对合法 Conventional Commits 与 merge/revert/fixup/squash 放行；`npm run hooks:install` 同时启用 `pre-commit` 与 `commit-msg`。
- `npm run smoke` 通过（mock 核心冒烟回归）。
- 独立只读 reviewer 审查通过，evidence.md 落盘。
