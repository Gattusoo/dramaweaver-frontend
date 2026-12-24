# Tasks

## 1. 基线、变更准备

- [x] 1.1 记录 `no-explicit-any` 基线（40 处 / 10 文件，全部 `src/mock/`）与 `npm run gate` / `npm run lint` 开工基线，并创建 change 四件套。
  - 证据（2026-12-24）：基线 `npx oxlint src -D typescript/no-explicit-any` 40 处 / 10 文件（全部 `src/mock/`：adapter 8、assetLibrary 6、learning 6、routes 6、assistant 4，distribution / creatorFlow / tools / billing / credentials 各 2）；开工 `npm run gate` exit 0（WARN 仅 2 条既有颜色 warning 与 49 `only-export-components` + 40 `no-explicit-any` warning）；已建 `openspec/changes/frontend-no-explicit-any-strict/{.openspec.yaml,proposal.md,design.md,tasks.md}`（`skip_specs: true`）。
- [x] 1.2 在 `src/mock/adapter.ts` 定义并导出 `MockBody` / `MockQuery` / `MockCtx`，统一 10 个 mock 文件的请求上下文类型。
  - 证据：`src/mock/adapter.ts` 导出 `MockBody` / `MockQuery` / `MockCtx` / `isRecord`（`MockCtx = { params: string[]; body: MockBody; query: MockQuery }`）；10 个 mock 文件均以 `type Ctx = MockCtx` 或路由表签名复用 `MockCtx`，无其它请求上下文声明；`npx tsc -b --force` exit 0。

## 2. 修复 40 处 `no-explicit-any`

- [x] 2.1 `adapter.ts` 8 处：`paginate` query、`locate` 返回类型、`crud` 默认 `map`、`mapAgentConfig` 入参/返回、`catch (e: any)` 类型守卫。
  - 证据：`adapter.ts` 8 处全部收口：`paginate` `MockQuery`、`locate` overload + `Located` 联合、`crud` 默认 map 边界断言（带注释）、`mapAgentConfig(body: MockBody, old?: AgentConfig)` + `modelOf(unknown)`、`mockAdapter` body `as MockBody`、`catch (e)` 改 `isMockHttpError` 类型守卫；`grep -n "\bany\b" src/mock/adapter.ts` 无显式 any；`npx oxlint src -A all -D typescript/no-explicit-any` exit 0。
- [x] 2.2 `assetLibrary.ts` 6 处：`fieldErrors` / `buildItem` / `validateCreate` / `updateItem` 请求体收窄，保留 null/必填/长度/URL/枚举校验语义。
  - 证据：`assetLibrary.ts` 6 处收口：`fieldErrors` / `buildItem` / `validateCreate` / `updateItem` 接受 `unknown` 并用 `isRecord` + `has`/`valueOf` 读取；`buildItem` 的 `asset_type`/`metadata`/`is_public` 以带注释写边界断言保持旧透传；review 后注释明确仅 `asset_type` 经 `fieldErrors` 校验枚举；原有 null/必填/长度/URL/枚举/trim 校验语义不变。
- [x] 2.3 `learning.ts` 6 处：`normalizeSkillPayload`、`normalizeVariants`、`mergeContents` 的 `resolutions` / `scenes` 类型收口。
  - 证据：`learning.ts` 6 处收口：`normalizeSkillPayload` `MockBody`、`normalizeVariants(input: unknown)`（`rows` 标 `unknown[]`）、`mergeContents(..., resolutions: Record<string, unknown>)`（`scenes` 为 `Record<string, Record<string, unknown>>`，`text`/scene choice 带注释边界断言保留旧原样落库并披露后端 409 既有差异）；review 后 `GET /assistant/evaluation/` 与 `diff` 用 truthy 后 `formatText` 保持旧 falsy 语义。
- [x] 2.4 `routes.ts` 6 处：`providerVisibleTo` / `publicProvider` 用 `AIProvider`、`validateProviderProtocol` 入参收窄、`assistant_models` 直接读取 `AgentConfig` 字段。
  - 证据：`routes.ts` 6 处收口：`providerVisibleTo`/`publicProvider` 用 `AIProvider`、`validateProviderProtocol(body: MockBody, ...)` `isRecord` 判断提交字段、`(cfg as any).assistant_models` 改为 `cfg.assistant_models`；新增 `MockBody`/`MockCtx` 复用与 `pickEnum` 枚举收窄；`POST /episodes/`、`POST /characters/` 显式构造并保留 `EpisodeSerializer`/`CharacterSerializer` 可写字段；review 后 `role` 恢复旧原样透传（不编造 `SUPPORTING`）。
- [x] 2.5 `assistant.ts` 4 处与 `distribution.ts` / `creatorFlow.ts` / `tools.ts` / `billing.ts` / `credentials.ts` 各 2 处：`Ctx`、`filterApprovalList` query、`decideMockApproval` body 及各处 body 字段显式收窄。
  - 证据：`assistant.ts` 4 处（`filterApprovalList` `MockQuery`、`decideMockApproval` `MockBody` + `reasonRaw`/`expectedRaw` `typeof` 收窄、共享 `MockCtx`）；`distribution.ts` 2 处（`Ctx = MockCtx`、`body` 字段收窄；review 后 `source_type`/`subtitle_data` 恢复旧原样透传）；`creatorFlow.ts` 2 处（`flowRoutes` 用 `MockCtx`）；`tools.ts` 2 处（`Ctx = MockCtx`、`fail` function 声明 + `checkSchema` 返回类型 + asserts 收窄，review 恢复 PATCH 校验顺序）；`billing.ts` 2 处（路由签名 `MockCtx` + adjust 收窄兜底）；`credentials.ts` 2 处（路由签名 `MockCtx` + `boolOr`/局部变量收窄）。
