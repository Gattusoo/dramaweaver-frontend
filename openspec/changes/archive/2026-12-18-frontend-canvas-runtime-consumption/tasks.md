# Tasks

> **状态：superseded（2026-12-18 归档）**：所依赖的后端 `2026-11-29-backend-harness-canvas-protocol` / `2026-11-29-backend-harness-canvas-web-runtime` 已由后端 D-036（2026-12-16）废弃并删除（恢复点 `532f839`）。本 change 未实施且不再计划实施；`[-]` = 不适用（保留原文供追溯）。若画布运行时重新立项，须按后端现存 API 重写规划。
> 迁移来源：后端 `2026-11-29-backend-harness-canvas-protocol` 8.4、`2026-11-29-backend-harness-canvas-web-runtime` §6 / tasks 6.1–6.6 / spec「前端消费契约」（2026-12-02 迁入）。

## 1. 契约与类型

- [-] 1.1 读取两份后端 change 的 proposal/specs/tasks，逐项登记前端消费字段、事件类型与错误码（`run.queued` … `run.cancelled`、409 `stale_canvas` 等）；形成契约差异清单
- [-] 1.2 新增 `src/types/canvasRuntime.ts`：`CanvasRun`、`CanvasRunNode`、`CanvasRunEvent`、`CanvasProposal`、`CanvasCheckpoint`、`CanvasConflict`；字段与后端序列化器逐键对齐
- [-] 1.3 新增 `src/api/canvasRuntime.ts`：创建 run、run 摘要、增量事件、SSE、取消、presence；401/403/404/409/4003 统一错误信封
- [-] 1.4 mock 路由与状态机：queued→started→validated→dispatched→progress→completed/failed/cancelled；断线重连（`after_seq`/`Last-Event-ID`）、409 revision 过期、非成员 404、只读成员取消 403

## 2. 节点/边映射与提案预览（原 canvas-protocol 8.4）

- [-] 2.1 `CanvasNode` → React Flow node、`parent` → 布局边、引用锚作为节点 data；不复制画布数据到本地 store
- [-] 2.2 `CANVAS_OPS` 提案预览：逐 op diff 高亮、`base_revision` 展示、apply 前重新读取画布
- [-] 2.3 409 `stale_canvas`：展示冲突并提示重新读取，不自动重试、不覆盖本地未提交编辑
- [-] 2.4 检查点/撤销入口：时间线列表 + 还原提案确认后才写回；候选选择不删除历史版本

## 3. 运行浮层（原 canvas-web-runtime 6.2）

- [-] 3.1 运行浮层展示状态、进度、失败节点、可用操作（重试/取消）；仅以服务端 run 摘要与事件为事实源
- [-] 3.2 进度事件合并/乱序时收敛到最新进度，不回退已完成节点
- [-] 3.3 失败节点可定位到画布节点与任务记录；取消按钮按权限展示（原 6.5）
- [-] 3.4 刷新页面后重新 attach：从 run 摘要 + `after_seq` 事件重建，不重复消费、不伪造运行中状态

## 4. 多端与无 PTY 约束（原 6.5 / 6.6）

- [-] 4.1 同一 run 多标签/多设备只读订阅；本地不持有锁、不做 leader 选举
- [-] 4.2 取消：仅发起人/属主/写权限成员可操作；403/404/409 展示真实原因，不静默降级
- [-] 4.3 明确不使用 PTY/终端/本地文件系统；所有状态经 API/SSE 获取，代码中无本地路径依赖

## 5. 验证与门禁

- [-] 5.1 mock smoke：断线重连不丢不重、进度合并、409 冲突、只读取消 403、刷新恢复
- [-] 5.2 真实后端 smoke：后端 canvas-protocol / canvas-web-runtime API 落地后执行；未落地前标记「未验证」，不以 mock 代替
- [-] 5.3 `npm run build`、`npm run lint`、`npx openspec validate --all`；新增 warning 逐条说明
- [-] 5.4 更新本 tasks 头计数与依赖状态；视觉审计补运行浮层/提案冲突/检查点时间线三张图
