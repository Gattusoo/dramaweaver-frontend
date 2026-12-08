# Design: 供应商模型管理前端消费（第一期）

## D1 范围与决策记录

2026-12-07 两轮 grill 确认的共识（全部决策已固化，不再改）：

| 编号 | 决策 | 备选（拒绝理由） |
|---|---|---|
| Q1 | 两个 change：第一期 management（发现/导入/批量/测试/协议），第二期 probe | 一个 change：~25 任务跨多轮评审；probe 依赖协议字段且有独立安全边界 |
| Q2 | badges 独立收尾归档 | 并入第一期：违反「一个 change 一个 commit」边界，badges UI 已在线上 |
| Q3 | 获取模型保留弹窗重做（~900 宽） | 独立页面：偏离现有「卡片→弹窗」交互惯性 |
| Q4 | 管理模型弹窗（批量操作 + 删除引用清单） | 卡片 hover 操作点太密；行内开关易误触 |
| Q5 | test 按钮旁紧凑下拉 + 结果 Modal 回显 | 弹窗多一次点击；保持现状不满足「选具体模型」 |
| Q6 | custom 属主置灰 + 依赖注记 | 前端绕过 403：违反权限契约；后端 5.6 另立 change |
| Q7 | 协议字段编辑 + alias 兜底归一 + drift 登记（后端仅归一已存储 api_protocol，legacy adapter_type 仍需前端兜底，见 D8） | 只读展示：7.6 要求可选择协议 |
| Q8 | unknown 类型默认空白、checkbox 禁用 | 默认预选 LLM：违反「不默认 LLM」 |
| Q9 | conflicts 行标红取消勾选 + 展开差异 + 跳转管理弹窗 | 冲突行可勾选：提交必然 failed |
| Q10 | 参数列渲染 fields key 列表 + hover 详情 | 固定 3 列：覆盖不了 IMAGE/VIDEO 参数；完整 JSON tooltip：信息密度失控 |
| Q11 | probe 双入口（表单未保存 + 卡片已保存） | 只做表单入口：已保存 provider 无诊断工具 |
| Q12 | 只做浅探测（零计费） | deep 1-token：引入计费语义，复杂度上升 |
| Q13 | recommendation 三段展示（协议表/模型目录/建议区） + 显式应用 | 自动写配置：违反 7.9「不自动写配置」 |
| Q14 | 前端 alias 兜底归一 + 后端 drift 注记（后端仅归一已存储 api_protocol，见 D8） | 依赖后端修复：阻塞本期 |
| **UI 方案（2026-12-07 首版，已被 v2 取代）** | 方案 A：双弹窗并列（发现弹窗重做 + 管理弹窗新增） | 实测发现/管理分裂：用户要在两个容器间跳转，模型状态与批量动作不在同一上下文。原型 `docs/engineering/design-proposals/frontend-provider-model-management/option-{a,b,c}.html` |
| **UI 方案 v2（2026-12-07 确认，取代上一条）** | **统一抽屉模型工作台 ProviderModelDrawer**：状态分组列表（已启用/已停用/可添加/冲突）+ 统计卡筛选 + 搜索/类型筛选 + 逐行「+ 添加」+ 分组「全部添加」+ 底部批量条；ProviderCard 合并为单一「模型管理」入口（测试连接保留） | B 左栏导航：单供应商场景左栏近乎空、状态与类型两套维度层级歧义；C 双栏迁移：820px 抽屉内两栏过窄、同一模型行被拆成两套视觉。原型 `docs/engineering/design-proposals/provider-model-workbench-redesign/option-{a,b,c}.html`，用户选定 A |

### D1.1 设计参考：Magpie（yetone/magpie，2026-12-07）

- 借鉴点：供应商是完整上下文，模型暴露/选择在供应商内完成，不再跳出容器；列表是主角——搜索、分组、当前状态、批量动作在同一视线内；「可添加」与「已启用」是同一套模型行，不切换页面。
- 本期范围只到「模型选择/列表体验 + 单供应商模型工作区」。**不做** Magpie 式供应商预设卡、ProviderCard 信息层级重排（用户明确排除）。
- 落地形式：antd Drawer（桌面 820px / 移动 100%）+ 现有 `--sp-*` 令牌，不引入新依赖。

## D2 契约矩阵（逐字段，以后端为准）

