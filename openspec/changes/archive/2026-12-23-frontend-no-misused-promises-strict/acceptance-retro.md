# 回溯验收附录：2026-12-23-frontend-no-misused-promises-strict

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `7ad763f`（tag `frontend-no-misused-promises-strict-archived`，feat commit `5f4b21c`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动；`src/` 无未提交 diff）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：15/15（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`npm run lint`（0 error / 0 warning）、`npm run gate`（含 `popconfirm: 0 direct / 6 files via AsyncPopconfirm`）、`npm run gate:full`、`npm run contract:check`、`smoke:all` 24 套件（含 `local_workbench_smoke` 的 AsyncPopconfirm 行为断言与 4 个 Popconfirm 套件）、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：归档时 `gate_check.sh`、review 原文复核。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 记录严格配置下 `no-misused-promises` 基线（95 处 / 44 文件）并创建 change 四件套（`skip_specs: true`） | 基线 `npx oxlint src` exit 1 / 95 处、四件套 | 只读核对 `.openspec.yaml` 含 `skip_specs: true`；归档目录四件套存在；基线日志未复核 | 历史（只读核对✓） |
| 2.1 | 通用/认证/创建/设置/工作台 12 个文件 JSX 边界包 `void`（`onFinish` 带类型、`ConfirmDialog` 保留 loading） | 各文件改动清单 | `npm run lint` exit 0 无诊断（`typescript/no-misused-promises: error` 全量严格，无 `checksVoidReturn` 豁免；`.oxlintrc.json:14`） | 复跑✓ |
| 2.2 | 短剧/分集/素材/运营 12 个文件修复（`PlayDetailPage` 12 处、`EpisodeEditorPage` 5 处等） | 各文件改动清单 | `npm run lint` exit 0 无诊断 | 复跑✓ |
| 2.3 | 控制台/生成/配方/分发文件修复（`GenerationConsolePage` 6 处、`PublicationEditor` 3 处带类型等） | 各文件改动清单 | `npm run lint` exit 0 无诊断 | 复跑✓ |
| 2.4 | 助手文件 `HarnessDrawer`（2 处 `void treeReq.refresh()`）、`ProposalCard`（`confirmGenerate`/`confirmRedo`/`discard`）修复 | 各文件改动 | `npm run lint` exit 0 无诊断；`harness_smoke`、`assistant_smoke` 本次 PASS（40.8s / 37.4s，`retro-smoke-all.log`） | 复跑✓ |
| 2.5 | 复核 `npx oxlint src`：`no-misused-promises` 0 条，无新增 `oxlint-disable` 抑制 | lint exit 0；`git diff` 新增行 `oxlint-disable` = 0 | `npm run lint` exit 0 无诊断（0 error / 0 warning） | 复跑✓ |
| 2.6 | 新增 `src/components/ui/AsyncPopconfirm.tsx`（受控 open/loading、`runningRef` 防重复、catch rejection 保持打开）；全部 11 处 Popconfirm 迁移（6 文件） | `grep <AsyncPopconfirm` = 11、gate `popconfirm: 0 direct / 6 files via AsyncPopconfirm` | 只读核对 `src/components/ui/AsyncPopconfirm.tsx` 存在、`grep -rl <AsyncPopconfirm src` = 6 文件；`npm run gate` PASS 输出 `popconfirm: 0 direct / 6 files via AsyncPopconfirm`（`retro-gate-2026-12-26.log`）；`local_workbench_smoke` PASS（含 AsyncPopconfirm loading/保持打开/防重复/resolve 后关闭断言，48.8s） | 复跑✓ |
| 2.7 | `AssetLibraryPage` `handlers` 显式类型 `Omit<LibraryCardProps, 'asset' | 'editable'>` 并包装 `void`；其余 JSX spread 逐条复核无异步回调 | `type Handlers` 改动、spread 复核 | `npm run lint` exit 0 无诊断；`asset_library_smoke` 补跑 PASS（58.3s，`retro-smoke-all-rest.log`） | 复跑✓ |
| 3.1 | `.oxlintrc.json` 删除 `no-misused-promises` 的 `checksVoidReturn` 豁免（配为 `error`）；同步 `.claude/rules/frontend-code-style.md` | `grep checksVoidReturn` 无结果、规则文档更新 | 只读核对 `.oxlintrc.json` 无 `checksVoidReturn`、第 14 行为 `"error"`；`npm run lint` exit 0 证实全量严格生效 | 复跑✓ |
| 3.2 | `scripts/quality_gate.mjs` 新增 `checkPopconfirmUsage`（除 `AsyncPopconfirm.tsx` 外禁止直接使用 antd Popconfirm）；同步 design/proposal/规则 | gate 输出、规则文档 | `npm run gate` PASS 输出 `popconfirm: 0 direct / 6 files via AsyncPopconfirm`；只读核对 `quality_gate.mjs` 存在 `AsyncPopconfirm` 检查逻辑 | 复跑✓ |
| 4.1 | `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full` 通过 | 各项 exit 0（2026-12-23） | 2026-12-25/26 `npm run gate:full` PASS、`npm run gate` PASS、`npm run lint` exit 0 | 复跑✓ |
| 4.2 | `npm run smoke` 通过；覆盖 Popconfirm 的 4 套 mock 4/4；`npm run contract:check` 记录 | `npm run smoke` 8/8（175.9s）、4 套件 4/4 | `npm run contract:check` PASS；`smoke:all` 24 套件全通过，含 `local_workbench_smoke` 48.8s、`asset_library_smoke` 58.3s、`provider_management_smoke` 79.7s、`creator_flow_smoke` 157.5s（`retro-smoke-all*.log`） | 复跑✓ |
| 4.3 | 独立只读 reviewer 三轮审查（首轮/二轮「可修后通过」→三轮「通过，无剩余 findings」），findings 落 `test-results/review-frontend-no-misused-promises-strict.md` 并处理 | review 文件（本地） | review 文件为 `.gitignore` 本地证据未复核；归档记录保留 | 历史 |
| 4.4 | 写 `evidence.md`，跑 `npm run gate -- --change ... --require-complete --require-evidence` | `evidence.md` 落盘、gate exit 0 | 归档目录 `evidence.md` 存在；已归档 change 不再跑该门禁 | 历史 |
| 4.5 | 按仓库纪律提交（message 含 change 名）并归档（`skip_specs`），打 tag `frontend-no-misused-promises-strict-archived` | feat commit、tag | 只读核对 tag 对应 `7ad763f`；feat commit `5f4b21c`；归档目录存在；`skip_specs: true` | 历史（只读核对✓） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run lint` | exit 0，0 error / 0 warning | `test-results/retro-lint-2026-12-26.log` |
| `npm run gate` | PASS（`popconfirm: 0 direct / 6 files via AsyncPopconfirm`） | `test-results/retro-gate-2026-12-26.log` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `npm run smoke:all` | 24 套件全通过（含补跑；`local_workbench_smoke` 48.8s 含 AsyncPopconfirm 断言） | `test-results/retro-smoke-all*.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + diff PASS（不改 DOM/样式） | `test-results/retro-ia-visual-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **归档时 89 条 lint warning 已清零**：本 change 归档时 lint 为 0 error / 89 warnings（49 `only-export-components` + 40 `no-explicit-any`），属当时存量非本 change 范围；当前 HEAD 两项已由后续 `frontend-no-explicit-any-strict`、`frontend-only-export-components-strict` 收口，`npm run lint` 为 0 error / 0 warning。
2. **AsyncPopconfirm 行为断言覆盖**：归档 evidence 注明 `tests/local_workbench_smoke.mjs` 新增 AsyncPopconfirm loading / 保持打开 / 防重复 / resolve 后关闭断言；本次 `local_workbench_smoke` PASS（48.8s），但该套件只在失败时打印逐条断言，日志仅有套件级结果（`retro-smoke-all.log`）。
3. **Popconfirm 使用面**：当前 gate 输出 `0 direct / 6 files via AsyncPopconfirm`，与归档一致；后续新增页面若引入 Popconfirm 必须走 `AsyncPopconfirm`，由 gate 机械拦截。
