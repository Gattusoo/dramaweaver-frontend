# Evidence: frontend-shot-status-derivation

日期：2026-12-09。验证口径按CLAUDE.md三态标注：**mock 验证**、**真实后端验证**、未验证（无）。视觉截图为确定性 mock 数据。

## 1. 静态检查与门禁

| 命令 | 结果 |
|---|---|
| `npx tsc -b --force` | exit 0 |
| `npm run index` | 索引已生成：源码 201（入口可达 198）；路由 39（页面 33）；端点 170；孤立 3；未解析 0 |
| `npm run contract:check` | PASS |
| `npm run gate:full` | exit 0；tsc / lint / build / 索引回归 / `openspec validate --all` 全过；4 条既有 WARN |

`npm run gate:full` 的 WARN 均为既有警告（与本次源码改动无关）：
1. 已归档 change 仍有未完成任务（2）：`2026-11-01-frontend-public-landing`；
2. change 任务已完成但未归档：`frontend-assistant-entry-consolidation`、`frontend-backend-error-localization`、`frontend-provider-model-badges`、`frontend-studio-home-card-redesign`；
3. 原始十六进制颜色 150 次（绕过 token 92 次 / 18 文件，目标 0）；
4. 原始 rgba 颜色 98 次（绕过 token 89 次 / 12 文件，目标 0）。

另 `openspec validate --all` 仍报告既有的 overview Purpose WARNING（`gate:full` 仅展示末 3 条，含其他既有 spec 的 TBD Purpose），非本 change 引入；本 change 新 spec 的 Purpose 已在归档时手写补齐，不新增 placeholder 警告。

## 2. mock 验证

- `node scripts/smoke_mock.mjs --test shot_status_smoke.mjs --verbose`：**35/35 checks passed**（27.9s）。覆盖：
  - 派生单元：缺图 → PENDING；图+无台词 → READY；应配音缺配音 → PENDING；图+台词+配音 → READY；空白台词视同无台词；`REDO` 直通；后端 `READY` 但无资产 → PENDING；`tts_enabled` 的 `false` / `"false"` / `0` / `"OFF"` 归一化；无对白角色、角色无声线、空白 `voice_id` 均不要求配音；`shotRequiresAudio()` 直测。
  - mock seed 保真：`current_image_asset` / `current_audio_asset` 指向**最新 READY 版本**（非 SUPERSEDED）。
  - 重算路径：`assetsOf()` 重建与 `setStatus()` 推进后重新回填，且断言指向最新 READY 版本。
  - UI：play 1（COMPLETED）卡片/抽屉「就绪」；play 7 无图镜头「等待中」；有台词缺配音、缺图片均「等待中」；抽屉在页面快照未刷新时按实时资产派生「就绪」；资产置 SUPERSEDED 后快照 FK 保留旧值，抽屉仍显示「等待中」（不回退快照 FK）。
  - `/dev/components` TaskTree 同源派生：预览页对 EP3 Scene 1 Shot 1 做「raw status=PENDING + READY 图片」冲突夹具；展开 EP3 → Scene 1 后逐节点断言 Shot 1「就绪」（若误用 raw status 会显示等待）、Shot 2 无图「等待中」。
- `npm run smoke`（核心 mock 8 套件）：**PASS 8/8（162.1s）**，第 3 轮 findings 处理后、源码冻结下最终复跑通过。
- 历史运行说明：`npm run smoke:all` 在本次改动过程中为 18/19，唯一失败 `membership_identities.mjs` 是**既有问题**——提交 `587b1a3`（creator recipe quick config）后邀请成员要求 owner 权限，而该测试仍以 editor 邀请；与本 change 无关，未在本 change 修复，已在此披露。
- 抖动记录（未修改该测试）：`bash scripts/gate_check.sh` 的一次运行中，`mock_409_smoke.mjs` 第 1 场景等待提案按钮 25s 超时（7/8，27.3s）；该套件覆盖 mock 助手提案 409 流，与本 change 改动的页面/模块无交集。单独复跑 10/10（74.0s），随后完整 `gate_check.sh` 复跑 8/8（161.9s）。按「偶发失败按缺陷处理」原则在此留痕，尚未定位根因，作为既有 mock 助手流抖动待后续专项排查，不构成本 change 的通过依据。

## 3. 真实后端验证

- `npm run smoke:backend -- --test shot_status_backend_smoke`：**13/13 checks passed**，suite exit 0（约 0.2 分钟）。隔离 Django + 临时 sqlite + stub Celery，未触发付费生成，不碰真实 DB。
- 观测记录（`test-results/observability/smoke-backend.jsonl`）：
  - `2026-12-09T02:24:08Z` suite `shot_status_backend_smoke` ok，13/13。
  - review 第 2 轮修复后复跑 `2026-12-09T03:04:39Z` suite ok，13/13。
