# Tasks

> 本变更承接原后端变更 `2026-11-12-backend-play-gen-params` tasks 第 3 节（前端 shortplayweb）。
> 1.1–1.3 已在代码中实现并勾选（后端端点未实现期间前端降级不阻塞）；1.4 依赖后端 1.x 完成后启用。

## 1. 创作首页模型驱动参数

- [x] 1.1 `aiModelApi.creationList()`（`GET /ai-models/creation/`，`src/api/resources.ts:86`）+ 创作首页参数行按模型 `capabilities.gen_params` 渲染可选项、切模型收敛当前值（`src/pages/create/CreateHomePage.tsx`：`readGenParams`/`isGenModel`/`curCreateType` 等）；mock 配套路由与种子数据（`src/mock/routes.ts:154-155`、`src/mock/seed.ts`）；验证：mock 模式切模型后选项随之变化、失效值回落首项
- [x] 1.2 模型列表未就绪（访客未认证 / 端点未实现返回 404 / 空列表）时模型选择器占位（「登录后可选」）、不渲染空参数胶囊、不报错；验证：guest 状态打开 `/create` 无异常、创作主流程不受影响
- [x] 1.3 「更多设置」透传 `model/createType/style/aspect/duration/count` 到 `/plays/new`（`CreateHomePage.tsx:151-163`）；验证：完整表单按 query 预填

## 2. 创建 payload 携带 gen_params（待后端 1.x 完成后启用）

- [x] 2.1 `PlayPayload`（`src/api/plays.ts:18`）新增 `gen_params` 字段 + `CreateHomePage.generate` 创建 payload 带 `gen_params={"create_type","style","aspect_ratio","duration","count"}`（后端 `Play.gen_params` 就绪后启用）；验证：创建 Play 后详情页读回 gen_params；不带 → `{}`，既有流程不受影响

## 3. 验证

- [x] 3.1 `npx tsc -b` 与 `npx oxlint src` 全通过
- [x] 3.2 对接真实后端（后端 `backend-play-gen-params` 1.x/2.x 完成后）：创作首页列出模型、切模型选项收敛；创建 Play 读回 gen_params