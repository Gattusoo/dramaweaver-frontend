# Design

## 背景与目标

创作首页（即梦范式）：用户先选模型，其余参数（创作类型/画面风格/画面比例/时长/数量）的可选项**由该模型的 `capabilities.gen_params` 决定**（选不同模型，可选项不同）。后端 `backend-play-gen-params` 提供创作者可读端点与 `Play.gen_params` 字段，本变更承接前端对接（原后端变更 tasks 3.1–3.4）。

## D1：选项由模型驱动，缺键回退默认

`readGenParams(m)`（`CreateHomePage.tsx:47-50`）从模型 `capabilities.gen_params` 读取 `create_types/styles/aspects/durations/count`，键缺省时与 `FALLBACK_GEN` 合并（兜底默认集合），保证模型未声明时不至于无选项。`isGenModel` 只列有 `gen_params` 的生成类模型。`count` 用 `Math.min` 收敛到模型上限。

## D2：切模型收敛当前值

各参数当前值在渲染时按**当前选中模型**的可用集合收敛：不在其列表就回落该模型首项（`curCreateType` 等，`CreateHomePage.tsx:89-93`）。不保存失效值、不污染其它模型的选择。

## D3：端点不可用降级，不阻塞创作

模型列表来自 `GET /ai-models/creation/`（进页面即拉，访客也要看到选项）。端点未实现 / 未认证 / 空列表时：模型选择区占位（「登录后可选」）、不渲染空参数胶囊、不报错；创作主流程（输梗概 → 创建 → 启动流水线）不依赖模型列表。mock 模式由 `src/mock/routes.ts:154-155` 提供按 `capabilities.gen_params` 过滤的分页数据。

## D4：参数透传，payload 接入待后端门控

「更多设置」以 query 透传 `model/createType/style/aspect/duration/count` 到 `/plays/new` 预填（`:151-163`）。3.4（创建 payload 带 `gen_params`）**必须等后端 `Play.gen_params` 字段实现后启用**——后端单选器（`Play` 序列化器）就绪后：`PlayPayload` 加 `gen_params?: ...`，`CreateHomePage.generate` 的 payload 带上 `create_type/style/aspect_ratio/duration/count`；后端未就绪时不加字段（缺省 `{}` 零行为变化）。

## 验证要点

- `npx tsc -b` 与 `npx oxlint src` 通过
- mock 模式：切模型后参数胶囊选项随之变化、失效值回落首项；访客状态（未登录 + 端点 404）创作首页不报错、模型区占位
- 3.4 联调（后端就绪后）：创建 Play 带 `gen_params` → 详情页读回一致；不带 → `{}`