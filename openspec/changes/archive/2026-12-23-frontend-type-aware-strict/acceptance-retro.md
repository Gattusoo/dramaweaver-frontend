# 回溯验收附录：2026-12-23-frontend-type-aware-strict

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `8f3dd73`（tag `frontend-type-aware-strict-archived`，feat commit `c4f3f21`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动；`src/` 无未提交 diff）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：14/14（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`npm run lint`（0 error / 0 warning）、`npm run gate`、`npm run gate:full`、`npm run contract:check`、`smoke:all` 24 套件（含 `correctness_smoke` 的 `text-format-safe-unknown` 断言）、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：`tests/correctness_smoke.mjs --verbose` 逐条断言输出、归档时 `gate_check.sh`、review 原文复核。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 记录 5 条 type-aware 规则启用后的基线（39 处 / 18 文件）并创建 change 四件套（`skip_specs: true`） | 基线 `npx oxlint src -D ...` 39 error / 18 文件、四件套 | 只读核对 `.openspec.yaml` 含 `skip_specs: true`；四件套存在；基线日志未复核 | 历史（只读核对✓） |
| 1.2 | 新增 `src/utils/text.ts`（`formatScalar` / `formatText` / `firstGrapheme`）：unknown 文本化、非有限 number/循环引用回落、`Intl.Segmenter` 懒初始化守卫 | `src/utils/text.ts` 三个导出与回落逻辑 | 只读核对 `src/utils/text.ts` 存在；行为由 `correctness_smoke` 的 `text-format-safe-unknown` 覆盖（`correctness_smoke` 本次 PASS 22.3s，`retro-smoke-all.log`） | 复跑✓ |
| 2.1 | 修复 11 处 `no-redundant-type-constituents`（`types/learning.ts` / `types/assetOptimization.ts` / `types/workbench.ts`），收敛冗余字面量成员并在 JSDoc 保留已知取值 | 3 个类型文件改动清单 | `npm run lint` exit 0 无诊断（`.oxlintrc.json:19` 为 `error`）；`npm run gate:full` 的 tsc 通过 | 复跑✓ |
| 2.2 | 修复 19 处 `no-base-to-string` 与 5 处 `restrict-template-expressions`，改为显式收窄或 `formatScalar` / `formatText` | 11 个文件改动清单 | `npm run lint` exit 0 无诊断（`.oxlintrc.json:18/20` 为 `error`）；`tool_registry_smoke` / `learning_smoke` / `asset_library_smoke` / `asset_optimization_smoke` / `creator_flow_smoke` / `provider_management_smoke` 本次 PASS（`retro-smoke-all*.log`） | 复跑✓ |
| 2.3 | 修复 3 处 `no-misused-spread`（`LibraryCard` / `AudioWaveform` 哈希改 `for...of`；`VoiceCard` 首字 `firstGrapheme`）与 1 处 `no-meaningless-void-operator`（`useAssistantSession` 移除 `void surfaceApproval`） | 4 个文件改动 | `npm run lint` exit 0 无诊断（`.oxlintrc.json:21-22` 为 `error`）；`assistant_smoke` PASS（40.8s） | 复跑✓ |
| 2.4 | 复核 `npx oxlint src`：39 处清零、无新增 warning、无新增 `oxlint-disable` | lint exit 0，0 error / 89 warnings（与基线一致）；`git diff` 新增 `oxlint-disable` = 0 | `npm run lint` exit 0，0 error / 0 warning（89 warnings 为当时存量，已由后续 change 收口） | 复跑✓ |
| 2.5 | 同类扫描（review 修复）：`grep -rn "String(" src` 逐条复核；`ProviderModelDrawer` / `utils/labels.initialChar` 统一 `firstGrapheme`；`formatScalar` / `formatText` 非有限 number 回落、`Intl.Segmenter` 懒初始化 | review 第 1 轮 2 重要 + 4 nit 全部处理；`correctness_smoke` 新断言 | `correctness_smoke` PASS（`retro-smoke-all.log`）；`grep String(` 扫描本次未重跑 | 复跑✓（测试）/历史（grep 扫描） |
| 3.1 | `.oxlintrc.json` 5 条规则从 `off` 升为 `error`；同步 `.claude/rules/frontend-code-style.md` | `.oxlintrc.json:18-22` error；规则文档更新 | 只读核对 `.oxlintrc.json:18-22` 五条均为 `"error"`；`npm run lint` exit 0 证实生效 | 复跑✓ |
| 3.2 | `tests/correctness_smoke.mjs` 新增 `text-format-safe-unknown`，断言 `formatScalar` / `formatText` / `firstGrapheme`（空串、组合 emoji、无 Segmenter 回退）与 `toolLabel` 对非标量/缺失 `episode_number` 回落 `?` 且不出现 `[object Object]` | `correctness_smoke --verbose` PASS 22/22，含 `PASS text-format-safe-unknown` | `correctness_smoke.mjs` 本次 PASS（22.3s，`retro-smoke-all.log`）；因 runner 不加 `--verbose` 不打印逐条断言，本次未逐条复核断言文本 | 复跑✓（套件级） |
| 4.1 | `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full` 通过 | 各项 exit 0（2026-12-23） | 2026-12-25/26 `npm run gate:full` PASS、`npm run gate` PASS、`npm run lint` exit 0 | 复跑✓ |
| 4.2 | `npm run smoke`、受影响扩展 7 套件、`npm run contract:check` 通过 | `npm run smoke` 8/8（172.8s）+ 扩展 7/7（441.4s）；contract PASS | `npm run contract:check` PASS；`smoke:all` 24 套件全通过（含 7 个受影响套件，`retro-smoke-all*.log`） | 复跑✓ |
| 4.3 | 独立只读 reviewer 两轮（第 1 轮「可修后通过」2 重要 + 4 nit → 第 2 轮「通过」），findings 落 `test-results/review-frontend-type-aware-strict.md` 并处理 | review 文件（本地） | review 文件为 `.gitignore` 本地证据未复核；归档记录保留 | 历史 |
| 4.4 | 写 `evidence.md`，跑 `gate --change ... --require-complete --require-evidence` / `bash scripts/gate_check.sh` | `evidence.md` 落盘、gate_check 通过 | 归档目录 `evidence.md` 存在；`gate_check.sh` 未重跑 | 历史 |
| 4.5 | 按仓库纪律提交（message 含 change 名）并 `--skip_specs` 归档，打 tag `frontend-type-aware-strict-archived`，更新 `PROGRESS.md` 快照 | feat commit、tag、PROGRESS | 只读核对 tag 对应 `8f3dd73`；feat commit `c4f3f21`；归档目录存在；`skip_specs: true` | 历史（只读核对✓） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run lint` | exit 0，0 error / 0 warning | `test-results/retro-lint-2026-12-26.log` |
| `npm run gate` | PASS（raw colors 绕过 0；索引一致） | `test-results/retro-gate-2026-12-26.log` |
| `npm run gate:full` | PASS（tsc/lint/build/索引回归/openspec validate） | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `npm run smoke:all` | 24 套件全通过（`correctness_smoke` 22.3s 含 `text-format-safe-unknown`；tool_registry / learning / asset_library / asset_optimization / creator_flow / provider_management 均 PASS） | `test-results/retro-smoke-all*.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + diff PASS | `test-results/retro-ia-visual-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **归档时 89 条 lint warning 已清零**：归档时剩余 49 `only-export-components` + 40 `no-explicit-any` 为存量 non-goal，后续由 `frontend-no-explicit-any-strict`、`frontend-only-export-components-strict` 收口；当前 `npm run lint` 0 error / 0 warning。
2. **mock runner 仅输出套件级结果**：`scripts/smoke_mock.mjs` 不加 `--verbose` 时只打印每套件耗时/通过，不输出逐条断言；本次 `correctness_smoke` PASS 证明 `text-format-safe-unknown` 等全部断言通过，但未在日志中保留逐条文本。
3. **历史 flake 保留记录**：归档时首轮 `correctness_smoke` 等「预览」按钮 45s 超时（7/8）后复跑通过，本次 `correctness_smoke` 首轮 PASS（22.3s），未复现。
4. **边界语义**：`formatScalar` 对 `NaN`/`Infinity` 回落 `?`、`formatText` 对对象/数组 JSON 化、`firstGrapheme` 在无 `Intl.Segmenter` 时回退首个 code point——这些为 review 后新增行为，由 `text-format-safe-unknown` 固化。
