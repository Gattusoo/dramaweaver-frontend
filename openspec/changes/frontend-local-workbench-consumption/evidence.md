# Evidence — frontend-local-workbench-consumption（6.3 真实后端联调）

- 日期：2026-12-17（初验）；2026-12-18 后端导入成员缺口闭环后复验；2026-12-19 后端归档后最终复跑
- 范围：任务 6.3（local 双进程健康/恢复/导入导出往返 + shared 模式回归）与 4.3b（导入确认后详情可见）；本轮无类型/API 契约变更。
- 隔离：临时 sqlite、临时 `LOCAL_DATA_DIR`（local）/`MEDIA_ROOT`（local web + worker settings 包装模块、shared）、locmem、stub Celery；未触碰真实 DB/媒体，未触发付费生成或真实 LLM。worker 子进程的 settings 包装模块显式覆盖 `MEDIA_ROOT` 与 `CACHES=locmem`，并写 sentinel 文件证明生效（`media_root_ok=true`）；资产字节隔离靠 `LOCAL_DATA_DIR`。

## 真实后端验证

| 套件 | 结果 | 命令 | 日志 |
| --- | --- | --- | --- |
| `workbench_backend_smoke`（local） | **37/37 passed**（2026-12-19 最终复跑；2026-12-18 复跑 37/37；初验 36/36） | `npm run smoke:backend -- --test workbench_backend_smoke` | `test-results/smoke-workbench-backend-2026-12-19.log`（2026-12-18 `test-results/smoke-workbench-backend-2026-12-18-gaps.log`；初验 `test-results/smoke-workbench-backend.log`；另见 `test-results/observability/smoke-backend.jsonl`） |
| `workbench_shared_backend_smoke`（shared） | **12/12 passed**（2026-12-17） | `npm run smoke:backend -- --test workbench_shared_backend_smoke` | `test-results/smoke-workbench-shared-backend.log` |

local 套件覆盖：seed 死租约（RUNNING + 过期租约 + `paid_request_started`）→ 独立 `run_local_worker --once`
回收为 RECOVERY_REQUIRED（stdout「死租约回收: 重领 0, 待恢复 2」，`media_root_ok=true`）→ 权限（viewer 签发 403、
非成员 404）→ health 跨进程读数（`recovery_required=2 / recovery_records=2`）→ UI 恢复向导（默认付费披露 →
签发令牌 → 服务端 `assistant_messages` 披露 → 确认创建关联新执行 → 新任务高亮、原任务「已恢复 #N」且
前端无重试入口）→ 第二条任务 API 令牌语义（owner 签发；editor 用 owner 签发的令牌确认成功，证明令牌不绑定
签发者；重复签发/错误令牌 400）→ export ZIP（含 1 个真实 PNG 资产字节、`X-Export-Packed-Assets: 1`、
`X-Export-Excluded` 含 credentials/cache）→ 删除 → import-precheck（UUID/标题/1 集/1 资产/files_verified=2）
→ import-confirm（assets_local=1）→ DB 验证资产 READY 且摘要一致、导入者 owner 成员 `owner/active`（恰 1 条，`accepted_at` 非空）
→ 导入者 GET `/plays/{id}/` 200（`import-owner-member-access`，陌生人 404）→ 真实后端浏览器直达 `/plays/{id}` 渲染剧名 + `草稿` Badge、无 404（`import-detail-ui-no-404`）→ 重复导入 409。另以两条 API 级内容校验
断言覆盖真实 `import_precheck.py` 错误路径（自建 stored ZIP：缺 `MANIFEST.sha256` → 400「缺少 MANIFEST.sha256
校验清单」；`schema_version=2` → 400「不支持的清单版本…」），并以两条 known-gap
断言钉住尚未修复的后端缺口：确认恢复后 execution 级 `recovery_required` 不归零；已恢复原任务仍可经
`POST /task-records/{id}/retry-failed/` 重派（owner 返回 200）。

shared 套件覆盖：`deployment_mode=shared`、`task_backend=celery`、local 租约口径 `worker.alive=false`；
种一条无 LocalTaskExecution 的 RECOVERY_REQUIRED 记录（`recovery_required=0 / recovery_records=1`）；
UI 显示 shared/celery/「由 Celery 托管」、shared 待恢复文案，**不出现** local 专属
「后台工作进程未运行 / 请在本机启动 worker」及 local 恢复入口；RECOVERY_REQUIRED 行只有「取消」，
「仅看待恢复」筛选可用；PENDING 任务保持「等待中」，**不被**标成「排队中」；console 既有路径无页面错误、
无 API 失败。

## mock 验证

