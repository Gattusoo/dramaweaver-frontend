# Design

## Context

后端 `2026-11-14-backend-error-envelope-extra` 已让 `CustomJSONRenderer` 在错误响应中保留附加业务字段（顶层 `status` / `reason` / `content` / `revision`）。前端 `normalizeEnvelopeError()` 只展开 `body.data`，顶层附加字段仍被丢弃，导致 409 场景继续依赖回查/文案正则。

## Decisions

### D1：错误规整同时展开信封顶层附加字段

`normalizeEnvelopeError(body)` 改为：`{ detail: body.msg, ...dataFields, ...topLevelExtras }`，其中 `topLevelExtras` 为信封顶层除 `code` / `msg` / `data` 外的键。`data` 为对象时继续展开（保留 `data.errors`）；`data` 为 `null` 时不贡献字段；`detail` 后写，任何同名字段不覆盖它。

- **理由**：后端契约就是顶层透传；前端解封层不应再做二次裁剪。`code` / `msg` / `data` 是信封固定键，排除后不会污染调用方。
- **替代**：在三个调用点各自读原始 `error.response.data`（被否——每个调用点都要绕过规整层，且容易漏）。

### D2：响应体优先，回查只作兜底

`MemoryPanel` 与 `ProposalCard` 保持现状：先读响应体的 `content` / `revision` / `status`，缺失才回查资源。D1 打通后，真实后端走响应体路径；mock 与旧后端仍走回查。

- **理由**：避免额外请求与窗口期竞态；兜底保证向后兼容。

### D3：预算分流以 `reason` 为准，文案正则降级

`useAssistantSession.send` 先判断归一化错误体的 `reason === "budget_exceeded"`，缺失时保留 `/费用|预算/` 正则兜底。

- **理由**：文案会随产品措辞变化，语义标记稳定；正则兜底覆盖旧后端/mock。

### D4：skip_specs

本变更只调整前端消费层实现细节，行为语义已由后端契约与既有前端能力覆盖，不新增主 spec requirement（与 `frontend-assistant-p1-p2-consumption` 的处理一致）。

## Risks / Trade-offs

- [错误体意外带大量顶层字段] → 仅影响错误对象形状，`getErrorMessage` 仍读 `detail`；无渲染路径直接依赖未知字段
- [附加字段与 `detail` 同名] → `detail` 最后写入，`msg` 语义不被覆盖
- [旧后端无附加字段] → 回查/正则兜底保持，行为不变

## Verification

- `npx tsc -b`、`npx oxlint src`
- mock：提案 409 STALE、记忆 409 冲突、预算 409 三场景仍正确
- 真实后端：`reason` / `status` / `content` / `revision` 出现在归一化错误体，且不再触发回查（可在隔离冒烟脚本中断言请求次数）
