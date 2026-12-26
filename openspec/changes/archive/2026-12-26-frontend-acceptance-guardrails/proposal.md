# Proposal: 验收可靠性加固（approval_smoke 过期分支去竞态 + 归档 tag 门禁 + seeder 漂移回扫规则）

## Why

2026-12-25/26 回溯复验（`docs/engineering/archive-acceptance-audit-2026-12.md` §4）暴露了 3 个验收可靠性问题，都不是业务代码缺陷，但都会让「验证命令判定完成」失真：

1. **`approval_smoke` 偶发失败**：全量 `smoke:all` 首轮 `approve-past-expiry-409-expired` 失败（65/66）——`HTTP 409 reason=approval_not_pending status=EXPIRED`，单套件复跑 PASS（84.3s）。该用例要验证 mock `decide` 的「过期优先」分支（PENDING 且 `expires_at` 已过 → `409 approval_expired`）：测试用 `__spApprovalMock.markExpiryPassed(id)` 把 `expires_at` 回拨到过去（不触发惰性过期）后立即调 approve API；但 mock 适配器有 150–400ms 模拟延迟，期间任何调用 `expireStale()` 的 GET 入口（`GET /assistant/sessions/{id}/`、`GET /assistant/runs/{id}/approvals/` 等）都会先把审批翻成 `EXPIRED`，`decide` 随后落入「非 PENDING → `approval_not_pending`」分支。具体抢跑的请求未能从日志确证（候选为页面等待态/收尾刷新链的迟到 GET），但根因是测试依赖「回拨后到 decide 执行前没有其他惰性过期入口」这一时序假设——属偶发失败，按 `.claude/rules/frontend-lifecycle.md`「偶发失败按缺陷处理，禁止重跑就过」必须修。**真实后端同源问题**：`tests/approval_backend_smoke.mjs` §6 同样是 `closeApproval → control('/__smoke__/expire') → uiApi('approve')`，页面侧在途 GET（等待态定时刷新/收尾刷新）到达后端 `expire_stale()` 后也会抢先翻转状态，复跑结果可能受时序影响。
2. **归档 tag 没有机械检查**：CLAUDE.md 写了「归档打 tag」，但 43 个归档中 18 个没有 `<change-name>-archived` tag（第一代 13 个 + 2026-12 5 个，见两份审计文档），`npm run gate` 不检查，缺口只能靠事后回溯发现。
3. **后端决策漂移不会提醒回扫前端 seeder**：D-037（2026-12-20，后端 `803e933`）把 `memory_save` 改为 `ENABLE_MEMORY_SYSTEM` 门控且默认 false 后，`tests/smoke_approvals.py` 隔离 seeder 仍设 `"ENABLE_MEMORY_SYSTEM": "false"`，`approval_backend_smoke` 首跑全挂（审批前 fail-closed，无法产生待审批）；这套「后端 D-xxx 决策/默认开关变更 → 回扫前端 backend smoke seeder 的显式 env」没有写进联调手册。

## What Changes