### D2.1 发现 GET /api/ai-gateway/providers/{id}/models/ （IsAdminOnly）

响应（`model_catalog.py:725-799` `fetch_provider_models`，2026-12-08 核实）：

```json
{
  "source": "live|static",
  "models": [{
    "model_name": "gpt-4o", "display_name": "GPT-4o",
    "model_type": "LLM|null",
    "capabilities": {"context_window":128000,"supports_vision":true,"is_free":false,"parameters":{...}}?,
    "cost_config": {...}?,
    "suggested_model_type": "LLM|IMAGE|TTS|VIDEO|null",
    "suggested_protocol": "openai_compat|openai_responses|anthropic_messages|gemini_generate|kling_async|...|null",
    "model_type_source": "upstream_metadata|name_heuristic|unknown",
    "confidence": "high|low|none"
  }],
  "existing": ["gpt-4o"],
  "existing_models": [{"model_name":"gpt-4o","model_type":"LLM","api_protocol":"openai_compat|null","is_active":true}],
  "models_truncated": false
}
```

- unknown：`model_type=null` + `model_type_source=unknown` + `confidence=none`；不默认 LLM（`model_catalog.py:347-355`）。
- `api_protocol=null` 在 existing_models 里表示继承 provider。
- live 拉取失败回退 static（永不 500），`source` 如实展示。**D-034 已落地（2026-12-08 核实）**：实时拉取从 `provider_type=LLM` 放开到 `openai_compat` 家族全部能力（IMAGE/VIDEO 供应商会出现 `source=live`、建议类型多为 `confidence=low`）；`openai_responses`/`anthropic_messages`/`gemini_generate` 仅 LLM 实时；`custom` 家族实现无标准目录端点 → static。前端无前置假设——`source` 标签、低置信 tag、unknown gating 均按响应数据驱动；mock 已按协议家族判定 `source`，discovery + UI 真实后端套件已于 2026-12-08 复跑通过。
- 上限：`_LIVE_MODELS_CAP=200`、`_LIVE_MAX_PAGES=4`；`models_truncated=true` 时 UI 提示「列表被截断」。

### D2.2 导入 POST .../models/import/ （IsAdminOnly）

请求：`{models:[{model_name, model_type, api_protocol?}]}`（首选）或旧 `{model_names:[str]}`。空 body/空数组 400 `{"detail":"selection_required: ..."}`。
前端实现约定：导入每行显式提交 `api_protocol`（`suggested_protocol` 与所选类型匹配时用 suggested；用户改类型时用 provider 同族协议，否则用 `openai_compat`——五类协议中唯一覆盖 LLM/IMAGE/TTS/VIDEO 四类能力的协议）。不依赖后端 provider 默认协议兜底：provider 默认是单能力协议（如 `kling_async`）时，跨能力模型会被判 `protocol_capability_mismatch` 400。

校验（`model_catalog.py:794-835` `_validate_import_item`）：
- `model_type ∈ MODEL_TYPES`，否则抛 `ModelImportError` → **整个请求 400**（不会进入 200 响应的 `failed[]`；`failed` 仅用于并发/数据库单项失败）。
- `api_protocol ∈ PROTOCOLS`；有效协议（显式 → provider 默认）必须匹配 model_type 家族，否则整请求 400 `protocol_capability_mismatch`。
- 路径插值协议（gemini_generate）要求 model_name 匹配 `^[A-Za-z0-9._-]+$` ≤128 非 `.`/`..`，否则整请求 400 `invalid_model_name`。

响应：`{imported:[str], skipped:[str], failed:[str], conflicts:[{model_name,existing:{model_type,api_protocol},requested:{model_type,api_protocol}}], warnings:[str]}`（`model_catalog.py:883-964`）。旧路径追加 `warnings:["legacy_default_type"]`。

### D2.3 批量 POST /api/ai-models/bulk/ （IsAdminOnly）

请求 `{ids:[int], action:"enable"|"disable"|"delete"}`。响应 `{action, updated:[id], deleted:[id], blocked:[{id,reason:"not_found"}|{id,references:[...]}]}`。enable/disable 幂等（`views.py:176-225`）。

