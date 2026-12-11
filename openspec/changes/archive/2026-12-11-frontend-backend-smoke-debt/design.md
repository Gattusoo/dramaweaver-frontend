# Design

## 修 1：billing 4029 预检（测试前置缺陷，非预检顺序缺陷）

`billing_backend_smoke.mjs` 原顺序（节选）：

```
管理员清零余额            → 余额 0
POST /plays/4/start/      → 期望 402/4029（每日额度）
```

后端 Play start 预检实际顺序：每日额度 → 槽位 → 余额（`apps/billing/services/gate.py:99-114`；`apps/creation/views/play.py:445-448` 传 `daily_exhausted_only=True`）。2026-12-06 记录的“余额先于额度”是误判：测试只把 limit 降到 1s、`used=0`，`used >= limit` 不成立，额度预检通过后才轮到余额预检（余额 0 → 4001），所以 4029 分支不可达。

修正顺序：

```
管理员清零余额            → 余额 0（保留 4001 断言）
POST /__smoke__/quota     → daily_render_seconds=1 + daily_render_used_seconds=1（额度已用完）
POST /plays/4/start/      → 期望 402/4029
```

额度下调与恢复沿用套件现有的 `/__smoke__/quota` 端点，不新增后端设施。

2026-12-11 实现补充：Play start 的每日额度预检是 `used >= limit`（`apps/billing/services/quotas.py:151-167`），只把 limit 降到 1s、used=0 时 `0 >= 1` 不成立，4029 分支仍不可达。因此 `tests/smoke_billing.py` 的 `/__smoke__/quota` 增加可选 `daily_render_used_seconds`，调用真实 `consume_daily_render` 注入已用时长（累加语义，本套件单次验收只注入一次）；仍不新增产品端点，只扩展测试夹具。

## 修 2：UI 选择器对齐

billing 套件 `.sp-rail__item[aria-haspopup="menu"]` → 对齐 membership 套件已通过的 `nav.sp-rail button[aria-haspopup="menu"]`。断言意图（管理员菜单含「钱包管理」）不变；若两者 DOM 仍在演进，以当前 `MainLayout.tsx` 实际渲染为准（读源码确认，不猜）。同类扫描：`tests/billing_smoke.mjs` 的两处同款选择器一并同步（mock 单套件 1/1 复跑）。

## 修 3：assistant_models null 语义（先核后端契约）

判据链：

1. 读后端 `agent-config` 相关 serializer/view（`apps/creation/agent/**` 或对应路径）的 `assistant_models` 字段处理：null 是清档、忽略、还是回退默认档。
2. 三种结果三种动作：
   - 后端语义 = null 清档 → **后端 bug**（GET 回读非 null 与 PATCH 语义自相矛盾）→ 落后端 change，前端断言保持现状并加注释指向后端 change，标 blocked。
   - 后端语义 = null 忽略/回退默认 → 前端断言改为断实际语义；同时检查前端 AgentConfig 设置页（`src/pages/dashboard/agent/**`）的清档交互是否把 null 当清档用（若是，UI 行为也要对齐）。
   - 语义模糊（无测试、无文档）→ 以后端代码实际行为为准定契约，两边同时对齐，断言引用 serializer 路径作证据。

2026-12-11 核实结论：`apps/creation/serializers/agent.py:221-240` 的 `update()` 明确 PATCH 按档合并，`null` = 删除该档；GET 回传剩余档位对象，全部删除后为 `{}`。后端行为与自身测试 `test_agent_config_model_refs.py:335-350` 一致，不是后端 bug；是前端断言把「删除档位」误写成「保留 null 键」。修正前端断言，不落后端 change。

## 回归

- 修完跑 `npm run smoke:backend -- --test billing_backend_smoke -- --test credentials_backend_smoke`（runner 支持多 `--test`），再全量 6 套件。
- 修 3 触及 UI 时补桌面+移动截图（delivery gate §1.6）。
