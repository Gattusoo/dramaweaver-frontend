# Design: 创作流程默认配方与一键模型配置

## D1 决策记录（2026-12-08，用户批准方案 1 + 2）

| 编号 | 决策 | 备选（拒绝理由） |
|---|---|---|
| Q1 | 未选配方时自动建/复用**个人「默认配方」**并绑定新剧 | 让用户建完再配（保持阻塞，问题未解决）；改后端默认配方（后端只读且影响面大） |
| Q2 | 阻塞项弹窗把模型写入**默认配方**并绑定本剧 | 直接改当前绑定配方：模板/他人配方会 403，用户自定义配方会被静默改写；新建匿名配方：配方列表膨胀 |
| Q3 | 自动准备只补空缺，不覆盖默认配方已选模型 | 每次建剧重选：用户手动调过的 IMAGE/TTS 会被重置 |
| Q4 | 无可用 LLM 时**不阻断建剧**，提示后由流程内一键配置兜底 | 拒绝建剧：用户失去已写好的梗概；创建空配方：无意义且列表噪音 |
| Q5 | custom 供应商只有属主且启用凭证才参与自动挑选 | 只看 is_active：后端 `is_model_usable_for_user` 会拒绝无凭证节点，保存必 400 |
| Q6 | 弹窗只配 LLM / IMAGE / TTS，不含 VIDEO | 五步流程不使用 video；视频模型留给配方编辑器 |
| Q7 | 默认值/读→写转换抽到 `agentConfigDefaults.ts`，编辑器复用 | 复制两份：PUT 全量提交时字段易漂移 |

## D2 契约矩阵（全部为既有端点，无后端改动）

| 端点 | 用法 | 权限 / 错误 |
|---|---|---|
| `GET /api/agent-configs/` | 找当前用户「默认配方」；列表按后端 `get_queryset` 只含本人 + 模板（admin 全量，前端再用 `created_by` 过滤） | IsAuthenticated |
| `POST /api/agent-configs/` | 创建默认配方；`created_by` 由后端 `perform_create` 写入，前端不提交 | IsAuthenticated；`name` 必填 |
| `PATCH /api/agent-configs/{id}/` | 补空缺 / 保存弹窗选择；只提交 `*_model_id`，未提交的 failover、prompt、行为默认由服务端保留 | 本人或 admin；模板/他人 403 |
| `GET /api/ai-providers/` | 模型候选项：平台 + 自己的 custom，嵌套 `models` | IsAuthenticated |
| `GET /api/user-credentials/` | 判断 custom 供应商是否有启用凭证 | 仅返回当前用户凭证 |
| `PATCH /api/plays/{id}/` | 绑定 `agent_config_id` | **仅 owner**（`PlayViewSet.manage_actions` 含 update/partial_update，`can_manage_play` = owner 成员；editor/admin 均 403） |

序列化器校验（`apps/creation/serializers/agent.py`）：模型必须存在、类型匹配、`is_model_usable_for_user`（平台可用；custom 需属主 + 启用凭证），否则 400。前端自动挑选与弹窗候选均按同口径收敛，避免“选得到、存不进”。

## D3 自动准备默认配方（建剧路径）

`ensureDefaultRecipeForNewPlay(userId)`：

1. `GET /agent-configs/`；找 `!is_template && name === '默认配方' && created_by === userId`。
   - mock 的 `POST /agent-configs/` 已按后端 `perform_create` 写入 `created_by`（`src/mock/routes.ts`），与真实后端同口径。
2. 已有默认配方：
   - 三类模型齐全 → 直接返回，不额外请求供应商。
   - 缺某一类 → 拉 `/ai-providers/` + `/user-credentials/`，只 PATCH 空缺模型字段；**不覆盖已有模型**。
   - 补空缺失败（网络/写入错误）→ 返回已有配方（至少可推进剧本步骤）。
