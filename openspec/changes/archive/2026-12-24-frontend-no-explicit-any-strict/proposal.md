# Proposal: 收口 no-explicit-any 存量并升级为 error

## Why

`frontend-code-standards-baseline`（已归档）开启 oxlint type-aware 后，把 `typescript/no-explicit-any` 设为 `warn` 以隔离 40 条存量（集中在 `src/mock/` 的请求上下文、通用校验/归一函数与错误捕获）。规则停留在 `warn` 时新代码仍可继续引入 `any`，而 `any` 会让类型检查在边界处静默失效；`frontend-type-aware-strict` 与 `frontend-no-misused-promises-strict` 已建立“存量清零后升级 error”的收口模式。

## What Changes

- 把 mock 层请求上下文与通用函数中的 40 处显式 `any` 替换为实际可表达的类型：
  - 任意 JSON 请求体/查询参数使用 `Record<string, unknown>`（共享 `MockBody` / `MockQuery` / `MockCtx`），在字段使用处显式收窄。
  - 领域对象使用具体类型：`AIProvider`（`providerVisibleTo` / `publicProvider`）、`AgentConfig`（`mapAgentConfig`）、`locate` 按实体 overload + 联合返回、`mergeContents` 的 `resolutions` 使用 `Record<string, unknown>`。
  - `normalizeVariants`、`normalizeSkillPayload`、`validateProviderProtocol`、`assetLibrary` 的请求体校验/构造、`assistant.filterApprovalList` / `decideMockApproval` 等接收不可信输入的校验/归一函数使用 `unknown`、`MockBody` 或显式记录类型，并在内部收窄或写边界断言。
  - `catch (e: any)` 改为 `catch (e)` + 类型守卫读取 `__http` 结构化错误。
- 合法契约请求下的校验规则、错误码、响应字段、权限分支与异步时序保持不变；契约外/缺失值按类型收窄的安全默认（如 `POST /plays/` 缺失枚举按后端 `Play` 模型默认值补齐）、原 mock 透传语义（如 `POST /characters/` 的 `role`、`POST /subtitle-tracks/` 的 `source_type` / `subtitle_data` 不编造默认值）或安全回落处理，不新增后端校验规则。
- `.oxlintrc.json` 将 `typescript/no-explicit-any` 从 `warn` 升为 `error`（无 allow 选项、不新增抑制注释）。
- 同步 `.claude/rules/frontend-code-style.md`：说明 `any` 已为 error，记录 mock 请求边界用 `Record<string, unknown>` / `unknown` + 收窄的约定。

## Non-goals

- 不改 API 端点、后端契约、权限、计费、错误码或 mock 业务分支。
- 不处理 `only-export-components`（49 条存量）与 P2 的 `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes`。
- 不引入运行时校验框架，不重构 mock 路由结构。

## Capabilities

### New Capabilities

（无；lint 驱动的类型收口，按惯例 `skip_specs: true`。）

### Modified Capabilities

（无）

## Impact

- 配置 / 规则：`.oxlintrc.json`、`.claude/rules/frontend-code-style.md`
- Mock：`src/mock/{adapter,assetLibrary,assistant,billing,creatorFlow,credentials,distribution,learning,routes,tools}.ts`
- 测试 / 索引入口：`tests/asset_library_smoke.mjs`（`refreshLibrary` 固定 sleep 改显式等待首张卡片，修复并发下空列表假失败）、相关 mock smoke 回归、`docs/engineering/codebase-index.json`
- 验证：tsc / lint / gate / gate:full / smoke / contract:check / 独立 review

## 验收判据

- `.oxlintrc.json` 中 `typescript/no-explicit-any` 为 `error`；`npx oxlint src` 0 error 且无新增 `oxlint-disable`。
- 40 处 `any` 诊断全部清零，`npm run lint` 的 `no-explicit-any` warning 归零（剩余仅既有 `only-export-components`）。
- 合法契约请求下 mock 行为不变：核心 `npm run smoke`、受影响扩展 mock 套件、`npm run contract:check` 通过；`npx tsc -b --force`、`npm run gate`、`npm run gate:full` 通过。
- 独立只读 reviewer 审查通过，`evidence.md` 落盘。
