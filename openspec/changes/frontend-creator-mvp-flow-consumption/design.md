# Design: 创作者五步流程前端消费

## Context

后端 `2026-12-01-creator-mvp-flow` 把个人创作者流程收敛为五步：`script → cast → storyboard → assets → compose`。流程状态是投影而非新表：

- `Asset(EPISODE_SCRIPT).metadata.script_draft` 是剧本结构化事实源；
- `TaskRecord` 的 `task_type/status` 决定步骤运行中 / 失败；
- `Scene` / `Shot` 决定分镜完成度；
- `Asset(IMAGE/AUDIO/BGM/VIDEO)` 决定素材与合成完成度。

前端已有 `PlayDetailPage`、`EpisodeEditorPage`、`CharacterList`、素材 / 任务组件、统一响应信封与权限工具。本变更只新增流程消费层，不复制既有编辑能力。

## D1: 入口与信息架构（待确认）

### 方案 A（已确认）：PlayDetailPage 增加「创作流程」Tab

在现有「剧集列表 / 素材库」之外增加「创作流程」Tab，顶部五步步骤条，下方当前步骤面板；剧本 / 角色 / 分镜 / 素材 / 合成各自展开。分镜细粒度编辑深链到既有 `EpisodeEditorPage`。

- 优点：复用详情页的权限、刷新、导入提示与删除 / 保存入口；不新增路由与导航；MVP 成本最低。
- 缺点：详情页变长；步骤面板与「剧集列表」信息有重叠；未来若流程成为主入口，需要再拆独立页。
- 参考：即梦「短剧工作室」把剧本、角色、分镜、视频、后期放在同一项目内，强调「同一项目内改一句台词不必全流程重做」：[AI工具集实测](https://ai-bot.cn/jimeng-ai-drama-studio-review/)、[百度百科](https://baike.baidu.com/item/%E5%8D%B3%E6%A2%A6%E7%9F%AD%E5%89%A7%E5%B7%A5%E4%BD%9C%E5%AE%A4/69504884)。

### 方案 B：独立 `/plays/:id/flow` 路由

新建全屏五步向导页，PlayDetailPage 只放入口。

- 优点：专注、可做深链接、步骤条与轮询状态不被详情页其他内容干扰；更接近「向导」。
- 缺点：新增路由 / 导航 / 返回路径；需要重复处理详情页已有的导入提示、权限、刷新；MVP 面积更大。
- 参考：可灵 likli 以 Agent 工作台串起「脚本 → 分镜 → 镜头生成 → 配音剪辑」，过程可见、可随时改：[AI工具集 likli](https://ai-bot.cn/sites/90133.html)；可灵创作台的分镜推演 / 参考素材界面：[klingai.com](https://klingai.com/app/ai-image/mech-sword-duel/)。

### 方案 C：扩展 GenerationConsole（不推荐）

在 `console/:playId` 增加流程模式，复用任务轮询。

- 优点：已有任务表与轮询。
- 缺点：控制台偏运维 / 任务视角，不是创作者主路径；流程与任务表耦合，权限与信息层级更复杂。

**决策门（2026-12-02 已确认）**：方案 A；新建页默认选中五步向导（可切回自动流程）；剧本编辑器 MVP 只做结构化（场景/节拍/角色名），不做原始 JSON 高级模式；旧 `auto_advance=true` 项目流程 Tab 只读、禁用 run；CharacterList 声线目录从 optionalEndpoint 降级改为正常调用（后端已确认认证用户只读可读）；后端 cast 自动分配默认声线（MALE/FEMALE 同性别最小 id），UI 标注「自动分配」可修改，UNKNOWN 显示「未分配」引导手动选。

**12.4 TTS 开关决策（2026-12-03 已确认）**：采用方案 ②，在 `PlaySettingsDrawer` 的「编辑生产规则」区提供「启用配音」Toggle；流程页只读显示 `tts_enabled` 状态，不在资产面板重复放置开关；建剧页本期不新增开关（默认 true）。保存时 `PATCH /api/plays/{id}/` 必须合并完整 `gen_params`（保留 `auto_advance` 等键），关闭后刷新 flow，compose CTA 显示「静音合成」。

## D2: 契约矩阵（以后端代码与真实响应为准）

| 端点 | 方法 | 请求 | 成功 | 错误 / 权限 |
|---|---|---|---|---|
| `/api/plays/` | POST | `creator_flow?: boolean`（write-only，不落模型）；显式 `total_episodes/audit_mode/gen_params` 优先 | `201 Play`（`creator_flow` 不在响应回显字段中） | 认证用户可建；`creator_flow=true` 时默认单集、Episode 1、`auto_advance=false`、`audit_mode=NONE` |
| `/api/plays/{id}/flow/?episode=` | GET | `episode` 可选，为 **Episode 主键 id**（非集号）；缺省第一集 | `200 {play, episode, episode_detail{id,episode_number,status}, auto_advance, tts_enabled, steps[]}` | view 权限；无分集 / 分集不属于该剧 `400 reason=no_episode` |
| `/api/plays/{id}/flow/{step}/run/` | POST | `{episode?, force?, confirm_remove?}`（`episode` 为主键 id） | `202 {step,status,noop:false,dispatched[],reused[],blockers,warnings,flow}`；无任务 `200 {step,status,noop:true,message,blockers,warnings,flow}`；cast 可能附 `created_character_ids[]` | edit 权限；`409 active_task`；`400 flow_blocked / compose_incomplete / step_unknown`；冻结 `403/4003`；计费 `402/4001`（顶层 `needed/balance`）、`402/4029`、`409 quota_exceeded` |
| `/api/plays/{id}/flow/script/import/` | POST | `{text, episode?, confirm_remove?}` | `201 {asset_id,script_asset,version,scenes,scene_ids,removed_scene_numbers,draft,script_draft}`（`asset_id`/`script_asset` 同值；`scenes`/`scene_ids` 同值；`draft`/`script_draft` 同值） | edit 权限；空 / 超长 `400 invalid_script`；`409 active_task / scene_removal_conflict` |
| `/api/plays/{id}/flow/script/draft/` | GET | `episode` 可选 | `200 {asset_id,script_asset,version,text,draft,script_draft,invalid}` | view 权限；无剧本 `404 no_script` |
| `/api/plays/{id}/flow/script/draft/` | PUT | `{expected_version, draft, confirm_remove?, episode?}` | `200 {asset_id,script_asset,version,scenes,scene_ids,removed_scene_numbers,draft,script_draft}` | edit 权限；版本不一致 `409 version_conflict`；校验失败 `400 invalid_script`；`409 scene_removal_conflict / active_task`；无剧本 `400 no_script` |
| `/api/voice-profiles/` | GET | — | `200` 分页列表 `[{id,name,gender,provider,voice_id,parameters,preview_url,created_at}]` | 已认证可读；写仍限平台管理员 |
| `/api/characters/` | POST / PATCH | `{name, role, description, appearance_prompt, voice_profile_id?, ...}` | `201/200 Character`（读侧 `voice_profile` 嵌套 `{id,name,gender,provider,voice_id,parameters,preview_url,created_at}`；`voice_profile_id` 写字段） | 剧内写权限 |
| `/api/plays/{id}/redo/` | POST | `{granularity:"SHOT", target_id, asset_types?: ["IMAGE","AUDIO"], preview_version?}` | `200 Play`（全量 Play 序列化器） | edit 权限；`400` 参数非法；`409 RedoStaleError`（preview_version 校验失败） |
| `/api/plays/{id}/batch-generate/` | POST | `{scope:"scene"\|"episode", target_id, asset_types?: ["IMAGE","AUDIO"]}` | `200 {dispatched[], reused[], skipped[], summary{dispatched,reused,skipped,shot_count}}` | edit 权限；冻结 `403/4003`；只读成员 `403`；跨剧/未知目标 `400` |
| `/api/task-records/{id}/retry-failed/` | POST | — | `200 {retried:true, new_task_id}`；发送失败 `503 {detail}`；非 FAILED `400 {detail}` | edit 权限；新 TaskRecord `input_summary.retry_of` 审计链；RECOVERY_REQUIRED 不走此入口 |
| `/api/assets/{id}/download/` | GET | `?version=`（仅 VIDEO 支持历史版本） | 文件流（FileResponse / 签名 URL）；PREVIEW 带 `X-Artifact-Kind: preview` | 读权限；非 READY 且无 version `410 reason=not_ready`；REMOTE 无受控对象 `410`；非成员 `404` |

**统一错误信封**：所有端点遵循 dvadmin 双层信封 `{code,msg,data}`；`reason` 与 `blockers` 提升到信封顶层。前端 `client.ts` 的 `normalizeEnvelopeError` 已合并顶层 extras 到 `error.data`，需新增 flow 专用 helper 读取 `body.reason` + `body.blockers[]`（blocker 元素 `{code,message,refs?}`），禁止只取 `detail` 丢掉 `reason/blockers`。稳定 reason 至少包括：`no_episode`、`step_unknown`、`flow_blocked`、`compose_incomplete`、`active_task`、`version_conflict`、`scene_removal_conflict`、`invalid_script`、`invalid_draft`、`play_frozen`、`insufficient_points`、`daily_render_exhausted`、`quota_exceeded`。常见 blocker code：`no_llm_model`、`no_image_model`、`no_credential`、`no_script`、`no_characters`、`invalid_draft`、`no_shots`、`missing_image`、`missing_subtitle`、`upstream_stale`、`frozen`。常见 warning code：`no_voice`、`no_tts_model`、`unassigned_dialogue`、`missing_dialogue_beats`、`missing_audio`、`tts_failed`、`shot_count_warning`、`duration_warning`、`reference_not_supported`、`no_bgm`。

**dispatched 元素形状**：`{task_id, task_type, status, target{shot?,scene?,episode?}}`。`reused` 在 flow run 响应中恒为空数组 `[]`（占位，对齐 batch-generate 形状）；flow 幂等通过「缺失子任务派发」实现，已就绪子任务不回显。

**权限矩阵（与后端 `can_view_play`/`can_write_play` 一致）**：

| 身份 | flow GET | flow run / import / draft PUT | 说明 |
|---|---|---|---|
| owner / editor（active） | ✅ | ✅ | 全功能 |
| viewer（active） | ✅ | ❌ `403`（业务 `code=4030`，非冻结） | 只读；UI 隐藏/禁用写入口；不触发 `isFrozenError` |
| 非成员 / 已被移除 | ❌ `404` | ❌ `404` | `get_object()` 抛 404，不泄露内容 |
| 匿名 | ❌ `401` | ❌ `401` | ProtectedRoute / 全局拦截器 |
| 冻结剧（`frozen_reason` 非空） | ✅（steps blockers 含 `frozen`） | ❌ `403 code=4003 reason=play_frozen` | 全流程写按钮禁用，展示冻结原因 |
| 平台管理员 | ❌（无业务接口访问权） | ❌ | 跨剧查看走 `/api/admin/plays/{id}/review/` |

**Play 创建默认值（`creator_flow=true` 时）**：`total_episodes` 缺省 → 1；`audit_mode` 缺省 → `NONE`；`gen_params.auto_advance` 缺省 → `false`；同事务 `Episode.objects.get_or_create(episode_number=1)` 与 owner 成员行。显式传入的集数/审核模式/`gen_params` 优先，不被覆盖。旧客户端不传 `creator_flow` 时行为不变。

## D2.5: 后端真实代码核对（0.3 证据，2026-12-02）

逐项核对后端代码与 `docs/API.md`，确认 mock 字段不得超出以下真实字段清单。

**后端 change 归档状态**：`2026-12-01-creator-mvp-flow` 未归档（仍列于 `openspec/changes/`，P0 70/76，余 8.x P1；7.7 前端项已迁至本仓库）；`openspec/changes/archive/` 无此 change。静态门禁（quality_gate `--runtime` 0 error、Django check、makemigrations check、openspec validate `--strict`）通过；全量 `manage.py test apps` 2083 用例 OK exit 0（2026-12-02，后端交接记录）。

**真实环境台账引用**：后端 `docs/harness/verification-ledger.md`「2026-12-01 creator-mvp-flow」段登记 6 项：

| 验证项 | 状态 | 截止日期 |
|---|---|---|
| API→local worker→素材→字幕→合成全链（fake adapters） | 模拟验证 | — |
| 真实 LLM / 图像 / TTS 供应商调用（含凭证、用量与计费） | 未验证 | 2026-12-15 |
| Windows `run_local_worker` 独立进程、worker 中断与恢复 | 未验证 | 2026-12-15 |
| FFmpeg/ffprobe 真实编码、字幕烧录、配音裁剪、成片时长校验 | 未验证 | 2026-12-15 |
| BGM 素材库真实文件（mood 匹配、授权元数据） | 未验证 | 2026-12-15 |
| 前端五步向导契约（步骤条、flow 轮询、错误 reason/blockers、手动补角色/选声线） | 未验证 | 2026-12-15 |

含义：本变更的「真实后端 smoke」只能验证契约/权限/信封（隔离 Django + sqlite），不能验证真实生成链路；前端交付三态记录中「真实供应商生成/FFmpeg 成片/真实 worker」必须标 **未验证** 并指向后端台账，owner 后端仓库属主，截止 2026-12-15。

**flow 响应字段清单（`pipeline/creator_flow.py` 组装，非 DRF Serializer）**：

- 顶层：`play`（pk）、`episode`（pk）、`episode_detail{id,episode_number,status}`、`auto_advance`、`tts_enabled`、`steps[]`
- step：`id`、`step`（同值）、`status`、`stale`、`ready`、`blockers[]`、`warnings[]`、`next_action`、`artifacts`、`estimate`
- blocker/warning：`{code, message, refs?}`
- estimate：`{image_calls, tts_seconds, llm_calls, cost_min, cost_max, currency, confidence}`（`cost_min/cost_max` 为字符串化的 Decimal 或 null；`confidence` ∈ `low|medium|none`，无价时 `none`）
- artifacts 各步固定键（mock 不得新增键）：
  - script：`{script_asset(pk|null), version?, text_length?, scene_count, character_count, shot_count, source?, updated_at?}`（无剧本时只有 `script_asset/scene_count/character_count/shot_count` 4 键）
  - cast：`{characters[{id, name, role, voice_profile(=voice_profile_id), voice_name, reference_image(=reference_image_id)}]}`
  - storyboard：`{scenes[{id, scene_number, shot_count}], shot_count}`
  - assets：`{image_count, audio_count, subtitle_ready, bgm_ready, missing_image[], missing_audio[]}`
  - compose：`{video_asset_id(pk|null), video_url(string, 无成片为空串), version(null|number)}`
- run 响应：`{step, status, noop, dispatched[], reused[], blockers, warnings, flow}` + 可选 `created_character_ids[]`；noop 分支另有 `message`；dispatched 元素 `{task_id, task_type, status, target{shot?,scene?,episode?}}`
- import/PUT 响应：`{asset_id, script_asset, version, scenes, scene_ids, removed_scene_numbers, draft, script_draft}`（三组同值别名是后端刻意冗余，mock 可全返或按同值处理，不得新增其他键）
- draft GET 响应：`{asset_id, script_asset, version, text, draft, script_draft, invalid}`
- ScriptDraft JSON：`{schema_version:1, source:"generated|imported", characters[{key,name,role,description,appearance_prompt,gender_hint}], scenes[{scene_number,location,time_of_day,description,mood,beats[{type:"dialogue",character_key,dialogue}|{type:"action",action}]}]}`；`gender_hint` ∈ `MALE|FEMALE|UNKNOWN`；`role` ∈ `PROTAGONIST|SUPPORTING|ANTAGONIST`；`time_of_day` ∈ `DAY|NIGHT|DUSK|DAWN`；`beats` 的 `character_key` 引用 `characters[].key`

**VoiceProfile 字段（`serializers/play.py:60`）**：`{id, name, gender, provider, voice_id, parameters, preview_url, created_at}`；`provider` 为 AIProvider 主键；Character 读侧嵌套 `voice_profile` 同形状、写侧 `voice_profile_id` 主键。

**后端测试覆盖对照（`test_creator_flow.py` 41 例 + `test_script_draft.py` 20 例 + `test_auto_advance_gate.py` 6 例 + `test_creator_flow_smoke.py` 2 例纵向 smoke）**，前端 mock/错误分支需覆盖的同名单测（括号内为后端已验证行为）：

- 建剧默认值：`test_creator_flow_defaults_single_episode_and_no_auto_advance`、`test_explicit_values_are_respected`、`test_legacy_client_creation_unchanged`
- 投影：`test_new_project_projection`（五步 id 顺序 `script→cast→storyboard→assets→compose`、初始 script ready + generate_outline、cast locked + no_script）、`test_outline_ready_next_action_is_generate_script`、`test_flow_estimate_shape`
- 错误 reason：`test_no_episode_returns_stable_reason`（400 + code 4000 + reason=no_episode）、`test_episode_must_belong_to_play`、`test_unknown_step_rejected`、`test_empty_import_text_returns_invalid_script`
- 幂等与冲突：`test_script_run_dispatches_outline_once`（重复 run → 409 active_task）、`test_import_get_edit_and_version_conflict`、`test_import_conflicts_with_running_script_task`、`test_scene_removal_requires_confirmation`、`test_force_does_not_rerun_done_step`
- 角色/声线：`test_cast_without_image_model_skips_character_ref`、`test_failed_character_ref_is_warning_not_cast_failure`、`test_unknown_gender_does_not_guess_voice_and_manual_selection_recovers`、`test_no_characters_can_be_manually_added_then_cast_completes`、`test_voice_catalog_readable_by_creator_writable_only_by_admin`
- 素材/合成：`test_missing_image_and_voice_lock_assets_without_dispatch`、`test_missing_tts_model_locks_assets_without_dispatch`、`test_compose_without_materials_returns_compose_incomplete`、`test_bgm_failure_is_warning_not_step_failure`、`test_failed_asset_targets_retry_without_rerunning_ready`
- 权限：`test_owner_editor_viewer_matrix`、`test_removed_member_and_other_user_see_404`、`test_anonymous_unauthorized`、`test_all_steps_enforce_write_permission`、`test_read_only_member_403_precedes_active_task`、`test_frozen_play_rejects_run`
- 凭证/模型：`test_no_credentials_locks_script`、`test_missing_llm_model_locks_script_without_dispatch`
- 计费：`test_insufficient_points_blocks_dispatch_without_task`、`test_quota_exceeded_returns_409_without_task`、`test_daily_render_quota_maps_to_4029`
- stale/恢复：`test_script_edit_marks_storyboard_stale_and_force_redispatches`、`test_failed_outline_redispatched_once`、`test_import_write_failure_leaves_no_half_script`、`test_import_triggers_downstream_only_after_commit`

**无 mock 专属字段确认**：以上字段清单均来自后端 pipeline 组装代码与 serializer 源码，未包含任何「看起来应该有」的字段。flow 响应由 `pipeline/creator_flow.py` 手工组装（非 DRF Serializer），前端类型以该代码为准。

**Flow step 形状**：

```json
{
  "id": "script",
  "step": "script",
  "status": "ready|running|failed|done|locked",
  "stale": false,
  "ready": true,
  "blockers": [{"code": "no_llm_model", "message": "...", "refs": {}}],
  "warnings": [{"code": "no_bgm", "message": "...", "refs": {}}],
  "next_action": "generate_outline|generate_script|cast_characters|generate_storyboard|generate_assets|compose|wait|retry|resolve_blockers|rerun|none",
  "artifacts": {},
  "estimate": {
    "image_calls": 0,
    "tts_seconds": 0,
    "llm_calls": 1,
    "cost_min": "0.10",
    "cost_max": "0.10",
    "currency": "CNY",
    "confidence": "low|medium|none"
  }
}
```

- `status` 优先级：必需任务运行中 `running` → 必需任务 FAILED 且无在跑 `failed` → 完成条件满足 `done` → 配置 / 前置缺失 `locked` → `ready`。
- `stale=true` 只表示上游已更新、产物可能过期；不删除镜头 / 素材 / 成片。
- `CHARACTER_REF` / `BGM_SELECT` 为可选任务：失败只进 `warnings`（`reference_not_supported` / `no_bgm`），不使步骤 `failed`。
- 常见 warning：`no_voice`、`no_tts_model`、`unassigned_dialogue`、`missing_dialogue_beats`、`missing_audio`、`tts_failed`、`shot_count_warning`、`duration_warning`、`reference_not_supported`、`no_bgm`。

**estimate 补充（契约核对 2026-12-02）**：后端 `_cost_pair()` 对每个任务返回 `value, value`（`creator_flow.py:527`），`cost_min` 与 `cost_max` 实际恒等，不是真正的区间。UI 渲染时当 `cost_min === cost_max` 显示单值（「约 ¥0.10」），不要显示成「0.10 ~ 0.10」区间。`cost_min=null`（未配置定价）显示「暂无定价」，不显示 0。

**TTS 可选化补充（D-020，2026-12-02 后端代码核对）**：`gen_params.tts_enabled` 缺省 true，`flow` 顶层返回 `tts_enabled`；TTS 关闭时不派发 `TTS_GEN`、assets 的 `estimate.tts_seconds=0`，compose 的 `estimate.tts_seconds` 恒为 0（静音合成）。`no_voice`、`no_tts_model`、`unassigned_dialogue`、`missing_audio`、`tts_failed` 只进 warnings；`compose` blockers 仅 `missing_image/missing_subtitle/no_shots`；`assets` 完成条件只要求“TTS 可用且有有效声线”的镜头有音频，无声线/未绑定对白/关闭 TTS 不阻塞。TTS 失败仍使 assets failed 可重试；关闭 TTS 或清空声线后历史失败不再计入。`PATCH /api/plays/{id}/` 的 `gen_params` 是整体替换，切换 TTS 必须合并完整 `gen_params`。

**成片预览补充（契约核对 2026-12-02）**：compose artifacts 只含正式 VIDEO 的 `video_asset_id/video_url/version`。`X-Artifact-Kind: preview` 只在 `/assets/{id}/download/` 对 PREVIEW 资产返回，flow artifacts **不包含** preview 引用。MVP 预览/下载只走正式 VIDEO；PREVIEW 预览继续由既有 EpisodeEditor / 素材页消费，本变更不新增 preview 入口。

**script 步骤 done 判定补充（契约核对 2026-12-02）**：后端 `_satisfied("script")` 有一条隐式规则——若 EPISODE_SCRIPT 失败时间晚于当前剧本资产创建时间，视为「仍缺失」，允许 run 重试（`creator_flow.py:435-437`）。这解释了「有剧本但步骤 failed」的状态，mock 状态机必须覆盖该分支。

**统一错误信封**：`{code,msg,data}`；`reason` 与 `blockers` 在信封顶层。前端 `client.ts` 已合并顶层附加字段，需新增类型化读取，禁止只取 `detail` 丢掉 `reason/blockers`。

## D2.6: 真实后端 smoke 契约核对（2026-12-02，隔离 Django + 临时 sqlite + 真实 HTTP）

`tests/smoke_creator_flow.py` + `tests/creator_flow_backend_smoke.mjs` 42/42 通过，核对出以下运行时行为（mock 与 UI 分支按此对齐）：

- **权限拒绝码与冻结不同**：viewer / 只读成员写请求被全局权限中间件拒绝，返回 `403` 且业务 `code=4030`，**不带** `reason`；冻结写返回 `403 + code=4003 + reason=play_frozen`。前端只对后者识别 `isFrozenError` 并禁写；前者仍由全局拦截器提示，不误判为冻结。mock 的 viewer 写只返回 `403 {detail}`（无 4030），仅形状差异，UI 不依赖该 code。
- **冻结不改变投影状态**：冻结后 `GET flow` 仍 200，已完成步骤仍为 `done`，steps 的 blockers 增加 `frozen`；run / import / draft PUT 全部 `403/4003`。UI 应展示冻结横幅并禁用写按钮，但不把步骤改回 locked。
- **cast 是同步步骤**：无阻塞时返回 `200 noop:true`（不是 202），响应可带 `created_character_ids`，角色与默认声线在同请求内落库；重复 cast 幂等，不再新建角色。前端 run 逻辑必须同时接受 200 noop 与 202。
- **默认声线按性别自动分配**：cast 创建的 FEMALE/MALE 角色分别绑定同性别 `VoiceProfile`；`UNKNOWN` 不猜，保持未分配。UI「自动分配」标注与真实行为一致。
- **scene_removal_conflict 只在被删场景有下游镜头时触发**：剧本导入 / 编辑移除场景时，若该场景已有镜头才返回 `409 refs.scenes`；无下游镜头直接删除成功。`confirm_remove=true` 后才删镜头与场景。
- **voice-profiles 只读开放**：已认证创作者 GET 200，写仍 403；CharacterList 正常调用无需 optionalEndpoint 降级（决策 5 已验证）。
- **无 agent_config**：script 步骤 `locked` + `no_llm_model`，run 返回 `400 flow_blocked` 且不创建 TaskRecord（幂等，不产生空任务）。
- **Play 创建**：`creator_flow=true` 默认单集、首集 Episode、`auto_advance=false`；响应不回显 `creator_flow`；创建后 PATCH 该字段被拒（write-only）。旧客户端不传时行为不变（10 集 / auto_advance 默认开启）。

**2026-12-03 D-020 补充（TTS 可选化，真实后端 51/51）**：

- `GET flow` 顶层 `tts_enabled` 缺省 `true`；`PATCH /api/plays/{id}/` 的 `gen_params` 整体替换，前端必须合并完整对象（保留 `auto_advance`），真实后端验证 `{auto_advance:false, tts_enabled:false}` 落库。
- `cast` 无声线时返回 `200/202` 且 cast `status=done`，`no_voice` 只在 `warnings`；真实后端 `beforeBlockers=["no_characters"]`、run 后 `warnings=["no_voice"]`。
- `assets` 在缺 TTS 模型时由图片+字幕完成（`status=done`，`no_tts_model` 仅 warning）；`tts_enabled=false` 时 assets/compose `estimate.tts_seconds=0`。
- TTS 任务失败时 `assets=failed` + `tts_failed` warning；关闭 TTS 后历史失败不再计入，assets 回到 `done`；compose 仅 `missing_audio` warning，`POST compose/run` 返回 202（不是 `compose_incomplete`）。

## D3: 状态与轮询

- 以 `GET flow` 为唯一状态源；`run/import/draft PUT` 成功后用响应内 `flow` 立即更新，再启动轮询。
- 轮询条件：任一 step `status === "running"` 或 `ready` 为 true 但 `next_action === "wait"`；间隔 2–3s；无运行中任务即停止；页面隐藏 / 卸载时清理定时器。
- 切换 play / episode 时取消旧请求并清空 flow 状态；旧响应不得写入新视图（R10 identity/effect 类缺陷）。
- 禁止本地乐观置为 `done`；`202` 只表示已派发，`200 noop` 才表示无需派发。`active_task` 409 时刷新 flow，展示运行中状态，不重复派发。
- `auto_advance=true`（旧自动流程）时展示只读提示：流程状态仅供参考，运行按钮默认禁用，避免与自动链重复派发；`auto_advance=false` 才启用逐步运行。

## D4: 剧本步骤

- 入口：`next_action=generate_outline` → 「生成大纲」；`generate_script` → 「生成剧本」；`done + stale` → 「重新生成」；`failed` → 「重试」。
- 导入：textarea 粘贴已有剧本；提交 `POST flow/script/import/`；成功 201 后展示 `draft` 与 `scenes`，并刷新 flow。`invalid_script` 用 blockers 逐条展示，不清空用户输入。
- 编辑：结构化编辑器按 `scenes[]` 分段，每个 `beat` 为 dialogue（`character_key` + `dialogue`）或 action（`action`）；角色名来自 `characters[]`。保存携带 `expected_version`（来自 GET draft 的 `version`），成功后版本号递增。
- 冲突：
  - `409 version_conflict`：提示「剧本已被其他窗口修改」，重新 GET draft，不覆盖本地输入；用户确认后再基于新版本保存。
  - `409 scene_removal_conflict`：展示 `blockers[].refs.scenes` 的场号；用户确认删除关联镜头 / 素材后，以 `confirm_remove=true` 重提；取消则保留原稿。
  - `409 active_task`：展示「当前集剧本任务运行中」，禁用保存 / 导入直到轮询结束。
- `invalid_draft`：GET draft 的 `invalid=true` 时只读展示原文并引导重新生成，不把非法 draft 送入编辑器保存。
- 保存后 `storyboard/assets/compose` 的 `stale=true` 只提示「上游已更新」，不自动删除旧产物。

## D5: 角色与声线

- 角色面板展示 `artifacts.characters[]`：姓名、role、声线名、定妆图 id。
- `no_characters`：
  - 剧本 `characters` 为空且 Play 无角色 → 展示「手动补角色」；复用 `CharacterList` 的新增 / 编辑弹窗，成功后重新 `cast`。
  - `refs.names` 非空 → 展示未落库的角色名，提示重新 cast。
- 声线：`GET /api/voice-profiles/` 只读列表；角色编辑的 `voice_profile_id` 写回；`no_voice` 只作为 warning，逐角色展示缺失项并跳过对应配音，不阻塞 cast/assets/compose；TTS 关闭时不显示 `no_voice` warning。
- `gender_hint=UNKNOWN` 不自动匹配；UI 不猜声线，只展示可选目录。
- `reference_not_supported` 是 warning：定妆图失败不阻塞 cast；提供「重试定妆图」入口（复用 CHARACTER_REF 任务重派），不把 cast 标成 failed。

## D6: 分镜、素材、合成

- **分镜**：展示 `artifacts.scenes[].shot_count` 与 `shot_count`；`unassigned_dialogue` / `missing_dialogue_beats` 用可点击 refs 跳到 EpisodeEditor 对应镜头；`shot_count_warning` / `duration_warning` 只提示。主 CTA 为「生成分镜」/「重新生成」；细粒度编辑走 `/plays/:id/episodes/:episodeId`。
- **单镜重做**：复用既有 `redo`（`granularity=SHOT`）、`batch-generate`、`retry-failed`；不调用 `flow/{step}/run/` 重跑整步。重做后刷新 flow 与素材；`retry_of` 在任务详情展示。
- **素材**：展示 image_count / audio_count / subtitle_ready / bgm_ready 与 `missing_image` / `missing_audio` 镜头 refs；`estimate` 在运行前展示 `image_calls/tts_seconds/cost_min/cost_max/currency/confidence`；`cost_min=null` 显示「暂无定价」，不显示 0。
- **合成**：`compose_incomplete` 的 blockers 仅按 `missing_image/missing_subtitle/no_shots` 分组列出镜头号；`missing_audio` 只作为“静音合成”warning，不进入 blockers。补齐图片 / 字幕 / 镜头后重新运行。成片 `artifacts.video_url/video_asset_id` 提供预览与下载；`stale` 时 CTA 为「重新合成」，旧成片保留到新版本 READY。

## D7: 权限、错误与计费

- 权限 UI 与后端一致：`canWritePlay` 才显示 run / import / draft PUT；viewer 只读；非成员 / 移除用户由 `get_object()` 返回 404；匿名由 `ProtectedRoute` / 401 处理。
- 冻结：`403 + code=4003 + reason=play_frozen` → 全流程写按钮禁用，展示冻结原因；不反复 toast。
- 计费：`402 + 4001`（insufficient_points）展示 `needed/balance`；`402 + 4029`（daily_render_exhausted）展示当日额度；`409 quota_exceeded` 展示并发上限；均不创建 TaskRecord，前端不重试。
- `active_task` 409：展示运行中，轮询 flow，不显示「失败」。
- `flow_blocked` / `compose_incomplete`：内联 blocker 列表，不用 toast 代替；每个 blocker 提供可执行 CTA（补模型 / 补声线 / 补镜头 / 重跑）。
- 所有错误读取顶层 `reason` 与 `blockers`；未知 reason 回退到 `msg`，不吞错。

## D8: Mock 与真实后端

- mock 只使用真实序列化器字段；flow mock 必须覆盖：五步状态、running→done、failed→retry、stale、`no_llm_model/no_image_model/no_credential/no_characters`、`no_voice/no_tts_model/unassigned_dialogue/missing_audio/tts_failed` warning、`compose_incomplete`、`active_task`、`version_conflict`、`scene_removal_conflict`、`invalid_script`、`4001/4029/4003`、`auto_advance=true/false`、`tts_enabled=true/false`。
- mock 状态机按真实后端语义推进：run → dispatched/PENDING；worker 完成后 → done；失败 → failed + warnings；不出现 mock 专属字段。
- 真实后端 smoke 复用 `tests/smoke_backend.py` 隔离 Django + 临时 sqlite + 真实 HTTP + 真实权限；任务派发用 stub Celery，不触发付费生成；flow 的 done 状态通过 ORM 种子构造（仅在 smoke 隔离库），验证契约与渲染。
- 真实 local worker / 真实模型 / FFmpeg 不在本变更的 mock 范围；按前端三态记录「未验证」并指向后端 `docs/harness/verification-ledger.md`。

## D9: 验证边界

- mock 验证：状态映射、轮询停止、错误分支、权限 UI、成本空值、单镜重做入口。
- 真实后端验证：flow GET/run/import/draft、403/404/409/402、冻结 4003、权限矩阵、信封顶层 reason/blockers。
- 视觉验证：桌面 1440×900 + 移动 390×844；方案 A 的 Tab、步骤条、blocker 列表、剧本编辑器、成本卡各至少一张截图。
- 归档门禁：`npm run gate -- --change frontend-creator-mvp-flow-consumption --require-complete`、`npm run gate:full`、`npm run smoke`、`node tests/creator_flow_smoke.mjs`、真实后端 smoke。

## Open Questions（2026-12-02 已全部确认）

1. ~~方案 A / B / C 选择~~ → **方案 A**（PlayDetailPage Tab）。
2. ~~新建页默认创作方式~~ → **五步向导默认选中**，可切回自动流程。
3. ~~结构化剧本编辑器 MVP 范围~~ → **只做结构化（场景 / 节拍 / 角色名）**，不做原始 JSON 高级模式。
4. ~~旧 `auto_advance=true` 项目是否允许手动 run~~ → **只读禁用 run**，展示「自动推进模式，流程状态仅供参考」。
5. CharacterList 声线目录调用 → **从 optionalEndpoint 降级改为正常调用**（后端已确认认证用户只读可读，去掉旧降级注释）。
6. 后端 cast 自动分配默认声线（MALE/FEMALE 同性别最小 id）→ **UI 标注「自动分配」可修改**；`UNKNOWN` 显示「未分配」引导手动选，spec 补 Scenario。
