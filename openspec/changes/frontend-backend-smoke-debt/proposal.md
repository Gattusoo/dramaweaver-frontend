# Proposal: 修复真实后端 smoke runner 暴露的 3 项既有断言债

## Why

2026-12-06 新增统一真实后端 runner（`npm run smoke:backend`，`scripts/smoke_backend_runner.mjs`）后，全量 6 套件中 2 套共 3 个断言失败。这 3 项失败与 runner 本身无关（runner 已通过 4/6 套件全绿验证，且"失败时正确失败"也是验证的一部分）——它们是**预先存在的真实分歧**，以前只有手工拼 3 个命令逐套件跑才能发现，因此长期处于"没人知道"状态。

失败明细（第一轮全量运行，2026-12-06）：

1. `billing_backend_smoke.mjs`「7.1 每日额度 start 预检：HTTP 402 + code=4029」——实得 `402 + 4001/insufficient_points`。定位：前一步「管理员清零余额」把钱包清空后，额度预检被余额预检先拦截；期望 4029 前应先充值。测试顺序缺陷。
2. `billing_backend_smoke.mjs`「7.2 管理员菜单含钱包管理」——UI 断言用 `.sp-rail__item[aria-haspopup="menu"]` 选择器，与当前 MainLayout DOM 不匹配（membership 套件同意图断言用 `nav.sp-rail button[aria-haspopup="menu"]` 且通过）。MainLayout 改版后套件选择器未同步。
3. `credentials_backend_smoke.mjs`「接线 1.1 null 清档成功（回退单档语义）」——PATCH `assistant_models: {small: null, medium: null}` 返回 200，但 GET 回读非 null。后端对 null 的 PATCH 处理与断言的"回退单档"语义存在分歧，**需先核后端 serializer 确认哪边是契约**，再决定改前端断言或落后端 change。

## What Changes

- 修 1：调整 `billing_backend_smoke.mjs` 额度预检段——测 4029 前先给钱包充值（复用套件内 adjust 端点），保证触发的是额度预检而非余额预检；测完恢复额度（套件已有 `/__smoke__/quota` 恢复逻辑）。
- 修 2：`billing_backend_smoke.mjs` UI 断言选择器与 membership 套件对齐（`nav.sp-rail button[aria-haspopup="menu"]`）；断言意图不变。
- 修 3：先读后端 `agent-config` serializer/view 的 null 处理确认契约；若后端语义为"null 即清档"，属后端 bug → 落后端 `openspec/changes/`，前端只留依赖注记；若后端语义为"null 忽略/回退默认档"，改前端断言与 AgentConfig 设置页行为对齐。

## Non-goals

- 不改 runner 本身（已验证）。
- 不动 4 个已通过套件。
- 不把 4029/4001 的**预检顺序**当作后端缺陷处理（余额先于额度拦截是合理实现，缺陷在测试顺序）。

## 影响范围

- `tests/billing_backend_smoke.mjs`（修 1、修 2）
- `tests/credentials_backend_smoke.mjs`（修 3，视后端契约核验结果）
- 可能新增后端 change：`D:\pythonproject\ShortPlayGenerating\openspec\changes\`（修 3 的后端分支）

## 验收判据

- `npm run smoke:backend` 全量 6/6 套件通过（或修 3 判定为后端债时：5/6 通过 + credentials 套件该断言按真实契约修正/标注 blocked，附后端依据）。
- 修 3 的结论必须引用后端 serializer/view 的具体代码路径作为契约证据。
