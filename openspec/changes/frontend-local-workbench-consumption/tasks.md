# Tasks: 本地创作工作台前端消费

> 验收口径（2026-12-25 补）：每条顶层任务至少一条可判定的 `验收：`（命令/断言/截图/真实后端记录）；三态口径为 mock 验证 / 真实后端验证 / 未验证；blocked 写明原因 + owner + 下次验收条件；`[x]` 必须有仓库内证据。

## 1. 类型与 API

- [x] 1.1 `src/types`：新增 `SystemHealth`（deployment_mode/task_backend/database/worker/queue/media/ffmpeg/ffprobe/checked_at）、`RecoveryTokenResponse`（task_record_id/recovery_token/expires_at/disclosure[]）、`ConfirmRecoveryResponse`（recovered/original_record_id/new_record_id/disclosure[]）、`ImportPrecheckResult`、`ImportConfirmResult`、`SaveResult`（saved/manifest_digest/episode_versions[]）、`ClearCacheResult`（cleared/files_removed/bytes_freed）；验收：`npx tsc -b` 通过（`src/types/workbench.ts`；另含 cancel/retry/export 响应类型）
- [x] 1.2 `src/api`：`healthApi.get()`（GET `/health/`）；`taskRecordApi.cancel/retryFailed/issueRecoveryToken/confirmRecovery`；`playsApi.save/export/importPrecheck/importConfirm/clearCache`（导出走 blob 下载，import 两端点 multipart）；`assetApi.download(id, version?, signal?)`（blob + 从响应头读 `X-Artifact-Kind`）；验收：`npx tsc -b` 通过（实现集中在新 `src/api/workbench.ts`：`healthApi` / `taskActionApi` / `workbenchApi` / `assetDownloadApi`；`src/api/client.ts` 新增 `httpBinary`、Content-Disposition 解析与 blob 错误 JSON 解包）

## 2. 运行健康面板

- [x] 2.1 控制台管理区「运行健康」卡：worker（alive/active/stale）、queue（queued/ready_now/recovery_required/recovery_records）、media/ffmpeg/ffprobe 可用性徽标、deployment_mode 标签；定时刷新（60s 级）+ 手动刷新；验收：mock 两种 deployment_mode
- [x] 2.3 排队任务语义对齐：health 显示 worker 停止时，任务列表的 queued 任务显示「排队中」（不显示为生成中）——状态文案按 health.worker.alive 联动或按后端状态字段如实渲染；`recovery_records>0` 面板高亮「N 个任务待恢复确认」并可跳转筛选 RECOVERY_REQUIRED；验收：mock worker 停止态（`localStorage['sp-mock-worker-down']='1'`）

## 3. 任务恢复流

- [x] 3.1 取消：PENDING/RETRYING/RECOVERY_REQUIRED 任务显示「取消」；RUNNING 提示「将在当前步骤后停止」（后端不抢占）；已终态 400 提示后刷新；验收：mock 各状态取消（RUNNING 弹窗明示「已产生的费用不退」；SUCCESS/CANCELLED 不显示取消入口）
- [x] 3.2 失败重派：FAILED 任务「重派」→ `{retried, new_task_id}` 成功后列表刷新并高亮新任务（`input_summary.retry_of` 审计链在详情展示「重派自 #旧id」）；RECOVERY_REQUIRED 不显示重派（须走恢复令牌）；验收：mock 重派链路（UI 文案「重试」，新行 Tag「重试 #旧id」+ 高亮行；RECOVERY_REQUIRED 只显示恢复/取消）
- [x] 3.3 恢复向导：RECOVERY_REQUIRED → 「签发恢复令牌」（响应令牌 + expires_at + disclosure 部分产物摘要）→ 令牌一次性展示「仅显示一次请立即复制」→ confirm-recovery 输入令牌 → `{recovered, new_record_id}` 跳转新任务；令牌 400（过期/重复/无效）逐条文案；验收：mock 恢复全流程 + 三种 400（签发/重复/错误令牌；已有未过期令牌时 UI 降级为手动粘贴。真实后端权限：非成员/跨剧被归属过滤 404，只读成员 403；令牌不绑定签发者，剧内写成员可用。另覆盖非 RECOVERY_REQUIRED 签发 400、正确令牌确认创建新执行）