- **mock 确定性（`src/mock/assistant.ts`）**：`markExpiryPassed(id)` 把审批 id 记入模块级 `manualExpiryIds`；`expireStale()` 跳过这些审批（惰性过期不抢占），`decideMockApproval` 的「过期优先」分支照常把 PENDING 且已过期的审批转 `EXPIRED` 并返回 `409 approval_expired`，同时消费该标记；`expireNow` / `expireAll` 清对应/全部标记、`cancelApprovalsForTask` 清被取消审批的标记、`reset()` 清空，保持显式过期/取消语义。不往审批对象加任何字段（不污染序列化形状）。
- **测试断言（`tests/approval_smoke.mjs`）**：`approve-past-expiry-409-expired` 断言 `markExpiryPassed` 返回 `true` 并写入 detail；保留 `inflight()===0` 等待；更新注释说明确定性由 mock 标记保证。
- **真实后端 smoke 去竞态（`tests/approval_backend_smoke.mjs`）**：§6 在 `closeApproval` 后先切到新会话（`newSession(page)` 清空视图并停轮询/定时刷新），并跟踪页面请求在途计数（`page.on('request'/'requestfinished'/'requestfailed')`）等到 `requestInflight === 0` 再 `control('/__smoke__/expire')` → `uiApi('approve')`；随后的刷新重放断言改用显式 `page.goto(\`${base}/studio/${playId}?session=${exp2Session}\`)`（新会话 URL 无 session 参数）。
- **归档 tag 机械门禁（`scripts/quality_gate.mjs`）**：新增 `checkArchiveTags()`——只检查 HEAD 已提交的归档目录（`git ls-tree -d --name-only HEAD openspec/changes/archive/`；工作区未提交的归档跳过，避免归档 commit 的 pre-commit 死锁）：每个非存量白名单归档必须有 `<change-name>-archived` tag（change-name 去掉日期前缀），且 tag 指向该归档目录 `tasks.md` 的首次提交（归档 commit）——缺 tag 或指向错误 commit 均 FAIL 并给修复命令与 push 提示；2026-12-26 前的 18 个存量缺口由 `LEGACY_ARCHIVE_TAG_MISSING` 白名单豁免（已补打或目录消失时告警提示移出白名单）；`git rev-parse --is-shallow-repository` 为浅克隆（拿不到 tag）时跳过并加说明。`git tag --list` 只解析 stdout。`gate` 输出加一行统计/note，`--json` 增加 `archiveTags`。
- **CI（`.github/workflows/quality-gate.yml`）**：`static` 与 `full` 两个 job 的 `actions/checkout@v4` 加 `fetch-depth: 0`，否则浅克隆拿不到 tag，tag 门禁在 CI 形同虚设。
- **规则固化**：
  - `.claude/skills/frontend-delivery-quality-gate/SKILL.md` §5.3：归档 commit 后必须打 `<change-name>-archived` 轻量 tag 并显式 `git push origin <tag>`；`npm run gate` 机械检查存在性与指向；存量缺口指针到两份审计文档与白名单。
  - `docs/engineering/archive-acceptance-audit-2026-11.md`：登记第一代 13 个无 tag 归档（与 2026-12 的 5 个合计 18 个存量缺口）。
  - `docs/engineering/reference/isolated-backend-smoke.md`：新增「后端决策 / 默认开关漂移（D-xxx）」节（核实日期 2026-12-26，依据 D-037 → `tests/smoke_approvals.py` `ENABLE_MEMORY_SYSTEM`）。
  - `docs/engineering/reference/backend-frontend-alignment.md`：维护规则补「后端 D-xxx 决策/默认开关变更 → 回扫前端 backend smoke seeder」；基线更新为 2026-12-25/26 全量 `smoke:backend` 23/23（首跑 22/23 + approval 单跑 79/79）、后端 HEAD `fea1fba` / archive 76 项、`contract:check` 2026-12-26 复跑 7/7。

## Non-goals

- 不改后端（前端会话对后端只读）。
- 不改归档原文、不补打存量 18 个缺失 tag（「不补造历史」原则）。
- 不改审批业务语义：`decide` 过期优先于付款方/状态校验与真实后端一致，本次不动。
- 不动 `expireNow` / `expireAll` / TTL 倒计时等其他时间敏感钩子的既有语义。

## 验收判据

- `node scripts/smoke_mock.mjs --test approval_smoke` 连续 2 次全绿（66/66）。
- `npm run smoke:backend -- --test approval_backend_smoke` 连续 2 次通过（79/79，真实后端验证；含刷新重放断言 `replay-after-expiry-no-dialog-or-waitbar`、`replay-after-expiry-history-shows-expired`）。
- `npm run smoke`（核心 9 套件）通过。
- 负向验证：删除一个非存量归档 tag → `npm run gate` FAIL 且提示补 tag；把 tag 指向非归档 commit → FAIL 且提示应为归档 commit；恢复 tag 后 PASS。浅克隆跳过逻辑有代码核对记录。
- `npm run gate` / `npm run gate:full` 通过；`npx openspec validate --all` 通过。
- 独立 code-reviewer 审查通过。