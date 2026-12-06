# Tasks: Phase 1 — 一级导航与 hub

> 状态：规划阶段；实现按任务组小步 commit；未完成前不归档。
> 依赖：`frontend-assistant-entry-consolidation`（已完成，保留其删除 /studio 列表与待拍板置顶）；`frontend-user-credentials-consumption`（个人凭证/自定义供应商）；`frontend-assistant-learning-evaluation-consumption`（策略实验/评估指标）；`frontend-assistant-tool-registry-consumption`（我的工具/市场）；`frontend-provider-model-badges`（供应商页标签）。

## 1. 规划与契约

- [x] 1.1 读取路由、布局、四个项目工作面与设置/管理页，形成页面清单与现状诊断
  - 证据：母变更 `frontend-ia-project-shell` proposal/design；核对 `src/router/index.tsx`、`src/layouts/MainLayout.tsx`
- [x] 1.2 核实同品类参考并记录 URL/截图，标注未覆盖边界
  - 证据：母变更 design D1；即梦官方手册 + 可灵公开 app 截图
- [x] 1.3 定义一级 IA、重定向表、权限矩阵
  - 证据：本 change design P1-D1 ~ P1-D7；母变更 D2、D3、D6、D7、D8、D9、D10
- [x] 1.4 四件套通过 `openspec validate --all`
  - 证据：`openspec validate frontend-ia-project-shell-phase1 --strict` 通过；`openspec validate --all` → `Totals: 44 passed, 0 failed (44 items)`

## 2. Phase 1：一级导航与 hub

- [ ] 2.1 `MainLayout` 改为普通创作者 3 项（创作/作品/素材）+ 平台管理员「管理」；账号菜单保留钱包/设置/退出；保留待办铃铛，移动端管理员保留「管理」入口
  - 验收：普通用户与管理员两种身份截图；导航无管理/运维工具项；待办铃铛不丢失
- [ ] 2.2 新增设置 hub `/settings?tab=account|wallet|providers|assistant|tools`，复用现有页面内容
  - 子 tab：providers（自定义供应商/我的凭证）、assistant（智能体配方/技能库/策略实验/评估指标）、tools（我的工具/工具市场）
  - 验收：各 tab 可达；`/wallet`、`/settings/credentials`、`/agent-configs`、`/assistant/skills`、`/assistant/experiments`、`/assistant/evaluation`、`/assistant/tools`、`/assistant/tools/marketplace` 重定向；`/agent-configs/new|:id` 编辑路由保留
  - 验收：hub 只渲染 tab 栏，子页面保留自己的 PageHeader，无双层页头；`/ai-providers` 角色分流，个人凭证不 admin gating
  - 验收：`tab`/`sub` 由 URL 唯一驱动，子页面改写 query 时保留未知参数；访客只看到登录提示，不挂载会发 token 请求的子页
- [ ] 2.3 新增管理 hub `/admin?tab=review|wallets|channels|ai-providers|tool-reviews|dashboard`，仅平台管理员
  - 验收：非管理员 403 结果；未登录访客登录提示；旧管理路由重定向；四看板 `view` 切换；策略实验/评估指标不进入管理 hub
  - 验收：`AIProviderPage` 健康看板链接仅管理员展示；工具审核/市场内部链接改到新 hub；角色判断等 auth 就绪，避免重定向闪烁
  - 验收：四个 dashboard 嵌 hub 后不再渲染各自 PageHeader/DashboardTabs；`DashboardTabs` 改为 `?tab=dashboard&view=` 切换
  - 验收：各看板原有刷新、时间范围、排序/过滤操作不因去页头而丢失
  - 验收：`/ai-providers` 访客不请求供应商列表；普通用户/管理员分流正确
- [ ] 2.4 `/plays` 增加 `view=all|queue`；`/console` 重定向到队列；保留搜索/类型筛选/排序/待拍板置顶
  - 队列复用 `ConsoleIndexPage` 统计卡与分组逻辑，状态多选由分组替代；不新增第二次 `playsApi.list()`
  - 队列保留 15s 轮询（仅 queue 开启）；卡片/行进入 `?stage=runs`，待审核带 `action=review`；`view=all` 打开概览
  - WorkCard 增加可选打开目标或队列包装，避免把 runs 目标硬编码进 all view；待审核快捷操作仍保留
  - 明确取舍：旧 ConsoleIndex 表格/迷你流水线不搬迁；队列卡承担状态与分集进度，流水线明细进 runs
  - 验收：队列数据与作品页同源；`/console` 重定向；`frontend-assistant-entry-consolidation` 行为不回归
  - 验收：切到 queue 时状态多选清空/停用；非法 view 回退 all；`/publications` 在作品页有次级入口
- [ ] 2.5 `/assets?tab=public|voices`；`/asset-library`、`/voice-profiles` 重定向
  - 验收：公共素材与声线两 tab；项目资产不混入
  - 验收：非管理员声线只读，新增/编辑/删除按钮不渲染；公共素材仅 owner 显示编辑/删除
- [ ] 2.6 Phase 1 测试与视觉
  - 验收：2.1–2.5 每项完成即做桌面 + 移动截图，不等到全部改完；Phase 1 按任务组拆小 commit
  - 验收：route/nav smoke 通过；同步更新 `tests/visual_audit.mjs` 路由清单；`npm run smoke` 通过
  - 验收：现有 smoke 套件中引用旧路由/选择器的断言已随本 phase 迁移，不靠「重跑就过」

## 3. 验证与收口

- [ ] 3.1 Phase 1 旧路由重定向 smoke：逐条断言最终 path/query 与目标页面可渲染
  - 验收：P1-D6 表每行至少一条断言；无 404
  - 验收：现有 `tests/*smoke.mjs`（assistant/billing/credentials/harness/tool_registry/membership/envelope/mock_409/correctness 等）中引用旧路由或旧选择器的断言已迁移；`npm run smoke` 与相关真实后端套件保持通过
- [ ] 3.2 权限矩阵 smoke：普通用户/平台管理员/未登录访客；管理 hub 403；可选端点静默降级
  - 验收：隔离真实后端验证 403/404；mock 不得代替
- [ ] 3.3 全路由视觉审计：桌面 1440×900 + 移动 390×844；manifest 与截图路径入 tasks
  - 验收：`node tests/visual_audit.mjs` 通过；新增路由全部列入；旧路由/重定向路由不再按旧页面截图
  - 验收：`/settings` 各 tab、`/admin` 各 tab、`/assets` 两 tab、`/plays?view=queue` 均有截图
- [ ] 3.4 全量门禁：`npm run gate -- --change frontend-ia-project-shell-phase1 --require-complete`、`npm run gate:full`、`npm run smoke`
  - 验收：tsc / lint / build / openspec validate / smoke 全通过
- [ ] 3.5 归档前同步主 spec（app-infrastructure、play-management、agent-config、asset-voice-mgmt、cost-dashboard、provider-dashboard、publication-dashboard）
  - 验收：主 spec 与实现一致；旧描述（公开区、`/plays/new` 等）逐条修正
  - 验收：本 change 的 delta 只新增 `project-shell`；受影响 capability 的旧 requirement 不会被 ADDED 自动覆盖。归档前必须逐条 MODIFIED/REMOVE，或 `openspec archive --skip-specs` 后手工同步，并记录证据
  - 验收：声线写权限（普通只读/管理员写）、`/console`→队列、看板→管理 hub 已在主 spec 对齐
- [ ] 3.6 清理旧路由或保留永久重定向；确认没有并发写者与跨 change 冲突
  - 验收：重定向回归通过；commit/tag 按 change 归档；PROGRESS 摘要更新
