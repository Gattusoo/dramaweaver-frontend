# Tasks: Phase 2 — 项目壳层骨架

> 验收口径（2026-12-25 补）：每条顶层任务至少一条可判定的 `验收：`（命令/断言/截图/真实后端记录）；三态口径为 mock 验证 / 真实后端验证 / 未验证；blocked 写明原因 + owner + 下次验收条件；`[x]` 必须有仓库内证据。
> 状态：规划阶段；实现按任务组小步 commit；未完成前不归档。
> 依赖：`frontend-ia-project-shell-phase1`（规划已完成，实现未完成：4/16）；`frontend-assistant-entry-consolidation`（已完成）；`frontend-creative-workbench-expansion`（画布/小说/导演台/剪辑台阶段槽位）。原 `frontend-canvas-runtime-consumption` 与 `frontend-observability-replay-consumption` 已 superseded（2026-12-18 归档，D-036 后置），不再作为依赖。

## 1. 规划与契约

- [x] 1.1 读取路由、布局、四个项目工作面与设置/管理页，形成页面清单与现状诊断
  - 验收：页面清单与现状诊断写入母变更 proposal/design，并引用 `src/router/index.tsx`、`PlayDetailPage`、`GenerationConsolePage`、`EpisodeEditorPage` 核对结果。
  - 证据：母变更 `frontend-ia-project-shell` proposal/design；核对 `src/router/index.tsx`、`PlayDetailPage`、`GenerationConsolePage`、`EpisodeEditorPage`
- [x] 1.2 核实同品类参考并记录 URL/截图，标注未覆盖边界
  - 验收：同品类参考记录 URL/截图（母变更 design D1：即梦官方手册 + 可灵公开 app 截图），并标注未覆盖边界。
  - 证据：母变更 design D1；即梦官方手册 + 可灵公开 app 截图
- [x] 1.3 定义项目壳层阶段模型、重定向表、权限边界
  - 验收：阶段模型、重定向表、权限边界写入本 change design P2-D1 ~ P2-D9 与母变更 D4、D5、D8、D9、D10、D11、D12。
  - 证据：本 change design P2-D1 ~ P2-D9；母变更 D4、D5、D8、D9、D10、D11、D12
- [x] 1.4 四件套通过 `openspec validate --all`
  - 验收：`openspec validate frontend-ia-project-shell-phase2 --strict` 与 `openspec validate --all` 通过（当前以最新 validate 日志为准）。
  - 证据：`openspec validate frontend-ia-project-shell-phase2 --strict` 通过；`openspec validate --all` → `Totals: 44 passed, 0 failed (44 items)`

## 2. Phase 2：项目壳层骨架

- [ ] 2.1 新增 `/plays/:id?stage=` 路由与阶段注册表；缺省 overview、非法 stage 回退；壳层按 playId key 重建
  - 兼容 `state.openFlow` → `?stage=flow`；`state.imported/importedRemote` 由概览展示；旧 `?tab=flow|episodes|assets` 映射到 stage
  - 非数字/非正整数 id 直接 404，不发 `/plays/NaN/`
  - 验收：阶段深链/切换/非法值/创建后流程/导入提示 smoke
- [ ] 2.2 实现壳层页头（封面/标题/状态/进度/主操作/更多）与阶段导航；`MainLayout` bleed 覆盖 `/plays/:id`
  - 验收：桌面三栏、移动阶段条；主操作按状态唯一；全宽布局不被 `sp-content` 限宽
  - 验收：bleed 只匹配 `/plays/:id` 与分集编辑，不误伤 `/plays`、`/plays/new`
  - 验收：「更多」保留编辑制作规则、授权、发布记录、重做、保存版本、导出、清缓存、删除；低频操作不消失
- [ ] 2.3 实现 `overview` 阶段：下一步、待审核/阻塞、最近分集、进度
  - 验收：只读/可写两种身份的 CTA；不伪造数据
- [ ] 2.4 接入 `flow`、`episodes`、`characters`、`assets` 阶段（复用现有组件）
  - 阶段内容不能整页复渲染 `PlayDetailPage`；需要提取内容或加 `embedded` prop，避免双页头/双重请求
  - `assets` 阶段新增 `ProjectAssets` 视图：复用 `assetApi.listForPlay` 与现有资产组件；当前没有可直接复用的项目资产卡片页
  - `CreatorFlowPanel` 的 `onOpenCharacters` / `onOpenConsole` / `onOpenSettings` 映射到 characters / runs / settings 阶段，不再落到旧 tab/console
  - 验收：现有能力不回归；阶段切换不重复初始化 play；从有未保存表单的阶段切走不静默丢草稿