## 4. 项目导出/导入

- [x] 4.1 导出：Play 详情「导出项目」→ blob 下载 ZIP（文件名 project-<uuid>.zip 对齐后端）；完成后 toast 展示 `X-Export-Excluded` 摘要（「会话/提案/凭证等未包含」）；验收：mock 导出（实现为结果弹窗，逐项列出 `X-Export-Excluded`、打包资产数、跳过远程数，比 toast 更持久）
- [x] 4.2 导入预检：导入入口（控制台新建区）上传 ZIP → precheck 面板（project_uuid/标题/schema_version/episodes/characters/assets/files_verified/bytes_total）；限额与恶意归档 400 原因逐条展示且**不进入确认步**；验收：mock 正常与四种拒绝分支（非 ZIP、路径穿越、缺失 `MANIFEST.sha256`、`schema_version` 不支持；mock 这四条均按**文件名**触发，只演示弹窗对后端同文案 detail 的展示，不做 ZIP 内容校验，`tests/local_workbench_smoke.mjs` 断言展示）。真实后端内容校验（按 ZIP 内容）由 6.3 的 API 级 `import-precheck-missing-manifest-400` / `import-precheck-schema-version-400` 覆盖；ImportPlayModal 对真实后端的组件级集成仍未验证。入口在「我的作品」与「生成控制台」页头）
- [x] 4.3 导入确认（mock 实现与跳转）：confirm → `{play_id, ...}` 成功跳转新 play 详情（DRAFT 状态提示「导入项目从头开始」）；`409` 同 UUID 冲突明示「该项目已存在，不覆盖」；`assets_remote` 非空时列表标注「远程资产（PENDING，需自行下载外部文件）」；验收：mock 导入成功与 409（详情页 Alert 明示 DRAFT 从头开始与远程资产占位）。
- [x] 4.3b 导入确认真实后端验收：真实后端 confirm 成功后跳转新 play 详情（DRAFT 提示）不 404。证据（2026-12-18，后端 `ensure_owner_member` 收敛 PlayViewSet.perform_create 与 `import_service._restore_play` 后复跑）：`workbench_backend_smoke` **37/37 passed**（日志 `test-results/smoke-workbench-backend-2026-12-18-gaps.log`）；`import-owner-member-access` 断言 import-confirm 落库后 owner GET `/plays/{id}/` 200（title/status=DRAFT/1 集/1 READY 资产，members 含 `accepted_at` 非空 owner，陌生人 GET 404，DB PlayMember 恰 1 条 `owner/active`）；`import-detail-ui-no-404` 在真实后端浏览器直达 `/plays/{id}` 渲染剧名 + `草稿` Badge、不出现「短剧不存在或已删除」。边界：confirm 后浏览器跳转由真实后端直达详情路由验证，`ImportPlayModal` 组件本身上传/确认对真实后端的集成仍仅有 mock 证据（见 6.3 未验证项）。

## 5. 保存、缓存与下载

- [x] 5.1 手动保存：Play 详情「保存」→ `{saved, manifest_digest, episode_versions[]}`；`created=false` 的集提示「内容未变」；请求中按钮 loading 防重复；验收：mock 保存（结果弹窗展示清单摘要；连续保存同内容时 Tag 显示「未变化」）
- [x] 5.2 清理缓存：owner/manage 显示入口（viewer/editor 隐藏）；确认弹窗 → `{cleared, files_removed, bytes_freed}` 反馈；验收：mock 权限与结果（owner 可见；viewer 保存/导出入口禁用且无清理按钮；结果弹窗展示释放空间）
- [x] 5.3 成片下载：VIDEO/PREVIEW 资产下载按钮（读权限即可）；VIDEO 且有历史版本时版本下拉（复用版本清单）；`X-Artifact-Kind: preview` 时文件名/界面标注「预览」；410「该资产不可下载」（REMOTE 无受控对象）明示；验收：mock 四分支（本地 VIDEO/预览/历史版本/410）

