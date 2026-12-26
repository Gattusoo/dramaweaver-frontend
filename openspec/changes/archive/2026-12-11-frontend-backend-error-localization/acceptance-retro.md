# 回溯验收附录：2026-12-11-frontend-backend-error-localization

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：feat commit `1fc6cd2`（**无归档 tag**，见 §4）；归档目录 `openspec/changes/archive/2026-12-11-frontend-backend-error-localization/`（spec delta `frontend`，新 capability `error-message-localization`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：7/7（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`error_message_smoke`（mock 核心套件，1.5s）、`creator_flow_backend_smoke`（真实后端 51/51）、`smoke:all` 24 套件、`gate:full`、`contract:check`、`openspec validate --all` 38/0。
- 本次未重跑：历史真实 HTTP 登录错误截图 `test-results/auth/real-login-error.png`（本地忽略文件）重拍、review 原文复核。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | `src/api/client.ts` 新增 `localizeBackendMessage`，收录 DRF / SimpleJWT / Django 默认英文文案；含 CJK 透传、未知英文回退、非字符串输入断言 | `error_message_smoke` 15/15 | 只读核对 `src/api/client.ts:104` 导出 `localizeBackendMessage(text: unknown, fallback='操作失败')`；`error_message_smoke` 本次 PASS（1.5s，`retro-smoke-all.log`） | 复跑✓ |
| 1.2 | `getErrorMessage` / `flowErrorMessage` / `billingErrorMessage` 三个出口接入 `localizeBackendMessage` | `client.ts` 对应分支均调用 | 只读核对当前 `client.ts` 中三出口（约 470/471/532 行）均调用 `localizeBackendMessage`；`error_message_smoke` PASS | 复跑✓ |
| 1.3 | `ScriptDraftModal` 裸 `detail` / blocker message 路径改为统一本地化（版本冲突、场景删除冲突、保存/导入失败四处） | `ScriptDraftModal.tsx` 四处已替换 | 只读核对 `ScriptDraftModal.tsx:157/161/380/414` 使用 `localizeBackendMessage`；`error_message_smoke` PASS | 复跑✓ |
| 1.4 | review 修复（2026-12-11）：blocker 列表逐条本地化、4003 冻结 toast、实时中断错误、会话 error 事件统一走 `localizeBackendMessage` | `ScriptDraftModal.tsx:406`、`CreatorFlowPanel.tsx:480`、`client.ts:295`、`useAssistantRealtime.ts:251`、`useAssistantSession.ts:162`；非字符串断言 | 只读核对当前 `CreatorFlowPanel.tsx:482`、`useAssistantRealtime.ts` 导入 `localizeBackendMessage`、`client.ts:302`（4003 冻结 toast）；`error_message_smoke` PASS（含非字符串断言） | 复跑✓ |
| 2.1 | 新增 `tests/error_message_smoke.mjs` 并加入核心套件 | 单跑 PASS 15/15；`npm run smoke` PASS 8/8（160.0s） | `error_message_smoke` 本次 PASS（1.5s）；只读核对 `scripts/smoke_mock.mjs:36` `CORE_TESTS` 含 `error_message_smoke.mjs` | 复跑✓ |
| 2.2 | `npm run gate:full` 通过 | tsc / lint / build / openspec validate 全通过 | 2026-12-25 `npm run gate:full` PASS（`retro-ia-gate-full.log`）；`npm run lint` 0 error / 0 warning | 复跑✓ |
| 2.3 | 真实后端验证：登录页错误文案 + creator flow 隔离后端回归 | `real-login-error.png`（2026-12-03 真实后端+真实 HTTP）；`creator_flow_backend_smoke` 51/51（2026-12-11，隔离 Django） | `smoke:backend` 全量 23 套件中 `creator_flow_backend_smoke` PASS 51/51（`retro-smoke-backend-all.log`）；登录错误文案真实 HTTP 截图未重拍 | 复跑✓（creator flow）/历史（登录截图） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke:all` | `error_message_smoke` PASS（1.5s）；24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `npm run smoke:backend`（全量 23 套件） | `creator_flow_backend_smoke` 51/51 PASS（`approval_backend_smoke` 首跑失败、修 seeder 后单跑 79/79，见 §4） | `test-results/retro-smoke-backend-all.log`、`test-results/observability/smoke-backend.jsonl` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **缺少归档 tag（流程偏差）**：`git tag -l "frontend-backend-error-localization-archived"` 无输出（与 `assistant-entry-consolidation` 等同批缺失）；归档目录与 feat commit `1fc6cd2` 均在，不补打 tag（不改历史）。
2. **行号漂移**：归档 evidence 引用的 `ScriptDraftModal.tsx:406`、`CreatorFlowPanel.tsx:480`、`client.ts:295`、`useAssistantRealtime.ts:251`、`useAssistantSession.ts:162` 当前分别约为 414 / 482 / 302 等（后续 change 增删行导致）；符号与调用仍在，本次按符号核对。
3. **真实后端登录错误文案回归未重拍**：归档时 `real-login-error.png` 为 2026-12-03 真实 HTTP 截图（先于本 change 回归，用于佐证后端英文文案来源）；本次 `smoke:backend` 全量通过但无登录英文错误直接断言，保留为历史证据。
4. **spec delta 生效**：新 capability `frontend/error-message-localization` 由归档生成进主 spec（非 `skip_specs`），`npx openspec validate --all` 38 passed / 0 failed。
