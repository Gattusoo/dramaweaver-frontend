# Gate 报告：frontend-code-standards-baseline

**范围**：前端 P0 代码规范基线——TypeScript strict、oxlint type-aware 正确性规则、清理 React 正确性 warning 与 `no-floating-promises`、Conventional Commits commit-msg hook、`.claude/rules/frontend-code-style.md`。
**验证状态**：mock 通过（核心 mock 冒烟）；真实后端 N/A（本 change 不改契约 / API / mock 行为 / 权限 / 计费，`contract:check` 静态对照通过）；视觉 N/A（不改 DOM 结构与视觉样式）。
**review**：可修后通过（4 重要 + 6 nit 全部处理）——findings 落盘 `test-results/review-frontend-code-standards-baseline.md`。
**变更文件**：
- 配置 / 脚本：`tsconfig.app.json`、`tsconfig.node.json`、`.oxlintrc.json`、`package.json`、`package-lock.json`、`.githooks/commit-msg`（新）、`scripts/install_hooks.mjs`、`scripts/quality_gate.mjs`、`docs/engineering/codebase-index.json`
- 规则 / 文档：`.claude/rules/frontend-code-style.md`（新）、`.claude/skills/frontend-delivery-quality-gate/SKILL.md`、`CLAUDE.md`、`README.md`、`docs/engineering/reference/env-setup.md`、`docs/engineering/harness-engineering.md`
- OpenSpec：`openspec/changes/frontend-code-standards-baseline/{proposal,design,tasks,evidence}.md`、`.openspec.yaml`
- 源码（lint 驱动的等价重构 / 显式 `void` / 带原因抑制）：`src/hooks/{useRequest,useCreatorFlow,useAssistantSession}.ts`、`src/components/creator-flow/{QuickModelConfigModal,ScriptDraftModal}.tsx`、`src/components/assistant/{ProposalCard,ProposalPreviewModal,TurnTraceModal,ApprovalInbox,gate}.ts(x)`、`src/components/{asset/AssetCompareModal,auth/AuthModal,work/WorkCard}.tsx`、`src/layouts/MainLayout.tsx`、`src/hooks/useLogout.ts`、`src/mock/assistant.ts`、`src/pages/admin/plays/{PlayDetailPage,PlayListPage,PlaySettingsDrawer,MyInvitationsCard,CharacterList,ImportPlayModal}.tsx`、`src/pages/admin/episodes/{EpisodeEditorPage,ScriptVersionsDrawer}.tsx`、`src/pages/console/agent-configs/{AgentConfigEditorPage,AgentConfigListPage}.tsx`、`src/pages/console/ai-providers/{ProviderCard,ProviderModelDrawer}.tsx`、`src/pages/console/assistant/ToolMarketplacePage.tsx`、`src/pages/console/generation/{ConsoleIndexPage,TaskRecoveryModal}.tsx`、`src/pages/create/CreateHomePage.tsx`
**契约**：N/A（不改端点 / 字段 / 权限 / 错误码；`npm run contract:check` PASS：Play 18/18、Asset 20/20、LibraryAsset 12/12、TaskRecord 20/20、CreationModel 4/4、AIProvider 19/19、AssistantMessage 7/7，后端只读）。
**测试**：
- `npx tsc -b --force`：exit 0（2026-12-23）
- `npm run lint`：exit 0，0 error / 89 warnings（49 `only-export-components` + 40 `no-explicit-any`，均为存量；19 条 React 正确性 warning 与 24 条 `no-floating-promises` 清零）
- `npm run gate`：exit 0 → WARN；仅 2 条存量颜色 warning（hex 149/91 bypass、rgba 98/89 bypass，与开工基线相同）；import 分层 157 文件 / 0 违规；harness 完整性 18 项 / 0 missing；知识层路径 79 个全部存在；CLAUDE.md 71/100；代码索引与源码一致
- `npm run gate:full`：exit 0（类型检查 ✓ 7083ms、lint ✓ 835ms、build ✓ 7558ms、代码索引回归 ✓ 2891ms、openspec validate ✓ 1590ms）
- `npx openspec validate --all`：exit 0，38 passed / 0 failed
- mock smoke：`npm run smoke` 首轮 7/8（credentials_smoke 在「删除凭证」toast 处 8s 超时，整轮 714.1s 异常缓慢，见「未完成 / 风险」）；复跑 `node scripts/smoke_mock.mjs` PASS 8/8（162.7s），`credentials_smoke.mjs` 三连跑 3/3 PASS（69.2s）
- 真实后端：N/A（理由见上）
- 视觉：N/A（理由见上）
- 专项：`.githooks/commit-msg` 合法样例（feat / fix 无 scope / 多 scope / archive / CRLF / 注释后首行）放行，非法样例（`bad message`、`feat(UPPER): bad scope`、`feat(x):   `）exit 1；`npm run hooks:install` 启用 pre-commit + commit-msg；`grep -rn "eslint-disable" src` 0 条；`grep -rn "oxlint-disable-next-line react/set-state-in-effect" src` 15 条；`switch-exhaustiveness-check` 注记 3 条；`git diff --check` 无输出
**同类扫描**：
- 渲染期 ref 写入：`grep -rn "Ref\.current =" src` 逐条复核，其余写入均在 effect / 事件回调内（`ApprovalDialog`、`CreatorFlowPanel`、`useAssistantRealtime`、`useAssistantSession`、`QuickModelConfigModal`、`EpisodeEditorPage` 等）。
- 旧式 `eslint-disable`：`src` 0 条。
- `switch` 联合类型：`react-hooks` 之外的 3 处非穷尽 switch 已逐处注记原因。
- 异步事件处理器属性：`no-misused-promises` 对象属性 7 处已修；JSX 属性 97 处存量登记 P1（`design.md` D7）。
- 其余 React 正确性 warning：13 条 `set-state-in-effect` 存量 + reviewer 新增 2 条均已注记原因。
**未完成 / 风险**：
- 首轮 `npm run smoke` 失败一次：`tests/credentials_smoke.mjs` 在删除确认后等待「凭证已删除」toast 8s 超时；该轮总耗时 714.1s（正常运行约 162.7s），且 runner 240s 超时实际在 573.8s 才触发，显示运行环境期间严重卡顿 / 定时器延迟。随后单独运行、全量运行、三连跑共 5 次均通过，未复现；未修改测试断言。判断为环境卡顿导致的偶发超时，保留观察；若再次出现需抓取浏览器 console / network 日志定位。owner：下个触达 `tests/credentials_smoke.mjs` 的会话。
- P1：移除 `no-misused-promises` `attributes: false` 并修复 97 处 JSX async 处理器；39 条 out-of-scope type-aware 存量；`no-explicit-any` 40 条；`only-export-components` 49 条（`design.md` D7）。
- P2：`noUncheckedIndexedAccess`（227 errors）、`exactOptionalPropertyTypes`（104 errors）。
**下一步**：按仓库纪律提交（message 含 `frontend-code-standards-baseline`），随后 `npx openspec archive frontend-code-standards-baseline --skip-specs` 归档并打 tag。