单项删除 DELETE /api/ai-models/{id}/：被引用 409 `{detail:"model_in_use: ...", references:[{config_id,config_name,field}]}`；`field ∈ {llm_model,tts_model,image_model,video_model,assistant_model, *_failover(含 assistant_failover), assistant_models.{small,medium,large}}`（`lifecycle.py:29-62`）。

### D2.4 provider test POST .../test/ （IsAdminOnly）

请求 `{model_id?:int, mode?:"tools", confirm_cost?:bool}`。
- `model_id` 非 int 或不属该 provider/已下线 → 400 `model_not_found: ...`。
- 无 model_id → 选 `model_type==provider.provider_type` 第一个 active 模型；无匹配 200 `{success:false, latency_ms:0, error:"no_model_for_provider_type: ..."}`（**无回显字段**）。
- 成功 200 `{success:true, latency_ms, error:null, model_id, model_name, model_type, api_protocol}`；tools 模式加 `supports_tools, stop_reason`。
- IMAGE/VIDEO 无 confirm_cost → `{success:false, requires_confirm:true, error:...}` + 回显。
- 异常 → 200 `{success:false, latency_ms, error:<sanitized>}`（`views.py:332-416`）。

### D2.5 协议

- `AIProvider.api_protocol`（`models.py:43-47`）/ `protocol_config`（48-52）/ `AIModel.api_protocol`（161-165）。
- **五类协议家族（2026-12-07 后端核实，D-034）**：`openai_compat`（一个协议服务 LLM/IMAGE/TTS/VIDEO，端点由 `model_type` 选择，路径可用 `protocol_config` 覆盖）、`openai_responses`、`anthropic_messages`、`gemini_generate`（LLM 线格式）、`custom`（厂商专有实现，单能力）。`custom` 只是家族分组键，不可直接写 `api_protocol`；写侧必须选具体实现（`comfyui_workflow` / `bfl_async` / `azure_speech` / `cosyvoice_http` / `edge_speech` / `minimax_t2a` / `kling_async` / `hailuo_async`），否则 400 `unknown_protocol`；前端 alias 仅把旧数据里的 `custom` 归一为 `openai_compat`。
- GET /api/ai-gateway/adapters/（IsAdminOnly，`views.py:300-329`）→ `{count:5, families:[{family,label,types,protocols:[{protocol,label,types}]}], protocols:{LLM:[...],IMAGE:[...],TTS:[...],VIDEO:[...],CUSTOM:[...]}}`；`protocols` 是按能力的兼容视图，协议值已归一为五类实现键。
- **旧 drift（部分修复）**：此前 `gatewayApi.adapters()` 读 `{count, adapters}` 而后端返回 `{count, protocols}`；且 `openai_chat/openai_images/custom_openai` 等按能力拆分的旧名未归一。2026-12-07 起 adapters 返回五类家族；`AIProviderSerializer.to_representation` / `AIModelSerializer.to_representation` 只归一**已存储的 `api_protocol`**（旧名→五类），不会从 legacy `adapter_type` 派生——历史 provider `api_protocol=null` 时列表仍返回 null，因此前端保留本地 alias 兜底（表单展示/保存与抽屉协议列）。
- 写侧：`adapter_type` 接受但归一为 `api_protocol`；冲突 400 `protocol_conflict: ...`（`serializers.py:222-254,59-71`）；能力不匹配 400 `protocol_capability_mismatch`；未知协议 400 `未知的 api_protocol/adapter_type`。
- `protocol_config` 仅有效协议 = `openai_compat` 合法，否则 400（`serializers.py:256-277`）。
- 读侧回显：旧名（`openai_chat/openai_images/openai_audio_speech/openai_videos/custom_openai` 等）与厂商别名统一归一为五类协议实现键。
- **运行期默认（D-034）**：模型与供应商协议都为空、且 legacy `adapter_type` 也解析不出协议时，LLM/IMAGE/TTS/VIDEO 四类能力默认都是 `openai_compat`（旧 TTS/VIDEO 厂商默认已取消）。前端不得从 `api_protocol=null` 推断旧默认；`existing_models[].api_protocol=null` 仍表示「继承 provider」，导入时未显式给协议则回退 `openai_compat`。
- **读侧 adapter_type 语义（D-034）**：`AIProvider.adapter_type` 回显原始旧值；`AIModel.adapter_type` 回显解析后的协议。前端不统一按「已归一」处理：provider 表单/抽屉用本地 alias 把 provider `adapter_type` 归一到五类后再展示，模型行展示 `api_protocol`。
- **旧 protocols 兼容视图（D-034）**：`custom` 族实现只在 `CUSTOM` 组；`TTS/IMAGE/VIDEO` 组里只有 `openai_compat`，`LLM` 组含四个 LLM 协议。前端旧视图兜底按此形状处理，不期待 `edge_speech` 出现在 `TTS` 组。
- **probe 诊断字段（第二期，D-034）**：`probes[].protocol` 是线格式诊断标签（如 `openai_chat`），不是可写协议值；第二期消费时只用于展示/诊断，写回必须走 `normalizeProtocol` 后的五类实现键。

