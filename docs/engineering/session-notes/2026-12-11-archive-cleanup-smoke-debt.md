# 会话交接：归档收尾与 smoke 断言债（2026-12-11）

**日期**：2026-12-11
**Change**：`frontend-backend-smoke-debt`（已归档 `2026-12-11-frontend-backend-smoke-debt`）；另归档 `frontend-assistant-entry-consolidation`、`frontend-backend-error-localization`、`frontend-studio-home-card-redesign`（superseded）
**目标**：清理已完成变更、修复 `npm run status`、偿还真实后端 smoke 三项既有断言债。

## 已完成

- **`npm run status` 崩溃修复**：`scripts/quality_gate.mjs` 的 `printStatus` 未接收 `knowledgeInfo` / `claudeInfo`，已补齐签名与调用。
- **归档 4 个 change**：
  - `frontend-assistant-entry-consolidation`：normal archive；viewer 不显示「去审核」、`/studio/999` 返回 `/plays`、MODIFIED spec 保留原 409/成本预览场景。
  - `frontend-backend-error-localization`：normal archive；5 处裸后端 detail 统一本地化，新增非字符串断言。
  - `frontend-studio-home-card-redesign`：superseded，`--skip-specs` 归档，避免把已删除页面的需求写回主 spec。
  - `frontend-backend-smoke-debt`：`--skip-specs` 归档。
- **`frontend-public-landing` 归档例外**：5.2 mock 不适用、5.3 真实后端阻塞（公开区下线），已写原因/owner/恢复条件。
- **smoke 三项断言债**：
  1. billing 4029：真实根因不是“余额先于额度”，而是 Play start 每日额度判定为 `used >= limit`，只降 limit、used=0 时额度预检通过后被余额 0 拦成 4001；`/__smoke__/quota` 扩展 `daily_render_used_seconds`，经真实 `consume_daily_render` 注入 used=1s。billing 48/48。
  2. billing 管理员菜单选择器：统一为 `nav.sp-rail button[aria-haspopup="menu"]`（backend + mock 套件）。
  3. credentials `assistant_models` null：按后端 `apps/creation/serializers/agent.py:221-240` 契约，null 删除档位、全部删除后 GET 回 `{}`；修正断言并补显式 `{}` 清空断言。credentials 58/58。

## 关键决策

- **smoke-debt 修 1 的诊断已纠正**：2026-12-06 proposal 的“余额先于额度”是误判；正确顺序为每日额度 → 槽位 → 余额（后端 `billing/services/gate.py:99-114`）。后续不要再按旧诊断改测试。
- **`frontend-studio-home-card-redesign` 必须 `--skip-specs`**：它依赖的 `/studio` 列表页已删除，正常归档会与 entry-consolidation 的主 spec 冲突。
- **`assistant_models` null 不是后端 bug**：GET 只回剩余档位、全部删除为 `{}` 是契约；前端旧断言期望 null 键才是错的。

## 验证记录（2026-12-11）

| 类型 | 命令/文件 | 结果 | 备注 |
|---|---|---|---|
| gate | `npm run gate` | PASS/WARN | 仅存量原始色值 WARN（hex 150/92/18、rgba 98/89/12） |
| full gate | `npm run gate:full` | PASS/WARN | tsc/lint/build/index/openspec validate 全通过 |
| openspec | `npx openspec validate --all` | 44/44 | 归档后 44 items，0 failed |
| mock smoke | `npm run smoke` | 8/8（163.5s） | 另 billing mock 选择器单套件 1/1 |
| 真实后端 | `npm run smoke:backend` | 11/11（3.6min） | 套件数从立项时 6 增至 11 |
| billing | `npm run smoke:backend -- --test billing_backend_smoke` | 48/48 | 4029 断言 PASS used=1s/limit=1s |
| credentials | `npm run smoke:backend -- --test credentials_backend_smoke` | 58/58 | null + `{}` 清空均 PASS |
| 状态 | `npm run status` | 25 specs / 22 archived / 19 active / tasks 138/290 / open 152 / 真实联调 17 | 无 complete 未归档 |

## 下一步

1. 选下一批功能：`frontend-policy-approvals-consumption`（后端已就绪、前端零代码）或 `frontend-ia-project-shell-phase1`（最大结构工作）。
2. 真实联调债 17 项仍在，按 `npm run status` 的逐 change 列表处理；不要用 mock 结果代替。
3. 若继续处理其他 change，先跑 `npm run gate` 记开工基线，并检查是否有相关 session-note。

## 阻塞 / 不要做

- 无阻塞。
- 不要把 billing 4029 改成“先充值再测 4029”的旧方案：实际预检顺序是每日额度→槽位→余额，4029 只需真正用完额度。
- 不要用 `--skip-specs` 归档有 spec delta 的 change（studio redesign 是 superseded 特例）。
- 不要在 `tests/` 下单独 `npm i`；不要改一次性 probe 脚本。
