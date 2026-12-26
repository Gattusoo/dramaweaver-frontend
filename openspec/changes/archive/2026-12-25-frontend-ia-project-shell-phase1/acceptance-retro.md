# 回溯验收附录：2026-12-25-frontend-ia-project-shell-phase1

> 性质：**事后回溯验收（2026-12-25 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件把原 `tasks.md` 未统一写 `验收：` 的任务补齐事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `d99291d`（tag `frontend-ia-project-shell-phase1-archived`，feat commit `2fb4a48`）。复验时 `src/` 与 HEAD 无 diff（`git status --short src` 为空），即本次复跑的就是归档时源码；本次会话其他未提交改动均在测试脚本/OpenSpec 文档（`tests/index_smoke.mjs` 计数断言 23→24 同步，见 §4）。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失；`下线` = 对象已下线。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**
> 本 change 归档前已过独立只读 reviewer 3 轮审查（结论「通过」）与组合门禁，记录于 `evidence.md`；本附录为事后回溯，不重复替代 review。

## 1. 总览

- 任务：16/16（`[x]`）。归档时 `tasks.md` 已有 `验收：` 行的任务 12/16（缺 1.1–1.4 与 2.6 部分口径）。
- 本次（2026-12-25）实际重跑：`ia_shell_smoke`（mock）、`ia_shell_backend_smoke`（隔离真实后端）、全量视觉 `--full` 与基线 diff、普通用户视觉、`gate:full`、`contract:check`、`openspec validate --all`。
- 本次未重跑：`npm run smoke:all`（24 套件全量 mock）与 `smoke:backend` 全量 23 套件（仅在迁移批次有历史日志）。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 页面清单与现状诊断写入母变更 `frontend-ia-project-shell` proposal/design，核对 `src/router/index.tsx` 与 `MainLayout.tsx` | 母变更 proposal/design | 未重跑文档核对（源码未变）；文件存在 | 历史 |
| 1.2 | 同品类参考（即梦官方手册 + 可灵公开 app 截图）记录 URL/截图并标注未覆盖边界 | 母变更 design D1 | 未重跑外部参考 | 历史 |
| 1.3 | 一级 IA、重定向表（P1-D6）、权限矩阵写入本 change `design.md` P1-D1~P1-D7 | `design.md` P1-D1~P1-D7 | 只读核对：`design.md` P1-D6 表存在（见 §4 计数口径说明） | 历史 |
| 1.4 | `npx openspec validate --all` 0 failed | 归档时 37 passed / 0 failed（`test-results/openspec-validate-ia-fix.log`） | mock/静态不适用 → `npx openspec validate --all` **38 passed / 0 failed**（本次新增 change 使总数 37→38） | 复跑✓ |
| 2.1 | 普通用户导航仅创作/作品/素材，管理员额外「管理」；账号菜单有钱包/设置/退出；待办铃铛保留；桌面与移动、普通与管理员截图均无管理项混入 | `ia_shell_smoke` 11 条 nav 断言 + 管理员/普通用户截图（`evidence.md`） | **mock 验证**：`ia_shell_smoke` PASS（30.6s，`test-results/retro-ia-shell-phase1-mock.log`）；**视觉**：重跑全量 62/62 与 user 12/12 均含 `/create` 双端截图且与基线一致 | 复跑✓ |
| 2.2 | `/settings` 5 个 tab（providers/assistant/tools 子 tab）可达；8 条旧路由重定向到对应 tab/sub；`/agent-configs/new|:id` 保留；单 PageHeader；`/ai-providers` 角色分流；`tab`/`sub` 由 URL 驱动且保留未知 query；访客只显示登录提示不挂载子页 | `ia_shell_smoke` 16 条 hub/redirect 断言 + 截图 | **mock 验证**：`ia_shell_smoke` 通过覆盖 `redirect-wallet`/`redirect-settings-credentials`/`redirect-agent-configs`/`redirect-assistant-*`/`agent-config-new-kept`/`agent-config-edit-kept`/`settings-hub-*`/`redirect-ai-providers-*`/`guest-*`；**真实后端**：`ui-guest-settings-login-prompt`、`ui-guest-ai-providers-no-provider-request` 等通过（30/30） | 复跑✓ |
| 2.3 | `/admin` 6 tab 仅平台管理员；非管理员 403、访客登录提示；旧管理路由重定向；`view` 切换看板且嵌入无双层 PageHeader/`DashboardTabs`，看板操作保留；实验/评估不进管理 hub；`/ai-providers` 访客不请求供应商 | `ia_shell_smoke` + `ia_shell_backend_smoke` 30/30 + 6 tab 截图 | **mock 验证**：`admin-hub-no-learning-tabs`、`embedded-dashboard-no-pageheader`、`admin-dashboard-tabs-preserve-unknown-param`、`redirect-admin-*`、`redirect-dashboard-*` 等通过；**真实后端验证**：30/30 含 `ui-user-admin-hub-403`、`ui-user-no-admin-status-request`、`ui-admin-dashboard-embedded`、`ui-admin-old-ai-providers-redirect`、`ui-guest-ai-providers-no-provider-request`（`test-results/retro-ia-shell-phase1-backend.log`） | 复跑✓ |
| 2.4 | `/plays?view=all|queue`：队列与作品墙同源（单次 `playsApi.list()`）、仅 queue 15s 轮询、非法 view 回退 all、状态多选由分组替代；`/console`→`/plays?view=queue`；卡片进 `?stage=runs` 桥接到 `/console/:id` 且保留 `action=review` 并打开审核弹窗；`/publications` 次级入口保留 | `ia_shell_smoke` 10 条队列断言 + 截图 | **mock 验证**：`redirect-console-queue`、`queue-groups-order`、`queue-card-targets-runs`、`queue-review-card-action`、`queue-open-bridges-to-console`、`queue-bridge-preserves-review-action`、`queue-review-bridges-to-review-modal`、`all-view-opens-overview`、`plays-publications-entry`、`invalid-view-falls-back-all` 全部 PASS；**视觉**：`/plays?view=queue` 双端截图与基线一致 | 复跑✓ |
| 2.5 | `/assets?tab=public|voices` 两 tab；旧 `/asset-library`、`/voice-profiles` 重定向；非管理员声线只读（无新增/编辑/删除），公共素材非 owner 只读 | `ia_shell_smoke` 7 条 + `ia_shell_backend_smoke` 权限断言 + 截图 | **mock 验证**：`redirect-asset-library`、`redirect-voice-profiles`、`assets-hub-tab-switch`、`voice-user-readonly`、`voice-user-menu-no-write`、`voice-admin-can-manage`、`public-asset-non-owner-readonly` PASS；**真实后端验证**：`api-voice-read-open-write-admin`、`api-voice-admin-write`、`api-asset-library-owner-only-write`、`ui-user-voice-readonly`、`ui-user-asset-other-readonly`、`ui-user-asset-own-editable` PASS | 复跑✓ |
| 2.6 | 路由/导航 smoke 与 `npm run smoke` 通过；`tests/visual_audit.mjs` 路由清单同步；引用旧路由/选择器的既有断言已迁移 | 核心 9/9、扩展日志、62/62 视觉与 diff | **mock 验证**：`ia_shell_smoke` 通过；**视觉**：`--full` 62/62（failed 0 / blank 0 / pageErrors 0）、`visual:diff` PASS（基线 62 条一致）、user 12/12；`npm run smoke` 全量未重跑（见 §4）。注：「按任务组拆小 commit」归档时未执行（单 feat commit），属流程偏差，非功能验收项 | 复跑✓（commit 粒度项为历史例外） |
| 3.1 | P1-D6 重定向表每行至少一条断言，最终 path/query 与目标页可渲染、无 404；引用旧路由的既有 smoke 迁移且通过 | `ia_shell_smoke` 重定向断言 + `smoke-all-ia.log` + 后端迁移批次日志 | **mock 验证**：`ia_shell_smoke` 中 23 处 `expectRedirect` 全部 PASS；**真实后端**：`ui-user-old-ai-providers-redirect`、`ui-admin-old-ai-providers-redirect` PASS。未在本次重跑其余 20+ 个迁移套件（归档时历史批次通过，见 §4 计数说明） | 部分复跑✓ / 其余历史 |
| 3.2 | 权限矩阵在隔离真实后端验证 403/404/401：管理 hub 403、供应商写权限、声线写管理员、公共素材 owner-only、平台管理员不绕过剧成员 404、可选端点 403 静默降级；不以 mock 代替 | `ia_shell_backend_smoke` 30/30 | **真实后端验证**：本次重跑 `npm run smoke:backend -- --test ia_shell_backend_smoke` → **30/30 passed**（隔离 Django + 临时 sqlite，exit 0；含 `api-guest-401`、`api-user-admin-endpoints-403`、`api-play-membership-404-admin-not-bypass` 等全部断言）。可选端点 403 静默降级由 `provider_badges`/`credentials` 套件覆盖，本次未单跑（历史） | 复跑✓（可选端点降级子项历史） |
| 3.3 | `node tests/visual_audit.mjs --full` 通过；桌面 1440×900 + 移动 390×844；`/settings`、`/admin`、`/assets` 各 tab 与 `/plays?view=queue` 均有截图，重定向旧路由不按旧页面截图 | 归档时 `visual-full` 62/62 + user 12/12 + 基线 diff PASS | **视觉验证**：本次重跑 `--full` → **62/62**（输出至 `test-results/retro-ia-visual-full/`，manifest failed 0 / blank 0 / pageErrors 0，consoleErrors 8 条既有 antd deprecation）；`visual:diff` PASS；user 12/12（`test-results/retro-ia-visual-user/`） | 复跑✓ |
| 3.4 | tsc / lint / build / openspec validate / gate:full / contract:check / smoke 通过 | `gate-full-ia-fix.log`、`gate-check-ia.log` | 本次重跑 `npm run gate:full` PASS（tsc/lint/build/索引回归/openspec validate 全过，`test-results/retro-ia-gate-full.log`）、`npm run contract:check` PASS（7 组字段全对齐，`test-results/retro-ia-contract.log`）、`openspec validate --all` 38/0；`npm run smoke` 核心全量未在本次重跑（仅单跑 `ia_shell_smoke`） | 复跑✓（smoke 核心全量子项历史） |
| 3.5 | 主 spec 与实现一致：新增 `project-shell`，受影响 8 个 capability 的旧 requirement 已同步（声线写权限、`/console`→队列、看板入管理 hub、`/plays/new`→`/create`、公开区入口下线），validate 0 failed | 8 个主 spec 文件 + `openspec/specs/frontend/project-shell/spec.md` | 只读核对：`openspec/specs/frontend/project-shell/spec.md` 存在且由归档生成（非 `skip_specs`）；`npx openspec validate --all` 38/0。8 个主 spec 逐字段与实现一致性未在本次全文重读 | 部分复跑✓ / 字段核对历史 |
| 3.6 | 旧路由保留永久重定向且回归通过；归档 commit 与 tag 存在；`openspec/PROGRESS.md` 快照已更新 | git log / tag `frontend-ia-project-shell-phase1-archived` | 只读核对：`d99291d`（归档 commit）+ `2fb4a48`（feat commit）+ tag `frontend-ia-project-shell-phase1-archived` 均在；重定向回归随 2.2/2.3/2.4/2.5/3.1 本次通过 | 复跑✓（tag/回归）+ 历史（PROGRESS 文本） |