### D2.6 参数摘要

`capabilities.parameters`：`{schema_version:1, strict:bool, source:"upstream|static|manual", fields:{name:{type,values?,min?,max?,default?,required?}}, limits?, input_modalities?, output_modalities?, pcm?}`（`parameters.py:43-87`）。管理弹窗只渲染 `fields` key 列表 + hover `{type,default,enum 数}`；不展示 negotiation（`_negotiation` 只在生成结果 Asset.metadata，不经 REST）。

### D2.7 权限矩阵

| 角色 | 发现 | 导入 | bulk | test | adapters | 说明 |
|---|---|---|---|---|---|---|
| 平台管理员 | 200 | 200 | 200 | 200 | 200 | 本期全做 |
| custom 属主（非 admin） | 403 | 403 | 403 | 403 | 403 | 按钮置灰 + tooltip，后端 5.6 另立 |
| 普通成员/viewer | 403 | 403 | 403 | 403 | 403 | 页面本身只读 |
| 匿名 | 401 | 401 | 401 | 401 | 401 | |

## D3 前端改动映射

| 文件 | 改动 |
|---|---|
| `src/types/api.ts` | `ProviderModelOption +{suggested_model_type,suggested_protocol,model_type_source,confidence}`；`ProviderModelsResult +{existing_models,models_truncated}`；`ImportModelsResult +{failed,conflicts,warnings}`；`ConnectionTestResult +{model_id,model_name,model_type,api_protocol,requires_confirm}`；`AdapterProtocolOption{protocol,label}`；`AdaptersResult{protocols:{LLM:...,IMAGE:...,TTS:...,VIDEO:...,CUSTOM:...}}` |
| `src/types/models.ts` | `AIModel +{api_protocol?:string|null}`；`AIProvider +{api_protocol?:string|null, protocol_config?:Record<string,unknown>|null}` |
| `src/api/resources.ts` | `gatewayApi.providerModels` 类型扩展；`importProviderModels(id, models:[{model_name,model_type,api_protocol?}])`；`aiModelApi.bulk(ids,action)`；`aiProviderApi.test(id, {model_id?,mode?,confirm_cost?})`；`gatewayApi.adapters()` 已有（类型扩展） |
| `src/pages/console/ai-providers/ProviderModelDrawer.tsx`（新，取代两弹窗） | 统一模型工作台：身份头（名称/类型/归一协议/可见性/发现来源）+ 统计卡（已启用/已停用/可添加/冲突，点击筛选）+ 搜索/类型分段筛选 + 已启用/已停用/可添加/冲突分组；已有模型行内 Switch/删除 + checkbox 批量；可添加行类型下拉（suggested 预选 / unknown 空白）+ 逐行「+ 添加」+ 分组「全部添加」；导入结果五段 + 冲突行 existing/requested 差异 +「删除旧模型」；删除被引用 references 清单；参数摘要 chip |
| `ProviderCard.tsx` | 合并「获取模型/管理模型」为单一「模型管理」；test 下拉（「自动」+ active 模型）保留；custom 属主非 admin 时按钮置灰 |
| `ProviderFormModal.tsx` | adapter_type 数据源换 adapters `families`（五类家族 + 每协议 `types`）；alias 归一提示；`protocol_config` 仅 `openai_compat` 显示；单字段只提交 `api_protocol`（无 `protocol_conflict` 组合）；按协议 `types` 预校验能力不匹配 |
| `AIProviderPage.tsx` | 单一「模型管理」抽屉入口；no_model_for_provider_type 引导单入口；custom 属主置灰逻辑（`canManage && !isAdmin`）；删除 `ModelDiscoveryModal.tsx` / `ModelManagementModal.tsx`（逻辑并入抽屉） |
| `src/mock/routes.ts + seed.ts` | 新契约分支：suggested_*、existing_models、conflicts、legacy 警告、bulk、test model_id 回显、adapters 分组、protocol_conflict |

