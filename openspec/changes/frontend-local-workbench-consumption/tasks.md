# Tasks: 本地创作工作台前端消费

## 1. 类型与 API

- [x] 1.1 `src/types`：新增 `SystemHealth`（deployment_mode/task_backend/database/worker/queue/media/ffmpeg/ffprobe/checked_at）、`RecoveryTokenResponse`（task_record_id/recovery_token/expires_at/disclosure[]）、`ConfirmRecoveryResponse`（recovered/original_record_id/new_record_id/disclosure[]）、`ImportPrecheckResult`、`ImportConfirmResult`、`SaveResult`（saved/manifest_digest/episode_versions[]）、`ClearCacheResult`（cleared/files_removed/bytes_freed）；验证：`npx tsc -b` 通过（`src/types/workbench.ts`；另含 cancel/retry/export 响应类型）
- [x] 1.2 `src/api`：`healthApi.get()`（GET `/health/`）；`taskRecordApi.cancel/retryFailed/issueRecoveryToken/confirmRecovery`；`playsApi.save/export/importPrecheck/importConfirm/clearCache`（导出走 blob 下载，import 两端点 multipart）；`assetApi.download(id, version?, signal?)`（blob + 从响应头读 `X-Artifact-Kind`）；验证：`npx tsc -b` 通过（实现集中在新 `src/api/workbench.ts`：`healthApi` / `taskActionApi` / `workbenchApi` / `assetDownloadApi`；`src/api/client.ts` 新增 `httpBinary`、Content-Disposition 解析与 blob 错误 JSON 解包）

## 2. 运行健康面板

- [x] 2.1 控制台管理区「运行健康」卡：worker（alive/active/stale）、queue（queued/ready_now/recovery_required/recovery_records）、media/ffmpeg/ffprobe 可用性徽标、deployment_mode 标签；定时刷新（60s 级）+ 手动刷新；验证：mock 两种 deployment_mode
- [x] 2.3 排队任务语义对齐：health 显示 worker 停止时，任务列表的 queued 任务显示「排队中」（不显示为生成中）——状态文案按 health.worker.alive 联动或按后端状态字段如实渲染；`recovery_records>0` 面板高亮「N 个任务待恢复确认」并可跳转筛选 RECOVERY_REQUIRED；验证：mock worker 停止态（`localStorage['sp-mock-worker-down']='1'`）

## 3. 任务恢复流

- [x] 3.1 取消：PENDING/RETRYING/RECOVERY_REQUIRED 任务显示「取消」；RUNNING 提示「将在当前步骤后停止」（后端不抢占）；已终态 400 提示后刷新；验证：mock 各状态取消（RUNNING 弹窗明示「已产生的费用不退」；SUCCESS/CANCELLED 不显示取消入口）
- [x] 3.2 失败重派：FAILED 任务「重派」→ `{retried, new_task_id}` 成功后列表刷新并高亮新任务（`input_summary.retry_of` 审计链在详情展示「重派自 #旧id」）；RECOVERY_REQUIRED 不显示重派（须走恢复令牌）；验证：mock 重派链路（UI 文案「重试」，新行 Tag「重试 #旧id」+ 高亮行；RECOVERY_REQUIRED 只显示恢复/取消）
- [x] 3.3 恢复向导：RECOVERY_REQUIRED → 「签发恢复令牌」（响应令牌 + expires_at + disclosure 部分产物摘要）→ 令牌一次性展示「仅显示一次请立即复制」→ confirm-recovery 输入令牌 → `{recovered, new_record_id}` 跳转新任务；令牌 400（过期/重复/跨用户）逐条文案；验证：mock 恢复全流程 + 三种 400（签发/重复/错误令牌；已有未过期令牌时 UI 降级为手动粘贴；跨用户由后端 403 兜底。另覆盖非 RECOVERY_REQUIRED 签发 400、正确令牌确认创建新执行）

## 4. 项目导出/导入

