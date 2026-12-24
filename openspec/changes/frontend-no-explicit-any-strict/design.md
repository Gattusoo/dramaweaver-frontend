# Design

## Context

承接已归档的 `frontend-code-standards-baseline`、`frontend-no-misused-promises-strict` 与 `frontend-type-aware-strict`。当前 `.oxlintrc.json` 把 `typescript/no-explicit-any` 设为 `warn`；以 `-D` 临时启用测得 40 条 error / 10 文件（全部在 `src/mock/`）：

| 文件 | 数量 | 主要形态 |
| --- | --- | --- |
| `adapter.ts` | 8 | `Ctx` 请求体/查询、`paginate` query、`locate` 返回值、`crud` 默认 `map`、`mapAgentConfig` 入参、`catch (e: any)` |
| `assetLibrary.ts` | 6 | `Ctx`、`fieldErrors` / `buildItem` / `validateCreate` / `updateItem` 的请求体 |
| `learning.ts` | 6 | `Ctx`、`normalizeSkillPayload`、`normalizeVariants`、`mergeContents` 的 `resolutions` 与 `scenes` 记录 |
| `routes.ts` | 6 | `Ctx`、`providerVisibleTo` / `publicProvider`、`validateProviderProtocol` 入参、`(cfg as any).assistant_models` |
| `assistant.ts` | 4 | `Ctx`、`filterApprovalList` query、`decideMockApproval` body |
| `distribution.ts` / `creatorFlow.ts` / `tools.ts` / `billing.ts` / `credentials.ts` | 各 2 | 路由表 `Ctx` 声明中的 `body: any` 与 `query: Record<string, any>` |

开工基线：`npm run gate` exit 0（WARN-only，仅 2 条既有颜色 warning）；`npm run lint` 89 warnings（40 `no-explicit-any` + 49 `only-export-components`）。

## Decisions

### D1: 规则升为 error，不使用 allow / 抑制

40 处收口后把 `.oxlintrc.json` 的 `typescript/no-explicit-any` 改为 `"error"`，不配置 `ignoreRestArgs` 等放宽选项、不新增 `oxlint-disable`；与 `frontend-type-aware-strict` 的收口方式一致。

### D2: 请求边界用 `Record<string, unknown>`，领域函数用具体类型或 `unknown`

mock 路由接收的是 axios 传来的任意 JSON，无法在边界保证字段类型；收口目标是去掉 `any` 的“静默跳过检查”，而不是假装请求体已可信：

- **请求上下文**：在 `adapter.ts` 定义并导出 `MockBody = Record<string, unknown>`、`MockQuery = Record<string, unknown>`、`MockCtx = { params: string[]; body: MockBody; query: MockQuery }`，各 mock 路由文件复用；`mockAdapter` 把 `JSON.parse` / `config.data` 结果按 `MockBody` 交给 handler（保持对缺失字段/非对象请求的既有运行时行为，字段校验仍在各 handler 内完成）。`query` 同样为 `Record<string, unknown>`，通过 `Number(...)` / `formatText(...)` / 显式判断读取；`adapter.ts` 同时导出 `isRecord` 守卫供各 mock 文件复用。
- **校验/归一函数接受不可信输入**：
  - `learning.normalizeVariants(input: unknown)` 已在函数内用 `Array.isArray` + `Record<string, unknown>` 收窄，只需改签名。
  - `learning.mergeContents(..., resolutions: Record<string, unknown>)`：`MergeResolutions` 已是 `Record<string, unknown>`；解析值按 `'ours' | 'theirs'` 比较后原样落回；`scenes` 使用 `Record<string, Record<string, unknown>>`。`text` 与 scene 级 `choice` 保留旧 mock「原样落库」语义，仅在写边界用带注释的断言收敛到 `ScriptVersion.content` 形状（非对象 choice 不包装成 `{ value }`；后端 `script_versions.py:223` 仅对对象 choice 落库，否则记为冲突并 409，此既有差异本 change 保持旧 mock 行为不变并在注释/evidence 披露）。
  - `assetLibrary` 的 `fieldErrors` / `buildItem` / `validateCreate` / `updateItem` 接收 `unknown`（实际是 `Record<string, unknown> | null | undefined`）：用 `isRecord` + 本地 `has` / `valueOf` 收窄后保留原有 null 拒绝、必填、长度、URL、枚举、trim 语义。`buildItem` 中仅 `asset_type` 经 `fieldErrors` 校验枚举；`metadata`（后端 JSONField，无对象形状运行时校验）与 `is_public`（旧 mock 也仅做 null 检查）保持旧 mock 原样透传，写边界用带注释断言收口类型（`asset_type` 缺省沿用旧值或 `''`，不改为 `'IMAGE'`）；本 change 不新增字段类型校验。
  - `assistant.filterApprovalList` 的 `query` 改为 `MockQuery`；`decideMockApproval(..., body: MockBody)` 以 `const reasonRaw: unknown = body?.reason ?? ''` + `typeof` 收窄，保留非字符串 400、>2000 / >64 的校验顺序与文案。
  - `routes.validateProviderProtocol(body: MockBody, ...)` 前用 `isRecord` 判断 `'adapter_type' in body` 等，保留 `adapter_type` / `api_protocol` 归一、冲突 400；错误文案与字符串化改用 `formatText(...)` 避免 `[object Object]`。
