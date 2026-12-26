# 回溯验收附录：2026-12-24-frontend-no-explicit-any-strict

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `5a52336`（tag `frontend-no-explicit-any-strict-archived`，feat commit `fb2d354`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动；`src/` 无未提交 diff）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：15/15（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`npm run lint`（0 error / 0 warning）、`npm run gate:full`（含 tsc）、`npm run gate`、`npm run contract:check`、`smoke:all` 24 套件（含 `tool_registry_smoke` / `creator_flow_smoke` / `learning_smoke` / `asset_library_smoke` / `membership_identities` 等受影响套件）、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：归档时 `gate_check.sh`、review 原文复核、归档时定向 4 套件单独计时。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 记录 `no-explicit-any` 基线（40 处 / 10 文件，全部 `src/mock/`）与 `gate` / `lint` 开工基线，并创建 change 四件套（`skip_specs: true`） | 基线 40 处 / 10 文件清单、四件套 | 只读核对 `.openspec.yaml` 含 `skip_specs: true`；四件套存在；基线日志未复核 | 历史（只读核对✓） |
| 1.2 | 在 `src/mock/adapter.ts` 定义并导出 `MockBody` / `MockQuery` / `MockCtx`（+ `isRecord`），统一 10 个 mock 文件请求上下文类型 | `adapter.ts` 导出、10 个 mock 文件改用 | 只读核对 `adapter.ts` 导出（由 `npm run lint` 无 `no-explicit-any` 与 `gate:full` tsc 通过间接验证） | 复跑✓（间接） |
| 2.1 | `adapter.ts` 8 处收口（`paginate`、`locate` overload、`crud` 默认 map、`mapAgentConfig`、`catch (e: any)` 类型守卫） | 8 处逐条改动说明 | `npm run lint` exit 0 无诊断（`.oxlintrc.json:17` `typescript/no-explicit-any: error`） | 复跑✓ |
| 2.2 | `assetLibrary.ts` 6 处收口（`fieldErrors` / `buildItem` / `validateCreate` / `updateItem` 收窄为 `unknown` + `isRecord`，保留 null/必填/长度/URL/枚举校验语义） | 6 处改动说明 | `npm run lint` 0 诊断；`asset_library_smoke` 补跑 PASS（58.3s，`retro-smoke-all-rest.log`） | 复跑✓ |
| 2.3 | `learning.ts` 6 处收口（`normalizeSkillPayload`、`normalizeVariants`、`mergeContents` 的 `resolutions` / `scenes`） | 6 处改动说明 | `npm run lint` 0 诊断；`learning_smoke` PASS（17.6s，`retro-smoke-all.log`） | 复跑✓ |
| 2.4 | `routes.ts` 6 处收口（`providerVisibleTo` / `publicProvider` 用 `AIProvider`、`validateProviderProtocol` 入参收窄、`assistant_models` 直接读字段） | 6 处改动说明 | `npm run lint` 0 诊断；`provider_management_smoke` PASS（79.7s）、`provider_badges_smoke` PASS（5.3s） | 复跑✓ |
| 2.5 | `assistant.ts` 4 处与 `distribution.ts` / `creatorFlow.ts` / `tools.ts` / `billing.ts` / `credentials.ts` 各 2 处：body/query 显式收窄 | 各文件改动说明 | `npm run lint` 0 诊断；`assistant_smoke`（40.8s）、`tool_registry_smoke`（40.7s）、`creator_flow_smoke`（157.5s）、`billing_smoke`（14.5s）、`credentials_smoke`（21.0s）本次均 PASS | 复跑✓ |
| 2.6 | 复核 `npx oxlint src`：40 处清零、无新增 warning、无新增 `oxlint-disable`；`npx tsc -b --force` 通过 | lint 0 error / 49 warnings（仅剩 `only-export-components`）；tsc exit 0 | `npm run lint` exit 0，0 error / 0 warning；`gate:full` PASS（tsc） | 复跑✓ |
| 3.1 | `.oxlintrc.json` 将 `typescript/no-explicit-any` 从 `warn` 升为 `error`；同步 `.claude/rules/frontend-code-style.md` | `.oxlintrc.json:17` error、规则文档更新 | 只读核对 `.oxlintrc.json:17` 为 `"error"`；`npm run lint` exit 0 证实生效 | 复跑✓ |
| 3.2 | 补/确认类级回归：受影响 mock smoke；`tests/asset_library_smoke.mjs` `refreshLibrary` 固定 400ms sleep 改等待 `.sp-lib-card` 首张卡片 | 定向 4 套件 4/4、`asset_library_smoke` 57.6s、`asset_library_smoke.mjs` 改动 | `smoke:all` 24 套件全通过（含定向 4 套件与 `asset_library_smoke` 58.3s） | 复跑✓ |
| 4.1 | `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full` 通过 | 各项 exit 0（2026-12-24） | 2026-12-25/26 `npm run gate:full` PASS、`npm run gate` PASS、`npm run lint` exit 0 | 复跑✓ |
| 4.2 | `npm run smoke`、受影响扩展 mock 套件、`npm run contract:check` 通过 | `npm run smoke` 8/8（172.8s）+ 定向 4/4（269.1s）；全量 `smoke:all` 21/22（唯一失败既有 `membership_identities.mjs`）；contract PASS | `npm run contract:check` PASS；`smoke:all` 24 套件全通过——归档时失败的 `membership_identities.mjs` 本次 PASS（79.4s，`retro-smoke-all.log`） | 复跑✓ |
| 4.3 | 独立只读 reviewer 审查，findings 落 `test-results/review-frontend-no-explicit-any-strict.md` 并处理（第 1 轮「可修后通过」1 重要 + 3 nit + 1 pre-existing） | review 文件（本地） | review 文件为 `.gitignore` 本地证据未复核；归档记录保留 | 历史 |
| 4.4 | 写 `evidence.md`，跑 `npm run gate -- --change ... --require-complete --require-evidence` | `evidence.md` 落盘、gate exit 0（15/15） | 归档目录 `evidence.md` 存在；已归档 change 不再跑该门禁 | 历史 |
| 4.5 | 按仓库纪律提交（message 含 change 名）并 `--skip_specs` 归档，打 tag `frontend-no-explicit-any-strict-archived`，更新 `PROGRESS.md` 快照 | feat commit、tag、PROGRESS | 只读核对 tag 对应 `5a52336`；feat commit `fb2d354`；归档目录存在；`skip_specs: true` | 历史（只读核对✓） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run lint` | exit 0，0 error / 0 warning | `test-results/retro-lint-2026-12-26.log` |
| `npm run gate:full` | PASS（tsc/lint/build/索引回归/openspec validate） | `test-results/retro-ia-gate-full.log` |
| `npm run gate` | PASS | `test-results/retro-gate-2026-12-26.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `npm run smoke:all` | 24 套件全通过（含补跑；`membership_identities` 79.4s PASS） | `test-results/retro-smoke-all*.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + diff PASS | `test-results/retro-ia-visual-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **归档时既有失败已恢复**：本 change 归档时全量 `smoke:all` 为 21/22，唯一失败为既有 `tests/membership_identities.mjs`（editor 身份调用 owner-only `POST /plays/1/invite/` 返回 Mock 403，已在多个归档 evidence 中披露）。本次 2026-12-25 `smoke:all` 中 `membership_identities.mjs` **PASS**（79.4s，`test-results/retro-smoke-all.log`）——失败原因是否已由后续 change 修复本次未定位（本附录不追认其为当时已修复，只记当前状态）。
2. **既有 mock 差异仍未按后端对齐（设计为 non-goal）**：`learning.mergeContents` 对 scene 级非对象 resolution 原样落库、`assetLibrary` `metadata`/`is_public` 仅 null 校验——归档 evidence 记为 pre-existing 未改，本次未逐条复核。
3. **归档时 49 条 `only-export-components` 后续已清零**：本次 `npm run lint` 0 error / 0 warning（`frontend-only-export-components-strict` feat `132329e` 之后）。
4. **视觉 52→62**：归档时 52/52；当前 HEAD 62/62 + 基线 diff 通过，覆盖路由已扩至 31×2。
