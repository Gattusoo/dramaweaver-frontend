# Proposal: 积分钱包与计费前端消费

## Why

后端 `2026-11-16-backend-billing-wallet` 已完成（`openspec list` 显示 ✓ Complete）：新增钱包、只追加流水、注册赠金、管理员发放、并发/每日时长限额、402 业务码 `4001` / `4029`，以及降级链的 `source` / `price_points`。前端目前没有任何钱包、流水、充值占位或计费错误提示；真实后端下余额不足只会落成通用错误，用户看不到余额与扣费去向。

## What Changes

- **钱包与流水**：新增 `/wallet` 页，展示余额（接口返回整数分，界面按 ¥ 或积分换算展示）与只追加流水（类型 grant/hold/settle/refund/adjust/fee、金额、引用、余额快照），支持分页/空态。
- **充值占位**：本期后端无支付集成，只做说明与联系管理员入口，不伪造充值成功。
- **计费错误提示**：生成、助手发送、发布等受限动作识别 HTTP 402 + 业务码 `4001`（积分不足，带 `reason/needed/balance`）与 `4029`（每日渲染时长用完），给出可操作文案；不误报为网络错误，不自动重试。
- **管理员钱包**：`GET /api/admin/wallets/` 列表与 `POST /api/admin/wallets/{user}/adjust/` 调整（金额 ±分、`note` 必填），提交前明确提示会写审计。
- **降级链单价**：消费节点 `source ∈ {platform, credential}` 与 `price_points`，在供应商/配方降级链标注“平台按量 / 我的渠道服务费”；后端响应未提供时标注未验证，不伪造。
- **类型、mock 与验证**：补 Wallet/WalletEntry/AdminWallet 类型、mock 路由与 402/403/429 回归；后端已完成，真实后端联调可直接进行。

## Non-goals

- 不做支付集成、充值下单/回调、发票或团队分账。
- 不做存储计费结算（后端第二期）。
- 不改 `assistant_budget` 的 ¥ 语义（会话预算与账户余额正交）。
- 不在前端重算后端计费；前端只展示与提示。

## Capabilities

### New Capabilities

- `frontend/billing-wallet-consumption`：钱包/流水展示、计费错误提示、管理员发放、降级链单价与来源标注。

## Impact

- **前端**：`src/types/models.ts`、新增 `src/api/wallet.ts`、新增钱包页、`src/api/client.ts`（错误码映射）、`src/pages/console/ai-providers/*` 与 `FailoverChain`（来源/单价）、`src/mock/*`、`src/router/index.tsx`、`src/layouts/MainLayout.tsx`。
- **后端参考**：`ShortPlayGenerating/openspec/changes/2026-11-16-backend-billing-wallet`（已完成、未归档）；端点与错误码见后端 `docs/API.md` 0.1 / 1 节。
- **依赖**：`frontend-play-membership-consumption`（属主计费身份）与 `frontend-user-credentials-consumption`（source/凭证）同批联调。

## 真实后端验收与后端反馈（2026-11-25）

- 隔离 Django（临时 sqlite、memory store、stub Celery、`ENABLE_BILLING_HOLD=true`）+ 本机 Edge：`tests/billing_backend_smoke.mjs` **43/43 passed**；mock `tests/billing_smoke.mjs` **31/31 passed**。
- 已验证：注册赠金、hold→settle/refund、余额不足不产生 hold、每日额度 FAILED、助手 402、管理员列表/adjust/审计/403、UI 钱包/控制台提示/门禁。
- 契约偏差已回写后端规划（只写文档，未改后端代码）：`ShortPlayGenerating/openspec/changes/2026-11-25-backend-billing-error-contract-alignment`——402 默认 4001 + needed/balance、4029 同步发射、start 预检不迁移、AIProvider 暴露 `service_fee_per_call`、adjust 中文校验。前端已按 reason/失败任务前缀兼容，后端落地后无需改动。