- **领域对象明确类型**：
  - `providerVisibleTo(p: AIProvider)`、`publicProvider(p: AIProvider)`：`publicProvider` 的 `has_key || api_key_encrypted` 在 `AIProvider` 上有字段定义；解构 `api_key_encrypted` 保持 write_only 不回传语义；`POST /ai-providers/` 写入对象在写边界断言为 `AIProvider`，`visibility` 非 `'custom'` 统一按 `'platform'` 并走管理员校验。
  - `adapter.locate`：按 `'characters' | 'episodes' | 'scenes' | 'shots'` 提供 overload 返回具体 target + `play`，另有通用 `(kind: string, id: number): Located` 联合返回；内部循环与 404 行为不变。
  - `adapter.mapAgentConfig(body: MockBody, old?: AgentConfig): AgentConfig`：合并 `Record<string, unknown>` 后用受控读取写 `*_model` / 删除 `*_model_id`；`modelOf` 接收 `unknown` 并以 `typeof id === 'number'` 收窄（与原 `m.id === id` 对非数字不命中一致）；返回值在 mock 写边界断言为 `AgentConfig`（保留 `assistant_models` 缺失时归一为 `{}` 的语义）。
  - `adapter.crud` 默认 `map` 改为 `(b: MockBody, old?: T) => T = (b, old) => ({ ...old, ...b }) as T`（边界断言 + 注释），调用方自定义 map（providers 路由保留 `models: []`、`api_key_encrypted: ''` 覆盖语义）返回类型不变。
  - `routes` 中 `(cfg as any).assistant_models`：`AgentConfig` 已有 `assistant_models?: AssistantModels`，直接读 `cfg.assistant_models` 并用 `Record<string, unknown>` 收窄检查 `small/medium/large`。
  - `routes` 新增 `pickEnum` + 合法值常量表（`AUDIT_MODES` / `REDO_GRANULARITIES` / `CONSISTENCY_MODES` / `PLAY_STATUSES`）：请求缺省或非法枚举回落默认/原值；`POST /plays/` 缺失字段按后端 `Play` 模型默认值补齐（`total_episodes=10`、`audit_mode=KEY_CHECKPOINTS`、`redo_granularity=SHOT`、`consistency_mode=NONE`，`creator_flow=true` 保持原默认单集 / `NONE` / `auto_advance=false`）；`POST /characters/` 的必填 `role` 保持旧 mock 原样透传（不编造后端不存在的 `SUPPORTING` 默认值，也不替代后端校验）；`POST /episodes/` 与 `POST /characters/` 显式构造对象，并保留序列化器可写字段（`EpisodeSerializer` 的 `duration_seconds` / `video_url` / `current_video_asset`；`CharacterSerializer` 的 `reference_image` / `lora_model_id`），忽略只读字段（`status` / `created_at` / `updated_at`）；写边界 `gen_params` / provider 对象保留带注释断言。
  - `distribution` 路由表 `Ctx` 改为共享 `MockCtx`；`body` 字段访问（如 `body.episode`、`body.channel`、`body.language`、`body.status`）处按目标类型显式收窄或 `Number(...)`；必填 `source_type` 与 `subtitle_data` 保持旧 mock 原样透传（`subtitle_data` 仅 null/undefined 回落 `[]`，不编造 `MANUAL` 默认值），`language` 非字符串回落 `''`，`platform_*` / `reject_reason` 非字符串回落 `''`；其余沿用 `Object.assign` / 原值语义；其余文件同理。
  - `adapter` 的 `catch (e: any)` 改为 `catch (e)` + `isMockHttpError` 类型守卫（校验 `__http === true` / `status` 为 number / 存在 `data`）后读取 `status` / `data`；非结构错误原样 `throw e`。
  - `billing` 的 adjust 路由在 `adjustBodyError` 校验后补类型收窄兜底；`credentials` 的 `api_key` / `label` / `is_active` 通过局部变量与 `boolOr` 收窄（非布尔回落当前/默认值）；`tools` 的 `checkHandler` / `checkName` / `checkDescription` 改为 `asserts rawCode is string` 断言函数使控制流收窄，`fail` 改为 function 声明以支持 TS 永不返回流分析；`assistant` / `learning` / `routes` 中的 `String(unknown)` 展示/比较统一改用 `formatText`。