## D4 错误处理

- `selection_required`：前端空选择不提交，按钮禁用（天然满足）。
- `protocol_capability_mismatch`（导入项）：后端对任一项校验失败即整请求 400；前端在 `importItems` 的 catch 中展示错误文案（200 响应里的 `failed[]` 仅来自并发/数据库单项失败，抽屉防御性展示）。
- `invalid_model_name`（gemini 路径插值协议）：由后端逐项判入 `failed`，前端在结果区如常展示；本期不做 model_name 正则的逐行预校验（避免与后端规则重复维护，unknown 类型 gating 已阻止无类型提交）。
- `model_in_use` 409：Alert 展示 references 清单（config_name + field + 链接）。
- `protocol_conflict` 400：前端表单不提交 `adapter_type`，只提交单一 `api_protocol`，从源头消除该组合；能力族不匹配由前端预校验（`protocol_capability_mismatch` 兜底）。
- `no_model_for_provider_type`：结果 Modal 展示「没有与默认类型匹配的启用模型，请先导入/启用」+ 单一「模型管理」入口（打开统一工作台）。
- `requires_confirm`：确认弹窗「本次测试会产生真实 IMAGE/VIDEO 调用费用，确认继续？」带 `confirm_cost:true` 重发。
- 信封：dvadmin 双层 `{code,msg,data}`；2xx 业务错误按错误处理；mock 裸 `{detail}` 兼容（`.claude/rules/frontend-contracts.md`）。

## D5 mock 形状

mock 必须只返回真实序列化器/视图字段（R3）：suggested_*、existing_models、conflicts、warnings、bulk 的 updated/deleted/blocked、test 的回显、adapters 分组、parameters fields。seed 补：一个 unknown 类型模型（`model_type:null`）、一个冲突模型（existing 类型 ≠ 请求类型）、一个带 parameters 的 TTS 模型、一个被引用的模型（触发 model_in_use）。

## D6 视觉与令牌

沿用 `providers.css` 现有 `--sp-*` 令牌；统一工作台类名前缀 `sp-prov-models-*`（原 `sp-prov-disc-*` / `sp-prov-mgmt-*` 随两弹窗删除）；不新增原始 hex/rgba；抽屉桌面 820px、移动 100% 宽；截图桌面 1440×900 + 移动 390×844；`npm run gate` 颜色统计不回升。

## D7 验证策略

- mock：`tests/provider_management_smoke.mjs`（抽屉统计/搜索/类型筛选、unknown 类型先选后添加、低置信、逐行添加与全部添加、导入 payload 必带协议、结果五段、冲突行差异与删除旧模型、批量幂等、删除 references、参数 chip、test 回显/requires_confirm、家族不匹配预校验）。
- 真实后端：`tests/provider_management_backend_smoke.mjs`（隔离 Django + 临时 sqlite + stub Celery）：admin 200 全链路 + custom 属主 403 + 匿名 401 + 契约字段逐键断言；`tests/provider_management_ui_backend_smoke.mjs`（真实浏览器 + 非 mock Vite）验证抽屉实际导入 payload 与持久化。
- 视觉：`tests/visual_audit.mjs` 补管理抽屉路由（或 smoke 内截图）。
- 门禁：`npm run gate -- --change frontend-provider-model-management --require-complete` + `gate:full` + `contract:check`。

## D8 依赖与 drift 登记

- 协议读侧：2026-12-07 后端统一五类协议家族；`AIProviderSerializer` / `AIModelSerializer.to_representation` 只归一已存储的 `api_protocol`，legacy `adapter_type`（api_protocol=null）仍需前端本地 alias 兜底。前端消费 `families[].protocols[].types` 做能力预校验，旧别名映射与后端 `PROTOCOL_ALIASES` 保持一致。
- custom 属主自助：后端 tasks 5.6 另立 change 解除 `IsAdminOnly`；本期前端置灰。
- probe 第二期：`frontend-provider-probe-consumption` 依赖本期协议字段展示。