- [x] 4.1 导出：Play 详情「导出项目」→ blob 下载 ZIP（文件名 project-<uuid>.zip 对齐后端）；完成后 toast 展示 `X-Export-Excluded` 摘要（「会话/提案/凭证等未包含」）；验证：mock 导出（实现为结果弹窗，逐项列出 `X-Export-Excluded`、打包资产数、跳过远程数，比 toast 更持久）
- [x] 4.2 导入预检：导入入口（控制台新建区）上传 ZIP → precheck 面板（project_uuid/标题/schema_version/episodes/characters/assets/files_verified/bytes_total）；限额与恶意归档 400 原因逐条展示且**不进入确认步**；验证：mock 正常与四种拒绝分支（已覆盖非 ZIP、路径穿越；缺失清单/版本不兼容由后端 detail 原样展示。入口在「我的作品」与「生成控制台」页头）
- [x] 4.3 导入确认：confirm → `{play_id, ...}` 成功跳转新 play 详情（DRAFT 状态提示「导入项目从头开始」）；`409` 同 UUID 冲突明示「该项目已存在，不覆盖」；`assets_remote` 非空时列表标注「远程资产（PENDING，需自行下载外部文件）」；验证：mock 导入成功与 409（详情页 Alert 明示 DRAFT 从头开始与远程资产占位）

## 5. 保存、缓存与下载

- [x] 5.1 手动保存：Play 详情「保存」→ `{saved, manifest_digest, episode_versions[]}`；`created=false` 的集提示「内容未变」；请求中按钮 loading 防重复；验证：mock 保存（结果弹窗展示清单摘要；连续保存同内容时 Tag 显示「未变化」）
- [x] 5.2 清理缓存：owner/manage 显示入口（viewer/editor 隐藏）；确认弹窗 → `{cleared, files_removed, bytes_freed}` 反馈；验证：mock 权限与结果（owner 可见；viewer 保存/导出入口禁用且无清理按钮；结果弹窗展示释放空间）
- [x] 5.3 成片下载：VIDEO/PREVIEW 资产下载按钮（读权限即可）；VIDEO 且有历史版本时版本下拉（复用版本清单）；`X-Artifact-Kind: preview` 时文件名/界面标注「预览」；410「该资产不可下载」（REMOTE 无受控对象）明示；验证：mock 四分支（本地 VIDEO/预览/历史版本/410）

## 6. Mock 与收尾

- [x] 6.1 `src/mock`：health（deployment_mode 切换、worker 停止态种子）、task-records 四动作（一次性令牌语义、400 分支）、save/export（带 X-Export-Excluded 头模拟）/import 两端点（恶意归档 400、409 冲突）、clear-cache、download（含响应头）；验证：mock 全流程演示（health 支持 `sp-mock-deployment-mode=shared`；`mockResponse(data, headers)` 支持二进制响应头）
- [x] 6.2 静态门：`npx tsc -b` / `npm run lint` / `npm run build` 全通过；`openspec validate` 通过（`npm run lint` = oxlint src，0 error、仅既有 warning）
- [ ] 6.3 真实后端联调：local 模式（DEPLOYMENT_MODE=local + run_local_worker 双进程）验证健康面板跨进程读数、恢复流（人为 kill worker 制造 RECOVERY_REQUIRED）、导入导出往返（export → 删除 play → import 恢复）；shared 模式回归既有路径零变化；记录契约差异

## 验证记录

- 2026-11-25：`tests/local_workbench_smoke.mjs` **31/31 passed**（mock + Edge headless）：健康卡/worker 停机排队中、取消含 RUNNING 费用提示、失败重试 retry_of+高亮、恢复令牌全流程与 400 分支、保存判重、导出响应头摘要、缓存释放空间与 owner 权限、VIDEO 当前/历史与 PREVIEW 下载、410、导入坏包/路径穿越/成功 DRAFT/远程资产标注/同 UUID 409、控制台导入入口。
- 2026-11-25：回归 `tests/asset_optimization_smoke.mjs` **24/24 passed**。修复测试中 mock 模块实例问题：Vite 会给模块 URL 加 `?t=`，测试必须复用页面已加载的 `/src/mock/adapter.ts?t=...` 实例，否则改到另一份内存库。
- `npx tsc -b` 通过；`npm run build` 通过；`npm run lint` 0 error。
- 已知待办：6.3 真实 local/shared 后端联调（需要刻意 kill worker、真实文件系统与导出 ZIP 往返）。
