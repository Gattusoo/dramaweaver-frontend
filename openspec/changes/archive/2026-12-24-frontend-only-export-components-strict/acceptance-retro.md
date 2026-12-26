# 回溯验收附录：2026-12-24-frontend-only-export-components-strict

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `26da7b4`（tag `frontend-only-export-components-strict-archived`，feat commit `132329e`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动；`src/` 无未提交 diff）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：13/13（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`npm run lint`（0 error / 0 warning）、`npm run gate`、`npm run gate:full`（含 `tests/index_smoke.mjs` 索引回归）、`npm run contract:check`、`smoke:all` 24 套件（含 `provider_management_smoke` 动态导入 `protocols.ts` 的断言、`provider_badges_smoke`、`asset_library_smoke`、`asset_optimization_smoke`）、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：归档时 `gate_check.sh`、`tests/index_smoke.mjs` 单独运行（已随 `gate:full` 内的索引回归覆盖）、review 原文复核。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 记录 `only-export-components` 基线（49 条 / 9 文件）与 `gate` / `lint` 开工基线，并创建 change 四件套（`skip_specs: true`） | 基线 49 warnings（`router/index.tsx` 36 等）、开工 HEAD `5a52336`、四件套 | 只读核对 `.openspec.yaml` 含 `skip_specs: true`；四件套存在；基线日志未复核 | 历史（只读核对✓） |
| 2.1 | `src/router/index.tsx` 路由表私有化仅导出 `AppRouter`；`src/main.tsx` 的 `FeedbackBridge` 拆到 `src/components/FeedbackBridge.tsx`，路由条目/lazy/重定向逐项未改 | 路由表私有化、`FeedbackBridge.tsx` 新增、tsc exit 0、oxlint 无告警 | 只读核对 `src/components/FeedbackBridge.tsx` 存在；`npm run lint` 0 诊断（`react/only-export-components` 为 error 级）；`gate:full` 的索引回归 PASS（路由解析、懒加载解析）；`ia_shell_smoke` 本次 PASS（31.2s，覆盖迁移后重定向） | 复跑✓ |
| 2.2 | 新增 `src/pages/console/ai-providers/protocols.ts` 迁移协议辅助（`FALLBACK_PROTOCOLS`/`PROTOCOL_ALIASES`/`normalizeProtocol`/`fieldExtra`/`importProtocolFor`/`protocolSupportsType` 模块私有），`maskKey` 去导出；更新 `ProviderFormModal`/`ProviderModelDrawer`/`tests/provider_management_smoke.mjs` 导入 | `protocols.ts` 新增、两组件导入更新、测试两处动态导入指向 `protocols.ts` | 只读核对 `protocols.ts` 存在；`npm run lint` 0 诊断；`provider_management_smoke` 本次 PASS（79.7s，含动态导入断言）；`provider_management_smoke.mjs:515,530` 动态导入指向 `protocols.ts`（归档时已核对，本次未重读） | 复跑✓ |
| 2.3 | 新增 `src/pages/admin/assets/libraryMeta.tsx` 迁移 `TYPE_META`/`FALLBACK_META`/`typeMetaOf`/`typeLabelOf`（元数据模块私有，仅导出 helper）；更新 `LibraryCard`/`AssetLibraryPage`/`LibraryDrawer`/`LibraryList` 导入 | `libraryMeta.tsx` 新增、4 文件导入更新、gate 绕过计数不变 | 只读核对 `libraryMeta.tsx` 存在；`npm run lint` 0 诊断；`asset_library_smoke` 补跑 PASS（58.3s，`retro-smoke-all-rest.log`）；`npm run gate` 原始颜色统计 115 total / 0 bypass（与归档时 token 化后的口径一致） | 复跑✓ |
| 2.4 | `PublicationEditor` 的 `publicationSyncTargets` 拆 `publicationSync.ts`；`ModelSelector` 的 `modelLabel` 拆 `modelLabel.ts`；`FailoverSourceTag` 的 `sourceOfProvider`、`AssetQualityPanel` 的 `qualitySuggestions` 去导出 | 两个新模块、引用更新、grep 无跨文件引用 | 只读核对 `publicationSync.ts`、`modelLabel.ts` 存在；`npm run lint` 0 诊断；`gate:full` PASS（tsc/build 通过）；相关页面视觉 62/62 | 复跑✓ |
| 2.5 | `npx oxlint src` 复核 49 条清零、0 error / 0 warning、无新增 `oxlint-disable`；`npx tsc -b --force` 通过 | lint exit 0 无诊断、tsc exit 0、`git diff` 新增 `oxlint-disable` = 0 | `npm run lint` exit 0 无任何诊断（0 error / 0 warning，`retro-lint-2026-12-26.log`）；`gate:full` PASS（tsc） | 复跑✓ |
| 3.1 | `.oxlintrc.json` 将 `react/only-export-components` 从 `warn` 升为 `error`（保留 `allowConstantExport`，无 `allowExportNames`）；同步 `.claude/rules/frontend-code-style.md`；重新生成代码索引 | `.oxlintrc.json:12` error、规则更新、`npm run index` 214 源码 / 39 路由配置 / 177 端点 | 只读核对 `.oxlintrc.json:12` 为 `["error", { "allowConstantExport": true }]`；`npm run gate` PASS 含代码索引一致；`gate:full` 索引回归 PASS | 复跑✓（配置/gate）/历史（索引计数文本） |
| 3.2 | 静态回归与文档扫描：`tests/provider_management_smoke.mjs` 动态导入断言更新、`tests/index_smoke.mjs` 路由解析与索引一致性、活知识扫描无过时符号引用 | `tests/index_smoke.mjs` 9/9 checks；动态导入两处已指向 `protocols.ts`；活知识扫描 | `npm run gate:full` PASS 含索引回归（`tests/index_smoke.mjs`，本次已改其套件计数断言 23→24，见 phase1 附录 §4）；`npm run gate` 知识层路径 80 个全部存在 | 复跑✓ |
| 4.1 | `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full` 通过 | 各项 exit 0（2026-12-24） | 2026-12-25/26 `npm run gate:full` PASS、`npm run gate` PASS、`npm run lint` exit 0 | 复跑✓ |
| 4.2 | `npm run smoke`、受影响扩展 mock 套件、`npm run contract:check` 通过；视觉审计 52/52 | `npm run smoke` 8/8（168.0s，期间 `mock_409_smoke` 两次既有 flake 后通过）；定向 `provider_management_smoke` / `asset_library_smoke` / `asset_optimization_smoke` 3/3 与 `provider_management_smoke` / `provider_badges_smoke` 2/2；contract PASS；视觉 52/52 | `npm run contract:check` PASS；`smoke:all` 24 套件全通过（`mock_409_smoke` 本次首轮 PASS 84.6s；`provider_management_smoke` 79.7s、`provider_badges_smoke` 5.3s、`asset_library_smoke` 58.3s、`asset_optimization_smoke` 60.9s 均 PASS）；视觉 62/62 + diff PASS | 复跑✓ |
| 4.3 | 独立只读 reviewer 审查（第 1 轮「通过」，2 nit 已修），findings 落 `test-results/review-frontend-only-export-components-strict.md` 并处理 | review 文件（本地） | review 文件为 `.gitignore` 本地证据未复核；归档记录保留 | 历史 |
| 4.4 | 写 `evidence.md`，跑 `npm run gate -- --change ... --require-complete --require-evidence` 与 `bash scripts/gate_check.sh` | `evidence.md` 落盘、gate exit 0（13/13）、gate_check 通过 | 归档目录 `evidence.md` 存在；`gate_check.sh` 未重跑 | 历史 |
| 4.5 | 按仓库纪律提交（message 含 change 名）并 `--skip_specs` 归档，打 tag `frontend-only-export-components-strict-archived`，更新 `PROGRESS.md` 快照 | feat commit、tag、PROGRESS | 只读核对 tag 对应 `26da7b4`；feat commit `132329e`；归档目录存在；`skip_specs: true` | 历史（只读核对✓） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run lint` | exit 0，0 error / 0 warning | `test-results/retro-lint-2026-12-26.log` |
| `npm run gate` | PASS（import 分层 169 文件 / 0 违规；索引一致） | `test-results/retro-gate-2026-12-26.log` |
| `npm run gate:full` | PASS（含 `tests/index_smoke.mjs` 索引回归） | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `npm run smoke:all` | 24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + diff PASS | `test-results/retro-ia-visual-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **本 change 是 2026-12-23~24 严格化系列的收尾**：在它之后 `noUncheckedIndexedAccess`、`exactOptionalPropertyTypes` 等严格选项仍继续实施（后续 change），当前 `npm run lint` 0 error / 0 warning 与 `tsconfig` 三项严格选项为最终态。
2. **`mock_409_smoke` 时序脆弱点（既有，归档时已留痕）**：归档时核心 smoke 首轮与 `gate_check.sh` 首轮各出现一次时序 flake 后单独复跑通过。本次 2026-12-25 全量 `smoke:all` 首轮 `mock_409_smoke` PASS（84.6s），未复现。
3. **`tests/index_smoke.mjs` 本次会话被改动**：因本次审计将 `creator_flow_smoke.mjs` 加入 `ALL_MOCK_TESTS`（23→24），`tests/index_smoke.mjs:85` 的 `allMockSuites.length` 断言已同步改为 24（详见 phase1 附录 §4）；`gate:full` 索引回归 PASS。
4. **`provider_discovery_smoke.mjs` 为真实后端套件**：归档 evidence 注明不在 mock 套件；本次 `smoke:backend` 全量 23 套件中包含 `provider_discovery_smoke`（23/23 passed，`test-results/retro-smoke-backend-all.log`），未改动相关契约。
