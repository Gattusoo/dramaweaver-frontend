# Gate 报告：frontend-backend-error-localization

**范围**：后端英文错误文案中文化兜底——`localizeBackendMessage` 接入 `getErrorMessage` / `flowErrorMessage` / `billingErrorMessage` 与 `ScriptDraftModal` 裸 detail 路径。
**验证状态**：mock 通过 / 真实后端通过（历史真实 HTTP 截图）/ 视觉 N/A（无 UI 结构改动）
**review**：首轮独立 code-reviewer：阻断（minor 4：blocker 列表/4003/实时错误路径绕过本地化、非字符串测试缺失、真实后端仅登录路径、新 capability 缺 Purpose）。修复后复审：**通过**（2026-12-11）；findings 与修复见 `test-results/review-complete-changes-2026-12-11.md`
**变更文件**：`src/api/client.ts`、`src/components/creator-flow/ScriptDraftModal.tsx`、`src/components/creator-flow/CreatorFlowPanel.tsx`、`src/hooks/useAssistantRealtime.ts`、`src/hooks/useAssistantSession.ts`、`tests/error_message_smoke.mjs`、`scripts/smoke_mock.mjs`；spec delta 含 `## Purpose`
**契约**：DRF / SimpleJWT / Django 默认英文文案 → 中文；含 CJK 原样透传；未知英文回退调用方 fallback；不新增端点/字段。
**测试**：
- `npm run gate -- --change frontend-backend-error-localization --require-complete --require-evidence`（2026-12-11）：exit 0，无 errors；WARN 仅既有全局告警（complete 未归档 / 原始色值，归档后前者消失）
- `npm run gate:full`（2026-12-11）：tsc / lint / build / 索引回归 / openspec validate 全通过；仅既有 WARN
- mock smoke（2026-12-11）：PASS 8/8（含 `tests/error_message_smoke.mjs` 15/15，158.6s）
- 真实后端：`test-results/auth/real-login-error.png`（2026-12-03，真实后端 + 真实 HTTP，登录失败显示「用户名或密码错误」）；`npm run smoke:backend -- --test creator_flow_backend_smoke` 51/51（2026-12-11，隔离 Django + 临时 sqlite + stub Celery）
**同类扫描**：三个错误出口均接入；`ScriptDraftModal` 的版本冲突、场景删除冲突、保存/导入失败四处裸 detail 路径已替换。
**未完成 / 风险**：无。
**下一步**：归档（normal，创建 `frontend/error-message-localization` capability）。
