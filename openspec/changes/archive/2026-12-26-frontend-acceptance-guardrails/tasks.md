# Tasks: frontend-acceptance-guardrails

> 验收口径（2026-12-26）：每条顶层任务至少一条可判定的 `验收：`（命令/断言/截图/真实后端记录）；三态口径为 mock 验证 / 真实后端验证 / 未验证；`[x]` 必须有仓库内证据（见 `evidence.md`）。

## 1. approval_smoke 过期分支去竞态

- [x] 1.1 `src/mock/assistant.ts`：`markExpiryPassed` 标记的审批不被 `expireStale` 抢占（`manualExpiryIds`），`decide` 过期优先分支消费标记，`expireNow`/`expireAll`/`reset` 清标记；不新增审批序列化字段
  - 验收：`npx tsc -b` 与 `npm run lint` 0 error；`grep manualExpiryIds src/mock/assistant.ts` 仅模块内部使用；`approval_smoke` 66/66
  - 证据：`src/mock/assistant.ts` `manualExpiryIds`（定义、`expireStale` filter、`decideMockApproval` 过期优先分支、`expireNow`/`expireAll`/`cancelApprovalsForTask`/`reset` 清理；`grep -n manualExpiryIds src/mock/assistant.ts` 核对 8 处均为模块内部）；不新增审批序列化字段；`npm run gate:full` PASS 含 tsc -b 与 lint 0 error（`test-results/guardrails-gate-full2.log`）；`approval_smoke` 66/66（`test-results/guardrails-approval-smoke-run4-verbose.log`、`-run5.log`）
- [x] 1.2 `tests/approval_smoke.mjs`：断言 `markExpiryPassed` 返回 `true` 并写入 detail；更新注释
  - 验收：`node scripts/smoke_mock.mjs --test approval_smoke` 连续 2 次全绿（66/66），含 `approve-past-expiry-409-expired` PASS
  - 证据：`test-results/guardrails-approval-smoke-run4-verbose.log` PASS 66/66 84.3s（`PASS approve-past-expiry-409-expired — marked=true HTTP 409 reason=approval_expired status=EXPIRED`）；`test-results/guardrails-approval-smoke-run5.log` PASS 81.7s
- [x] 1.3 `tests/approval_backend_smoke.mjs` §6 去同源竞态：`closeApproval` 后 `newSession(page)` + 等页面请求在途计数归零再 `control expire` → `approve`；刷新重放断言改用显式 `goto ${base}/studio/${playId}?session=${exp2Session}`
  - 验收：`npm run smoke:backend -- --test approval_backend_smoke` 连续 2 次通过（真实后端验证，79/79，含 `replay-after-expiry-no-dialog-or-waitbar`、`replay-after-expiry-history-shows-expired`）
  - 证据（真实后端验证）：`test-results/guardrails-approval-backend-run1.log` 79/79 PASS 0.8min；`test-results/guardrails-approval-backend-run2.log` 79/79 PASS 0.8min；均含 `approve-after-expiry-409-expired`、`first-submit-after-expiry-state`、`second-submit-after-expiry-not-pending`、`replay-after-expiry-no-dialog-or-waitbar`、`replay-after-expiry-history-shows-expired`

## 2. 归档 tag 机械门禁

