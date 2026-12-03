# Tasks: 后端英文错误文案中文化兜底

## 1. 实现

- [x] 1.1 `src/api/client.ts` 新增 `localizeBackendMessage`，收录 DRF / SimpleJWT / Django 默认英文文案
  - 证据：`tests/error_message_smoke.mjs` 11/11；含 CJK 透传与未知英文回退断言
- [x] 1.2 `getErrorMessage` / `flowErrorMessage` / `billingErrorMessage` 三个出口接入
  - 证据：`src/api/client.ts` 对应分支均调用 `localizeBackendMessage`
- [x] 1.3 `ScriptDraftModal` 裸 `detail` / blocker message 路径改为统一本地化
  - 证据：版本冲突、场景删除冲突、保存/导入失败四处已替换

## 2. 测试与证据

- [x] 2.1 新增 `tests/error_message_smoke.mjs` 并加入核心套件
  - 证据：`node scripts/smoke_mock.mjs --test error_message_smoke.mjs` PASS；`npm run smoke` PASS 8/8（160.0s）
- [x] 2.2 `npm run gate:full` 通过
  - 证据：tsc / lint / build / openspec validate 全通过（仅既有 WARN）
- [x] 2.3 真实后端登录页验证
  - 证据：`test-results/auth/real-login-error.png` 显示「用户名或密码错误」（真实后端 + 真实 HTTP）
