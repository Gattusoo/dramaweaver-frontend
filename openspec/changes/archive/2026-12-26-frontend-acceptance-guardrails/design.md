# Design

## 1. approval_smoke `approve-past-expiry-409-expired` 去竞态

### 根因

用例（`tests/approval_smoke.mjs` 的 `approve-past-expiry-409-expired`）意图：审批仍为 `PENDING`、`expires_at` 刚过、前端定时器尚未刷新的窗口内首次提交 → mock `decideMockApproval`（`src/mock/assistant.ts`）走「过期优先」分支，返回 `409 approval_expired` 并把状态转 `EXPIRED`。

测试步骤：确认 `inflight()===0` → `__spApprovalMock.markExpiryPassed(id)`（把 `expires_at` 设为过去，不触发惰性过期）→ `apiCall('approve')`。

竞态窗口：mock 适配器在进入 handler 前有 150–400ms 模拟延迟（`src/mock/adapter.ts` 的 mockAdapter 延迟）。回拨 `expires_at` 后、`decide` handler 执行前，只要有任何调用 `expireStale()` 的入口到达——`GET /assistant/sessions/{id}/`、`POST messages`、`POST cancel`、`GET /assistant/runs/{id}/approvals/`（入口以 `src/mock/assistant.ts` 中 `expireStale()` 的调用点为准）——审批会先被惰性过期成 `EXPIRED`；`decide` 的过期优先分支要求 `status === 'PENDING'`，随后的 `a.status !== 'PENDING'` 分支返回 `409 approval_not_pending`，用例失败。首轮失败即此表现（`reason=approval_not_pending status=EXPIRED`）。具体触发那次抢跑的请求未能从日志确证——前端等待态定时刷新（`useAssistantSession.ts` 的等待态到期定时器 effect → `reloadApprovals` → `listRunApprovals` → `getSession` 链）与首屏/收尾刷新链都可能迟到到达；但无论来源，测试都建立在「回拨后到 decide 前没有其他惰性过期入口」的时序假设上，这是偶发的根因。

### 修法：测试专用「手动过期标记」不被惰性过期抢占

`src/mock/assistant.ts`：

- 新增模块级 `const manualExpiryIds = new Set<number>()`（不挂到审批对象上，不进入任何响应/`list()` 输出）。
- `markExpiryPassed(id)`：PENDING 时设 `expires_at = now - 1000` 并把 `id` 加入集合。
- `expireStale()`：过滤条件加 `!manualExpiryIds.has(a.id)`——被标记的审批只能由 `decide` 自己翻成 `EXPIRED`。
- `decideMockApproval` 过期优先分支：把审批转 `EXPIRED` 时 `manualExpiryIds.delete(a.id)`（标记消费完毕）。
- `expireNow(id)`：先删对应标记再调 `expireStale`；`expireAll()`：先清空集合再 `expireStale`，保持显式过期语义。
- `cancelApprovalsForTask`：取消审批时删标记（避免取消后再被误判为手动过期）；`reset()` 清空集合。

只影响测试钩子：`markExpiryPassed` 仅 `tests/approval_smoke.mjs` 的 `approve-past-expiry-409-expired` 调用（`grep markExpiryPassed tests/` 仅此一处），正常运行路径不会写入集合；其他审批的惰性过期行为不变。`decide` 业务语义不变（仍过期优先 → `approval_expired`）。

### 测试侧

- `const pastMarked = await page.evaluate((id) => window.__spApprovalMock.markExpiryPassed(id), pastApproval.id)`，断言 `pastMarked === true` 并写入 detail（若前置状态已被改掉，失败信息能区分「标记未生效」与「标记生效但被抢占」）。
- 保留 `inflight()===0` 等待（降低无效并发，但确定性不再依赖它）；注释说明确定性由 mock 标记保证，不把未确证的抢跑请求写成既成事实。

### 同类扫描

- `grep markExpiryPassed tests/`：仅此一处。
- `sp-mock-approval-ttl` 的其它用例（倒计时归零过期、等待中 409 后自动过期）：依赖真实计时器 + UI 等待，不走「回拨后立即 decide」，无同类竞态。
- `expireNow` / `expireAll` 当前前端运行路径无调用者（仅 mock 测试钩子导出），保持原语义。

### 1.4 真实后端 smoke §6 同源竞态（`tests/approval_backend_smoke.mjs`）

- 现象：§6 先 `closeApproval(page)`（只关对话框，不停页面的等待态定时器/在途刷新）→ `control('/__smoke__/expire', { approval_id })` 把 DB `expires_at` 拨到过去（`tests/smoke_approvals.py` 的 control 端点只改 `expires_at`，不调 `expire_stale`）→ `uiApi(page, 'approve', ...)`。页面在途或定时器触发的 `GET /assistant/runs/{id}/approvals/` / `GET /assistant/sessions/{id}/` 到达后端时会调用 `expire_stale()`，先把审批翻成 `EXPIRED`，随后的 approve 落入 `approval_not_pending` —— 与 §1 同源。
- 修法：
  - 在 page 创建后挂 `page.on('request' / 'requestfinished' / 'requestfailed')` 维护 `requestInflight` 计数。
  - `closeApproval(page)` 后执行 `await newSession(page)`（`resetView` 停轮询、清视图与等待态定时器）→ `waitFor(() => requestInflight === 0, { timeout: 5000, label: 'page requests idle before expire' })` → `control('/__smoke__/expire')` → `uiApi('approve')`。
  - 因切到新会话后 URL 已无 `?session=`，刷新重放断言改用显式 `page.goto(\`${base}/studio/${playId}?session=${exp2Session}\`, { waitUntil: 'domcontentloaded' })` 回到被过期审批所属会话，仍验证 `replay-after-expiry-no-dialog-or-waitbar` 与 `replay-after-expiry-history-shows-expired`。
