# Proposal: 修复真实后端 smoke runner 暴露的 3 项既有断言债

## Why

2026-12-06 新增统一真实后端 runner（`npm run smoke:backend`，`scripts/smoke_backend_runner.mjs`）后，全量 6 套件中 2 套共 3 个断言失败。这 3 项失败与 runner 本身无关（runner 已通过 4/6 套件全绿验证，且"失败时正确失败"也是验证的一部分）——它们是**预先存在的真实分歧**，以前只有手工拼 3 个命令逐套件跑才能发现，因此长期处于"没人知道"状态。

失败明细（第一轮全量运行，2026-12-06）：

1. `billing_backend_smoke.mjs`「7.1 每日额度 start 预检：HTTP 402 + code=4029」——实得 `402 + 4001/insufficient_points`。2026-12-11 复核：Play start 预检顺序是每日额度 → 槽位 → 余额（`apps/billing/services/gate.py:99-114`），失败根因是测试只把 limit 降到 1s、`used=0`，`used >= limit` 不成立，额度预检通过后余额 0 返回 4001；并非“余额先于额度”。修复：通过 `/__smoke__/quota` 注入 `used=1s`，让 4029 分支可触达。
2. `billing_backend_smoke.mjs`「7.2 管理员菜单含钱包管理」——UI 断言用 `.sp-rail__item[aria-haspopup="menu"]` 选择器，与当前 MainLayout DOM 不匹配（membership 套件同意图断言用 `nav.sp-rail button[aria-haspopup="menu"]` 且通过）。MainLayout 改版后套件选择器未同步。
3. `credentials_backend_smoke.mjs`「接线 1.1 null 清档成功（回退单档语义）」——PATCH `assistant_models: {small: null, medium: null}` 返回 200，但 GET 回读非 null。2026-12-11 核实后端契约：`null` = 删除该档，GET 回传剩余档位对象、全部删除后为 `{}`（`apps/creation/serializers/agent.py:221-240`）；前端断言的“保留 null 键”与后端契约不符，需修正断言。

## What Changes

- 修 1：调整 `billing_backend_smoke.mjs` 额度预检段——测 4029 前通过 `/__smoke__/quota` 把每日额度 limit 降到 1s 并注入 `used=1s`（夹具调用真实 `consume_daily_render`），保证 4029 分支可触达；测完恢复额度。
- 修 2：`billing_backend_smoke.mjs` UI 断言选择器与 membership 套件对齐（`nav.sp-rail button[aria-haspopup="menu"]`）；断言意图不变；`tests/billing_smoke.mjs` 的同款选择器一并同步。
- 修 3：按后端契约修正 `credentials_backend_smoke.mjs` 断言——`assistant_models` 的 null 是删除档位，全部删除后 GET 回传 `{}`，不是保留 null 键。

## Non-goals

- 不改 runner 本身（已验证）。
- 不动 4 个已通过套件。
- 不把 4029/4001 的**预检顺序**当作后端缺陷处理（实际顺序为每日额度 → 槽位 → 余额，合理实现；缺陷在测试未真正耗尽额度）。

## 影响范围

- `tests/billing_backend_smoke.mjs`（修 1、修 2）
- `tests/billing_smoke.mjs`（修 2 同款选择器）
- `tests/smoke_billing.py`（修 1 测试夹具：`/__smoke__/quota` 支持注入已用时长）
- `tests/credentials_backend_smoke.mjs`（修 3，视后端契约核验结果）
- 可能新增后端 change：`D:\pythonproject\ShortPlayGenerating\openspec\changes\`（修 3 的后端分支）

## 验收判据

- `npm run smoke:backend` 全量通过（当前 11/11 套件；立项时 2026-12-06 为 6 套；或修 3 判定为后端债时：仅 credentials 套件该断言按真实契约修正/标注 blocked，附后端依据）。
- 修 3 的结论必须引用后端 serializer/view 的具体代码路径作为契约证据。