- **`learning.normalizeSkillPayload`**：`body: MockBody`，`old?: SkillLibraryEntry`；读取 `play` / `scope` / `name` 等字段时按原 `??` 语义用 `unknown` 收窄，`play` 转数字逻辑保持（`body.play === null || undefined` 走 old/默认，否则 `Number(...)`）；`scope` 仅接受字符串，`name` / `description` 用 `formatText`。

### D3: 共享类型放置

`MockBody` / `MockQuery` / `MockCtx` 放在 `src/mock/adapter.ts` 并导出（mock 内部共享，依赖方向 `types ← api ← mock` 不变）；各路由文件直接导入 `type MockCtx` 作为 `Ctx`，避免 10 处重复声明。不新增 barrel、不改 API 层类型。

### D4: 行为等价范围与验证

- 合法契约请求下 mock 响应字段、校验、错误码、权限分支不变；缺失/契约外输入按“后端模型默认值”或“旧 mock 原样透传/安全回落”处理，逐项记录如下（review 驱动修正后口径）：
  - `POST /plays/`：缺失 `total_episodes` / `audit_mode` / `redo_granularity` / `consistency_mode` 使用后端 `Play` 模型默认值（`10` / `KEY_CHECKPOINTS` / `SHOT` / `NONE`；`creator_flow=true` 保持旧默认 `1` / `NONE` / `auto_advance=false`）；非法枚举回落默认值。
  - `PATCH /plays/`：非法 `status` 枚举忽略（不调用 `setStatus`）；缺失/非法枚举由 `pickEnum` 回落当前值。
  - `POST /characters/` 的必填 `role` 与 `POST /subtitle-tracks/` 的必填 `source_type` / `subtitle_data` 保持旧 mock 原样透传（不编造 `SUPPORTING` / `MANUAL` 默认值，也不替代后端校验；`subtitle_data` 仅 null/undefined 回落 `[]`）。
  - `PATCH /user-credentials/`：非布尔 `is_active` 回落当前/默认值（旧 `Boolean(...)` 会强制转换契约外值）；`POST /publications/{id}/sync/`：`platform_video_id` / `platform_url` / `reject_reason` 非字符串回落 `''`；`learning.mergeContents` 的 scene 级非对象 resolution 仍按旧 mock 原样落库（后端记为冲突 409，既有差异，已在注释披露）。
  - `learning.normalizeSkillPayload` 的 `scope` 非字符串回落旧值/默认作用域；`credentials` / `assistant` / `learning` / `routes` 的错误文案与字符串化使用 `formatText`（普通对象不再产出 `[object Object]`）。
  - `tools.ts` PATCH 校验顺序保持旧序（`tool_name` → `description` → `input_schema` → `handler_code`）；`assetLibrary` 仅 `asset_type` 经 `fieldErrors` 校验枚举，`metadata` / `is_public` 保持旧透传（不新增字段类型校验）。
- 本 change 不改 API 端点 / 类型 / 权限 / 计费 / 错误码；因此真实后端与视觉验证 N/A（`npm run contract:check` 静态对照 PASS 仍执行）。运行时验证覆盖核心 smoke 与受影响扩展 mock 套件；`npm run smoke:all` 中既有 `membership_identities.mjs` 失败为已披露既有测试问题（editor 邀请 owner-only 403），非本 change 引入。
- 静态回归：`npx oxlint src` 0 error、0 `no-explicit-any` warning，无新增 `oxlint-disable`；`npx tsc -b --force` 0 error；`npm run contract:check` PASS。
- 运行时回归：`npm run smoke`、`npm run smoke:all`、`npm run gate` / `gate:full` / `bash scripts/gate_check.sh frontend-no-explicit-any-strict`。
- 文档：`.claude/rules/frontend-code-style.md` 更新；`docs/engineering/codebase-index.json` 重新生成（若索引校验提示结构变化）。
- 独立只读 reviewer 审查后落 `test-results/review-frontend-no-explicit-any-strict.md`，再写 `evidence.md` 并归档。