- 验收：`npm run smoke:backend -- --test approval_backend_smoke` 连续 2 次通过（真实后端验证，79/79）。

## 2. 归档 tag 机械门禁

`scripts/quality_gate.mjs` 新增 `checkArchiveTags()`：

- 数据源：`git ls-tree -d --name-only HEAD openspec/changes/archive/`（**只检查 HEAD 已提交的归档目录**）与 `git tag --list`（仅解析 stdout）。
  - 只查 HEAD 的原因：归档 commit 提交时 pre-commit hook 会跑 `npm run gate`，此时新归档目录尚未进入 HEAD、也还没法在 commit 之前打 tag——若检查工作区目录会死锁。工作区里未提交的新归档计入 `uncommitted` 跳过；提交后下一次 `gate` 立即检查到它。
- 期望 tag：`<change-name>-archived`，change-name 为归档目录名去掉 `YYYY-MM-DD-` 前缀（惯例来源：现有 25 个 tag，如 `frontend-ia-project-shell-phase1-archived`；全部为轻量 tag，与归档 commit 一致）。
- 存量缺口：`LEGACY_ARCHIVE_TAG_MISSING` 18 个（第一代 13 个登记在 `docs/engineering/archive-acceptance-audit-2026-11.md` §4 第 5 条；2026-12 批次 5 个见 `archive-acceptance-audit-2026-12.md` §4.4），豁免不追溯；白名单自检：白名单里的目录已不存在或已有合法 tag → `addWarning` 提示移出白名单。
- 新增归档检查两项（任一不满足 `addProblem` FAIL）：
  1. 缺 `<change-name>-archived` tag；
  2. tag 指向的 commit 须等于该归档目录 `tasks.md` 的首次提交：`git log --diff-filter=A --format=%H -- openspec/changes/archive/<name>/tasks.md`（取最后一行）对比 `git rev-list -n 1 <tag>`；不一致报「tag 指向 X，应为归档 commit Y」。
  - 错误信息带修复命令 `git tag -f <change-name>-archived <归档 commit>` 与 `git push origin <tag>` 提示（轻量 tag 普通 push 不会带上），并指向两份审计文档。
- 浅克隆：`git rev-parse --is-shallow-repository` 为 `true` 时（拿不到 tag，CI 浅克隆会误报全部缺失）跳过并 note；配套把 `.github/workflows/quality-gate.yml` 两个 job 的 checkout 改为 `fetch-depth: 0`，CI 上真正执行检查。
- 输出：`gate` 打印 `archive tags: <expected> expected / <missing> missing（存量豁免 <legacy>；未提交新归档 <uncommitted>）`，`--json` 增加 `archiveTags: { expected, missing, legacy, skipped, uncommitted }`。

## 3. seeder 漂移回扫规则落点

- `docs/engineering/reference/isolated-backend-smoke.md`（跑 `*_backend_smoke.mjs` 前必读）新增「后端决策 / 默认开关漂移（D-xxx）」节：写清 D-037 `ENABLE_MEMORY_SYSTEM` 致 `approval_backend_smoke` 首跑失败的事实、修复（`tests/smoke_approvals.py` 显式 `"true"` + 注释）、规则（后端 D-xxx 决策/默认开关变更时回扫 `tests/smoke_*.py` seeder 的显式 env 与 `tests/*_backend_smoke.mjs` 断言）。
- `backend-frontend-alignment.md`：维护规则行加同一触发条件（指针指向联调手册）；后端只读基线更新为 HEAD `fea1fba`、archive 76 项（补 `2026-12-25-backend-acceptance-evidence-gate`，`skip_specs`，无前端面）、active 5 项、新增 D-043；真实后端基线统一为 2026-12-25/26 全量 23 套件（首跑 22/23 + approval 修 D-037 seeder 后单跑 79/79）；`contract:check` 2026-12-26 复跑 7/7；§4/§5 中「仍是 12-19 20/20、23 套件未重跑」的过时表述一并修正。
- `docs/engineering/archive-acceptance-audit-2026-11.md`：§4 第 5 条登记第一代 13 个无 tag 归档，§5 补未做事项；与 2026-12 §4.4 的 5 个合计 18 个，白名单以 `quality_gate.mjs` 为唯一事实源。
- 不在 CLAUDE.md / rules 里再复制一份（「不在常驻文件里复制第二份事实」）。

## 风险与回滚

- mock 标记只被测试钩子写入；`decide` 过期分支、`expireNow`/`expireAll`/`cancelApprovalsForTask`/`reset` 均清理标记，`reset()` 兜底。
- tag 门禁依赖 git 仓库与 tag；浅克隆跳过（CI 用 `fetch-depth: 0` 规避）；新增归档提交后忘记打 tag 会在下一次 `gate` FAIL；tag 打错 commit 也会 FAIL 并给出应为的归档 commit。
- 轻量 tag 普通 `git push` 不会推送：规则与 FAIL 文案都提示显式 `git push origin <tag>`。
- 真实后端 smoke §6 改动只动测试时序（多一次 `newSession` + 等页面请求空闲 + 显式 `goto ?session=`），不改产品代码与后端。
- 回滚：三处改动互不耦合，可独立 revert。