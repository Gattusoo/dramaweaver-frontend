# 前端交接：creator-mvp-flow TTS 可选化（D-020）补充任务

> 交接对象：`shortplayweb` 仓库的 `frontend-creator-mvp-flow-consumption`（原 tasks 63/63，
> 契约基于后端 TTS 可选化之前）。本文件来自后端 `2026-12-01-creator-mvp-flow` 的交接，
> 自 2026-12-02 起**仅存于前端 OpenSpec**；后端仓库不再保留前端 spec/交接文档。
> 第 2 节已写入同目录 `tasks.md` 第 12 节（前端任务总数 63/71，openspec validate 通过）。
> 2026-12-03 前端已按本文件完成：tasks 71/71、mock 73/73、真实后端 51/51、视觉 6 张；第 2 节保留交接时的原始任务文本。
> 后端实施状态：70/76（P0 完成，余 8.x P1），未提交、未归档；
> 全量 `manage.py test apps` 2083 OK exit 0（2026-12-02）。

## 1. 契约差异（前端需要跟随）

| 项 | 旧契约（前端已实现） | 新契约（D-020，2026-12-02 起） |
|---|---|---|
| flow 响应 | 无 `tts_enabled` | 顶层新增 `tts_enabled: boolean`（`gen_params.tts_enabled`，缺省 true） |
| cast 无声线 | `no_voice` 为 blocker，run 返回 400 `flow_blocked` | `no_voice` 只在 `warnings`；run cast 返回 200，步骤仍可完成 |
| assets 缺 TTS 模型 | `no_tts_model` 锁 assets | 只告警；图片+字幕齐备即 ready/done |
| 未绑定角色对白 | `unassigned_dialogue` 阻塞 | 只告警（storyboard/assets） |
| compose 缺配音 | `missing_audio` blocker，`compose_incomplete` | 只告警，静音合成；blockers 仅 `missing_image` / `missing_subtitle` / `no_shots` |
| TTS 关闭 | 无 | 不派发 TTS_GEN；字幕按对白长度估算；compose 不消费历史 AUDIO；成本估算 `tts_seconds=0` |
| TTS 失败 | — | 仍使 assets `failed`，可重试；关闭 TTS 或清空声线后历史失败不再计入（assets 不再 failed） |
| warnings 新增 code | — | `no_voice`、`no_tts_model`、`unassigned_dialogue`、`missing_audio`、`tts_failed`（另有既有 `no_bgm`、`duration_warning`、`reference_not_supported` 等） |
| 开关写入 | — | `PATCH /api/plays/{id}/` 的 `gen_params` 整体替换 JSON；切换 TTS 必须合并发送完整 `gen_params`（保留 `auto_advance` 等键） |

后端契约权威来源：`docs/API.md`（TTS 可选段、flow 端点、gen_params 表）、
`apps/creation/pipeline/creator_flow.py`、`apps/creation/pipeline/dispatcher.py::tts_enabled`。

## 2. 可直接粘贴的 tasks.md 章节