## 3. 本次复跑命令与日志索引（2026-12-25）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke -- --test ia_shell_smoke` | PASS 1/1（30.6s，60 项断言） | `test-results/retro-ia-shell-phase1-mock.log` |
| `npm run smoke:backend -- --test ia_shell_backend_smoke` | PASS 1/1（30/30 passed，0.3min） | `test-results/retro-ia-shell-phase1-backend.log`（并写入 `test-results/observability/smoke-backend.jsonl`） |
| `node tests/visual_audit.mjs --full --out test-results/retro-ia-visual-full` | PASS 62/62 | `test-results/retro-ia-visual-full.log`、`test-results/retro-ia-visual-full/manifest.json` |
| `node tests/visual_diff.mjs --current test-results/retro-ia-visual-full` | PASS（基线 62 条一致） | `test-results/retro-ia-visual-diff.log` |
| `node tests/visual_audit.mjs --role user --routes create,plays,plays?view=queue,assets?tab=public,assets?tab=voices,settings?tab=account --out test-results/retro-ia-visual-user` | PASS 12/12 | `test-results/retro-ia-visual-user.log` |
| `npm run gate:full` | PASS（修复 `tests/index_smoke.mjs` 计数断言后，见 §4） | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出（与 `gate:full` 内一致） |

