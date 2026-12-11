# Tasks: frontend-backend-smoke-debt

> 证据要求：每个 [x] 必须附命令结果 / 截图路径 / 后端代码引用。跑不了写 blocked + 原因。

## 1. billing 4029 预检顺序修复

- [x] 1.1 调整 `tests/billing_backend_smoke.mjs`：清零余额断言（4001）保留；额度预检段前通过 `/__smoke__/quota` 将 limit 降到 1s 并注入 `used=1s`；4029 断言改为可触达路径（证据：2026-12-11 `npm run smoke:backend -- --test billing_backend_smoke` 48/48，4029 断言 PASS `status=402 code=4029 used=1s/limit=1s`；`tests/smoke_billing.py:164-176` 的 `/__smoke__/quota` 增加 `daily_render_used_seconds`，经真实 `consume_daily_render` 注入已用时长——后端 Play start 预检顺序为每日额度 → 槽位 → 余额，只降 limit 时 used=0 使 `used >= limit` 不成立，4029 分支不可达）
- [x] 1.2 全量回归：`npm run smoke:backend` billing 48/48（证据：2026-12-11 命令输出 48/48 passed）

## 2. billing UI 选择器对齐

- [x] 2.1 读 `src/layouts/MainLayout.tsx` 确认当前管理员菜单按钮实际 DOM（证据：`src/layouts/MainLayout.tsx:250-262`，`nav.sp-rail` 内 `button.sp-rail__item[aria-haspopup="menu"]`；`tests/billing_backend_smoke.mjs` 两处与 `tests/billing_smoke.mjs` 两处选择器均改为 `nav.sp-rail button[aria-haspopup="menu"]`，与 membership 套件一致；mock 单套件复跑 1/1 PASS）
- [x] 2.2 「管理员菜单含钱包管理」断言 PASS（证据：2026-12-11 billing 48/48 中 `7.2 管理员菜单含钱包管理` PASS）

## 3. credentials assistant_models null 语义

- [x] 3.1 读后端 agent-config serializer/view 的 null 处理（证据：`apps/creation/serializers/agent.py:97-138` 校验 null 合法；`:221-240` update() PATCH 按档合并、null 删除该档、显式 `{}` 清空全部；`apps/creation/tests/test_agent_config_model_refs.py:335-350` 固化契约。结论：null = 删除档位，全部删除后 GET 回传 `{}`，不是保留 null 键）
- [x] 3.2 按契约结论执行三分支之一（后端 change / 前端断言修正 / 两边对齐），断言或后端 change 引用 serializer 证据（证据：按后端契约修正前端断言 `tests/credentials_backend_smoke.mjs:324-338` 期望 `{}`；前端无 `assistant_models` 消费 UI（grep 仅 mock 生命周期扫描引用），无需 UI 对齐）
- [x] 3.3 credentials 套件 58/58（或 blocked 记录 + 后端 change 名）（证据：2026-12-11 `npm run smoke:backend -- --test billing_backend_smoke -- --test credentials_backend_smoke` → credentials 58/58 passed；新增显式 `{}` 清空断言）

## 4. 收尾

- [x] 4.1 全量 `npm run smoke:backend` 6/6 通过（或 5/6 + blocked 注记）（证据：2026-12-11 全量 11/11 套件通过，3.6min——套件数已从 2026-12-06 的 6 套增至 11 套）
- [x] 4.2 `npm run gate` 无新增 FAIL（证据：2026-12-11 `npm run gate` PASS，仅存量原始色值 WARN：hex 150/92/18 文件、rgba 98/89/12 文件）