## 6. Mock 与收尾

- [x] 6.1 `src/mock`：health（deployment_mode 切换、worker 停止态种子）、task-records 四动作（一次性令牌语义、400 分支）、save/export（带 X-Export-Excluded 头模拟）/import 两端点（恶意归档 400、409 冲突）、clear-cache、download（含响应头）；验收：mock 全流程演示（health 支持 `sp-mock-deployment-mode=shared`；`mockResponse(data, headers)` 支持二进制响应头）
- [x] 6.2 静态门：`npx tsc -b` / `npm run lint` / `npm run build` 全通过；`openspec validate` 通过（`npm run lint` = oxlint src，0 error、仅既有 warning）
  - 验收：`npx tsc -b`、`npm run lint`（0 error、仅既有 warning）、`npm run build`、`npx openspec validate --all` 通过。
- [ ] 6.3 真实后端联调：local 模式（DEPLOYMENT_MODE=local + run_local_worker 双进程）验证健康面板跨进程读数、恢复流（人为 kill worker 制造 RECOVERY_REQUIRED）、导入导出往返（export → 删除 play → import 恢复）；shared 模式回归既有路径零变化；记录契约差异
  - 验收：`npm run smoke:backend -- --test workbench_backend_smoke`（local）与 `--test workbench_shared_backend_smoke`（shared）全绿并落日志（2026-12-19 最终复跑 37/37 与 12/12，见 `evidence.md`）；`known-gap-recovered-original-retry-api` 改为 400（见下 blocked）后才可勾选；`ImportPlayModal`/导出按钮组件级真实后端集成补验或维持未验证登记。
  - 2026-12-17 已通过：local `workbench_backend_smoke` **36/36**（跨进程 health、死租约回收 + worker settings sentinel（`media_root_ok`）、权限 403/404、UI/API 恢复令牌与确认（owner 签发/editor 确认，令牌不绑签发者）、恢复后前端隐藏原任务重试、导出 ZIP 含真实资产字节、导入预检/确认/资产恢复（含按 ZIP 内容的 `import-precheck-missing-manifest-400` / `import-precheck-schema-version-400`）、重复导入 409、无页面/API 错误）；shared `workbench_shared_backend_smoke` **12/12**（shared/celery 展示、无 local worker 误报、PENDING 不被标「排队中」、shared RECOVERY_REQUIRED 不暴露 local 恢复入口）。日志见 `test-results/smoke-workbench-backend.log` / `test-results/smoke-workbench-shared-backend.log`（运行记录同时追加到 `test-results/observability/smoke-backend.jsonl`）。
  - **2026-12-18 复跑（导入成员缺口闭环）**：local `workbench_backend_smoke` **37/37 passed**（`test-results/smoke-workbench-backend-2026-12-18-gaps.log`）；后端 `ensure_owner_member` 统一创建/规范化 owner 成员（`PlayViewSet.perform_create` 与 `import_service._restore_play` 共用），`known-gap-import-membership` 改为 `import-owner-member-access` 正向断言，并新增 `import-detail-ui-no-404`。4.3b 已收口。
  - **仍 blocked（后端，重复计费风险）**：「恢复后原任务禁重试」当前只在前端入口层生效：确认恢复后原任务回 FAILED，前端隐藏「重试」，但 `apps/creation/views/operations.py::retry_failed` 只校验 `status=FAILED`，不检查是否已有 `input_summary.recovery_of` 指向它的新任务 → 直接调 API 仍可再建一条 PENDING 付费执行（隔离后端实测 owner 返回 200 / `new_task_id=5`，套件 `known-gap-recovered-original-retry-api` 钉住）。owner：后端 `retry_failed` 增加「已被恢复确认」守卫（或恢复确认时写入不可重派标记）；下次验收条件：该 known-gap 断言改为 400 后全绿。tasks/evidence 不得把「禁重试」写成已完整实现。本项是 6.3 保持 `[ ]` 的唯一后端阻塞。
  - 契约差异（非阻塞，已固化进前端）：确认恢复后 execution 级 `queue.recovery_required` 不归零（旧执行 claim 仍 RECOVERY_REQUIRED），HealthCard 用户口径改用 TaskRecord 级 `queue.recovery_records`，并注明计数为全站范围、筛选为本剧；import-confirm summary 的 `characters` 把 char_map 双键计入（1 角色回报 2），precheck 正确，前端只用 precheck 值。
  - shared 恢复入口缺口（记录，不阻塞本 change）：shared assistant 轮次也可能被 `run_journal._mark_recovery` 置 RECOVERY_REQUIRED，但没有 LocalTaskExecution，`issue-recovery-token` 必 400；前端在 shared 下只显示待恢复状态、隐藏 local 恢复按钮。shared 的恢复路径需后端/助手会话 resume 能力接入后再补。
  - 未验证：前端 `ImportPlayModal`/导出按钮对真实后端的组件级集成（blob 下载、multipart 上传）仍仅有 mock 证据；6.3 的 API 级 export→delete→import 往返与资产字节恢复、导入者详情页直达渲染已验证。

