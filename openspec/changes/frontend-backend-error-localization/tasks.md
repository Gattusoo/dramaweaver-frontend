# Tasks: 后端英文错误文案中文化兜底

## 1. 实现

- [x] 1.1 `src/api/client.ts` 新增 `localizeBackendMessage`，收录 DRF / SimpleJWT / Django 默认英文文案
  - 证据：`tests/error_message_smoke.mjs` 15/15；含 CJK 透传、未知英文回退、非字符串输入断言
- [x] 1.2 `getErrorMessage` / `flowErrorMessage` / `billingErrorMessage` 三个出口接入
  - 证据：`src/api/client.ts` 对应分支均调用 `localizeBackendMessage`
- [x] 1.3 `ScriptDraftModal` 裸 `detail` / blocker message 路径改为统一本地化
  - 证据：版本冲突、场景删除冲突、保存/导入失败四处已替换
- [x] 1.4 review 修复（2026-12-11）：blocker 列表逐条本地化、4003 冻结 toast、实时中断错误、会话 error 事件统一走 `localizeBackendMessage`
  - 证据：`ScriptDraftModal.tsx:406`、`CreatorFlowPanel.tsx:480`、`client.ts:295`、`useAssistantRealtime.ts:251`、`useAssistantSession.ts:162`；`tests/error_message_smoke.mjs` 非字符串断言

## 2. 测试与证据

- [x] 2.1 新增 `tests/error_message_smoke.mjs` 并加入核心套件
  - 证据：`node scripts/smoke_mock.mjs --test error_message_smoke.mjs` PASS 15/15；`npm run smoke` PASS 8/8（160.0s）
- [x] 2.2 `npm run gate:full` 通过
  - 证据：tsc / lint / build / openspec validate 全通过（仅既有 WARN）
- [x] 2.3 真实后端验证：登录页错误文案 + creator flow 隔离后端回归
  - 证据：`test-results/auth/real-login-error.png` 显示「用户名或密码错误」（真实后端 + 真实 HTTP，2026-12-03）；`npm run smoke:backend -- --test creator_flow_backend_smoke` 51/51（2026-12-11，隔离 Django + 临时 sqlite + stub Celery）