- `node scripts/smoke_mock.mjs --test local_workbench_smoke --verbose` → **38/38 passed**
  （日志 `test-results/smoke-local-workbench-mock.log`；健康卡 local/shared、RUNNING/PENDING/RETRYING
  取消与 SUCCESS 无取消入口、RECOVERY_REQUIRED 行保留取消、恢复高亮行精确匹配 `恢复 #原id`、
  首次健康检查失败仍保留恢复入口（`sp-mock-health-down`）、重试/恢复、导出/导入四种 400 拒绝分支
  （非 ZIP、路径穿越、缺失清单、schema_version 不支持；mock 按文件名触发，仅演示弹窗对同文案
  detail 的展示，不做 ZIP 内容校验）、缓存/下载、权限分支全部保持）。
- `npm run smoke`（核心 8 套件）→ **8/8 套件通过**（日志 `test-results/smoke-core-mock-workbench.log`；
  HealthCard/控制台/`src/mock/routes.ts` 改动的回归面）。

## 视觉

- `npm run visual -- --routes console/2 --out test-results/visual-workbench-health` → **2/2**
  （desktop 1440×900 + mobile 390×844；manifest `test-results/visual-workbench-health/manifest.json`；
  local 模式健康卡无遮挡截图）。shared 模式未单独截图：`visual_audit` 不注入
  `sp-mock-deployment-mode`，shared 行为由真实后端 `workbench_shared_backend_smoke` 文本断言覆盖。

## 静态门禁

- `npm run gate:full` → **exit 0**（tsc -b、oxlint、build、索引回归、`openspec validate --all` 全过；
  仅既有 hex/rgba 告警）。日志 `test-results/gate-full-workbench.log`。
- 2026-12-18 复跑：`npm run gate -- --change frontend-local-workbench-consumption --require-evidence` → exit 0（16/17，6.3 保持 `[ ]`；日志 `test-results/gate-workbench-2026-12-18.log`）；`npm run gate:full` → **exit 0**（日志 `test-results/gate-full-2026-12-18-gaps.log`）；`npm run smoke` **8/8**（日志 `test-results/smoke-core-2026-12-18-gaps.log`）；`contract:check` PASS（日志 `test-results/contract-2026-12-18-gaps.log`）。
- 2026-12-19 最终复跑（后端归档、前端三个 change 归档后）：`npm run gate -- --change frontend-local-workbench-consumption --require-evidence` → exit 0（16/17，6.3 保持 `[ ]`；日志 `test-results/gate-workbench-2026-12-19.log`）；`npm run gate:full` → **exit 0**（日志 `test-results/gate-full-2026-12-19.log`）；`npm run smoke` **8/8**（日志 `test-results/smoke-core-2026-12-19.log`）；`contract:check` PASS（日志 `test-results/contract-2026-12-19.log`）。
- `npm run index` → 源码 200（入口可达 197），路由 39，端点 171；孤立 3，未解析导入 0。

## 契约差异与后端缺口（2026-12-17 后端仓库只读；2026-12-18 后端按 `backend-frontend-alignment-gaps` 修复 4 个缺口）

1. **已闭环（2026-12-18）— 导入项目对导入者可见**：此前 `apps/creation/workspace/import_service.py::_restore_play`
   只写 `created_by`，不创建 `PlayMember(owner)`；`apps/creation/permissions.py` 的访问判定唯一来源是
   `PlayMember(status=active)`，导入者 `GET /plays/{new_id}/` 返回 404。后端现将 owner 成员收敛到共享
   helper `ensure_owner_member`（`PlayViewSet.perform_create` 与 `_restore_play` 共用），导入后创建
   active owner 成员。真实后端复跑：`import-owner-member-access` 断言 GET 200（episodes=1、assets=1、
   members 含 accepted owner、陌生人 404、DB 恰好 1 条 owner/active），`import-detail-ui-no-404` 断言
   真实后端详情页渲染剧名 + `草稿` 且非 404；原 `known-gap-import-membership` 已删除。4.3b 收口。
2. **非阻塞 — 确认恢复后执行级恢复计数不归零**：confirm 只把原 `TaskRecord` 置 FAILED 并新建执行，
   原 `LocalTaskExecution.claim_status` 仍为 RECOVERY_REQUIRED，故 health `queue.recovery_required`
   保持 2（TaskRecord 级 `recovery_records` 正确归零）。HealthCard 已改用 `recovery_records` 作为用户
   口径，标注为全站范围；任务表筛选按钮不再显示执行级残留计数。套件以
   `known-gap-recovery-required-executions` 钉住现状。
3. **非阻塞（有重复计费风险）— retry-failed 未拦截已恢复的原任务**：前端在确认恢复后隐藏原任务的
   「重试」入口，但后端 `apps/creation/views/operations.py::retry_failed` 只校验 `status=FAILED`，
   不检查是否已有 `input_summary.recovery_of` 指向它的新任务；直接调 API 仍可再建一条 PENDING 付费执行
   （隔离后端实测 200 / `new_task_id=5`）。套件以 `known-gap-recovered-original-retry-api` 钉住现状；
   后端修复后该断言应改为 400。本 change 不把「禁重试」写成已完整实现（仅前端入口层）。
