# Tasks

## 1. 2xx 业务错误规整（frontend/api-client）

- [x] 1.1 `src/api/client.ts`：`envelopeFulfilled` 在 `code !== CODE_OK` 分支就地调用 `normalizeEnvelopeError` 并写回 `response.data`，再以 `AxiosError` reject；删除只写不读的 `__businessCode`；验证：`npx tsc -b` 通过
  - 2026-11-14 完成。注释同步说明「fulfilled 分支的 reject 不会回到同一拦截器的 rejected 分支」，避免后人再次误以为会统一规整。
- [x] 1.2 错误分支保留原有规整（`error.response.data` 归一），确认两条分支产出结构一致；验证：`getErrorMessage` 仍能取到 `detail` 与 `data.errors`
  - 2026-11-14 完成。`getErrorMessage` 未改动，仍按 `detail` → `errors` → 裸 `msg` 顺序提取。

## 2. 控制台按短剧隔离（frontend/generation-console）

- [x] 2.1 `src/pages/console/generation/GenerationConsolePage.tsx`：默认导出只读 `:playId`，渲染 `<GenerationConsoleWorkspace key={playId} playId={playId} />`；验证：`npx tsc -b` 通过
  - 2026-11-14 完成。原组件体整体移入 `GenerationConsoleWorkspace`，未改动内部逻辑与轮询参数。
- [x] 2.2 手测：`/console/3`（已自动弹过审核）→ `/console/5`（同为 PAUSED_AT_OUTLINE），确认第 5 部仍自动弹审核且不带上一部的弹窗状态
  - 2026-11-14 完成，已由 `tests/correctness_smoke.mjs` 的 `spa-switch-applied` + `switch-same-status-auto-review` 覆盖（mock 模式：`/console/4` 自动弹过审核 → SPA 切到现场造的第二部 PAUSED_AT_OUTLINE，断言仍自动弹审核）。
  - 负向对照：去掉 `key={playId}` 后该断言 FAIL，恢复后 PASS。

## 3. 审核弹窗无检查点时的页脚（frontend/review-redo）

- [x] 3.1 `src/pages/console/generation/ReviewModal.tsx`：`footer` 改为 `!reviewPoint ? null : (…)`，保留 `submit` 的 `!reviewPoint` 守卫；验证：`npx tsc -b` 通过
  - 2026-11-14 完成。注释说明 `undefined` 会触发 antd 默认页脚，防止被「简化」回去。
- [x] 3.2 手测：审核弹窗打开期间由另一会话把状态推进到 SCRIPTING，确认界面显示「当前没有待审核的检查点」且底部无「确定/取消」
  - 2026-11-14 完成，已由 `tests/correctness_smoke.mjs` 的 `external-advance-empty-state` + `external-advance-no-default-footer` 覆盖（mock 模式下用 `http.patch` 模拟另一会话推进状态）。
  - 负向对照：把 `footer` 改回 `reviewPoint && …` 后 `external-advance-no-default-footer` FAIL 并打印出 `取 消 / 确 定`，恢复后 PASS。

## 4. 质量门

- [x] 4.1 `npx tsc -b --force` exit 0
  - 2026-11-14 通过。
- [x] 4.2 `npm run lint`（oxlint）0 error
  - 2026-11-14 通过；保留既有 fast-refresh / exhaustive-deps / set-state-in-effect warning。
- [x] 4.3 `npm run build` 通过
  - 2026-11-14 通过。
- [x] 4.4 `openspec validate frontend-correctness-fixes` 通过
  - 2026-11-14 通过。

## 5. 回归冒烟（`tests/correctness_smoke.mjs`）

- [x] 5.1 mock 模式 Playwright 冒烟覆盖全部 5 条修复：`node tests/correctness_smoke.mjs` → **11/11 passed**（Edge headless，前置 `VITE_USE_MOCK=true` 的 dev server）
  - 覆盖：`console-4-auto-review` / `console-4-modal-closed` / `seed-second-paused-play` / `spa-switch-applied` / `switch-same-status-auto-review`（finding 4）、`external-advance-empty-state` / `external-advance-no-default-footer`（finding 5）、`preview-error-shown` / `preview-retry-refetches`（finding 1）、`channel-delete-entry` / `channel-delete-works`（finding 2）。
  - finding 3（2xx 业务错误规整）无法用 mock 触发：mock 适配器不产出「HTTP 2xx + code≠2000」的响应，属静态修复，仅由类型检查与代码审查保证。
- [x] 5.2 负向对照证明断言有效：回退 finding 1 与 finding 2 的修复 → 8/10（`preview-retry-refetches`、`channel-delete-entry` FAIL）；恢复 → 11/11。
  - 说明：`preview-retry-refetches` 的注入阈值按 StrictMode 调整——`main.tsx` 的 StrictMode 让挂载 effect 执行两次，首次打开会发 2 个请求，故前 2 次都注入失败，点「重试」后的第 3 次放行。
