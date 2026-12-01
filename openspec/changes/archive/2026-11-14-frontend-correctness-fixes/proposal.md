# Proposal

## Why

2026-11-14 的全量只读代码审查（`/code-review max`）确认了三处可复现的行为缺陷：统一信封在 HTTP 2xx 返回业务错误时没有被规整，调用方读不到 `detail` / `status` / `errors`；生成控制台只换 `:playId` 参数时不重建组件，上一部短剧的弹窗状态会泄漏到下一部；审核弹窗在状态被外部推进后会把页脚退化成 antd 默认的「确定/取消」。三者都已有代码修复，但主 spec 里没有对应约束，回归时无据可依。

## What Changes

- `src/api/client.ts`：`envelopeFulfilled` 在 2xx 业务错误分支就地调用 `normalizeEnvelopeError` 写回 `response.data` 后再 reject（fulfilled 分支的 reject 不会回到同一拦截器的 rejected 分支），并删除只写不读的 `__businessCode`。
- `src/pages/console/generation/GenerationConsolePage.tsx`：拆出 `GenerationConsoleWorkspace` 并以 `key={playId}` 挂载，切换短剧时重建自动弹审核记录、审核/重做弹窗开关等视图状态。
- `src/pages/console/generation/ReviewModal.tsx`：`footer` 由 `reviewPoint && (…)` 改为 `!reviewPoint ? null : (…)`，无检查点时不再渲染 antd 默认页脚；`submit` 的 `!reviewPoint` 守卫保留。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `frontend/api-client`：响应拦截器新增「2xx 业务错误就地规整」约束，使调用方始终能读到 `detail` / `status` / `errors`。
- `frontend/generation-console`：新增「控制台按短剧隔离状态」约束，切换 `:playId` 时不得沿用上一部短剧的视图状态。
- `frontend/review-redo`：审核检查点界面新增「状态被外部推进后不得出现默认确认页脚」约束。

## Impact

- **代码**：`src/api/client.ts`、`src/pages/console/generation/GenerationConsolePage.tsx`、`src/pages/console/generation/ReviewModal.tsx`
- **行为**：仅修正错误路径与跨短剧切换路径；成功路径、请求参数、后端接口均不变
- **未纳入本次 change 的同类修复**（无对应主 spec，或属于其它未归档 change 的能力）：
  - `ProposalPreviewModal` 预览失败后「重试」不重新请求 → 归 `frontend-assistant-p0-consumption`（该能力尚无主 spec）
  - 发布渠道删除入口缺失 → 发布渠道管理尚无主 spec
  - `aiProviderApi.remove` 无 UI 入口 → 供应商管理尚无主 spec
  - 登出逻辑抽成 `useLogout` → 纯重构，不改变可观察行为