- 首次失败原因与修复（review 要求落仓库内记录）：首轮真实后端冒烟登录后请求 401——应用启动时 zustand persist 已用当时为空的 localStorage 完成注水，测试随后绕过 store 用 fetch 登录并直接写 localStorage 不会更新已初始化的内存 token；请求拦截器（`src/api/client.ts`）读取的 token 仍为空，后续 API 未携带 Authorization。写入 localStorage 后执行 `page.reload()` 重新注水再进入页面，修复后连续通过。
- 断言内容：后端 DB 中种子 5 个镜头 `Shot.status` 全为默认 `PENDING`；UI 中：
  - A（无对白 + READY IMAGE）→「就绪」；
  - B（对白 + 有声线角色 + READY IMAGE/AUDIO）→ 卡片与抽屉「就绪」；
  - C（对白 + 有声线角色 + IMAGE 无 AUDIO）→「等待中」；
  - D（无资产）→「等待中」；
  - E（对白 + 无声线角色 + READY IMAGE）→「就绪」；
  - 第二部剧 `gen_params.tts_enabled=False`（对白 + 有声线角色 + READY IMAGE）→「就绪」。

## 4. 视觉

- `npm run visual`：**16/16**，failed 0 / blank 0 / pageErrors 0 / consoleErrors 2（既有 antd 弃用警告：`dropdownRender`、`iconPosition`，与本次改动无关）。manifest：`test-results/visual/manifest.json`，generatedAt `2026-12-09T02:28:08Z`。
- 分集编辑器 `/plays/1/episodes/104` desktop + mobile：**2/2**，0 错误。manifest：`test-results/visual-episode/manifest.json`（`2026-12-09T02:28:14Z`）；截图 `test-results/visual-episode/desktop__plays_1_episodes_104.png`、`mobile__plays_1_episodes_104.png`。
- `/dev/components` full-page（R2-1 修复后补拍，第 3 轮复核后重拍为展开态）：**2/2**，0 错误。manifest：`test-results/visual-dev-components/manifest.json`（`2026-12-09T03:30:18Z`，`clickSelectors` 先展开 EP3 与 Scene 1）；截图 `test-results/visual-dev-components/desktop__dev_components.png`、`mobile__dev_components.png`；桌面图可见 Shot 1「就绪」、Shot 2/3「等待中」，即 raw PENDING + READY 图片仍派生为就绪。

## 5. 独立审查

- 只读 reviewer（code-reviewer，未改文件）已完成 2 轮复核，记录：`test-results/review-frontend-shot-status-derivation.md`（该目录 gitignored，关键结论同步在本文件与 change 文档中）。
- 第 1 轮：2 important（配音规则与后端静音语义冲突；抽屉实时资产就绪但标题用页面快照）+ 4 nit（TaskTree 同类遗漏、redo FK 残差、测试有效性、tasks 措辞），全部处理；配音语义经用户确认改为「对齐后端」。
- 第 2 轮：4 nit（`/dev/components` 未回填 seed、抽屉回退旧快照 FK、`tts_enabled` 归一化、relink 断言只查非空）+ 1 pre-existing（页面生成完成后不自动轮询，记入 D5 验收口径）+ 1 证据缺口（evidence 落盘/4.6/4.7），全部处理。
- 第 3 轮（2026-12-09）：结论**可修后归档**；无运行时代码阻断项。3 条 findings 已处理：evidence 占位符与 4.6/4.7 按流程收尾（4.7 待 change 门禁实际通过后勾选）；TaskTree 回归改为冲突夹具 + 逐节点断言（Shot 1 raw PENDING + READY 图片 → 就绪；Shot 2 无图 → 等待中），视觉重拍为展开态；401 根因表述修正为「persist 已用空 localStorage 注水，内存 token 未更新」。

## 6. 已知残差（design D5 同步）

- TTS 模型/凭证不可用时后端跳过配音，前端仍按「应配音缺配音」显示等待；显示层无 blocker 数据，宁可提示音轨缺失。
- 页面级 `play` 为加载快照，生成完成后卡片不自动刷新；**验收口径：会话内以重新进入页面为准，抽屉以实时资产为准**（既有轮询缺口，不在本 change 扩张）。
- `current_*` 非空不代表资产仍 READY（SHOT redo 置 SUPERSEDED 但不清 FK），重做期间可能仍显示就绪；本 change 不定义 REDO 产生条件。
- 不处理「部分就绪」视觉。

## 7. 门禁

- 勾选 4.6/4.7 前预跑 `npm run gate -- --change frontend-shot-status-derivation`：change 12/14（仅 4.6/4.7 未勾），无 FAIL；索引与当前源码结构一致。
- `npm run gate -- --change frontend-shot-status-derivation --require-complete --require-evidence`：**GATE_EXIT=0**；change 14/14（未完成 0）；代码索引与当前源码结构一致；4 条 WARN 与 gate:full 相同的既有警告。
- `bash scripts/gate_check.sh frontend-shot-status-derivation`：**EXIT=0**（最终完整复跑 8/8，含 mock_409；该套件一次中间抖动见 §2 披露）。
