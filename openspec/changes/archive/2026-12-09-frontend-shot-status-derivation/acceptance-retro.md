# 回溯验收附录：2026-12-09-frontend-shot-status-derivation

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `ce96550`（tag `frontend-shot-status-derivation-archived`，feat commit `2c34d16`，spec delta `frontend`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：14/14（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`shot_status_smoke`（mock，26.4s）、`shot_status_backend_smoke`（真实后端 13/13）、`smoke:all` 24 套件、`smoke:backend` 23 套件、全量视觉 `--full` 62/62 + 基线 diff、`gate:full`、`contract:check`、`openspec validate --all` 38/0。
- 本次未重跑：分集编辑器 / `/dev/components` 专属截图重拍（当前 `/dev/components` 页面在 `src/router` 仍保留，路由清单以 `visual_audit --full` 为准）、review 原文复核、`--verbose` 逐条断言输出。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 新增 `src/utils/shotStatus.ts`：`shotDisplayStatus(shot, { ttsEnabled, characters })` 与 `shotRequiresAudio()`，配音需求对齐后端 `voiced_shot_requires_audio` | `shot_status_smoke` 派生单元 35/35 部分覆盖；tsc exit 0 | `shot_status_smoke` 本次 PASS（26.4s，`retro-smoke-all.log`）；只读核对 `src/utils/shotStatus.ts` 存在 | 复跑✓ |
| 1.2 | `ShotCards`、`ShotEditDrawer`（优先实时资产）与 `TaskTree` 徽章改用派生状态；`Timeline` 的 REDO 样式保持不变 | mock UI 正负例 + `/dev/components` TaskTree 同源派生断言 | `shot_status_smoke` PASS（套件级）；视觉 62/62 + diff PASS | 复跑✓ |
| 2.1 | `seed.ts` 增 `linkCurrentShotAssets()`；`adapter` 在模块初始化、`assetsOf()`、`setStatus()` 三处在最终资产列表上回填 READY IMAGE/AUDIO 的 `current_*` FK | mock seed 保真 + 重算路径断言 | `shot_status_smoke` PASS（mock seed 保真与回填在套件内） | 复跑✓ |
| 3.1 | 新增 `tests/shot_status_smoke.mjs`：派生规则单元（tts-off / 无角色 / 无声线）+ mock UI 正负例 + `assetsOf`/`setStatus` 回填 + 抽屉实时资产派生 | 35/35 checks passed（27.9s） | `shot_status_smoke` 本次 PASS（26.4s，`retro-smoke-all.log`） | 复跑✓ |
| 3.2 | 新增 `tests/smoke_shot_status.py` + `tests/shot_status_backend_smoke.mjs`：隔离真实后端 5 镜头 + 关闭配音剧正负例，断言 DB `shot.status` 仍为 `PENDING` | 13/13 checks passed（约 0.2min） | 2026-12-25 `smoke:backend` 全量 23 套件中 `shot_status_backend_smoke` PASS 13/13（`retro-smoke-backend-all.log` / `smoke-backend.jsonl`） | 复跑✓ |
| 3.3 | 注册套件：`scripts/smoke_mock.mjs`、`scripts/smoke_backend_runner.mjs`、`tests/index_smoke.mjs` 计数 | 套件注册证据 | 只读核对 `scripts/smoke_mock.mjs:50`（`shot_status_smoke.mjs` 在 `ALL_MOCK_TESTS`）与 `scripts/smoke_backend_runner.mjs:61`（`shot_status_backend_smoke` 在 `SUITES`）；`gate:full` 索引回归 PASS | 复跑✓ |
| 4.1 | `npx tsc -b --force` 通过 | exit 0 | `npm run gate:full` PASS（tsc） | 复跑✓ |
| 4.2 | `shot_status_smoke.mjs` 通过（35/35）；`npm run smoke` 通过（8/8） | 35/35（27.9s）、核心 8/8（162.1s） | `shot_status_smoke` PASS（26.4s）；`smoke:all` 24 套件全通过（含补跑，见 §3） | 复跑✓ |
| 4.3 | `shot_status_backend_smoke` 通过（13/13；隔离 Django、临时 sqlite、stub Celery、无付费生成） | 13/13（两次 jsonl 记录） | 2026-12-25 `smoke:backend` 中 PASS 13/13 | 复跑✓ |
| 4.4 | `npm run visual`（16/16）、分集编辑器（2/2）与 `/dev/components` full-page（2/2）桌面 + 移动截图，manifest 落盘 | `visual/` 16/16、`visual-episode/` 2/2、`visual-dev-components/` 2/2 + manifest | 全量视觉 `--full` 62/62 + 基线 diff PASS；专属 2/2 截图未重拍 | 复跑✓（全路由）/历史（专属） |
| 4.5 | `npm run gate:full` 通过（WARN 为既有警告）；`npm run index` 刷新索引 | gate:full exit 0 | 2026-12-25 `npm run gate:full` PASS；`npm run gate` 索引一致 | 复跑✓ |
| 4.6 | 独立 reviewer 只读复核（3 轮，第 3 轮「可修后归档」），findings 落文件并处理 | `test-results/review-frontend-shot-status-derivation.md`（本地）+ evidence §5 摘要 | review 文件为 `.gitignore` 本地证据未复核；归档记录保留 | 历史 |
| 4.7 | `gate --change ... --require-complete --require-evidence` 通过；`evidence.md` 落盘 | evidence、gate 通过 | 归档目录 `evidence.md` 存在；已归档 change 不再跑该门禁 | 历史 |
| 5.1 | `.claude/rules/frontend-contracts.md` 固化 `Shot.status` 不可依赖与派生口径（含核实日期与依据） | 规则文档条目 | 只读核对 `.claude/rules/frontend-contracts.md` 存在；`Shot.status` 条目文本未逐字复核 | 历史（只读核对✓） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke:all` | `shot_status_smoke` PASS（26.4s）；24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `npm run smoke:backend`（全量 23 套件） | `shot_status_backend_smoke` 13/13 PASS（`approval_backend_smoke` 首跑失败、修 seeder 后单跑 79/79，见 §4） | `test-results/retro-smoke-backend-all.log`、`test-results/observability/smoke-backend.jsonl` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + `visual:diff` PASS | `test-results/retro-ia-visual-full.log`、`retro-ia-visual-diff.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **历史披露的既有失败**：归档 evidence 记录 `npm run smoke:all` 当时为 18/19（唯一失败 `membership_identities.mjs`，因同批 `creator-recipe-quick-config` 提交 `587b1a3` 后邀请成员要求 owner 权限，而测试仍以 editor 邀请）；本次 2026-12-25 全量 `smoke:all` 中 `membership_identities.mjs` PASS（79.4s），仅记当前状态，是否由后续测试迁移修复本次未定位。
2. **历史时序 flake**：归档时 `gate_check.sh` 有一次 `mock_409_smoke.mjs` 25s 等提案按钮超时（单独复跑 10/10、gate_check 复跑 8/8 通过）；本次 `mock_409_smoke` 首轮 PASS（84.6s），未复现。
3. **D5 验收口径（归档时记入）**：页面生成完成后不自动轮询属既有行为，不在本 change 验收范围；归档 evidence 第 2 轮 review 的 1 pre-existing finding 记录。
4. **真实后端断言口径**：`shot_status_backend_smoke` 断言 DB `shot.status` 仍为 `PENDING` 且 UI 展示派生状态（就绪/等待中）；本次 13/13 PASS，与归档一致。
