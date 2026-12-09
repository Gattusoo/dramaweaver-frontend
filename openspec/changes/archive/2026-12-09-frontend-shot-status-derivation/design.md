# Design: 分镜展示状态按资产派生

## D1 派生规则

| 条件 | 展示状态 | 说明 |
|---|---|---|
| `status === 'REDO'` | `REDO`（重做中） | 显式状态优先，避免未来后端写入时被覆盖 |
| `current_image_asset == null` | `PENDING`（等待中） | 图片是分镜就绪的必要条件 |
| 需要配音且 `current_audio_asset == null` | `PENDING` | 需要配音 = 剧 `gen_params.tts_enabled` 未关闭 + 对白非空 + 对白角色 `voice_profile.voice_id` 非空（对齐后端 `creator_flow.voiced_shot_requires_audio` / `dispatcher.tts_enabled`） |
| 其余 | `READY`（就绪） | 图片就绪，且不需要配音或配音就绪 |

实现：`src/utils/shotStatus.ts` 的 `shotDisplayStatus(shot, { ttsEnabled, characters })`、`shotRequiresAudio()` 与 `isTtsEnabled()`（复刻后端归一化：`false` / `"false"` / `0` / `"0"` / `"no"` / `"off"` 视为关闭）；输入只依赖 `Shot` 字段与剧级配音开关/角色声线，便于单测。

## D2 展示范围

- `ShotCards`：每张分镜卡右上角徽章使用派生状态；由页面传入 `ttsEnabled` 与 `characters`。
- `ShotEditDrawer`：标题旁徽章使用派生状态；抽屉自己实时拉的资产加载完成后优先用实时资产派生（页面 `play` 是打开时快照，避免「同一抽屉里资产已就绪、标题仍等待中」）。
- `TaskTree`（`/dev/components` 生产树）同源派生，避免日后接真实数据复发。
- `Timeline`：仅用 `shot.status === 'REDO'` 决定失败态样式，属于另一语义，不改（后端当前不写 REDO，保留未来兼容）。
- `ShotTable`：渲染原始 `shot.status`，但当前零 importer（索引 unreachable），不引入新逻辑；若复活必须改派生。
- 不改任何业务判定（启动 / 审核 / 重做）；派生只影响展示。

## D3 mock 数据保真

- 后端在 READY IMAGE/AUDIO 落库时通过 `Asset.save` 同步 `current_*` FK；mock seed 之前只生成资产、不回填 FK，导致派生后 mock 也会全「等待中」。
- 在 `seed.ts` 增加 `linkCurrentShotAssets(play, assets)`：按资产列表为每个镜头选择最新 READY IMAGE / AUDIO 回填 FK；`adapter` 在模块初始化（`GET 详情` 不经过 `assetsOf`，否则首次进入仍全「等待中」）、`assetsOf()` 与 `setStatus()` 三处在最终资产列表上调用，避免 `mergeAssets` 丢弃 fresh 资产后 FK 指向不存在 id。
- preview 资产（`shot: null` / `metadata.preview`）不参与回填；`creatorFlow.applyAssets` 的显式 FK 赋值保持不变。

## D4 测试

- 单元（mock 页面内 import util）：无图 / 图+无台词 / 应配音缺配音 / 图+台词+配音 / 空白台词 / `REDO` 直通；配音语义：`tts_enabled=false`、无对白角色、角色无 `voice_id`、空白 `voice_id` 均不要求配音；`shotRequiresAudio()` 直测。
- mock UI：play 1（COMPLETED）分镜卡显示「就绪」；play 7（STORYBOARDING）无图镜头显示「等待中」；人工清空 audio FK 后回到「等待中」；注入实时 READY IMAGE 且无对白角色时，抽屉徽章按实时资产显示「就绪」（页面快照仍未刷新），重新取数后卡片也「就绪」。
- `/dev/components` TaskTree：预览页把 EP3 Scene 1 Shot 1 的 raw `status` 故意置为 `PENDING`（资产仍 READY），测试展开后逐节点断言 Shot 1「就绪」、Shot 2「等待中」；TaskTree 若误用 raw status 该断言失败。
- mock 重算路径：`assetsOf()` 重建与 `setStatus()` 推进后 `current_*` FK 重新回填（断言指向最新 READY 版本，而非 SUPERSEDED 历史版本）。
- 隔离真实后端：5 镜头（无图 / 有图无台词 / 有图有声线缺配音 / 无资产 / 有图无声线角色）+ 关闭配音剧；后端 DB `shot.status` 全为 `PENDING`；浏览器断言应配音缺配音等待、无声线角色与 `tts_enabled=false` 就绪。
- 脚本注册：mock 套件加入 `smoke_mock.mjs` 的 ALL 列表；真实后端套件注册进 `smoke_backend_runner.mjs`；同步 `tests/index_smoke.mjs` 的套件计数。

## D5 风险与取舍

- 配音需求只对齐 `tts_enabled` 与角色声线；TTS 模型/凭证不可用（后端 `tts_usable()` 的 model blockers）时，后端会跳过配音而前端仍按「应配音缺配音」显示等待——这是已知残差：显示层没有 blocker 数据，宁可提示音轨缺失。
- 页面 `play` 是加载快照：批量生成任务完成后，卡片徽章要刷新页面才更新；抽屉已用实时资产修正（资产请求返回后不再回退快照 FK）。**验收口径：会话内生成完成后的卡片状态以重新进入页面为准；本 change 不承诺卡片即时刷新。** 页面级轮询是既有缺口，不在本 change 扩张。
- `current_*` 非空不代表资产仍 READY：SHOT 重做会把资产标 SUPERSEDED 却不清 FK，重做期间可能仍显示「就绪」；后端不写 `Shot.status`，本 change 不定义「重做中」的产生条件，记为已知残差。
- 未来后端若开始维护 `Shot.status`，`REDO` 会直通；`READY`/`PENDING` 仍以资产为准，避免两套真值冲突。
- 本 change 不处理「部分就绪」视觉（如仅图片就绪），保持两态。

## D6 契约事实固化

- `.claude/rules/frontend-contracts.md` 增加：`Shot.status` 只读且当前后端不维护；分镜展示状态按 `current_image_asset` / `current_audio_asset` 派生，配音需求按 `tts_enabled` + 角色声线（2026-12-08 核实 `models/play.py`、`models/asset.py`、`serializers/play.py`；2026-12-09 补核实 `pipeline/dispatcher.py`、`pipeline/creator_flow.py`）。
