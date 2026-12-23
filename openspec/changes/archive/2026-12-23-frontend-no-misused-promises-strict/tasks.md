# Tasks

## 1. 基线与变更准备

- [x] 1.1 记录严格配置下 `no-misused-promises` 基线（95 处 / 44 文件）并创建 change 四件套。
  - 证据（2026-12-23）：`npx oxlint src`（`"typescript/no-misused-promises": "error"`）exit 1，95 处 `no-misused-promises`，无其他新增 error；`/tmp/nm.txt` 记录 file:line 列表。

## 2. 修复 95 处 JSX 属性

- [x] 2.1 通用 / 认证 / 创建 / 设置 / 工作台文件：`NotFoundPage`、`PageHeader`、`ConfirmDialog`、`AuthForms`、`CreateHomePage`、`AssistantEntry`、`StudioPage`、`StudioWorkspace`、`SettingsPage`、`CredentialsPage`、`ComponentsPreviewPage`、`AudioWaveform`。
  - 证据：JSX 边界包 `void`（`AuthForms` 的 `onFinish` 带 `PhoneLoginPayload` / `LoginPayload` 类型，`CreateHomePage` 的 `onSubmit={(e) => { void generate(e) }}`，`ConfirmDialog` 内 `onOk={() => { void handleOk() }}` 保留 loading）。
- [x] 2.2 短剧 / 分集 / 素材 / 运营文件：`PlayDetailPage`、`PlayListPage`、`PlayAccessPage`、`CharacterList`、`AdminReviewPage`、`EpisodeEditorPage`、`SceneEditModal`、`BatchGenerateModal`、`ShotEditDrawer`、`VoiceProfilePage`、`AssetLibraryPage`、`AdminWalletsPage`。
  - 证据：`PlayDetailPage` 12 处（9 处 navigate、start/publish/onChanged）；`EpisodeEditorPage` 5 处；`VoiceProfilePage` / `AssetLibraryPage` 的 `onCopy` / `onDelete` 包装且保持 `onEdit` 同步；`AdminWalletsPage` `onFinish={(values: WalletAdjustPayload) => { void submit(values) }}`。
- [x] 2.3 控制台 / 生成 / 配方 / 分发文件：`ConsoleIndexPage`、`GenerationConsolePage`、`ConsoleSections`、`ReviewModal`、`RedoModal`、`AgentConfigListPage`、`AgentConfigEditorPage`、`QuickModelConfigModal`、`ToolsPage`、`ToolMarketplacePage`、`ToolReviewPage`、`ProviderFormModal`、`AIProviderPage`、`ProviderDashboardPage`、`SubtitleEditor`、`SubtitlePage`、`EpisodeOutputsPage`、`PublicationEditor`、`ChannelPage`。
  - 证据：`GenerationConsolePage` 6 处；`PublicationEditor` 3 处 `onFinish` 各带 `CreateValues` / `PublicationPayload` / `PublicationSyncPayload` 类型；`SubtitleEditor` / `ChannelPage` 同理；`AIProviderPage` `onTest` / `onToggle` 包装。
- [x] 2.4 助手文件：`HarnessDrawer`、`ProposalCard`。
  - 证据：`HarnessDrawer` `treeReq.refresh()` 2 处包 `void`；`ProposalCard` `onClick={() => { void (shape === 'action' ? confirmGenerate() : apply(false)) }}`、`confirmRedo`、`discard` 包装。
- [x] 2.5 复核 `npx oxlint src`：`no-misused-promises` 0 条，无新增 `oxlint-disable` 抑制。
  - 证据：`npx oxlint src` exit 0（0 error / 89 warnings：49 `only-export-components` + 40 `no-explicit-any`）；`git diff -- src | grep -c '^+.*oxlint-disable'` = 0。
- [x] 2.6 修复 review 重要 finding：antd Popconfirm 的 `onConfirm` 返回 thenable 时才有 loading/等待关闭语义，不能包成 `void`。新增 `src/components/ui/AsyncPopconfirm.tsx`（受控 open/loading、`runningRef` 防重复、`ignoreSyncCloseRef` 只忽略 ActionButton 同步内部关闭、catch rejection 保持打开）；全部 11 处 Popconfirm 迁移（CharacterList 1、PlayAccessPage 1、ConsoleSections 2、EpisodeOutputsPage 2、SubtitlePage 2、ProviderModelDrawer 存量 3）。
  - 证据：`grep -rn "<AsyncPopconfirm" src --include=*.tsx | wc -l` = 11；`npm run gate` 输出 `popconfirm: 0 direct / 6 files via AsyncPopconfirm`。
