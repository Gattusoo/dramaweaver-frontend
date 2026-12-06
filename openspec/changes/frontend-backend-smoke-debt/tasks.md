# Tasks: frontend-backend-smoke-debt

> 证据要求：每个 [x] 必须附命令结果 / 截图路径 / 后端代码引用。跑不了写 blocked + 原因。

## 1. billing 4029 预检顺序修复

- [ ] 1.1 调整 `tests/billing_backend_smoke.mjs`：清零余额断言（4001）保留；额度预检段前先 adjust 充值 5 分；4029 断言改为可触达路径（证据：`npm run smoke:backend -- --test billing_backend_smoke` 该断言 PASS）
- [ ] 1.2 全量回归：`npm run smoke:backend` billing 48/48（证据：命令输出）

## 2. billing UI 选择器对齐

- [ ] 2.1 读 `src/layouts/MainLayout.tsx` 确认当前管理员菜单按钮实际 DOM（证据：源码行引用），修正 `.sp-rail__item` 选择器与实际 DOM 一致
- [ ] 2.2 「管理员菜单含钱包管理」断言 PASS（证据：同 1.1 输出）

## 3. credentials assistant_models null 语义

- [ ] 3.1 读后端 agent-config serializer/view 的 null 处理（证据：后端文件:行），明确契约属于清档/忽略/回退哪一种
- [ ] 3.2 按契约结论执行三分支之一（后端 change / 前端断言修正 / 两边对齐），断言或后端 change 引用 serializer 证据
- [ ] 3.3 credentials 套件 57/57（或 blocked 记录 + 后端 change 名）（证据：命令输出 / change 路径）

## 4. 收尾

- [ ] 4.1 全量 `npm run smoke:backend` 6/6 通过（或 5/6 + blocked 注记）
- [ ] 4.2 `npm run gate` 无新增 FAIL