- [ ] 2.5 接入 `runs` 阶段：流水线、任务表、健康卡、审核、重做、待恢复任务、计费提示
  - 复用 `GenerationConsolePage` 的内容组件；不直接挂载读取 `useParams().playId` 的旧页面；play 由壳层传入
  - 保留暂停态自动弹审核一次、状态播报、手动刷新；`action=review|redo` 消费后只删 `action`，保留 `stage`
  - 验收：`/console/:id?action=review` 重定向并打开弹窗；任务/健康轮询与终态逻辑保持；`stage=runs` 不被清掉
- [ ] 2.6 接入 `publish` 与 `settings` 阶段：本剧发布记录、发布操作、制作规则、授权、危险操作
  - `PublicationPage` 用 `playId` prop/`embedded` 接收当前剧，不依赖 shell URL 里的 `?play=`；去掉重复页头与不必要的 plays 列表请求
  - `PlaySettingsSection` 扩展 `access` 或新增 settings 子视图；`PlayAccessPage` 接收 `playId`/`embedded`，避免重复 play 请求与双层页头
  - 验收：`/plays/:id/access` 重定向；删除/导出等低频操作仍在；发布只显示本剧记录
- [ ] 2.7 旧路由重定向：`/console/:playId`、`/plays/:id/edit`、`?tab=flow|episodes|assets`；`/studio/:playId` 留到 Phase 3
  - 参数保留：action/episode/mention；同步扫描内部链接（WorkCard/AssistantEntry/PlayDetail/EpisodeEditor/BatchGenerate/PlaySettingsDrawer/Inbox/StudioPage/StudioWorkspace/CreateHomePage/ConsoleIndex），避免双重跳转
  - 更新旧链接目标：控制台→`?stage=runs`、发布记录→`?stage=publish`、助手→Phase 3 后 `?stage=script&assistant=1`；Inbox 待办直达 `?stage=runs&action=review`；`StudioPage` 的 `/studio` 返回改 `/plays`
  - 验收：旧书签不 404；关键内部入口直达新地址；`/studio` 在 Phase 3 前仍可用
- [ ] 2.8 分集编辑全屏阶段：保留 `/plays/:id/episodes/:episodeId`、字幕/产出子路由、`scene`/`shot` 深链
  - 返回/404 目标改为 `?stage=episodes`；控制台/重做链接改到 `?stage=runs`；分集编辑路由纳入 bleed
  - 验收：深链定位；返回 episodes 阶段
- [ ] 2.9 Phase 2 测试与视觉
  - 验收：stage/redirect/permission smoke；全路由视觉审计；`npm run smoke`
  - 验收：`/studio/:playId` 旧工作台仍可用；受影响的旧 smoke 套件已迁移，不因路由变化误红/误绿
  - 验收：桌面 + 移动截图覆盖 overview/flow/episodes/characters/assets/runs/publish/settings（script 阶段随 Phase 3）

## 3. 验证与收口

- [ ] 3.1 Phase 2 旧路由重定向 smoke：逐条断言最终 path/query 与目标页面可渲染
  - 验收：P2-D6 表每行至少一条断言；无 404
  - 验收：现有 `tests/*smoke.mjs` 中引用旧路由或旧选择器的断言已迁移；`npm run smoke` 与相关真实后端套件保持通过
- [ ] 3.2 权限矩阵 smoke：owner/editor/viewer/非成员/平台管理员；项目壳层 403/404；可选端点静默降级
  - 验收：隔离真实后端验证 403/404；mock 不得代替
- [ ] 3.3 全路由视觉审计：桌面 1440×900 + 移动 390×844；manifest 与截图路径入 tasks
  - 验收：`node tests/visual_audit.mjs` 通过；新增路由全部列入；旧路由/重定向路由不再按旧页面截图
  - 验收：`/plays/:id` 全部 stage、分集编辑、字幕/产出子路由均有截图
- [ ] 3.4 全量门禁：`npm run gate -- --change frontend-ia-project-shell-phase2 --require-complete`、`npm run gate:full`、`npm run smoke`
  - 验收：tsc / lint / build / openspec validate / smoke 全通过
- [ ] 3.5 归档前同步主 spec（play-management、generation-console、episode-editor、asset-voice-mgmt、publication-dashboard）
  - 验收：主 spec 与实现一致；旧描述逐条修正
  - 验收：本 change 的 delta 只新增 `project-shell`；受影响 capability 的旧 requirement 不会被 ADDED 自动覆盖。归档前必须逐条 MODIFIED/REMOVE，或 `openspec archive --skip-specs` 后手工同步，并记录证据
  - 验收：`/console`→runs、`/studio` 暂保留、项目 assets/publish/settings 阶段已在主 spec 对齐
- [ ] 3.6 清理旧路由或保留永久重定向；确认没有并发写者与跨 change 冲突
  - 验收：重定向回归通过；commit/tag 按 change 归档；PROGRESS 摘要更新
