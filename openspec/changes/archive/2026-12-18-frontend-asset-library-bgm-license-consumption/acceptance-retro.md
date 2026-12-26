# 回溯验收附录：2026-12-18-frontend-asset-library-bgm-license-consumption

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `430cbc6`（tag `frontend-asset-library-bgm-license-consumption-archived`，feat commit `59ccb9f`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d` 上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：14/14（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`asset_library_smoke`（mock；首跑被会话中断，补跑 PASS 58.3s）、`bgm_library_backend_smoke`（真实后端 34/34）、`smoke:all` 24 套件、`smoke:backend` 23 套件、`gate:full`、`contract:check`、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：review 原文复核、归档时表单截图 `test-results/...` 重拍、真实后端 33/33 当时的原始版本（当前 34/34）。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | `LibraryAsset` 增加 `license: string`、`source: string`、`attribution: string`；创建/更新 payload 类型同步包含三字段 | `src/types/models.ts`、`src/api/resources.ts`；`contract:check` PASS（LibraryAsset 12/12） | `npm run contract:check` PASS（`retro-ia-contract.log`）；`asset_library_smoke` 补跑 PASS（58.3s） | 复跑✓ |
| 1.2 | `assetLibraryApi` 创建/更新 payload 带三字段；响应字段透传，不丢未知字段 | mock `create-public-bgm-success-trimmed`；真实后端 `api-post-public-bgm-trimmed-201` | `asset_library_smoke` PASS；`bgm_library_backend_smoke` 本次 PASS 34/34（`retro-smoke-backend-all.log` / `smoke-backend.jsonl`） | 复跑✓ |
| 2.1 | 新增/编辑表单增加 `license`、`source`、`attribution` 输入控件与初始值（编辑回填；新建默认空） | `AssetLibraryPage.tsx`；mock `edit-backfill-license-fields`；真实后端 `ui-edit-backfill-and-update` | `asset_library_smoke` PASS；`bgm_library_backend_smoke` 34/34 | 复跑✓ |
| 2.2 | 前端校验与后端一致：`asset_type === 'BGM' && is_public === true` 时三字段 trim 后均必填；缺字段阻止提交并定位到字段；`is_public` 缺省按 true 语义（新建默认公开的 BGM 也校验） | `src/utils/library.ts`；mock `create-public-bgm-missing-blocked`、`create-whitespace-blocked-and-focused` | `asset_library_smoke` PASS；`bgm_library_backend_smoke` 34/34 | 复跑✓ |
| 2.3 | 私有 BGM 与非 BGM 不强制三字段；私有 BGM 补全三字段后可切换 `is_public=true` 提交成功 | mock `create-private-bgm-without-license`、`create-public-non-bgm-without-license`、`private-to-public-requires-license` 等 | `asset_library_smoke` PASS；`bgm_library_backend_smoke` 34/34 | 复跑✓ |
| 2.4 | 保存失败（400）把 `data.errors` 字段级文案展示在对应字段或表单顶部，不清空输入；不把失败显示为成功 | `src/api/client.ts:getFieldErrors`；mock `getFieldErrors-maps-backend-errors`、`edit-clear-license-blocked`；真实后端 `ui-backend-errors-*` | `asset_library_smoke` PASS；`bgm_library_backend_smoke` 34/34 | 复跑✓ |
| 3.1 | 列表/详情抽屉展示 `license/source/attribution`；空值显示「未填写」等占位，不伪造协议/署名 | mock `seed-grid-bgm-shows-license`、`seed-drawer-shows-license-fields`、`seed-drawer-non-bgm-placeholders` 等 | `asset_library_smoke` PASS | 复跑✓ |
| 3.2 | 非 owner 公开已授权 BGM 只读（403 提示）；他人私有/未授权公开 BGM 不出现（404/列表不含）按统一错误处理，不依赖平台管理员豁免 | mock `admin-non-owner-404-and-403`、`admin-ui-non-owner-readonly`、`grid-card-readonly-hint` 等 | `asset_library_smoke` PASS；`bgm_library_backend_smoke` 34/34（`api-admin-visibility-and-permissions` 等） | 复跑✓ |
| 4.1 | mock 素材库补三字段与公开 BGM 校验（缺字段 400 字段错误；私有 BGM 与非 BGM 放行；省略 `is_public` 默认公开校验） | `src/mock/assetLibrary.ts`；mock `api-public-bgm-missing-400-default-public`、`api-private-and-non-bgm-allowed`、`api-patch-clear-*` | `asset_library_smoke` PASS | 复跑✓ |
| 4.2 | mock 可见性：私有与未授权公开 BGM 对非 owner 隐藏（含平台管理员）；owner 可见自己条目 | mock `admin-list-excludes-other-private-and-unauthorized`、`admin-ui-hides-unauthorized-and-private`、`owner-list-includes-own-*` | `asset_library_smoke` PASS | 复跑✓ |
| 4.3 | 回归：公开 BGM 缺授权保存 400 展示字段错误；补全后保存成功；私有 BGM 无授权保存成功；非 BGM 公开无授权保存成功；私有补全后改公开成功 | `asset_library_smoke` 38/38 checks PASS | `asset_library_smoke` 补跑 PASS（58.3s，`retro-smoke-all-rest.log`）；断言条数后续增至 41+（随 followup change） | 复跑✓ |
| 5.1 | 真实后端：管理员页创建公开 BGM 缺字段得到 400 字段错误；填全三字段创建/编辑成功并在列表/详情回显 | `bgm_library_backend_smoke` 33/33（隔离 Django + 临时 sqlite + 非 mock Vite） | 2026-12-25 `smoke:backend` 全量中 `bgm_library_backend_smoke` PASS **34/34**（新增 SFX/null 断言随 followup change） | 复跑✓ |
| 5.2 | 真实后端：私有 BGM 无授权创建成功且仅本人可见；普通用户与平台管理员列表不含他人私有条目 | 真实后端 `api-private-and-non-bgm-201`、`api-other-visibility-and-permissions`、`api-admin-visibility-and-permissions` 等 | `bgm_library_backend_smoke` 34/34 PASS | 复跑✓ |
| 5.3 | 更新 `openspec/PROGRESS.md` 并记录验收证据；`skip_specs` 按需提升主 spec | `PROGRESS.md` 2026-12-18 快照；`evidence.md` 落盘 | 归档目录 `evidence.md` 存在；`skip_specs: true`（未提升主 spec）；`openspec validate --all` 38/0 | 历史（只读核对✓） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke:all` | 首轮第 23 套件 `asset_library_smoke` 被会话中断；补跑 PASS（58.3s）；其余套件全通过 | `test-results/retro-smoke-all.log`、`retro-smoke-all-rest.log` |
| `npm run smoke:backend`（全量 23 套件） | `bgm_library_backend_smoke` 34/34 PASS（`approval_backend_smoke` 首跑失败、修 seeder 后单跑 79/79，见 §4） | `test-results/retro-smoke-backend-all.log`、`test-results/observability/smoke-backend.jsonl` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + `visual:diff` PASS | `test-results/retro-ia-visual-full.log`、`retro-ia-visual-diff.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **两条非阻断 review nit 已由后续 change 收口**：归档 evidence 保留的两项——① `src/mock/assetLibrary.ts` `ASSET_TYPES` 漏 `SFX` 且 mock 未校验 `license`≤100 / `source`≤500 / null 拒绝；② `LibraryDrawer.tsx` 预览仅特判 `BGM`/`BG_IMAGE`、`SFX`/`IMAGE` 落入 `<video>`——已由 `2026-12-18-frontend-asset-library-mock-preview-followup`（feat `bea87a2`）修复；`bgm_library_backend_smoke` 从 33/33 增至 34/34（多 `api-sfx-length-null-400` 断言），`asset_library_smoke` 增至 41+。本附录不追认为归档时已覆盖。
2. **`membership_identities.mjs` 历史债**：归档 evidence 记录 `smoke:all` 有既有失败 `tests/membership_identities.mjs`（editor 调邀请端点 403，已由 shot-status 归档证据披露）；本次 2026-12-25 全量中该套件 PASS（79.4s），只记当前状态。
3. **真实后端范围**：本 change 只验收 `bgm_library_backend_smoke`，未代跑其余套件（归档时备注）；本次 2026-12-25 全量 `smoke:backend` 23 套均已覆盖（22 首跑 + approval 修复后单跑）。
4. **`asset_library_smoke` 首次中断**：2026-12-25 `smoke:all` 首轮会话结束时该套件正在运行，无结果；补跑 PASS，本表「复跑✓」以补跑为准。