3. 无默认配方：
   - 自动挑选 LLM/IMAGE/TTS/VIDEO 各第一个可用模型；无 LLM → 返回 `null`（不创建无意义配方）。
   - 创建 `默认配方`（description 留空；其余字段取编辑器默认值：retry_count=3、fallback_on_limit=true、KEY_CHECKPOINTS、SHOT、REFERENCE_IMAGE、style_params.aspect_ratio=9:16）。
4. `CreateHomePage` 仅在 `creatorFlow && agentConfigId == null && user` 时调用；拿到 id 后放入 `POST /plays/` 的 `agent_config_id`。
   - 返回 `null`/失败：继续建剧 + warning「进入流程后可一键配置模型」。
   - 自动推进（`creatorFlow=false`）不改变原有行为。

**模型挑选顺序**：平台供应商（`has_key !== false` 才可用；有 Key 优先）→ custom（`created_by === userId` 且启用凭证）→ 按 `priority`、`id`；模型按 `id`。同类型内平台优先，避免新用户默认落到私有计费渠道。

## D4 一键配置弹窗（流程路径）

入口：`no_llm_model` / `no_image_model` blocker、`no_tts_model` / `reference_not_supported` warning →「配置模型」；仅短剧 owner（manage 层）可点，editor/viewer/frozen/自动推进禁用并提示；`onOpenQuickConfig` 由 `PlayDetailPage` 持有弹窗状态。

数据加载（组件挂载时并行）：`/ai-providers/`、`/agent-configs/`、当前配方 `GET /agent-configs/{id}/`（失败忽略）、凭证 hook（`useCredentialedProviderIdsState`，暴露 `ids/loading/error/refresh`）。供应商、配方、凭证任一失败时弹窗展示错误 + 重试并禁用保存（不得把失败当「无默认配方」自动写入）。

候选收敛：以短剧属主 `play.created_by` 作为可用性判定用户（后端 flow 的 `owner` 口径）。入口本身仅 owner 可达，因此属主非当前用户的「编辑他人短剧」场景当前 UI 不可达；实现保留属主口径作为纵深防御，不为此场景提供专门提示。凭证状态未明时 custom 不算可用，但**预填等待凭证状态明确后再执行**（不能在 loading 中按空集预填）。

预填按字段执行（`touchedRef` / `filledRef` 分别记录用户手选与已预填），优先级：
1. 个人默认配方的现有模型；
2. 本剧当前配方的模型（只读参考）；
3. `pickDefaultModelIds` 自动挑选。
单项缺失时回退到自动挑选（例如默认配方有 LLM 但无 TTS）。供应商/配方/绑定配方/凭证任一未明确（`prefillReady=false`）时不预填且禁用保存；用户已手选的字段不被预填覆盖，未触碰字段在数据就绪后补齐。

保存：
1. `llm_model_id` 必填（按钮提示；后端允许空但流程仍会阻塞）。
2. `saveDefaultRecipeModels(userId, ids)`：
   - `ids` 只含「用户手选或已预填」的字段；未就绪字段不提交，避免加载窗口内用 `null` 清空共享默认配方的 IMAGE/TTS。
   - 有默认配方 → `PATCH` 只提交已知 `*_model_id`；降级链、Prompt、行为默认与 video 由服务端原样保留（也避免整包 PUT 重放陈旧降级链被 400 拒绝）。
   - 无 → `POST` 创建默认配方。
3. `PATCH /plays/{id}` `{agent_config_id}` 绑定。
4. 成功：message + `onSaved()` → `refresh(true)` + `flowRefreshToken++`（CreatorFlowPanel 重拉 flow）。
5. 失败：`getErrorMessage` 展示，不关闭弹窗，不乐观更新。