```markdown
## 12. TTS 可选化消费（后端 D-020，2026-12-02 追加，P0）

> 背景：后端 `2026-12-01-creator-mvp-flow` 追加 TTS 可选（D-020）。`gen_params.tts_enabled`
> 缺省 true；关闭时不派发配音、字幕按对白长度估算、静音合成。缺声线/缺 TTS 模型/未绑定角色/
> 缺配音/TTS 失败一律只进 `warnings`，不再阻塞 cast/assets/compose。后端 70/76、全量 2083 OK。

- [ ] 12.1 契约同步：`FlowResponse` 增加顶层 `tts_enabled: boolean`；同步 `spec.md`、`proposal.md`、design 的 D2 契约矩阵 / D2.5 字段清单 / D5 / D6 / D8（引用后端 70/76、2083 OK、`docs/API.md` TTS 可选段）；将 `no_voice` / `no_tts_model` / `unassigned_dialogue` / `missing_audio` / `tts_failed` 从 blocker 集合移到 warning 集合。验证：字段逐键对照记录 + `openspec validate --all`。
- [ ] 12.2 类型与 mock：`FlowWarning.code` 联合类型补齐五个 TTS code；`src/mock/creatorFlow.ts` 状态机改为：cast 无声线 → status=done + `no_voice` warning（run 200，不再 400 `flow_blocked`）；TTS 关闭或无应配音镜头 → 不产生 TTS 任务、`estimate.tts_seconds=0`；compose blockers 仅 `missing_image` / `missing_subtitle` / `no_shots`，`missing_audio` 为 warning；TTS 失败 → assets failed 可重试，关闭开关后 failed 清除。验证：mock smoke 分支全部通过。
- [ ] 12.3 UI blocker/warning 分流：cast/assets 的 `no_voice` / `no_tts_model` / `unassigned_dialogue` 以 warning chip 展示（保留“管理角色 / 去配置 TTS”CTA，但不锁 run）；compose 的 `missing_audio` 显示“静音合成”提示，不得显示为 `compose_incomplete`；文案明确“不影响出片”。验证：mock 状态截图 + UI 断言。
- [ ] 12.4 `tts_enabled` 展示与开关（二选一，需在 design 记录决策）：① 只读展示后端开关状态，MVP 不提供切换；② 在流程设置/资产面板提供“启用配音”Toggle，PATCH `/api/plays/{id}/` 时合并完整 `gen_params`，关闭后刷新 flow 并将 compose CTA 改为“静音合成”。验证：决策记录 + 对应 mock/真实后端 smoke。
- [ ] 12.5 成本与恢复：`estimate.tts_seconds` 关闭时为 0，成本卡不再显示配音费用；接入 `tts_failed` warning 与“重试 / 关闭 TTS 后静音合成”两条恢复路径；关闭后 assets 不再 failed。验证：mock + 真实后端 smoke 各一条。
- [ ] 12.6 既有 smoke 更新：`no-voice-blocks-cast-and-run` → `no-voice-warns-after-cast`；`no-tts-model-locks-assets` → `no-tts-model-warning-assets-proceed`；`cast-run-creates-then-flow-blocked-no-voice` 改为 200；`compose-incomplete-400-with-blockers` 断言移除 `missing_audio`。新增：`tts-disabled-silent-compose`、`tts-enabled-unvoiced-warning`、`tts-failed-retry-then-disable-recovers`、`compose-missing-audio-warning-not-blocker`。验证：`node scripts/smoke_mock.mjs --test creator_flow_smoke.mjs` 全绿。
- [ ] 12.7 真实后端 smoke：对 70/76 后端重跑 `tests/creator_flow_backend_smoke.mjs`，新增 TTS 关闭/缺声线/缺模型/静音 compose 场景；记录契约差异（cast 200/202 + warnings、flow.tts_enabled）。验证：脚本通过并记录三态（mock 验证 / 真实后端验证 / 真实 worker/供应商未验证）。
- [ ] 12.8 门禁与台账：重跑 `npm run gate:full` 与 `npm run gate -- --change frontend-creator-mvp-flow-consumption --require-complete`；更新 tasks 头计数（63 → 新总数）与 design D2.5 后端基线；视觉审计补 cast warning、compose 静音提示、成本 0 配音三张图。验证：命令结果 + 截图 manifest。
```

## 3. 验收口径

- **已完成**：前端自身任务全勾、mock smoke 与真实后端 smoke 通过、gate 0 error。
- **三态**：真实 local worker / 真实 LLM/图像/TTS / FFmpeg 仍为“未验证”，owner 后端仓库属主，
  截止 2026-12-15；前端不重复声称已验证。
- **不跨端**：本交接不修改前端仓库；前端完成后请在其 OpenSpec 记录并回填本文件引用的后端基线。
