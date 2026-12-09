# Tasks: 分镜展示状态按资产派生

## 1. 派生与展示

- [x] 1.1 新增 `src/utils/shotStatus.ts`：`shotDisplayStatus(shot, { ttsEnabled, characters })` 与 `shotRequiresAudio()`，配音需求对齐后端 `voiced_shot_requires_audio`
- [x] 1.2 `ShotCards`、`ShotEditDrawer`（优先实时资产）与 `TaskTree` 徽章改用派生状态；`Timeline` 的 REDO 样式保持不变

## 2. mock 数据保真

- [x] 2.1 `seed.ts` 增加 `linkCurrentShotAssets()`；`adapter` 在模块初始化、`assetsOf()`、`setStatus()` 三处在最终资产列表上回填 READY IMAGE/AUDIO 的 `current_*` FK（初始化回填保证首次 GET 详情不经过 `assetsOf` 时也能正确派生）

## 3. 测试

- [x] 3.1 新增 `tests/shot_status_smoke.mjs`：派生规则单元（含 tts-off / 无角色 / 无声线）+ mock UI 正负例 + `assetsOf`/`setStatus` 回填 + 抽屉实时资产派生
- [x] 3.2 新增 `tests/smoke_shot_status.py` + `tests/shot_status_backend_smoke.mjs`：隔离真实后端 5 镜头 + 关闭配音剧正负例，断言 DB `shot.status` 仍为 `PENDING`
- [x] 3.3 注册套件：`scripts/smoke_mock.mjs`、`scripts/smoke_backend_runner.mjs`、`tests/index_smoke.mjs` 计数

## 4. 验证

- [x] 4.1 `npx tsc -b --force` 通过
- [x] 4.2 `node scripts/smoke_mock.mjs --test shot_status_smoke.mjs` 通过（35/35）；`npm run smoke` 通过（8/8）
- [x] 4.3 `npm run smoke:backend -- --test shot_status_backend_smoke` 通过（13/13；隔离 Django、临时 sqlite、stub Celery、无付费生成）
- [x] 4.4 `npm run visual`（16/16）、分集编辑器（2/2）与 `/dev/components` full-page（2/2）桌面 + 移动截图，manifest 落盘
- [x] 4.5 `npm run gate:full` 通过（WARN 为既有警告）；`npm run index` 刷新索引
- [x] 4.6 独立 reviewer 只读复核，findings 落文件并处理
- [x] 4.7 `npm run gate -- --change frontend-shot-status-derivation --require-complete --require-evidence` 通过；evidence.md 落盘

## 5. 契约注记

- [x] 5.1 `.claude/rules/frontend-contracts.md` 固化 `Shot.status` 不可依赖与派生口径（含核实日期与依据）