# 周度体检记录（harness P2-8）

> 用途：每周（或每轮归档后）跑一次 `npm run gate` + `npm run status`，把关键健康数字记一行——观察**趋势**，不追单点。
> 数字以命令输出为准（原则 10：易腐数字写散文会静默腐烂，记录时注明日期即可，不改旧记录）。

## 体检项定义（全部来自 gate/status 现有输出，零新增采集）

| 指标 | 来源 | 健康方向 |
|---|---|---|
| 颜色债（hex/rgba 绕过 token） | gate raw colors / raw rgba | ↓ 目标 0 |
| import 分层白名单数 | gate import layering whitelist | ↓ 目标 0（架构债台账） |
| 真实联调未完成项 | gate 真实联调未完成 | ↓ |
| complete 未归档 change | gate warning | 及时归档 |
| 已归档含未完成任务 | gate warning | 清零或注记原因 |
| tasks 进度 | gate tasks done/total | 观察即可 |
| CLAUDE.md / PROGRESS.md 行数 | gate 预算 | 不超预算 |
| smoke:backend 全量结果 | test-results/observability/smoke-backend.jsonl | 6/6 |

## 记录惯例

- 每行一个日期；只 append，不修改历史行（趋势靠序列不靠修订）。
- 异常上升的项**当场不修**——先记下，立项进 change（与 WIP=1 一致：体检不是顺手改的时间）。

## 记录

| 日期 | hex 绕过 | rgba 绕过 | 白名单 | 联调债 | 未归档 | tasks | 备注 |
|---|---|---|---|---|---|---|---|
| 2026-12-06 | 92 | 89 | 4 | 18 | 3 | 180/342 | harness 19 轮落地后首条基线；smoke:backend 4/6（billing/credentials 债已立项 frontend-backend-smoke-debt） |
| 2026-12-23 | 91 | 89 | 4 | 5 | 0 | 69/152 | harness 效益评估基线（`docs/engineering/harness-benefit-evaluation-2026-12.md`）；gate 2.2s；smoke:backend 最近全量 20/20（12-19，1024/1024，457s） |
