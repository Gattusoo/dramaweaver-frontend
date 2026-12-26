# Gate 报告：frontend-acceptance-guardrails

**范围**：验收可靠性加固——① mock 审批过期分支去竞态（`src/mock/assistant.ts` `manualExpiryIds`，`tests/approval_smoke.mjs` 断言与注释）；② 同源去竞态（`tests/approval_backend_smoke.mjs` §6 `newSession` + 页面请求在途归零 + 显式 `goto ?session=` 回放）；③ 归档 tag 机械门禁（`scripts/quality_gate.mjs` `checkArchiveTags()`：HEAD 已提交归档、tag 存在 + 指向归档 commit、存量 18 白名单 + 自检告警、浅克隆跳过、`--json archiveTags`）；④ CI checkout `fetch-depth: 0`；⑤ 规则固化（SKILL §5.3 归档 tag、`isolated-backend-smoke.md` 后端决策/默认开关漂移节、`backend-frontend-alignment.md` 维护规则与基线更新、`archive-acceptance-audit-2026-11.md` 登记第一代 13 个无 tag 归档）。无业务代码、无契约变更；不修改后端（只读）。
**验证状态**：mock 通过（`approval_smoke` 连续 2 次 66/66、`npm run smoke` 9/9、`npm run gate` / `gate:full` PASS）；真实后端通过（`npm run smoke:backend -- --test approval_backend_smoke` 连续 2 次 79/79）；未验证：无（视觉不适用——无页面/样式改动）。
**review**：独立只读 code-reviewer（`.claude/agents/code-reviewer.md`）两轮审查：第 1 轮「可修后通过」（1 blocker / 2 major / 3 minor / 2 nit：归档 tag 门禁与 pre-commit 死锁 + 轻量 tag push 不推送；`approval_backend_smoke` §6 同源竞态；对齐台账同文件矛盾 + 后端基线过时；18 个存量缺口第一代 13 个无记录；`checkArchiveTags` 浅克隆/计数/输出；`approval_smoke` 注释把未确证写成事实；design.md「视觉审计」与行号漂移；`cancelApprovalsForTask` 未清标记）→ 逐条修复并复验（负向 tag 测试、真实后端 2 次 79/79、mock 2 次 66/66、gate:full）→ 第 2 轮复审判定「通过」，无剩余 findings。findings 文件 `test-results/review-frontend-acceptance-guardrails.md`。
**变更文件**：
- 源码（仅测试钩子）：`src/mock/assistant.ts`（`manualExpiryIds`，不新增审批序列化字段）
- 测试：`tests/approval_smoke.mjs`、`tests/approval_backend_smoke.mjs`
- 门禁/CI：`scripts/quality_gate.mjs`、`.github/workflows/quality-gate.yml`
- 规则/文档：`.claude/skills/frontend-delivery-quality-gate/SKILL.md`、`docs/engineering/reference/isolated-backend-smoke.md`、`docs/engineering/reference/backend-frontend-alignment.md`、`docs/engineering/archive-acceptance-audit-2026-11.md`、`docs/engineering/archive-acceptance-audit-2026-12.md`
- 索引：`docs/engineering/codebase-index.{json,md}`（`npm run index` 重建）
- OpenSpec：`openspec/changes/frontend-acceptance-guardrails/{proposal.md,design.md,tasks.md,evidence.md,.openspec.yaml}`（`skip_specs: true`，无 spec delta）
- 本地证据（gitignore）：`test-results/guardrails-*.log`、`test-results/review-frontend-acceptance-guardrails.md`
**契约**：N/A——无 `src/types` / `src/api` 字段、端点、信封或错误码变更；`src/mock/assistant.ts` 仅模块内测试标记，响应形状不变。`npm run contract:check` 7/7 PASS（2026-12-26 复跑）。
**测试**：
- `npm run gate`：PASS（`archive tags: 25 expected / 0 missing（存量豁免 18；未提交新归档 0）`，`test-results/guardrails-gate-pos2.log`）。
- `npm run gate:full`：PASS（tsc -b / lint / build / 代码索引回归 / openspec validate；`test-results/guardrails-gate-full2.log`）。
- `npx openspec validate --all`：39 passed / 0 failed（仅既有 overview Purpose warning）。
- mock：`node scripts/smoke_mock.mjs --test approval_smoke --verbose` PASS 66/66（84.3s，`test-results/guardrails-approval-smoke-run4-verbose.log`，`PASS approve-past-expiry-409-expired — marked=true HTTP 409 reason=approval_expired status=EXPIRED`）；`node scripts/smoke_mock.mjs --test approval_smoke` PASS（81.7s，`test-results/guardrails-approval-smoke-run5.log`）；`npm run smoke` PASS 9/9（202.0s，`test-results/guardrails-smoke-core2.log`）。
- 真实后端（`npm run smoke:backend -- --test approval_backend_smoke`，隔离 Django + 非 mock Vite）：第 1 次 79/79 PASS（0.8min，`test-results/guardrails-approval-backend-run1.log`）；第 2 次 79/79 PASS（0.8min，`test-results/guardrails-approval-backend-run2.log`）；含 `approve-after-expiry-409-expired`、`first-submit-after-expiry-state`、`second-submit-after-expiry-not-pending`、`replay-after-expiry-no-dialog-or-waitbar`、`replay-after-expiry-history-shows-expired`。
- 门禁负向验证：删 `frontend-ia-project-shell-phase1-archived` → FAIL「缺 tag …」（`test-results/guardrails-gate-neg-missing.log`）；把该 tag 指向 `4b68861` → FAIL「tag … 指向 4b68861，应为归档 commit d99291d」（`test-results/guardrails-gate-neg-wrongcommit.log`）；恢复指向 `d99291d` → PASS（`test-results/guardrails-gate-pos2.log`）。
- 视觉：不适用（无页面/样式改动）。
**同类扫描**：
- `grep markExpiryPassed tests/`：仅 `tests/approval_smoke.mjs` 一处；`expireNow` / `expireAll` 在前端运行路径无调用者（仅 mock 测试钩子导出）。
- `manualExpiryIds` 清理点：`decideMockApproval` 过期优先分支、`expireNow`、`expireAll`、`cancelApprovalsForTask`、`reset`（`grep -n manualExpiryIds src/mock/assistant.ts` 核对）。
- `tests/approval_backend_smoke.mjs` 同源模式：§6 之外其他 `control('/__smoke__/expire')` 调用点已核对（仅 §6 在 close 后立即 approve）。
- 归档 tag：现有 25 个 tag 全部指向对应归档 commit（gate `expected 25 / missing 0`）；18 个存量缺口白名单自检无告警。
- 文档一致性：对齐台账无「20/20 仍是最新 / 23 套件未重跑」残留；后端 archive 数 76 = 索引行数 76；`npm run gate` 文档链接 44 个全部存在。
- 代码索引：`npm run index` 重建，`gate:full` 索引回归通过。
**未完成 / 风险**：
- 无 blocked 项。
- 存量 18 个无 tag 归档按「不补造历史」原则不追溯补打，已登记两份审计文档并由白名单豁免；白名单一旦有目录消失或补打 tag，gate 会告警提示移出。
- 轻量 tag 普通 `git push` 不会推送：提交归档 commit 并打 tag 后需显式 `git push origin frontend-acceptance-guardrails-archived`（本会话未授权 push，留给用户）。
- 浅克隆下 tag 门禁跳过并 note（CI 已设 `fetch-depth: 0`）；本地非浅克隆完整检查。
- `approval_smoke` 首轮失败的具体抢跑请求未能从日志确证（design.md 如实记录）；修法用确定性标记而非依赖时序。
**下一步**：`npx openspec archive frontend-acceptance-guardrails --skip-specs` 归档 → 提交归档 commit（归档目录 + `openspec/PROGRESS.md` 快照 + 对齐台账前端基线）→ 打 tag `frontend-acceptance-guardrails-archived` 指向归档 commit → 显式 `git push origin frontend-acceptance-guardrails-archived`（本次未授权 push）。