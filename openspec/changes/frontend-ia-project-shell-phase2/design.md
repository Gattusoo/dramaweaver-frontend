# Design: Phase 2 — 项目壳层骨架

> 母变更：`frontend-ia-project-shell`。本文件只记录 Phase 2 的决策；D4 项目壳层、D5 右侧 Agent 面板（仅槽位）、D8 素材与发布、D9 重定向表、D10 权限矩阵、D11 阶段划分、D12 依赖关系均以母变更 design 为准。

## P2-D1 壳层路由

```text
/plays/:id?stage=overview|flow|episodes|characters|assets|runs|publish|settings
/plays/:id/episodes/:episodeId          # 全屏分集编辑阶段
/plays/:id/episodes/:episodeId/subtitles
/plays/:id/episodes/:episodeId/outputs
```

- `stage` 缺省为 `overview`；非法 `stage` 回退 `overview`，不白屏。
- 阶段切换只改 query，不重新初始化壳层、不重复首次加载 play。
- 壳层以 `playId` 为 `key` 重建，避免状态跨剧泄漏。
- 非数字 / 非正整数 `id` 沿用 `PlayDetailPage` 的守卫，直接 404，不发 `/plays/NaN/`。
- 壳层使用 `sp-content--bleed` 全宽布局；`MainLayout` 的 bleed 判定需精确覆盖 `/plays/:id` 与分集编辑，不误伤 `/plays`、`/plays/new`。
- 创建/导入兼容：`CreateHomePage` 的 `state.openFlow` 映射到 `?stage=flow`；`PlayListPage` 的 `state.imported` / `state.importedRemote` 由概览阶段展示提示。
- `?tab=flow|episodes|assets` 旧参数映射到对应 stage，其它 query 保留。

## P2-D2 阶段映射

| stage | 内容 | 复用 / 新增 |
|---|---|---|
| `overview` | 项目摘要、下一步、待审核/阻塞、最近分集 | 新增 `ProjectOverview`；复用状态映射与主操作逻辑 |
| `flow` | 五步创作流程 | 复用 `CreatorFlowPanel` |
| `episodes` | 分集卡网格 | 复用 `EpisodeCards` |
| `characters` | 角色列表与编辑 | 复用 `CharacterList` |
| `assets` | 项目资产 | 新增 `ProjectAssets` 视图；复用 `assetApi.listForPlay`、`AssetCompareModal`、`AssetQualityPanel` |
| `runs` | 流水线、任务表、健康卡、审核、重做、待恢复任务、计费提示 | 复用 `GenerationConsolePage` 的 sections 与弹窗；保留自动弹审核一次、状态播报与手动刷新 |
| `publish` | 本剧发布记录与发布操作 | 复用 `PublicationPage` 的本剧筛选内容；通过 `playId` prop/`embedded` 传入，不依赖 shell URL 里的 `?play=` |
| `settings` | 制作规则、授权、危险操作 | 复用 `PlaySettingsDrawer` 的 info/production 分段 + `PlayAccessPage` 的 access 内容；扩展 section 类型或新增 settings 子视图 |
| `canvas` | 预留画布阶段 | 由 `frontend-creative-workbench-expansion` 提供；原 `frontend-canvas-runtime-consumption` 已 superseded（2026-12-18，D-036 后置），画布运行时重新立项前隐藏 |
| `novel` / `director` / `timeline` | 预留扩展阶段 | 同上；本变更不实现 |

阶段内容不能整页复渲染 `PlayDetailPage`；需要提取内容或加 `embedded` prop，避免双页头/双重请求。阶段切换若卸载当前阶段，不得静默丢失未提交表单/抽屉草稿；需要 keep-alive、状态提升或 dirty 确认。

## P2-D3 runs 阶段

- 复用 `GenerationConsolePage` 的内容组件；不直接挂载读取 `useParams().playId` 的旧页面；play 由壳层传入。
- 保留暂停态自动弹审核一次、状态播报、手动刷新、任务/健康轮询与终态逻辑。
- `action=review|redo` 消费后只删 `action`，保留 `stage` 与其他 shell query；旧实现 `setSearch({}, { replace: true })` 不能整包照搬。
- `/console/:playId?action=review|redo` 重定向到 `/plays/:id?stage=runs` 并保留 action；审核弹窗在重定向后仍可打开。

