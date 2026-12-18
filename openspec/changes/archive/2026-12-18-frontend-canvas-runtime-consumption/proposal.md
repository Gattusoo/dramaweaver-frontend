# Proposal: 画布运行时前端消费

> **状态：superseded（2026-12-18 归档）**：所依赖的后端 `2026-11-29-backend-harness-canvas-protocol` / `2026-11-29-backend-harness-canvas-web-runtime` 已由后端 D-036（2026-12-16）废弃并删除（恢复点 `532f839`）；画布运行时随 D-036 后置。本 change 从未实施，不再作为活跃规划；归档使用 `--skip-specs`，不合并本 change 的 spec delta。对齐背景见 `docs/engineering/reference/backend-frontend-alignment.md`。

## Why

后端 P3 画布协议 `2026-11-29-backend-harness-canvas-protocol` 与画布运行时 `2026-11-29-backend-harness-canvas-web-runtime` 定义了节点/边、提案式批量操作、检查点/撤销、异步 run + SSE、多端只读与取消契约；但这两份后端变更里的前端契约（原 canvas-protocol 8.4、canvas-web-runtime §6 / spec「前端消费契约」）一直写在后端仓库，违反「后端 openspec 只放后端规划、前端规划落前端仓库」的分工。

本变更把这些前端契约迁到前端 openspec，作为画布运行时的唯一前端规划入口。后端两项变更当前均为**规划态**（任务未实施），因此本变更先完成契约、类型、mock 与 UI 骨架；真实后端联调必须等后端 API 落地。

## What Changes

- **节点/边映射**：`CanvasNode` → React Flow node，`parent` → 布局边，引用锚作为节点 data；不引入第二套画布模型。
- **提案预览与 409**：`CANVAS_OPS` 提案 diff 高亮；apply 前 revision 过期展示 409 并提示重新读取画布；不直接落库。
- **运行浮层**：异步 run 的状态/进度/失败节点/重试/取消；以服务端 journal 为事实源，前端只做投影。
- **SSE 与恢复**：按 run 增量事件、`after_seq` / `Last-Event-ID` 重连，刷新后从快照 + 事件重建；进度合并只影响展示，不改变终态。
- **检查点/撤销**：时间线列表 + 还原提案确认后才写回；候选选择不删历史版本。
- **多端只读与取消权限**：同一 run 多标签/多设备只读订阅；取消按钮只对发起人/属主/写权限成员展示，403/409 不伪装成功。
- **无 PTY/本地文件依赖**：浏览器只通过 API/SSE attach；不实现终端、PTY 或本地文件系统能力。
- **类型、API、mock、测试**：新增 canvas run 类型与 API 封装、mock SSE/状态机、断线重连/409/权限 smoke。

## Non-goals

- 不实现后端画布协议、run 服务、journal 或 SSE；不在后端 API 未落地前声称真实联调通过。
- 不做 CRDT、多人实时协同编辑、离线编辑与冲突自动合并；并发编辑仍由 `revision + 409` 处理。
- 不做 PTY/终端复用器/SSH、桌面/手机远程控制。
- 不新建第二套事件存储；不伪造后端未返回的运行状态。
- 不重写既有画布 CRUD 页；节点/边映射与运行浮层优先复用现有画布组件。

## Capabilities

### New Capabilities

- `frontend/canvas-runtime-consumption`：画布节点/边映射、提案预览与 409、运行浮层、SSE 重连与恢复、检查点/撤销、多端只读与取消权限。

## Impact

- **前端（新增/修改）**：`src/types/canvasRuntime.ts`、`src/api/canvasRuntime.ts`、`src/hooks/useCanvasRun.ts`、`src/components/canvas/**`（运行浮层/提案预览/检查点时间线）、画布页与路由、`src/mock/*`、`tests/canvas_runtime_smoke.mjs`
- **后端参考（只读）**：
  - `ShortPlayGenerating/openspec/changes/2026-11-29-backend-harness-canvas-protocol/`（节点/边、`CANVAS_OPS`、检查点/撤销）
  - `ShortPlayGenerating/openspec/changes/2026-11-29-backend-harness-canvas-web-runtime/`（run/SSE/恢复/多端/取消）
  - `ShortPlayGenerating/docs/API.md`（后端 API 落地后以其为准）
- **依赖状态**：后端两项变更均为规划态（任务未勾选），本变更的契约与 mock 可先行，真实后端联调必须等后端 API 落地；未落地前不得声称「已验证」。
- **前端依赖**：画布页与 React Flow 骨架依赖 `frontend-creative-workbench-expansion` 2.1–2.4；本变更在其上追加运行浮层/提案/检查点，不重复实现画布 CRUD。
- **迁移来源**：后端 canvas-protocol 原任务 8.4；后端 canvas-web-runtime 原 proposal §6、tasks 6.1–6.6、spec「前端消费契约」。原条目已在后端删除并留下迁移注记。
