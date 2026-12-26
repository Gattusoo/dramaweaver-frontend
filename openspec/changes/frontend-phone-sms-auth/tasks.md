# Tasks

> 验收口径（2026-12-25 补）：每条顶层任务至少一条可判定的 `验收：`（命令/断言/截图/真实后端记录）；三态口径为 mock 验证 / 真实后端验证 / 未验证；blocked 写明原因 + owner + 下次验收条件；`[x]` 必须有仓库内证据。

- [x] 1.1 新增短信发送/手机登录 API 类型与封装。
  - 验收：`src/types/api.ts` 含 `SendSmsCodePayload`/`SendSmsCodeResponse`/`PhoneLoginPayload`；`src/api/auth.ts` 暴露 `sendSmsCode`（POST `/auth/sms/send/`）与 `phoneLogin`（POST `/auth/sms/login/`）；`npx tsc -b` 通过。
- [x] 1.2 实现手机号、验证码校验，60 秒倒计时和提交/错误状态。
  - 验收：`src/components/auth/AuthForms.tsx` 校验 11 位手机号与 6 位数字验证码；发送成功后按钮显示 `Ns 后重发` 倒计时（`result.retry_after || 60`）；提交中 loading、错误在卡片内展示且不清空手机号；mock 走查 `tests/auth_walkthrough.mjs` 通过（截图 `test-results/auth/phone.png`）。
- [x] 1.3 登录卡支持手机号与账号密码切换；手机号自动注册，移除独立账号注册入口。
  - 验收：`src/components/auth/AuthContent.tsx` 提供「手机号登录 / 账号登录」tab 切换；`RegisterForm` 已移除（`AuthForms.tsx` 注释与导出确认）；mock 下 `13800138000` + `123456` 登录成功并关闭浮层（`tests/auth_walkthrough.mjs`；截图 `test-results/auth/phone.png`、`test-results/auth/login.png`）。
- [x] 1.4 mock 增加短信路由，移除二维码 UI。
  - 验收：`src/mock/routes.ts` 含 `POST /auth/sms/send/` 与 `POST /auth/sms/login/`（固定验证码 `123456`，非法手机号 400）；登录卡无二维码 UI（`AuthModal.tsx`/`AuthContent.tsx` 当前仅手机号/账号两 tab）。
- [x] 1.5 类型检查、构建、浏览器验证手机号登录和账号密码登录流程。
  - 验收：`npx tsc -b`、`npm run build` 通过；mock 走查 `tests/auth_walkthrough.mjs` 覆盖手机号登录成功与账号登录错误校验（截图 `test-results/auth/real-login-error.png`，2026-12-03）。
- [ ] 1.6 后端真实短信接口上线后执行联调验收。
  - 验收：后端真实短信端点（`POST /api/auth/sms/send/`、`/api/auth/sms/login/`）上线后，隔离 Django 跑通发送验证码 + 首次手机号登录自动建号 + 已有账号登录，落日志并更新 `evidence.md`；不得用 mock 结果代替。
  - blocked（2026-12-25 复核）：原因——后端真实短信接口未上线（后端 change `2026-11-27-backend-phone-sms-auth` 仍 active，见 `docs/engineering/reference/backend-frontend-alignment.md` §6）；owner：后端；下次验收条件：后端短信端点上线并可用后执行隔离真实后端联调。