- [x] 2.1 `scripts/quality_gate.mjs` 新增 `checkArchiveTags()`：只查 HEAD 已提交归档（未提交跳过）；须有 `<change-name>-archived` tag 且指向归档 commit（`tasks.md` 首次提交）；存量 18 缺口白名单（含自检告警）；浅克隆（`git rev-parse --is-shallow-repository`）跳过；`--json` 输出 `archiveTags`
  - 验收：`npm run gate` PASS 且输出 `archive tags: 25 expected / 0 missing（存量豁免 18；未提交新归档 0）`；临时删除 `frontend-ia-project-shell-phase1-archived` 后 `npm run gate` FAIL 且提示补 tag；把该 tag 指向非归档 commit 后 FAIL 且提示「tag 指向…应为归档 commit…」；恢复 tag 指向 `d99291d` 后 PASS
  - 证据：`node scripts/quality_gate.mjs --strict-colors` PASS，`archive tags: 25 expected / 0 missing（存量豁免 18；未提交新归档 0）`（`test-results/guardrails-gate-pos2.log`）；负向：删 tag → FAIL「缺 tag …」（`test-results/guardrails-gate-neg-missing.log`）；tag 改指 `4b68861` → FAIL「tag frontend-ia-project-shell-phase1-archived 指向 4b68861，应为归档 commit d99291d」（`test-results/guardrails-gate-neg-wrongcommit.log`）；恢复指向 `d99291d` 后 PASS；`--json` `archiveTags` 为 `{"expected":25,"missing":[],"legacy":18,"skipped":false,"uncommitted":0}`；浅克隆跳过分支为 `git rev-parse --is-shallow-repository` → `skipped`（代码核对 `checkArchiveTags`）；`gate:full` notes「归档 tag：25 个 HEAD 已归档 change 的 … tag 均存在且指向归档 commit」（`test-results/guardrails-gate-full2.log`）
- [x] 2.2 `.github/workflows/quality-gate.yml`：两个 job checkout 加 `fetch-depth: 0`
  - 验收：`grep -c 'fetch-depth: 0' .github/workflows/quality-gate.yml` = 2
  - 证据：`grep -c 'fetch-depth: 0' .github/workflows/quality-gate.yml` = 2（`static` 与 `full` 两个 job 各一处，带注释说明浅克隆拿不到 tag）

## 3. 规则固化（文档）

- [x] 3.1 `.claude/skills/frontend-delivery-quality-gate/SKILL.md` §5.3：归档 commit 后必须打 `<change-name>-archived` 轻量 tag 并显式 `git push origin <tag>`；gate 校验存在性与指向；存量缺口指针到两份审计文档与白名单
  - 验收：`grep -n 'archived' .claude/skills/frontend-delivery-quality-gate/SKILL.md` 含命名惯例、gate 机械检查（存在 + 指向归档 commit + 浅克隆跳过）、push 提示与存量缺口指针
  - 证据：`.claude/skills/frontend-delivery-quality-gate/SKILL.md` §5.3「归档必须打 tag」bullet（先提交归档 commit 再打轻量 tag；gate 检查 HEAD 已提交归档的存在性 + 指向归档 commit + 浅克隆跳过；显式 `git push origin <change-name>-archived`；存量 18 指针到两份审计文档与 `LEGACY_ARCHIVE_TAG_MISSING`）
- [x] 3.2 `docs/engineering/reference/isolated-backend-smoke.md` 新增「后端决策 / 默认开关漂移（D-xxx）」节（核实日期 2026-12-26，D-037 / `tests/smoke_approvals.py`）
  - 验收：节内含核实日期、D-037 依据、回扫清单（seeder env + backend smoke 断言）
  - 证据：`docs/engineering/reference/isolated-backend-smoke.md`「后端决策 / 默认开关漂移（D-xxx，2026-12-26 核实）」节：D-037 `803e933` / `ENABLE_MEMORY_SYSTEM` / `tests/smoke_approvals.py` 修复后 79/79 + 回扫规则 + 同类默认开关 6 个指针
- [x] 3.3 `docs/engineering/reference/backend-frontend-alignment.md` 维护规则补「后端 D-xxx 决策/默认开关变更回扫前端 seeder」，统一真实后端基线为 2026-12-25/26 23/23（首跑 22/23 + approval 单跑 79/79）、后端只读基线 HEAD `fea1fba` / archive 76 项（补第 76 行 `2026-12-25-backend-acceptance-evidence-gate`）、`contract:check` 2026-12-26 复跑 7/7，修正 §4/§5 过时表述
  - 验收：维护规则行含回扫要求并指向联调手册；全文无「20/20 仍是最新」「23 套件未重跑」「12-25 未重跑」残留；后端 archive 目录数 = 索引行数 = 76；基线与 `docs/engineering/archive-acceptance-audit-2026-12.md` §4.2 一致
  - 证据：维护规则行（line 5）含「后端 D-xxx 决策或默认开关变更」回扫要求并指向 `isolated-backend-smoke.md`；`grep -n '未在 12-25 重跑\|未重跑\|仍是 2026-12-19'` 无匹配；头部后端基线 HEAD `fea1fba` / archive 76 项 / active 5 项 / D-043；索引行 #1–#76（#76 补 `2026-12-25-backend-acceptance-evidence-gate`）；`npm run contract:check` 7/7 PASS（2026-12-26 实跑）；§5「全量运行口径」与 audit-2026-12 §4.2 一致（2026-12-25/26 23/23，首跑 22/23 + approval 单跑 79/79）
