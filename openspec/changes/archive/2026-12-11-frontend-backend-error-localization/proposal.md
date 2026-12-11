# Proposal: 后端英文错误文案中文化兜底

## Why

真实联调时发现：后端 `LANGUAGE_CODE="en-us"`，DRF / SimpleJWT 的默认错误文案是英文，前端直接展示会给中文界面用户看到 `No active account found with the given credentials.` 之类的原文。

这不是单个页面的问题，而是所有走 `getErrorMessage` / `flowErrorMessage` / `billingErrorMessage` 的错误展示面。逐个页面改文案无法覆盖，也容易漏。

## What Changes

- 在 `src/api/client.ts` 新增集中式 `localizeBackendMessage(text, fallback)`：
  - 只翻译已知的 Django / DRF / SimpleJWT 默认英文文案；
  - 已含中文的消息原样返回（可能夹带 TTS / AI 等英文缩写）；
  - 未识别的英文不直出，回退到调用方的中文 fallback。
- 三个错误文案出口统一接入：`getErrorMessage`、`flowErrorMessage`、`billingErrorMessage`。
- `ScriptDraftModal` 中绕过统一出口的裸 `info.detail` / `info.blockers[0].message` 改为 `localizeBackendMessage` / `flowErrorMessage`。
- 新增 `tests/error_message_smoke.mjs`（11 条断言），并加入 `scripts/smoke_mock.mjs` 核心套件。

## Non-goals

- 不引入 i18n 框架，不做多语言切换。
- 不修改后端 `LANGUAGE_CODE`，不改后端 `.py`；后端返回中文时前端原样透传。
- 不翻译业务错误码语义（4001 / 4029 / 4003 等仍由既有逻辑处理）。

## 影响范围

- `src/api/client.ts`
- `src/components/creator-flow/ScriptDraftModal.tsx`
- `tests/error_message_smoke.mjs`（新增）
- `scripts/smoke_mock.mjs`

## 验证

- `node scripts/smoke_mock.mjs --test error_message_smoke.mjs`
- `npm run smoke`（核心套件含本测试）
- `npm run gate:full`
- 真实后端登录页截图：`test-results/auth/real-login-error.png`（显示「用户名或密码错误」）