4. **非阻塞 — import-confirm summary 角色数双计**：`char_map` 同时含 `char-<pk>` 与 `<pk>` 双键，
   `summary.characters=len(char_map)` 使 1 个角色回报 2；precheck 的 `characters=1` 正确。前端确认页
   只消费 precheck 值，无用户可见影响。
5. **shared 恢复入口缺口**：shared assistant 轮次也会经 `run_journal._mark_recovery` 进入
   RECOVERY_REQUIRED，但没有 `LocalTaskExecution`，`issue-recovery-token` 必返回 400。前端在 shared 下
   只显示待恢复状态与「取消」，隐藏 local 恢复入口；shared 恢复语义待后端/助手会话 resume 接入。
6. **权限语义**：非成员/跨剧被 `PlayScopedViewSet` 归属过滤成 404；剧内只读成员 403；恢复令牌不绑定
   签发者，剧内写成员可确认。套件以 `perm-viewer-issue-403` / `perm-nonmember-issue-404` 覆盖前两条，
   `api-confirm-recovery` 以 editor 确认 owner 签发的令牌覆盖第三条。
7. **错误信封**：恢复令牌 400 为 `{code:4000,msg,data:null}`、重复导入 409 为
   `{code:4090,msg,data:null}`（HTTP 状态正确）；套件断言同时兼容 `detail` 与 `msg`。

## 本轮前端修复（真实后端联调暴露）

- `HealthCard`：待恢复告警/队列行改用 `queue.recovery_records`（TaskRecord 口径），避免确认恢复后
  execution 级计数导致的永久告警；文案注明计数为全站范围，按钮改为「查看本剧待恢复任务」。
- `HealthCard`：local worker 告警与租约读数仅在 `deployment_mode=local` 展示；shared 显示
  「由 Celery 托管」，待恢复提示使用 shared 文案且不提供 local 恢复入口。
- `GenerationConsolePage`：按 `localMode` 向任务表传 `workerAlive` 与 `localRecoveryEnabled`；筛选按钮
  去掉执行级残留计数。
- `ConsoleSections`：shared 下 RECOVERY_REQUIRED 行只保留「取消」；确认恢复后的原任务显示
  「已恢复 #N」并隐藏「重试」入口，防止前端用户绕开恢复知情确认再建付费执行。注意这只是入口层：
  后端 `retry-failed` 仍接受已恢复的 FAILED 原任务（见缺口 3，known-gap 断言钉住）。
- `GenerationConsolePage`：`localMode = deployment_mode !== 'shared'`，`localRecoveryEnabled` 与
  `workerAlive` 同一口径——health 未返回或检查失败时按 local 保留恢复入口，仅明确 shared 时隐藏，
  避免一次健康检查失败长期锁死恢复流程。**已知例外（接受的 tradeoff）**：shared 后端在首屏 health
  尚未返回或 health 请求失败期间，`deployment_mode` 未知 → 会短暂/持续显示「恢复」入口；点击后
  `issue-recovery-token` 因无 LocalTaskExecution 返回 400，错误由全局 toast 展示；health 返回
  shared 后入口隐藏。shared 套件在 health 卡「部署模式」出现后断言隐藏，未覆盖该窗口；local 侧
  「health 失败仍保留恢复入口」由 mock `recovery-entry-kept-on-health-failure` 回归。
- `TASK_TYPE_LABEL`：补 `ASSISTANT_TURN: 创作助手对话`，恢复弹窗不再显示裸枚举。

## 未验证 / blocked

- 4.3b 导入成功后的详情跳转：**真实后端已验证（2026-12-18，37/37）**；`import-owner-member-access` 与 `import-detail-ui-no-404` 覆盖导入者详情可见与草稿态渲染。
- 6.3 保持 `[ ]`：唯一后端阻塞为「retry-failed 未拦截已恢复任务」（`known-gap-recovered-original-retry-api`，重复计费风险）；另 `ImportPlayModal`/导出按钮的组件级真实后端集成仍为未验证项，因此不得勾完成。
- 前端 `ImportPlayModal`/导出按钮对真实后端的组件级集成（blob 下载、multipart 上传与错误信封）仍仅
  有 mock 证据；API 级导出→删除→导入往返（含资产字节恢复）、导入者详情页直达渲染与 precheck 内容校验 400（缺清单/版本
  不支持）已真实后端验证，但这两条 400 在弹窗里的真实渲染只有 mock（按文件名触发）证据。
- shared 后端在 health 首屏未返回/失败期间可能短暂显示 local「恢复」入口（见「本轮前端修复」的
  tradeoff 说明），未加 shared health-failure 专项回归。
- shared assistant 恢复：后端/前端均无可用恢复路径，本轮在 health 明确 shared 后不暴露必 400 的
  local 入口（首屏/health 失败窗口例外见上）。