## 验证记录

- 2026-12-17：`tests/local_workbench_smoke.mjs` **38/38 passed**（mock + Edge headless）：新增 RUNNING/PENDING/RETRYING 取消与 SUCCESS 无取消入口、RECOVERY_REQUIRED 行保留取消、恢复高亮行精确匹配「恢复 #原id」（不再用 `/恢复 #\d+/` 泛匹配「已恢复 #N」）、首次健康检查失败仍保留恢复入口（`sp-mock-health-down` 钩子）、导入缺失清单/schema_version 不支持两条 400（mock 按文件名触发，仅演示弹窗文案）。
- 2026-12-17：真实后端 local `workbench_backend_smoke` **36/36**、shared `workbench_shared_backend_smoke` **12/12**；`npm run smoke` 核心 **8/8**；`npm run gate:full` exit 0。汇总见 `openspec/changes/frontend-local-workbench-consumption/evidence.md`。
- 2026-11-25：`tests/local_workbench_smoke.mjs` **31/31 passed**（mock + Edge headless）：健康卡/worker 停机排队中、取消含 RUNNING 费用提示、失败重试 retry_of+高亮、恢复令牌全流程与 400 分支、保存判重、导出响应头摘要、缓存释放空间与 owner 权限、VIDEO 当前/历史与 PREVIEW 下载、410、导入坏包/路径穿越/成功 DRAFT/远程资产标注/同 UUID 409、控制台导入入口。
- 2026-11-25：回归 `tests/asset_optimization_smoke.mjs` **24/24 passed**。修复测试中 mock 模块实例问题：Vite 会给模块 URL 加 `?t=`，测试必须复用页面已加载的 `/src/mock/adapter.ts?t=...` 实例，否则改到另一份内存库。
- `npx tsc -b` 通过；`npm run build` 通过；`npm run lint` 0 error。
- 2026-12-18：真实后端 local `workbench_backend_smoke` **37/37 passed**（导入 owner 成员正向断言 `import-owner-member-access` + 真实后端详情页 `import-detail-ui-no-404`）；`known-gap-recovery-required-executions`、`known-gap-recovered-original-retry-api` 仍保留，6.3 保持 `[ ]`。
- 已知待办：6.3 真实后端验收已覆盖核心链路，唯一后端阻塞为「retry-failed 未拦截已恢复任务」（4.3b 导入成员缺口已于 2026-12-18 闭环）；同时 `ImportPlayModal`/导出按钮的组件级真实后端集成仍为未验证项。修复后按 6.3 下次验收条件复跑。
