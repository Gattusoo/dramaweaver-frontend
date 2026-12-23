# Gate 报告：frontend-no-misused-promises-strict

**范围**：收紧 `typescript/no-misused-promises`——移除 `.oxlintrc.json` 的 `checksVoidReturn.attributes: false` 豁免，修复 44 个 `.tsx` 共 95 处 JSX 属性告警；新增 `AsyncPopconfirm` 保留 antd Popconfirm 异步确认语义并迁移全部 11 处 Popconfirm；`AssetLibraryPage` handlers spread 盲区收口；gate 增加直接使用 antd Popconfirm 的静态断言；同步规则文档与 design/proposal。
**验证状态**：mock 通过（核心 `npm run smoke` 8/8 + 覆盖 Popconfirm 的 4 套 mock 4/4，含新增 AsyncPopconfirm 行为断言）；真实后端 N/A（不改端点 / 契约字段 / 权限 / 计费 / mock 行为；`npm run contract:check` 静态对照 PASS）；视觉 N/A（不改 DOM 结构与样式；AsyncPopconfirm 仍渲染 antd Popconfirm，仅补 `okButtonProps.loading`）。
**review**：三轮独立只读 reviewer——首轮「可修后通过」（1 重要 + 1 nit），第二轮「可修后通过」（2 重要 + 2 nit），全部修复后第三轮「通过，无剩余 findings」；findings 与处理见 `test-results/review-frontend-no-misused-promises-strict.md`。
**变更文件**：
- 配置 / 规则 / 门禁：`.oxlintrc.json`、`.claude/rules/frontend-code-style.md`、`scripts/quality_gate.mjs`、`docs/engineering/codebase-index.json`
- 新增组件：`src/components/ui/AsyncPopconfirm.tsx`
- 源码：44 个 `src/**/*.tsx` 的 95 处 JSX 属性包装（`() => { void fn() }` / `onFinish={(values) => { void save(values) }}` 等）；6 个文件 11 处 Popconfirm 迁移（`CharacterList` 1、`PlayAccessPage` 1、`ConsoleSections` 2、`EpisodeOutputsPage` 2、`SubtitlePage` 2、`ProviderModelDrawer` 存量 3）；`AssetLibraryPage` handlers 显式类型 + 包装
- 测试：`tests/local_workbench_smoke.mjs`（新增 AsyncPopconfirm loading / 保持打开 / 防重复 / resolve 后关闭断言）
- OpenSpec：`openspec/changes/frontend-no-misused-promises-strict/{proposal,design,tasks,evidence}.md`、`.openspec.yaml`
**契约**：N/A（不改 API 调用 / 字段 / 权限 / 错误码 / mock；`npm run contract:check` PASS：Play 18/18、Asset 20/20、LibraryAsset 12/12、TaskRecord 20/20、CreationModel 4/4、AIProvider 19/19、AssistantMessage 7/7，后端只读）。
**测试**：
- `npx tsc -b --force`：exit 0（2026-12-23）
- `npm run lint` / `npx oxlint src`：exit 0，0 error / 89 warnings（49 `only-export-components` + 40 `no-explicit-any`，均为存量；`no-misused-promises` 0 条）
- `npm run gate`：exit 0 → WARN；仅 2 条存量颜色 warning（hex 149/91 bypass、rgba 98/89 bypass，与基线相同）；`popconfirm: 0 direct / 6 files via AsyncPopconfirm`；import 分层 158 文件 / 0 违规；harness 完整性 18 项 / 0 missing；知识层路径 79 个全部存在；CLAUDE.md 71/100；代码索引与源码一致
- `npm run gate:full`：exit 0（类型检查 ✓ 8753ms、lint ✓ 980ms、build ✓ 8266ms、代码索引回归 ✓ 2997ms、openspec validate ✓ 1695ms）
- `npm run gate -- --change frontend-no-misused-promises-strict --require-complete --require-evidence`：exit 0（change 15/15；WARN：change 已完成未归档 + 2 条存量颜色）
- `npx openspec validate --all`：exit 0，38 passed / 0 failed（3 条既有 overview Purpose 过短 warning）
- mock smoke（review 修复后复跑）：`npm run smoke` PASS 8/8（175.9s）；`node scripts/smoke_mock.mjs --test local_workbench_smoke.mjs --test asset_library_smoke.mjs --test provider_management_smoke.mjs --test creator_flow_smoke.mjs` PASS 4/4（329.7s）
- 行为回归：`tests/local_workbench_smoke.mjs` 延迟 cancel 响应 1500ms：确认按钮 loading（`button.ant-btn-loading`）、`.ant-popconfirm:visible` 保持打开、同一 tick 连点两次确认 `taskActionApi.cancel` 仅调用 1 次（`async-popconfirm-loading-stays-open`），resolve 后弹层关闭（`async-popconfirm-closes-after-resolve`），套件整体通过
- 真实后端：N/A（理由见上）
- 视觉：N/A（理由见上）
- 专项：`grep -n "checksVoidReturn" .oxlintrc.json` 无结果；`grep -rn "<AsyncPopconfirm" src --include=*.tsx | wc -l` = 11；`git diff -- src | grep -c '^+.*oxlint-disable'` = 0；`git diff --check` 无输出
**同类扫描**：
- Popconfirm：全部 11 处经 `AsyncPopconfirm`（`npm run gate` 静态断言 0 direct）；`ProviderModelDrawer.tsx` 3 处存量 `() => void applyBulk(...)` 一并迁移；`ConfirmDialog` 体系（`HarnessDrawer` / `PlayDetailPage` / `AgentConfigEditorPage` 等 `onConfirm={...}`）本身已内部 `await` 并管理 loading，不受影响。
- JSX spread 异步回调：`grep -rn "{\.\.\.[a-zA-Z_]\+}" src` 逐条复核——`AssetLibraryPage` 的 `handlers` 已显式标注 `Omit<LibraryCardProps, 'asset' | 'editable'>` 并包装 `onDelete` / `onCopy`；`SkillsPage` / `SubtitleEditor` 的 `{...field}` / `{...rest}` 为 antd Form 字段；`PublicationEditor` 的 `{...props}` 为同步 props 透传。
- JSX 事件属性异步处理器：`npx oxlint src` 在无 `checksVoidReturn` 豁免下 0 error；`ConfirmDialog` 内 `Modal.onOk` 保留 `loading` 协调。
**未完成 / 风险**：
- 无阻塞项。`AsyncPopconfirm` 在 `onConfirm` reject 时保持打开并捕获 rejection（避免 unhandled rejection），错误提示仍由调用方处理器负责（现有 11 处处理器均内部 try/catch）；规则文档已写明该契约，新增 Popconfirm 必须走 `AsyncPopconfirm` 并由 gate 拦截直接使用。
- 仍存 2 条既有颜色 warning（91 hex bypass / 89 rgba bypass）与 89 条既有 lint warning，均为本 change non-goal 存量。
- 其他 P1/P2（out-of-scope type-aware 规则存量、`no-explicit-any`、`only-export-components`、`noUncheckedIndexedAccess` 等）未处理。
**下一步**：按仓库纪律提交（message 含 `frontend-no-misused-promises-strict`），随后 `npx openspec archive frontend-no-misused-promises-strict --skip-specs --yes` 归档并打 tag。
