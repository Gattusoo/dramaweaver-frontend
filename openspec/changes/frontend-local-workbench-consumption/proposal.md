# Proposal: 本地创作工作台前端消费

## Why

后端 `2026-11-18-backend-local-creative-workbench` 已归档：`DEPLOYMENT_MODE=local|shared` 双模式（本地 SQLite + 持久化任务队列 + 单 worker）、运行健康 `GET /api/health/`（deployment_mode/worker 心跳/队列深度/FFmpeg 可用性，脱敏契约只返布尔与计数）、任务恢复流（`POST /api/task-records/{id}/cancel|retry-failed|issue-recovery-token|confirm-recovery`）、项目导出/导入（`POST /api/plays/{id}/export/` ZIP、`import-precheck`/`import-confirm` 导入为新项目）、手动保存（`POST /api/plays/{id}/save/` 版本快照判重 + 清单刷新）、缓存清理（`POST /api/plays/{id}/clear-cache/`）、成片 MP4 鉴权下载（`GET /api/assets/{id}/download/?version=`，`X-Artifact-Kind` 识别预览）。proposal 明写「前端本地模式展示、导入恢复、影响预检与下载入口另立前端变更」。

前端零封装——健康状态无处可见、任务失败后没有恢复流 UI、项目无法导入导出、成片没有下载按钮。

## What Changes

- **运行健康面板**：`GET /api/health/`——本地模式下在管理区/控制台展示：worker 心跳（alive/active_leases/stale_leases）、队列深度（queued/ready_now/recovery_required/recovery_records）、media/ffmpeg/ffprobe 可用性、deployment_mode 标注；worker 停止时排队任务如实显示「排队中」不显示为「生成中」（后端契约）；`recovery_records>0` 高亮提示有待恢复确认
- **任务恢复流**：TaskTable 失败任务操作列扩展——CANCELLED 前的「取消」入口（PENDING/RETRYING/RECOVERY_REQUIRED → CANCELLED）、FAILED 的「重派」（retry-failed，新任务 id 关联提示）；RECOVERY_REQUIRED 的恢复向导：issue-recovery-token（令牌只回显一次，`disclosure` 披露部分产物）→ confirm-recovery（一次性令牌，400 分流：过期/重复/跨用户）→ 跳转新任务；令牌 UX 明示「仅显示一次请立即复制」
- **项目导出/导入**：Play 详情「导出项目」（POST export → ZIP 文件流下载，`X-Export-Excluded` 头的排除项摘要提示）；导入入口（控制台/新建区）：上传 ZIP → import-precheck 预检面板（project_uuid/标题/集数/资产数/files_verified/bytes_total + 限额与恶意归档 400 原因逐条展示）→ import-confirm（`409` 同 UUID 冲突明示「不覆盖既有项目」；成功跳转新 play，DRAFT 起步提示、远程资产 PENDING 标注）
- **手动保存**：Play 详情「保存」（POST save → `{saved, manifest_digest, episode_versions[]}`）；`created=false` 的集显示「内容未变、复用版本」；编辑中防重复点击
- **缓存清理**：owner/manage 权限「清理缓存」（POST clear-cache body `{target: 'cache'}`）→ files_removed/bytes_freed 反馈；400 路径逃逸分支按通用错误展示
- **成片下载**：VIDEO/PREVIEW 资产「下载」（GET download，`?version=` 历史版本下拉复用版本清单）；`X-Artifact-Kind: preview` 时文件名/标注区分预览；REMOTE 资产 410「不可下载」明示；SRT/VTT 既有导出不动
- **类型、API 与 mock**：`SystemHealth`/`RecoveryTokenResponse`/`ExportExcluded`/`ImportPrecheck`/`ImportConfirm`/`SaveResult` 类型；`healthApi`、`taskRecordApi` 扩展、`playsApi` 扩展、`assetApi.download`；mock 全套（含双 deployment_mode、恢复令牌一次性语义、导入预检失败分支）

## Non-goals

- 不做本地模式的部署/启动引导（DEPLOYMENT_MODE 是后端 env，前端只读 health 的 deployment_mode 字段展示）
- 不做 `project.json` 清单的可视化编辑（清单是备份/交换格式，DB 是在线索引——后端决议，前端不做双向同步 UI）
- 不做重做影响预检的可视化（preview-redo 已有既有 UI，本变更不重复；注意 11-18 后端把 preview-redo 的返回扩了 `conservative[]`/`preview_version` 字段——若现有 UI 未展示，在此一并补齐）
- 不做共享存储计费结算（后端第二期）
- 不做 project.json schema 校验前端复制（预检在后端做，前端只展示结果）

## Capabilities

### New Capabilities

- `frontend/local-workbench-consumption`：运行健康面板、任务恢复流、项目导入导出、手动保存、缓存清理、成片下载。

## Impact

- **前端**：`src/types/models.ts`、`src/api/plays.ts`/`src/api/resources.ts`、TaskTable（操作列扩展 + 恢复向导）、PlayDetailPage（导出/保存/清理）、导入入口页、控制台管理区（健康面板）、EpisodeEditor（成片下载）、`src/mock/*`
- **后端参考**：`ShortPlayGenerating/docs/API.md` 248-300（save/export/import/task-records 恢复/health/clear-cache）与 346-354（download）；`apps/creation/views/operations.py`（cancel/retry/recovery）、`system_health`（urls.py:161）
- **依赖**：恢复流与手动保存的权限走剧内 edit/manage（与 membership 变更同批）；下载走读权限；全部端点无开关（local/shared 行为一致，health 的 deployment_mode 字段区分展示）