## 4. 本次回溯发现（不追认、不掩盖）

1. **重定向条数口径不一致（文档数字，非覆盖缺口）**：`tasks.md` 3.1 写「P1-D6 21 条 / 重定向 24 条断言」，但 `design.md` P1-D6 表为 19 行（其中 `/agent-configs/new` 与 `/agent-configs/:id` 两行是保留路由不重定向、`/dashboard` 与 `/dashboard/:view` 合并一行）；`tests/ia_shell_smoke.mjs` 实际 `expectRedirect` 调用 **23 处**（管理员 21 + 普通用户/访客 `/ai-providers` 2）。按目标逐条核对：P1-D6 所有应重定向项均有断言，本次全部通过；原文数字属统计口径混写。
2. **本次会话引起的 `gate:full` 失败（非本 change 缺陷）**：本次会话早些时候将 `creator_flow_smoke.mjs` 加入 `ALL_MOCK_TESTS`（23→24）并重建索引，但漏改 `tests/index_smoke.mjs:85` 写死的 `23`，导致 `gate:full` 的「代码索引回归」首跑失败（`24 !== 23`）。已将断言改为 `24`（标题同步「扩展 24 套件」并补 `creator_flow_smoke.mjs` 包含断言），`npm run gate:full` 复跑 PASS。
3. **未在本次全量重跑的范围**：`npm run smoke` 核心 9 套件全量、`smoke:all` 24 套件、`smoke:backend` 全量 23 套件（最新全量记录仍为 2026-12-19 的 20/20）未在本样板中重跑；3.1 中其余旧路由迁移套件、3.2 中可选端点 403 静默降级、3.5 中 8 个主 spec 字段级一致性仍为**历史证据**。若后续全量复验发现回归，应另记 `复跑✗` 并定位，不修改本表历史结论。
4. **流程偏差（归档时已知）**：2.6 要求「按任务组拆小 commit」，实际交付为单 feat commit `2fb4a48` + 归档 commit `d99291d`（`tasks.md` 已注明）。回溯不将其改判为功能未验收。
5. **临时兼容桥接仍在**：`/plays/:id?stage=runs` → `/console/:id` 桥接按 P1-D2 属于 Phase 1 设计内行为，Phase 2 落地 `runs` 阶段后移除；Phase 2 实施时需同步更新本条验收标准。