- [x] 2.6 `npx oxlint src` 复核 40 处清零、无新增 warning、无新增 `oxlint-disable`；`npx tsc -b --force` 通过。
  - 证据（2026-12-24，review 修复后）：`npm run lint` exit 0，0 error / 49 warnings（全部 `react/only-export-components`，`no-explicit-any` 0 条）；`npx oxlint src -A all -D typescript/no-explicit-any` exit 0；`npx oxlint src` 无新增 warning；`git diff -- src | grep -c '^+.*oxlint-disable'` = 0；`npx tsc -b --force` exit 0。

## 3. 配置、文档与回归

- [x] 3.1 `.oxlintrc.json` 将 `typescript/no-explicit-any` 从 `warn` 升为 `error`；同步 `.claude/rules/frontend-code-style.md` 约定说明。
  - 证据：`.oxlintrc.json:17` `"typescript/no-explicit-any": "error"`（无 allow 选项）；`.claude/rules/frontend-code-style.md` 更新为 error 说明并固化 mock 请求边界 `MockBody`/`MockQuery`/`MockCtx` 与带注释写边界断言约定；`npx oxlint src -A all -D typescript/no-explicit-any` exit 0。
- [x] 3.2 补/确认类级回归：受影响 mock smoke（核心 + 扩展），并复核 `tests/correctness_smoke.mjs` 等既有断言覆盖 mock 请求体校验边界。
  - 证据：`tests/asset_library_smoke.mjs` `refreshLibrary` 固定 400ms sleep 改为等待 `.sp-lib-card` 首张卡片（并发慢机空列表假失败修复，最终套件通过 57.6s）；最终核心 `npm run smoke` + 定向 `tool_registry` / `creator_flow` / `learning` / `asset_library` 结果见 4.2；全量 `smoke:all` 21/22（702.1s，唯一失败既有 `membership_identities.mjs`，见 evidence）；`tests/correctness_smoke.mjs`/`asset_library_smoke.mjs` 等既有请求体校验断言保留。

## 4. 验证与收口

- [x] 4.1 `npx tsc -b --force`、`npm run lint`、`npm run gate`、`npm run gate:full` 通过。
  - 证据（2026-12-24，review 修复后）：`npx tsc -b --force` exit 0；`npm run lint` exit 0（0 error / 49 warnings，全部 `react/only-export-components`；`no-explicit-any` 0 条）；`npx oxlint src -A all -D typescript/no-explicit-any` exit 0；`npm run index` 后 `npm run gate` exit 0（WARN 仅 2 条既有颜色 warning，代码索引一致）；`npm run gate:full` exit 0（类型检查 ✓ 7402ms / lint ✓ 934ms / build ✓ 7996ms / 代码索引回归 ✓ 3088ms / openspec validate ✓ 3781ms，仅 3 条既有 overview Purpose warning）。
- [x] 4.2 `npm run smoke`、受影响扩展 mock 套件、`npm run contract:check` 通过。
  - 证据（2026-12-24，review 修复后）：`npm run smoke` PASS 8/8（172.8s）；定向 `node scripts/smoke_mock.mjs --test tool_registry_smoke.mjs --test creator_flow_smoke.mjs --test learning_smoke.mjs --test asset_library_smoke.mjs` PASS 4/4（269.1s）；全量 `npm run smoke:all` PASS 21/22（702.1s，review 修复前执行；唯一失败 `membership_identities.mjs` 为既有已披露测试问题，见 `evidence.md`；`asset_library_smoke.mjs` 57.6s 通过）；`npm run contract:check` PASS（Play 18/18、Asset 20/20、LibraryAsset 12/12、TaskRecord 20/20、CreationModel 4/4、AIProvider 19/19、AssistantMessage 7/7，后端只读）。
- [x] 4.3 独立只读 reviewer 审查，findings 落 `test-results/review-frontend-no-explicit-any-strict.md` 并处理。
  - 证据：第 1 轮「可修后通过」（1 重要 + 3 nit + 1 pre-existing：必填枚举编造默认值、assetLibrary 校验注释失实、mergeContents 既有差异注释、tools PATCH 校验顺序、design D4 口径）；全部修复/披露后第 2 轮「通过」「无 findings」，见 `test-results/review-frontend-no-explicit-any-strict.md`。
- [x] 4.4 写 `evidence.md`，跑 `npm run gate -- --change frontend-no-explicit-any-strict --require-complete --require-evidence`。
  - 证据：`evidence.md` 已落盘；`npm run gate -- --change frontend-no-explicit-any-strict --require-complete --require-evidence` exit 0（15/15 未完成 0，仅既有颜色 + 未归档 warning）；`bash scripts/gate_check.sh frontend-no-explicit-any-strict` 通过（1/4 gate、2/4 contract:check PASS、3/4 gate:full exit 0、4/4 `npm run smoke` PASS 8/8（168.6s））。
- [x] 4.5 按仓库纪律提交（message 含 change 名）并归档（skip_specs），更新 `openspec/PROGRESS.md` 快照。
  - 证据：提交信息含 `frontend-no-explicit-any-strict`（`git log`）；`npx openspec archive frontend-no-explicit-any-strict --skip_specs --yes` 归档并打 tag `frontend-no-explicit-any-strict-archived`；`openspec/PROGRESS.md` 更新归档数与说明。