- [x] 2.7 修复 review nit：`AssetLibraryPage` 的 `handlers` 对象显式标注 `Omit<LibraryCardProps, 'asset' | 'editable'>`，`onDelete` / `onCopy` 字段包装 `void`；扫其余 JSX spread（SkillsPage / SubtitleEditor 为 Form 字段、PublicationEditor 为同步 props 透传，无异步回调）。
  - 证据：`AssetLibraryPage.tsx` `type Handlers` + `onDelete: (item) => { void remove(item) }`、`onCopy: (item) => { void copy(item) }`；`grep -rn "{\.\.\.[a-zA-Z_]\+}" src` 逐条复核。

## 3. 配置与文档

- [x] 3.1 `.oxlintrc.json` 删除 `no-misused-promises` 的 `checksVoidReturn` 豁免（配置为 `"error"`）；同步 `.claude/rules/frontend-code-style.md`。
  - 证据：`grep -n "checksVoidReturn" .oxlintrc.json` 无结果，`"typescript/no-misused-promises": "error"`；规则文档改为「全量严格检查，无 JSX 属性豁免」并给出 `() => { void fn() }` / `onFinish={(values) => { void save(values) }}` 写法。
- [x] 3.2 `scripts/quality_gate.mjs` 新增 `checkPopconfirmUsage` 类级断言（除 `AsyncPopconfirm.tsx` 外禁止直接使用 antd Popconfirm）；`design.md` / `proposal.md` / `.claude/rules/frontend-code-style.md` 同步 Popconfirm 例外与 JSX spread 盲区。
  - 证据：`npm run gate` 输出 `popconfirm: 0 direct / 6 files via AsyncPopconfirm`；规则文档补充「`Popconfirm` 统一走 `AsyncPopconfirm`」「JSX spread 未注解对象不触发规则」。

## 4. 验证与收口

- [x] 4.1 `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full` 通过。
  - 证据（2026-12-23，review 修复后复跑）：`npx tsc -b --force` exit 0；`npm run lint` exit 0（0 error / 89 warnings）；`npm run index` 后 `npm run gate:full` exit 0（类型检查 ✓ 8753ms / lint ✓ 980ms / build ✓ 8266ms / 索引回归 ✓ 2997ms / openspec validate ✓ 1695ms；`popconfirm: 0 direct / 6 files via AsyncPopconfirm`；WARN 仅 2 条存量颜色）；`npx openspec validate --all` 38 passed / 0 failed。
- [x] 4.2 `npm run smoke` 通过；`npm run contract:check` 记录。
  - 证据（2026-12-23，review 修复后复跑）：`npm run smoke` PASS 8/8（175.9s）；覆盖 Popconfirm 的 4 套 mock `node scripts/smoke_mock.mjs --test local_workbench_smoke.mjs --test asset_library_smoke.mjs --test provider_management_smoke.mjs --test creator_flow_smoke.mjs` PASS 4/4（329.7s），其中 `local_workbench_smoke.mjs` 新增 `async-popconfirm-loading-stays-open`（延迟 1500ms 期间确认按钮 loading、弹层保持打开、同 tick 双击只发 1 次请求）与 `async-popconfirm-closes-after-resolve` 断言通过；`npm run contract:check` PASS（7 个模型字段对照 ok，后端只读）。
- [x] 4.3 独立只读 reviewer 审查，findings 落 `test-results/review-frontend-no-misused-promises-strict.md` 并处理。
  - 证据：首轮「可修后通过」（1 重要 + 1 nit）；第二轮复核「可修后通过」（2 重要 + 2 nit）；全部修复并复验；第三轮复核「通过，无剩余 findings」（见 findings 文件）。
- [x] 4.4 写 `evidence.md`，跑 `npm run gate -- --change frontend-no-misused-promises-strict --require-complete --require-evidence`。
  - 证据：`evidence.md` 已落盘；`npm run gate -- --change frontend-no-misused-promises-strict --require-complete --require-evidence` exit 0（见最终 Gate 报告）。
- [x] 4.5 按仓库纪律提交（message 含 change 名）并归档（skip_specs）。
  - 证据：提交信息含 `frontend-no-misused-promises-strict`（`git log`）；执行 `npx openspec archive frontend-no-misused-promises-strict --skip-specs --yes` 归档并打 tag `frontend-no-misused-promises-strict-archived`。
