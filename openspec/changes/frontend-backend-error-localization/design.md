# Design: 后端英文错误文案中文化兜底

## D1 位置

放在 `src/api/client.ts`：这里是所有 API 错误的归一化出口，三个文案函数（`getErrorMessage` / `flowErrorMessage` / `billingErrorMessage`）都在同一文件，避免各页面重复实现。

## D2 匹配规则

1. 非字符串 / 空白 → 返回调用方 fallback。
2. 含 CJK 字符 → 原样返回（已是中文，可能夹带 TTS / AI 等缩写）。
3. 命中已知模式表 → 返回对应中文（支持带捕获组的动态文案，如长度限制）。
4. 未命中但含拉丁字母 → 返回调用方 fallback，不把英文泄漏到界面。

匹配表只收录 DRF / SimpleJWT / Django 的**默认**文案，不做模糊翻译；新增文案必须补测试。

## D3 接入点

- `getErrorMessage`：`errors` 字段首条、信封 `detail`、裸 `msg` 三处。
- `flowErrorMessage`：blocker 首条 message 与 `detail`。
- `billingErrorMessage`：余额不足 / 并发上限的 `detail`。
- `ScriptDraftModal`：版本冲突、场景删除冲突、保存/导入失败中直接使用 `info.detail` 的路径。

## D4 测试

`tests/error_message_smoke.mjs` 覆盖：登录凭据错误、未登录、token 失效、权限、字段校验、带参数的长度限制、中文透传、未知英文回退 fallback、非字符串输入。