## P2-D4 publish 与 settings 阶段

- `PublicationPage` 用 `playId` prop/`embedded` 接收当前剧，不依赖 shell URL 里的 `?play=`；去掉重复页头与不必要的 plays 列表请求。
- `PlaySettingsSection` 扩展 `access` 或新增 settings 子视图；`PlayAccessPage` 接收 `playId`/`embedded`，避免重复 play 请求与双层页头。
- `/plays/:id/access` 重定向到 `/plays/:id?stage=settings&section=access`。
- 删除/导出等低频操作仍在；发布只显示本剧记录。

## P2-D5 分集编辑全屏阶段

- 保留 `/plays/:id/episodes/:episodeId`、`/subtitles`、`/outputs` 子路由。
- `?scene=` 与 `?shot=` 深链继续定位到场景/镜头。
- 返回/404 目标改为 `?stage=episodes`；控制台/重做链接改到 `?stage=runs`；分集编辑路由纳入 bleed。

## P2-D6 Phase 2 重定向表

| 旧路由 | 新位置 | 参数保留 |
|---|---|---|
| `/console/:playId` | `/plays/:id?stage=runs` | `action`（review/redo） |
| `/plays/:id/access` | `/plays/:id?stage=settings&section=access` | — |
| `/plays/:id/edit` | `/plays/:id?stage=settings` | — |
| `/plays/:id?tab=flow` | `?stage=flow` | 其它 query |
| `/plays/:id?tab=episodes` | `?stage=episodes` | 其它 query |
| `/plays/:id?tab=assets` | `?stage=assets` | 其它 query |

`/studio/:playId` 在 Phase 2 暂不重定向，旧工作台保持可用，避免助手能力空窗。

## P2-D7 布局

```text
┌────────────────────────────────────────────────────┐
│ 封面  标题  状态  进度        [下一步]  [导出]      │
├────────────┬────────────────────────┬──────────────┤
│ 项目导航   │ 当前阶段               │ Agent 面板   │
│ 概览       │ 流程 / 分集 / 剧本     │ （Phase 3）  │
│ 流程       │ 角色 / 素材 / 运行     │              │
│ 分集       │ 发布 / 设置            │              │
│ 角色       │                        │              │
│ 素材       │                        │              │
│ 运行       │                        │              │
│ 发布       │                        │              │
│ 设置       │                        │              │
└────────────┴────────────────────────┴──────────────┘
```

窄屏（< lg）：项目导航收为顶部横向阶段条；分集编辑仍全屏。右侧 Agent 面板槽位在 Phase 2 预留但不渲染。

## P2-D8 主操作

页头主操作沿用现有唯一主操作逻辑：

- `DRAFT`：启动生成
- `PAUSED_AT_*`：审阅·当前节点
- `COMPLETED`：发布
- `PUBLISHED`：发布记录
- 其余：进入运行

低频操作（编辑制作规则、授权、重做、保存、导出、清缓存、删除）继续收进页头「更多」或 `settings` 阶段。

## P2-D9 风险与缓解

| 风险 | 缓解 |
|---|---|
| 壳层重构面大，一次性改完不可验收 | Phase 2 内部按任务组拆小 commit；每阶段独立截图验收 |
| 移动端三栏退化 | 阶段条 + 分集编辑全屏；复用现有窄屏逻辑 |
| 旧深链遗漏或参数丢失 | P2-D6 重定向表 + route smoke 逐条断言；保留 action/scene/shot |
| 状态跨剧泄漏 | 壳层按 playId `key` 重挂载；阶段组件只接收当前 play |
| 阶段切换卸载导致草稿丢失 | keep-alive、状态提升或 dirty 确认；验收覆盖从 settings/flow 切走的路径 |
| runs 阶段重复加载 play | 复用 sections，play 由壳层传入 |
| action 消费清掉 stage | 只删 `action`，保留 `stage` 与其他 shell query |
| publish/settings 双层页头 | `playId` prop/`embedded` 传入；不重复请求 play |
| 旧 smoke/visual 套件路由过期 | Phase 2 同步迁移 `tests/*smoke.mjs` 与 `tests/visual_audit.mjs` 路由清单 |
| `/studio` 提前重定向导致助手空窗 | Phase 2 保留旧工作台；重定向推迟到 Phase 3 |
