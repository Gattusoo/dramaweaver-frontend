# Tasks

> 后端 `2026-11-16-backend-billing-wallet` 已完成；本变更只做前端消费。金额单位以后端为准：接口一律返回整数分，前端负责换算显示。
>
> **实施完成（2026-11-25）**：22/22 勾选。mock 冒烟 31/31（`tests/billing_smoke.mjs`）、真实后端验收 43/43（`tests/smoke_billing.py` + `tests/billing_backend_smoke.mjs`，隔离 Django + 临时 sqlite，`ENABLE_BILLING_HOLD=true`）。真实后端契约偏差已逐条记录并回写后端规划：`ShortPlayGenerating/openspec/changes/2026-11-25-backend-billing-error-contract-alignment`（validate 通过，待后端实现）。

## 1. 类型与 API

- [x] 1.1 `src/types/models.ts` 新增 `Wallet`（balance 分）、`WalletEntry`（type/amount/ref/balance_after/created_at/status/expires_at）、`WalletEntryType`（grant/hold/settle/refund/adjust/fee/meter）、`WalletEntryStatus`；新增 `WalletAdjustPayload` / `WalletAdjustResult` 与降级链 `ProviderSource` / `FailoverNodePricing`。
- [x] 1.2 新增 `src/api/wallet.ts`：`walletApi.my()` → `GET /wallet/`，`adminList()` → `GET /admin/wallets/`（`fetchAll` 翻页），`adjust(user, {amount, note})` → `POST /admin/wallets/{user}/adjust/`；管理员入口仅在 `is_platform_admin` 时渲染。
- [x] 1.3 `src/api/client.ts` 计费错误识别：`billingErrorOf` 同时识别 `reason="insufficient_points"`、`code 4001`、HTTP 402（并保留顶层 `needed`/`balance`）；`4029`/`reason=daily_render_*` 先于通用 402 判定；`409 + quota_exceeded` 独立分类。`normalizeEnvelopeError` 保留信封 `code`（4003 与未来 4001/4029 都依赖它）。验证：mock 402/4029 分流通过；真实后端 402 `code=4000` 仍按 `reason` 识别。

## 2. 钱包页

- [x] 2.1 新增 `/wallet` 页面与用户菜单入口（非管理员可访问）：余额卡 + 流水表（时间/类型/金额/余额快照/引用备注），>20 条分页、空态、刷新/重试。
- [x] 2.2 金额显示：分 → ¥（÷100，两位小数）并标注「积分为分」口径；hold/fee/负 adjust 用减号与危险色，grant/settle/refund 成功色；整数分换算无浮点误差。
- [x] 2.3 充值占位 Alert「暂未接入在线充值，请联系平台管理员发放」，无假充值按钮（冒烟断言按钮数为 0）。
- [x] 2.4 未登录访问 `/wallet` 自动打开现有按需登录浮层（`openAuth('scan','/wallet')`）并提供登录按钮；全局 401 拦截不变。

## 3. 计费错误提示

- [x] 3.1 同步写操作（助手发送、启动、重做、发布等）捕获计费错误：`BillingErrorContent` 展示「积分不足，需要 X 分，当前余额 Y 分，请充值后重试」+「查看钱包」入口，不自动重试。**契约偏差**：真实后端 402 落 `code=4000` 且不带 `needed`/`balance`，前端改按 `reason` 识别并直接展示后端 detail（含「需 X 分，余额 Y 分」）；字段补齐后无需改前端。
- [x] 3.2 每日渲染额度：`4029` / `reason=daily_render_*` 展示「今日渲染时长额度已用完…」，不落成积分不足（mock 402+4029 覆盖）。**契约偏差**：真实后端每日额度只发生在 pipeline 异步派发（202 + FAILED TaskRecord），不会返回 402/4029；控制台以 FAILED 任务横幅 + 任务表 `BillingFailureTag` 提示，真实后端冒烟验证该路径。
- [x] 3.3 计费拒绝不进入假运行态：助手 402 后无 typing/无自动重试按钮（冒烟断言）；生成拒绝以 FAILED 任务呈现，不调用成功 toast；在途任务不受影响。生成/预览/发布的 FAILED 任务由 `billingFailureHint` 识别「钱包余额不足 / 每日渲染时长 / 并发槽位已满」前缀，控制台 Alert 与任务表 `BillingFailureTag` 双处提示；启动成功 toast 改为「已提交启动，请在生成控制台查看任务状态」，不再冒充任务成功。

## 4. 管理员钱包