边界：
- 当前配方非默认（模板/他人/自定义）→ 弹窗显示 info：「保存后本剧改用默认配方；原配方不会被修改」。
- 无任何 active 模型 → warning Alert：admin 跳 `/ai-providers`，非 admin 跳 `/settings/credentials`；保存按钮禁用。
- 属主非当前用户的场景当前 UI 不可达（入口仅 owner），弹窗不再提供「只能选平台模型」的 Alert；`playOwnerId` 仅作纵深防御。
- 冻结（frozen）/ 只读（viewer）/ 非 owner（editor）→ 入口按钮禁用（`frozen`/`writeLocked`/`canManage`）；editor 另显示「仅短剧属主可绑定配方」。
- 并发双击：`saving` 锁；`PATCH` 只提交已知模型字段，跨会话并发最后写入者生效（个人默认配方场景可接受）。

## D5 组件与依赖方向

- `src/api/agentConfigDefaults.ts`：api 层；只依赖 types/api（不依赖页面/组件），供页面与组件复用。
- `src/components/creator-flow/QuickModelConfigModal.tsx`：组件层；依赖 api、hooks、antd；不 import mock。
- `CreatorFlowPanel` 只新增回调 prop，不在流程组件内直接发配方写请求（保持投影/展示职责）。
- `AgentConfigEditorPage` 删除本地 `DEFAULTS`/`toForm`，改 import 共享模块（行为不变）。

## D6 测试策略

- mock API 级（`creator_flow_smoke.mjs`）：
  - `pickDefaultModelIds([])` → 全 null（无模型边界）；
  - `isModelUsable` 分支：属主 + 启用凭证 custom 可用；无凭证/他人 custom/平台无 Key 不可用；
  - `ensureDefaultRecipeForNewPlay(1)` 创建默认配方（llm 非空），重复调用不新增（复用）；
  - 建剧 UI 提交时 `agent_config_id` 指向默认配方；无可用模型时仍建剧（payload 为空）；
- mock UI 级：
  - `/plays/3?tab=flow` + `missingModels:['llm']` → blocker 出现「配置模型 / 选择配方 / 管理配方」；
  - 打开弹窗 → LLM 预填（保存按钮可用）+ 模板切换提示 → 保存 → 弹窗关闭，页头配方 chip 变为「默认配方」；
  - 「选择配方」抽屉的配方下拉有选项（manual + deps 回归）；
  - TTS 仅 warning（assets 步骤）也有「配置模型」；
  - 配方列表请求失败 → 可见错误 + 禁用保存，重试后恢复；
  - 配方列表延迟 + 加载窗口内手选 LLM → 保存后默认配方 IMAGE/TTS 保持原值（部分 PATCH 回归）；
  - 同一 `plays/:id` 路由切剧 → 旧重做/结果弹窗不得带到新剧；
  - viewer 直链 `?action=review|redo` 不弹审核/重做，且钱包置 0 时 redo 仍 403（权限先于计费）。
- 真实后端（新增 `tests/model_quick_config_backend_smoke.mjs` + `tests/smoke_model_quick_config.py`，隔离 Django）：
  - 普通用户（非 admin）`POST /agent-configs/` 用平台 LLM → 200，`created_by` 为自己；
  - `PATCH /plays/{id}` 绑定 → 200，读回 `agent_config.name/id` 正确、默认配方仍只有一份；
  - 快捷配置保存保留 retry_count / prompt_templates / llm_failover 哨兵（PATCH 只写模型字段）；
  - 用他人 custom 模型（无凭证）→ 400（错误含「属于其他用户的私有供应商」）；
  - viewer 绑定 → 403；editor 入口禁用（manage 层仅 owner）；匿名 → 401。
  - stub Celery / 临时 sqlite / 不触发付费生成。

## D7 知识时效

- `.claude/rules/frontend-contracts.md` 已补 PlayViewSet 三层权限口径（manage/edit/view + 入口 gating 要求，2026-12-08 核实）。
- `docs/engineering/codebase-index.md` 新增 `agentConfigDefaults.ts` / `QuickModelConfigModal.tsx` 条目（`npm run index`）。
- session note 记录默认配方约定（创建即绑定、弹窗只写个人默认配方）供后续会话复用。
