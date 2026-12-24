# Gate 报告：frontend-no-explicit-any-strict

**范围**：收口 `src/mock/` 40 处存量 `no-explicit-any`（10 文件），共享 `MockBody` / `MockQuery` / `MockCtx`，`typescript/no-explicit-any` 从 warn 升为 error，无新增抑制；同步规则文档与 change 文档；按 review 修复必填枚举原样透传、`assetLibrary` 校验注释、`learning.mergeContents` 既有差异注释、`tools` PATCH 校验顺序与 D4 行为口径；加固 `tests/asset_library_smoke.mjs` 列表等待。
**验证状态**：mock 通过（最终 review 修复后核心 `npm run smoke` 8/8（172.8s）+ 受影响定向 4/4（269.1s）；全量 `smoke:all` 21/22（702.1s，唯一既有失败 `membership_identities.mjs`；详见风险）；`contract:check` 静态对照 PASS）；真实后端 N/A（不改端点 / 契约字段 / 权限 / 计费 / 错误码 / mock 业务分支；合法契约请求行为不变，契约外差异已在 design D4 列明）；视觉 N/A（无 DOM / 样式改动）。
**review**：两轮独立只读 reviewer——第 1 轮「可修后通过」（1 重要：必填枚举 `source_type` / `role` 编造默认值；3 nit：`assetLibrary` 校验注释失实、`tools` PATCH 校验顺序、D4 口径；1 pre-existing：`mergeContents` scene 非对象 resolution 与后端 409 差异）；全部修复/披露后第 2 轮「通过」「无 findings」；详见 `test-results/review-frontend-no-explicit-any-strict.md`。
**变更文件**：
- 配置 / 规则 / 索引：`.oxlintrc.json`、`.claude/rules/frontend-code-style.md`、`docs/engineering/codebase-index.json`
- Mock：`src/mock/{adapter,assetLibrary,assistant,billing,creatorFlow,credentials,distribution,learning,routes,tools}.ts`
- 测试：`tests/asset_library_smoke.mjs`（`refreshLibrary` 固定 sleep 改显式等待首张卡片）
- OpenSpec / review：`openspec/changes/frontend-no-explicit-any-strict/{.openspec.yaml,proposal.md,design.md,tasks.md,evidence.md}`、`test-results/review-frontend-no-explicit-any-strict.md`、`test-results/review-scope-frontend-no-explicit-any-strict.patch`
**契约**：N/A（无端点 / 字段 / 权限 / 错误码变更；`npm run contract:check` PASS：Play 18/18、Asset 20/20、LibraryAsset 12/12、TaskRecord 20/20、CreationModel 4/4、AIProvider 19/19、AssistantMessage 7/7，后端只读）。mock 与后端对齐点：`POST /episodes/` 保留 `EpisodeSerializer` 可写字段 `duration_seconds` / `video_url` / `current_video_asset`；`POST /characters/` 保留 `CharacterSerializer` 可写字段 `reference_image` / `lora_model_id`，必填 `role` 保持旧 mock 原样透传（不编造 `SUPPORTING`）；`POST /subtitle-tracks/` 的 `source_type` / `subtitle_data` 保持旧原样透传（不编造 `MANUAL`，`subtitle_data` 仅 null/undefined 回落 `[]`）。
**测试**：
- `npx tsc -b --force`：exit 0
- `npm run lint`：exit 0，0 error / 49 warnings（全部既有 `react/only-export-components`；`no-explicit-any` 0 条）
- `npx oxlint src -A all -D typescript/no-explicit-any`：exit 0
- `npm run gate`：exit 0 → WARN；仅 2 条既有颜色 warning（hex 149 total / 91 bypass / 17 files、rgba 98 total / 89 bypass / 12 files）；import 分层 158 文件 / 0 违规；harness 18 项 / 0 missing；代码索引与源码一致
- `npm run gate:full`：exit 0（类型检查 ✓ 7402ms、lint ✓ 934ms、build ✓ 7996ms、代码索引回归 ✓ 3088ms、openspec validate ✓ 3781ms，仅 3 条既有 overview Purpose warning）
- `npm run smoke`：PASS 8/8（172.8s，review 修复后最终代码）
- 受影响扩展定向：`node scripts/smoke_mock.mjs --test tool_registry_smoke.mjs --test creator_flow_smoke.mjs --test learning_smoke.mjs --test asset_library_smoke.mjs` PASS 4/4（269.1s：tool_registry 40.9s / creator_flow 151.8s / learning 17.8s / asset_library 58.1s）
- `npm run smoke:all`：PASS 21/22 套件（702.1s；唯一失败 `membership_identities.mjs` 为既有已披露测试问题，见风险；`asset_library_smoke.mjs` 57.6s 通过；本次全量在 review 修复前执行，修复后已复跑核心 + 受影响定向套件）
- `npm run contract:check`：PASS（后端只读）
- 归档前组合门禁 `bash scripts/gate_check.sh frontend-no-explicit-any-strict`：通过（1/4 gate 15/15 未完成 0 + evidence 存在；2/4 contract:check PASS；3/4 gate:full exit 0（类型检查 ✓ 7409ms、lint ✓ 871ms、build ✓ 7741ms、索引回归 ✓ 2972ms、openspec validate ✓ 1758ms）；4/4 `npm run smoke` PASS 8/8（168.6s））
- 真实后端：N/A（理由见上）
- 视觉：N/A（理由见上）
- 专项：`git diff -- src | grep -c '^+.*oxlint-disable'` = 0；`grep -rnE '\bany\b' src/mock --include='*.ts'` 仅 1 条注释（`adapter.ts:164`）；`git diff --check` 无输出；`tests/asset_library_smoke.mjs` 并发/慢机空列表假失败修复（固定 400ms sleep → 等首张 `.sp-lib-card`）
**同类扫描**：
- `no-explicit-any`：10 个 mock 文件全部清零；`npm run lint` 无该规则 warning；无 `oxlint-disable` 新增。
- 写边界断言：diff 新增 `as` / `as unknown as` 全部带原因注释（`adapter` crud 默认 map、`mapAgentConfig` 返回值、`mockAdapter` body、`assetLibrary` buildItem 三字段、`distribution` source_type/subtitle_data/同步状态、`learning` scope/text/scene choice、`routes` gen_params/provider 对象、`character` role 原样透传）；`pickEnum` 不依赖断言；`catch (e)` 改为 `isMockHttpError` 类型守卫。
- 契约字段：逐文件对照后端 serializer 检查 `POST /episodes/`、`POST /characters/`、`POST /plays/` 默认值、`POST /subtitle-tracks/`、`PATCH tools` 校验顺序；review 修复后复核无新增字段。
- 文档：`.claude/rules/frontend-code-style.md`、`design.md` D2/D4、`proposal.md` 与实现/测试口径同步。
**未完成 / 风险**：
- 无阻塞项。
- **既有测试债（非本 change 引入，未修）**：`tests/membership_identities.mjs` 在 `smoke:all` 失败——editor 身份调用 owner-only `POST /plays/1/invite/` 返回 Mock 403；已由 `openspec/changes/archive/2026-12-09-frontend-shot-status-derivation/evidence.md` 与 `2026-12-18-frontend-asset-library-bgm-license-consumption/evidence.md` 披露，owner：后续测试加固会话；本 change 最终核心 + 受影响套件不含该套件。
- **既有 mock 差异（pre-existing，已披露未改）**：`learning.mergeContents` 对 scene 级非对象 resolution 原样落库（后端 `script_versions.py:223` 记为冲突并 409）；`assetLibrary` 的 `metadata`（JSONField）/`is_public` 仅 null 校验并保持旧透传；按类型收口 Non-goals 未新增校验/业务分支，已在 `design.md` D4 与代码注释标明。
- 既有 49 条 `only-export-components` warning 与 2 条颜色 warning 为存量，按 non-goals 未处理；P2 `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes` 未处理。
**下一步**：按仓库纪律提交（message 含 `frontend-no-explicit-any-strict`），执行 `npx openspec archive frontend-no-explicit-any-strict --skip-specs --yes` 归档、打 tag `frontend-no-explicit-any-strict-archived` 并更新 `openspec/PROGRESS.md` 快照；下一项评估 `only-export-components` 或 P2。