- [x] 3.4 `docs/engineering/archive-acceptance-audit-2026-11.md`：§4 第 5 条登记第一代 13 个无 tag 归档（与 2026-12 §4.4 的 5 个合计 18 个，白名单以 `quality_gate.mjs` 为唯一事实源）；§5 补未做事项；2026-12 审计 §4.4 第 1/3 条补记指针
  - 验收：文档含 13 个目录名清单且与 `LEGACY_ARCHIVE_TAG_MISSING` 中第一代条目一致；2026-12 审计指针可点击且指向存在文档
  - 证据：`docs/engineering/archive-acceptance-audit-2026-11.md` §4 第 5 条列出 13 个目录名（与 `LEGACY_ARCHIVE_TAG_MISSING` 前 13 条一致；仅 `2026-12-05-frontend-creator-mvp-flow-consumption` 有 tag）、§5 补「归档 tag」未做项；`docs/engineering/archive-acceptance-audit-2026-12.md` §4.4 第 1、3 条补记指针；`npm run gate` 文档链接 44 个全部存在

## 4. 收尾

- [x] 4.1 验证：`npm run gate:full`、`npm run smoke`（核心 9 套件）、`approval_smoke` 连续 2 次通过、`approval_backend_smoke` 连续 2 次通过（真实后端验证 79/79）、`npm run index` 后 `npm run index:check`、`npx openspec validate --all` 通过
  - 验收：命令退出码 0 并落日志到 `test-results/`；日志路径写入 `evidence.md`
  - 证据：`npm run gate:full` PASS（`test-results/guardrails-gate-full2.log`，含 `npm run index` 重建后的索引回归）；`npm run smoke` 9/9 PASS 202.0s（`test-results/guardrails-smoke-core2.log`）；`approval_smoke` 2 次 66/66（`guardrails-approval-smoke-run4-verbose.log`、`-run5.log`）；`approval_backend_smoke` 2 次 79/79 真实后端（`guardrails-approval-backend-run1.log`、`-run2.log`）；`npx openspec validate --all` 39 passed / 0 failed；`npm run contract:check` 7/7 PASS
- [x] 4.2 独立 code-reviewer 审查通过（findings 落 `test-results/review-frontend-acceptance-guardrails.md`，含首轮 findings 与逐条处置证据）
  - 验收：reviewer 判断为通过或 findings 已处理并复验
  - 证据：`test-results/review-frontend-acceptance-guardrails.md`（首轮「可修后通过」1 blocker / 2 major / 3 minor / 2 nit → 逐条处置与复验证据；复审 code-reviewer 最终判定「通过」，无剩余 findings）
- [x] 4.3 归档（`--skip-specs`，无 spec delta）+ 打 tag `frontend-acceptance-guardrails-archived` 指向归档 commit（并提示 push 需显式 `git push origin frontend-acceptance-guardrails-archived`）+ 更新 `openspec/PROGRESS.md` 快照与对齐台账前端基线
  - 验收：`git rev-list -n 1 frontend-acceptance-guardrails-archived` 与归档目录 `tasks.md` 首次提交一致；`npm run gate` PASS；`npm run gate -- --change frontend-acceptance-guardrails --require-complete --require-evidence`（归档前）PASS
  - 证据：归档 commit 与 tag `frontend-acceptance-guardrails-archived`（`git rev-list -n 1` 与归档目录 `tasks.md` 首次提交一致，归档后 `npm run gate` PASS 含该 tag 校验）；`openspec/PROGRESS.md` 快照与对齐台账前端基线已更新；归档前 `npm run gate -- --change frontend-acceptance-guardrails --require-complete --require-evidence` PASS；push 未执行（本次未授权），需显式 `git push origin frontend-acceptance-guardrails-archived`