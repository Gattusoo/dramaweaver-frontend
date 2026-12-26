---
paths:
  - "src/api/**/*.ts"
  - "src/types/**/*.ts"
  - "src/mock/**/*.ts"
  - "src/mock/**/*.tsx"
  - "tests/*_backend_smoke.mjs"
---

# 前端契约规则（触达 API / 类型 / mock 时加载）

- 写代码前按顺序读：后端 `models` → `serializers` → `views` → `urls` → 相关 tests；前端 `src/types` → `src/api` → `src/mock` → 目标页面；以及对应 OpenSpec change 的四件套。
- **依赖方向只许向下**（types←api←mock←页面/组件）：`npm run gate` 的 import 分层检查机械执行，新增反向依赖 = FAIL（错误消息含 WHY/FIX；存量白名单注记见 `scripts/quality_gate.mjs` `checkImportLayering`，修复后删条目）。
- 改完类型/mock 后跑 `npm run contract:check`（静态字段对照，后端仓库不可用时 SKIP）；它只发现字段漂移，**不替代**下面的隔离真实后端 smoke。
- 先写契约矩阵：端点 / 方法 / 请求字段 / 响应字段 / 信封 / 错误码 / 权限 / mock 形状。
- mock 只能出现真实序列化器返回的字段；禁止“看起来应该有”的字段。历史事故：`is_active` 导致真实后端下列表永远为空。
- dvadmin 双层信封：外层 `{code,msg,data}` 解包后，内层可能仍是 `{data:[...]}`。
- HTTP 2xx + 业务错误码、顶层附加字段、4001/4029/4003 都必须按错误处理；mock 裸 `{detail}` 也要兼容。
- 权限至少覆盖 owner / editor / viewer / 非成员 / 平台管理员；403/404 必须与后端一致；可选端点静默降级，不能让全局拦截器误弹 toast。
- `consumption` 或权限 / 计费 / 成员 / 凭证 / 信封相关改动，必须有隔离真实后端 smoke；无法执行时写 `blocked + 原因 + owner + 下次验收条件`，不得勾完成。
- antd 表单 `onFinish` 只返回已注册字段；额外 payload 用独立 state 并入，不要依赖表单隐式携带。

## 后端 API 行为约定（2026-11 核实，2026-12-06 固化）

写新页面前先知道这些后端行为，不要假设“标准 Django 后端”该有的都有。
**核实日期惯例**：本节每条行为断言都注明“何时核实 + 依据（文件/端点）”；改动使断言过时时同 change 更新日期与内容——过时文档比没有文档更危险，宁可删，不可烂。

- **列表端点无 filter backend**：后端不提供 `?search=` / `?status=` 之类 DRF filter backend 过滤；`PAGE_SIZE=20`，前端用 `fetchAll` 全量拉取后**在客户端自过滤**（`src/api/list.ts`）。不要给列表端点加后端不存在的 query 参数。**例外（2026-12-26 核实 `apps/creation/assistant/views.py:2533-2603`）**：`/api/inspirations/` 的 `get_queryset` 自己支持 `play`（非数字→空集）/ `category`（精确）/ `q`（icontains 匹配 `content` 或 `category` 原始值）过滤，但**没有 `play=null` 过滤**；灵感库页仍 `fetchAll` 全量后在客户端组合 scope/play/category/q（`src/pages/inspirations/meta.ts`）。
- **后端不自动创建分集**：新建短剧无默认 episode，由前端 `ensureEpisodes` 补齐（`src/api/plays.ts`）。
- **启动流水线走 `POST /plays/{id}/start/`**（自定义 action），不是 PATCH status；**没有暂停/恢复端点**，不要在 UI 里做暂停按钮接假端点。
- **PlayViewSet 分三层**（2026-12-08 核实 `apps/creation/views/play.py:57` + `permissions.py`）：`manage_actions = update/partial_update/destroy/invite/members/remove_member/transfer_ownership/start/publish/clear_cache` 仅 owner；`approve/reject/redo/batch-generate` 等按 edit 层（owner/editor）；SAFE_METHOD 按 view 层。前端所有会走 manage 层的入口（启动生成、发布、删除、改集数/新增一集、剧设置保存、配方绑定、清缓存、成员管理）必须按 `canManage` 禁用，edit 层按 `canWrite`；平台管理员不绕过成员表。
- **创作模型用 `/ai-models/creation/`**（轻量字段，**无 `is_active`**——历史事故：mock 加了该字段导致真实后端列表永远为空）；创作参数由选中模型的 `capabilities.gen_params` 驱动，不是静态数组。
- **`Shot.status` 不可依赖**（2026-12-08 核实 `apps/creation/models/play.py` + `serializers/play.py`）：该字段只读且后端流水线不写入（全仓无 `ShotStatus` 赋值）；素材就绪只更新 `current_image_asset` / `current_audio_asset`（`models/asset.py:_update_current_asset_fk`）。分镜展示状态按资产派生：显式 `REDO` 优先，图片就绪且（不需要配音或配音就绪）为「就绪」；是否需要配音按 `PlayGenParams.tts_enabled`（归一化同后端：`false`/`0`/`no`/`off` 视为关闭）+ 对白角色 `voice_profile.voice_id` 判定（2026-12-09 核实 `pipeline/dispatcher.py:tts_enabled`、`pipeline/creator_flow.py:voiced_shot_requires_audio`）（`src/utils/shotStatus.ts`）。
- 真实联调踩坑（隔离后端端口、curl 中文 GBK、antd 两字按钮插空格、mock 与真实 409 双路径等）见 `docs/engineering/reference/isolated-backend-smoke.md`，跑 `*_backend_smoke.mjs` 前必读。
