# Proposal

## Why

创作首页（即梦范式）需要按**选中的模型**渲染创作参数可选项（创作类型/画面风格/画面比例/时长/数量），并支撑从创作首页一键创建短剧。后端变更 `2026-11-12-backend-play-gen-params`（后端根，`ShortPlayGenerating\openspec`）提供三个后端缺口：创作者可读的`GET /api/ai-models/creation/` 端点、`AIModel.capabilities.gen_params` 选项声明约定、`Play.gen_params` 落库字段。

前端对接工作原先挂在后端变更的 tasks 第 3 节。按「前端变更落到前端 openspec 根」的规则，本变更在前端根 `shortplayweb\openspec` 独立承接这部分：3.1–3.3（选项渲染/降级/透传）**代码已实现并勾选**，3.4（创建 payload 带 `gen_params`）待后端 1.x 字段就绪后启用。

## What Changes

- **承接原后端变更 tasks 3.1–3.3（已实现）**：`aiModelApi.creationList()`（`src/api/resources.ts:86`）调 `/ai-models/creation/`；`CreateHomePage.tsx` 按模型 `capabilities.gen_params` 渲染参数胶囊、切模型收敛当前值（不在新模型列表则回落首项/下限）；mock 配套路由（`src/mock/routes.ts` + `seed.ts`）
- **降级不阻塞**：模型列表未就绪（访客未认证 / 端点未实现返回 404 / 空列表）时，创作流程不受阻——模型选择区显示占位、不渲染空参数胶囊、不报错
- **透传**：「更多设置」带 `model / createType / style / aspect / duration / count` 到 `/plays/new` 完整表单预填
- **待后端就绪项（3.4）**：后端 `Play.gen_params` 字段实现后，`PlayPayload` 类型与 `CreateHomePage` 创建 payload 增加 `gen_params`（`create_type/style/aspect_ratio/duration/count`），创建后可读回
- **不做的**：不改后端任何代码；不把参数下拉做成写死的通用静态列表；不实现流水线对 `gen_params` 的实际消费（留待后端后续 change）

## Capabilities

### New Capabilities

- `frontend/creation-params`: 创作首页模型驱动的创作参数选择（选项由选中模型的 `capabilities.gen_params` 决定）、端点不可用降级、参数透传与创建 payload 携带 `gen_params`

### Modified Capabilities

（无——本变更以独立新能力增量承接，不依赖既有前端主 spec）

## Impact

- **代码**：`src/api/resources.ts`（`creationList`，已有）、`src/pages/create/CreateHomePage.tsx`（参数行/收敛/降级/透传，已有；3.4 加 payload 字段）、`src/api/plays.ts`（`PlayPayload` 加 `gen_params`，3.4）、`src/mock/routes.ts`/`src/mock/seed.ts`（mock 路由与种子数据，已有）
- **依赖**：后端 `backend-play-gen-params` 1.x（`Play.gen_params`）与 2.x（`GET /api/ai-models/creation/`）——端点实现前前端降级不阻塞；3.4 必须等后端 1.x 完成后启用
- **非目标**：不改后端；预览/ℹ 状态不影响既有创建流程（`gen` 默认 `{}` 零行为变化）

## 状态（2026-11-14）

3/6 完成：3.1–3.3（选项渲染/降级/透传）代码就绪；2026-11-14 全量 code review 后 `creationList()` 进一步加固为 **`optionalEndpoint`**（axios config 模块扩充，`client.ts` 拦截器对 401/403/404 静默 reject 不弹登录/全局 toast），端点未实现时参数行降级为占位、访客浏览不再被 401 弹登录框——这补上了原设计「降级不阻塞」在访客场景的缺口。

剩余 3 条全部阻塞在后端 `2026-11-12-backend-play-gen-params`（后端 openspec 活跃目录，1.x 未实现）：2.1 `PlayPayload.gen_params` + 创建 payload、3.1 整体验证、3.2 真实后端联调。后端 1.x 落地后前端 2.1 即可启用（改动约 10 行）。