# Proposal: 分镜展示状态按资产派生

## Why

真实后端 `Shot.status` 是只读字段，且创建 / 分镜生成 / 资产落库都没有写入它（2026-12-08 核实 `apps/creation` 全仓无 `ShotStatus` 赋值，`serializers/play.py` 将 `status` 设为 read-only）；素材就绪只更新 `Shot.current_image_asset` / `current_audio_asset`（`apps/creation/models/asset.py:_update_current_asset_fk`）。

分集编辑器的分镜卡与编辑抽屉直接展示 `shot.status`，因此真实后端下徽章**恒为「等待中」**，与用户已生成素材的事实矛盾；mock 的 `creatorFlow.applyAssets` 生成后会显式置 `READY`，进一步说明 mock 与真实后端的语义漂移。

## What Changes

- 新增 `shotDisplayStatus(shot, { ttsEnabled, characters })` 派生函数：
  - 显式 `REDO` 优先保留；
  - 否则图片缺失 → `PENDING`；
  - 需要配音（剧 `tts_enabled` 未关闭 + 对白角色有有效 `voice_id`）但 `current_audio_asset` 缺失 → `PENDING`；
  - 其余 → `READY`（无对白、关闭配音、未绑定角色或角色无声线的对白镜头不要求音轨，与后端 `voiced_shot_requires_audio` 一致）。
- 分集编辑器的分镜卡与编辑抽屉徽章改用派生结果；抽屉优先用自己实时拉取的资产派生；`TaskTree` 同源派生；底部时间轴的 `REDO` 失败样式不变。
- mock seed 按后端 `Asset.save` 同语义回填 `current_*` FK（仅 READY 的 IMAGE/AUDIO），并在资产合并 / 状态推进后按最终资产列表重算。
- 新增测试：派生规则单元、mock UI 正负例、隔离真实后端浏览器断言（后端 DB 中 `shot.status` 仍为 `PENDING`，但 UI 显示「就绪」）。
- 在 `.claude/rules/frontend-contracts.md` 固化「Shot.status 不可依赖、展示按资产派生」的契约事实。

## Non-goals

- 不改后端 `.py`，不把派生状态写回 `shot.status`。
- 不改启动 / 审核 / 重做等业务判定中与分镜相关的逻辑。
- 不定义 `REDO` 的产生条件（后端当前也不写该状态）。

## 影响范围

- `src/utils/shotStatus.ts`（新增）
- `src/pages/admin/episodes/ShotCards.tsx`、`ShotEditDrawer.tsx`、`EpisodeEditorPage.tsx`
- `src/components/tree/TaskTree.tsx`
- `src/mock/seed.ts`、`src/mock/adapter.ts`
- `tests/shot_status_smoke.mjs`（新增）、`tests/shot_status_backend_smoke.mjs`（新增）、`tests/smoke_shot_status.py`（新增）
- `scripts/smoke_mock.mjs`、`scripts/smoke_backend_runner.mjs`、`tests/index_smoke.mjs`
- `.claude/rules/frontend-contracts.md`、代码索引、change 四件套与 evidence

## 验证

- `npx tsc -b --force`、`npm run gate:full`
- `node scripts/smoke_mock.mjs --test shot_status_smoke.mjs`
- `npm run smoke:backend -- --test shot_status_backend_smoke`（隔离 Django + 临时 sqlite + stub Celery，无付费生成）
- `npm run visual`（分集编辑器桌面 + 移动截图）
- `npm run gate -- --change frontend-shot-status-derivation --require-complete --require-evidence`
