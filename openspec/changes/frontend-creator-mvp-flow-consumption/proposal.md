# Proposal: 创作者五步流程前端消费

## Why

后端 `2026-12-01-creator-mvp-flow` 已实现个人创作者五步流程：`script → cast → storyboard → assets → compose`，由用户逐步显式运行；`creator_flow=true` 建剧时默认单集、`auto_advance=false`，并在同一事务创建 Episode 1。流程状态不新增表，由 `Asset` / `TaskRecord` / `Scene` / `Shot` 投影；契约见后端 `docs/API.md` 的「创作者五步流程（creator-mvp-flow）」与 `apps/creation/pipeline/creator_flow.py`。

前端当前没有 flow API、类型、页面入口或 mock：创作者建剧后仍只能进入自动流水线或分集编辑器，无法按五步运行、查看 blockers、成本估算、失败恢复与剧本编辑。后端 tasks 7.7 明确该前端契约需在 `shortplayweb` OpenSpec 立项，本仓不写前端代码。

本变更只做前端消费，不改后端行为。

## What Changes

- **建剧入口**：新建页增加「创作方式」选择；五步向导提交 `creator_flow=true`（后端默认单集 / Episode 1 / `auto_advance=false` / `audit_mode=NONE`），旧自动流程保留可切换。
- **流程入口**：PlayDetailPage 增加「创作流程」Tab（推荐方案 A；独立路由方案 B 待确认），显示五步步骤条、当前步骤面板与集选择。
- **五步状态**：消费 `GET /api/plays/{id}/flow/?episode=` 的 `status / stale / ready / blockers / warnings / next_action / artifacts / estimate`；运行中轮询，终态停止；不伪造后端未返回的状态。
- **剧本步骤**：创意路径生成大纲→剧本；已有剧本导入；结构化剧本编辑器（场景 / 节拍 / 角色名）；版本冲突与场景删除确认；保存后下游 `stale` 提示。
- **角色步骤**：展示角色 / 声线 / 定妆图状态；`no_characters` 时手动新增角色；从只读声线目录选择声线；`no_voice` 只告警并跳过配音；定妆图失败只告警。
- **分镜步骤**：展示场景 / 镜头数、对白绑定告警、镜头数 / 时长告警；深链到现有 EpisodeEditor；单镜重做复用既有 `redo` / `batch-generate` / `retry-failed`，不整步重跑。
- **素材步骤**：展示图片 / 配音 / 字幕 / BGM 就绪与缺失镜头；运行前显示成本估算；失败子任务重派；BGM 缺失只告警。
- **合成步骤**：`compose_incomplete` 清单逐条展示；成片预览 / 下载；`stale` 时 force 重跑。
- **错误与权限**：统一渲染 `{code,msg,data}` 顶层 `reason / blockers`；viewer 403、非成员 / 移除 404、匿名 401、冻结 4003、`active_task` 409、计费 4001 / 4029；权限拒绝不降级成 toast 或静默。
- **类型 / API / mock / 测试**：新增 flow 类型、API、轮询 hook、mock 状态机、mock smoke、真实后端 smoke、视觉审计与门禁。

## Non-goals

- 不改后端；不实现真实 LLM / 图像 / TTS / FFmpeg；不代替后端 smoke。
- 不做多集向导、跨集角色一致性、批量步骤（后端 P1 8.6）。
- 不做图像参考图能力、风格预设、BGM 授权元数据（后端 P1 8.1–8.4）。
- 不重写 EpisodeEditor / 素材库；单镜编辑与重做继续复用既有页面。
- 不把 mock 当契约；mock 只返回真实序列化器字段。
- 不做企业版 / 成员协作新能力。

## Capabilities

### New Capabilities

- `frontend/creator-mvp-flow-consumption`：五步流程的建剧入口、步骤投影、剧本编辑 / 导入、角色与声线、分镜与单镜重做、素材 / 合成、成本与错误呈现。

## Impact

- **前端（新增 / 修改）**：
  - 新增 `src/types/creatorFlow.ts`、`src/api/flow.ts`、`src/hooks/useCreatorFlow.ts`
  - 新增 `src/components/creator-flow/**`（StepBar / StepPanel / ScriptDraftEditor / BlockerList / CostEstimate 等）
  - 修改 `src/pages/admin/plays/PlayDetailPage.tsx`（流程 Tab / 入口）、`src/pages/create/CreateHomePage.tsx`（创作方式）、`src/pages/admin/plays/CharacterList.tsx`（复用 / 导出角色编辑）
  - 修改 `src/mock/routes.ts`、`src/mock/seed.ts`
  - 新增 `tests/creator_flow_smoke.mjs`、`tests/creator_flow_backend_smoke.mjs`；`tests/visual_audit.mjs` 路由清单
- **后端参考（只读）**：
  - `D:\pythonproject\ShortPlayGenerating\docs\API.md`（创作者五步流程段）
  - `D:\pythonproject\ShortPlayGenerating\apps\creation\pipeline\creator_flow.py`（投影 / 错误 / estimate）
  - `D:\pythonproject\ShortPlayGenerating\apps\creation\serializers\creator_flow.py`
  - `D:\pythonproject\ShortPlayGenerating\apps\creation\views\creator_flow.py`
  - `D:\pythonproject\ShortPlayGenerating\apps\creation\permissions.py`
- **依赖**：后端 change `2026-12-01-creator-mvp-flow`（P0 已实现，63/70；7.7 为本变更）；后端提交 / 归档状态以仓库为准；真实环境项见后端 `docs/harness/verification-ledger.md`。
