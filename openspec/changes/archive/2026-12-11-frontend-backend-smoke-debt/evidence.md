# Gate 报告：frontend-backend-smoke-debt

**范围**：修复 `npm run smoke:backend` 暴露的 3 项既有断言债——billing 4029 预检顺序、billing 管理员菜单选择器、credentials `assistant_models` null 语义；仅测试夹具与断言，无产品代码改动。
**验证状态**：真实后端通过（隔离 Django + 临时 sqlite + stub Celery）；mock smoke 通过（8/8，回归确认）；视觉 N/A（无 UI 结构改动）
**review**：独立 code-reviewer：**通过**（无 blocker/major；4 项 minor/nit 已全部处理：修正“余额先于额度”的错误注释与文档、fixture 文档“两个 POST”→实际三个 POST、标注 quota used 累加语义、补显式 `{}` 清空档位断言）。
**变更文件**：`tests/billing_backend_smoke.mjs`、`tests/billing_smoke.mjs`、`tests/credentials_backend_smoke.mjs`、`tests/smoke_billing.py`、本 change 的 `design.md` / `tasks.md`
**契约**：
- billing：`POST /plays/{id}/start/` 预检顺序为每日额度（4029）→ 槽位（4090）→ 余额（4001）（后端 `apps/billing/services/gate.py:99-114`）；Play start 的每日额度语义是 `used >= limit`（`apps/billing/services/quotas.py:151-167`），测试夹具通过真实 `consume_daily_render` 注入已用时长。
- credentials：`PATCH /agent-configs/{id}/` 的 `assistant_models` 按档合并，`null` 删除该档，全部删除后 `GET` 回传 `{}`（后端 `apps/creation/serializers/agent.py:221-240`；对应测试 `apps/creation/tests/test_agent_config_model_refs.py:335-350`）。
**测试**：
- `npm run gate`（2026-12-11）：PASS；仅存量原始色值 WARN（hex 150/92/18 文件、rgba 98/89/12 文件），无本 change 新增 FAIL。
- `npm run gate:full`（2026-12-11）：tsc / lint / build / 索引回归 / `openspec validate --all` 全通过；WARN 仅「change 已完成未归档」与存量色值。
- mock smoke：`npm run smoke` PASS 8/8（163.5s，2026-12-11）；随后 `tests/billing_smoke.mjs` 两处选择器同步为 `nav.sp-rail button[aria-haspopup="menu"]`，`node scripts/smoke_mock.mjs --test billing_smoke.mjs` 复跑 1/1 PASS（14.0s）。
- 真实后端：
  - `npm run smoke:backend -- --test billing_backend_smoke`：48/48 passed（2026-12-11）；4029 断言 PASS：`status=402 code=4029 used=1s/limit=1s`。
  - `npm run smoke:backend -- --test credentials_backend_smoke`：58/58 passed（2026-12-11；含 null 删除 + 显式 `{}` 清空两条断言）；null 删除档位断言 PASS：`status=200 {}`。
  - `npm run smoke:backend` 全量：11/11 套件通过（3.6min，2026-12-11；套件数已从 2026-12-06 的 6 套增至 11 套），`test-results/observability/smoke-backend.jsonl` 已落盘。
**同类扫描**：扫描全部 `assistant_models` 断言与 `aria-haspopup="menu"` 选择器；`assistant_models` 无其他 null 键断言；billing 真实套件两处、mock 套件两处、viewer 路径一处均统一为 `nav.sp-rail button[aria-haspopup="menu"]`。前端无 `assistant_models` 消费 UI（grep 仅 mock 生命周期扫描引用），无需 UI 对齐。
**未完成 / 风险**：全量运行曾出现一次 billing 47/48（未捕获具体断言名：runner 仅输出失败套件尾部 40 行，当时命令尾部截断）；随后 billing 单套件连续 3 次 48/48、全量复跑 11/11（3.6min）通过。按偶发 UI 时序风险记录，若再发需保留完整 runner 输出定位，不以“重跑就过”结案。
**下一步**：归档（`--skip-specs`，无 spec delta）。