- [x] 4.1 `/admin/wallets` 页：钱包列表（用户/余额/近期流水/最近变动/操作），仅 `is_platform_admin` 可见入口；普通用户直达显示「仅平台管理员可访问」，真实 403 单独提示「无权限」而非空表。
- [x] 4.2 adjust 表单：`InputNumber` 整数分、可正负、`precision={0}`；amount=0 与缺 note 前端校验；提交前提示「会写入 adjust 流水与审计日志」；成功后刷新列表并展示新余额（mock 6800→7300、真实 1000→1500 均验证）。
- [x] 4.3 错误按后端文案展示：字段校验 `data.errors` 优先于信封笼统 detail（`getErrorMessage` 调整）；403 无权限、404 未知用户、400 校验分别验证；真实后端缺 note 的英文 DRF 文案已记入后端反馈（中文 error_messages）。

## 5. 降级链来源与单价

- [x] 5.1 新增 `FailoverSourceTag`：由 AIProvider `visibility` 推导 `platform` →「平台按量计价」、`custom` →「我的渠道」；节点带 `price_points` 时显示费率，缺失时显示「服务费率未提供」，不猜 0。
- [x] 5.2 在 `FailoverChain`（配方页）与 `ProviderCard`（供应商页）标注来源；`price_points` 未当作已确认扣费。**未验证项**：真实后端 `annotate_chain_with_source` 未接消费端点，`ai-providers`/`agent-configs` 响应无 source/price_points（冒烟断言）；已回写后端 `2026-11-25-backend-billing-error-contract-alignment`（AIProvider 暴露 `service_fee_per_call`）。
- [x] 5.3 来源映射收敛在 `FailoverSourceTag` 的 `sourceOfProvider` 单点，供 `frontend-user-credentials-consumption` 复用，未出现第二套 source 映射。

## 6. Mock 与自动验证

- [x] 6.1 `src/mock/billing.ts` 覆盖 `/wallet/`、`/admin/wallets/`、`/admin/wallets/{user}/adjust/`；`billingReject` 注入 402/4001（含 needed/balance）、402/4029、409 quota；403/404/400 + `data.errors`；mock 用户与登录联动，`setUser/setBalance/setDailyExhausted` 供测试控制。
- [x] 6.2 浏览器回归 `tests/billing_smoke.mjs`（mock + Playwright/Edge）**31/31 passed**：钱包余额/流水/空态/充值占位、用户菜单、管理员列表/adjust/校验/403、生成 402/4029、助手 402 无运行态、来源标签、普通用户门禁。质量门：`npx tsc -b --force` exit 0、`npm run lint` exit 0（仅既有 warning）、`npm run build` ✓；membership 既有回归 19/19 + 45/45。

## 7. 真实后端验收

- [x] 7.1 真实后端：注册赠金 1000 分；生成任务 hold → settle 差额退回 / 整额退回；余额不足不产生 hold；每日额度落 FAILED 任务；助手 402 `reason=insufficient_points` 且无用户消息/running。
  - 2026-11-25 复测（后端 `2026-11-25-backend-billing-error-contract-alignment` 已实现）：余额不足 start 预检 **402/code=4001**（顶层 needed/balance），Play 保持 **DRAFT**、不建 TaskRecord、无 hold；每日额度 start 预检 **402/code=4029**；异步渲染仍 202 + FAILED「每日渲染时长超限」；助手 402 code=4001 + needed/balance；adjust 缺/空 note「请填写调整原因」、非整数「调整额必须为整数」。原先记录的契约偏差均已关闭。
- [x] 7.2 真实后端：管理员钱包列表（分页）与 adjust 落 adjust 流水 + `wallet_adjust` 审计；普通用户 adjust 403、未知用户 404、amount=0/缺 note 400；UI 管理员列表/adjust/审计回显、普通用户门禁与菜单隐藏均通过。
- [x] 7.3 `price_points`/`source` 未由消费端点暴露 → 标为**未验证**，未用 mock 冒充验收；已回写后端 `2026-11-25-backend-billing-error-contract-alignment`（spec delta：AIProvider 读回 `service_fee_per_call`）。
  - 2026-11-25 复测：`service_fee_per_call` 已由 AIProvider 读回（credentials 验收 57/57 覆盖 platform=null/custom=5）；`source`/`price_points` 仍未进入消费端点，继续标未验证。
- 证据：`tests/smoke_billing.py`（隔离 Django：临时 sqlite、memory store、stub Celery、共享模式、hold 开启、注册赠金 1000、每日额度起始 3600s 并由 `POST /__smoke__/quota` 动态降到 1s）+ `tests/billing_backend_smoke.mjs` **48/48 passed**（2026-11-25 后端修复后复测）。

## 8. 进度同步

- [x] 8.1 已更新 `openspec/PROGRESS.md`（billing 22/22、测试计数、真实后端发现、后端变更行、下一步）；本变更 `skip_specs`，未改主 spec。后端两件套：membership 缺陷 `2026-11-25-backend-play-member-reaccept-unique`、billing 契约 `2026-11-25-backend-billing-error-contract-alignment`，均 validate 通过。