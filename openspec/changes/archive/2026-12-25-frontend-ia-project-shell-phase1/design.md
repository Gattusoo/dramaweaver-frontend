# Design: Phase 1 — 一级导航与 hub

> 母变更：`frontend-ia-project-shell`。本文件只记录 Phase 1 的决策；D1 现状、D2 一级 IA、D3 作品队列、D6 设置 hub、D7 管理 hub、D8 素材与发布、D9 重定向表、D10 权限矩阵、D11 阶段划分、D12 依赖关系均以母变更 design 为准。

## P1-D1 导航分层

`MainLayout` 的侧栏从 5 个创作入口 + 13 个「管理」下拉项改为：

- 普通创作者：创作 / 作品 / 素材（3 项）+ 账号菜单（钱包 / 设置 / 退出）+ 待办铃铛。
- 平台管理员：创作 / 作品 / 素材 / 管理（4 项）+ 账号菜单 + 待办铃铛。

`管理` 只在 `user.is_platform_admin === true` 时显示。平台管理员只解锁管理入口，不自动获得剧内写权限；剧内权限仍由 `canWritePlay` / `canManagePlay` 与后端 403/404 决定。角色判断必须等 auth store 就绪，避免导航闪烁或重定向后再跳一次。

## P1-D2 作品页与队列

`/plays` 是唯一跨项目列表：

- `view=all`：现有作品墙、搜索、防抖、状态多选、类型筛选、排序、待拍板置顶。
- `view=queue`：同一批 `playsApi.list()` 数据的状态视图，按待审核 / 生成中 / 草稿 / 已完成分组；顶部复用 `ConsoleIndexPage` 的统计卡；搜索与类型筛选继续生效，状态多选在队列视图下清空/停用；待拍板组仍排最前。
- 队列保留 `ConsoleIndexPage` 的 15s 轮询（只在 `view=queue` 开启，`view=all` 不轮询）。
- 队列卡片/行点击进入 `/plays/:id?stage=runs`；待审核卡仍带 `action=review`。`view=all` 仍按作品卡打开概览。
- Phase 1 尚未实现项目壳层 `runs` 阶段：`PlayDetailPage` 对 `?stage=runs` 做兼容桥接到 `/console/:id`（保留 `action` 等其余 query；`action=review` 由控制台打开审核弹窗），保证队列卡片与待审核快捷操作在 Phase 1 可用；Phase 2 落地 `runs` 阶段后删除该桥接。
- 明确取舍：旧 `ConsoleIndexPage` 的表格与迷你流水线视图不搬迁；流水线明细在项目 `runs` 阶段（Phase 2）。
- `/console` 重定向到 `/plays?view=queue`；`ConsoleIndexPage` 不再作为独立目的地。

## P1-D3 设置 hub

`/settings?tab=account|wallet|providers|assistant|tools`

| tab | 子 tab / 内容 | 来源 |
|---|---|---|
| `account` | 账号身份、接口模式、退出 | 现有 `SettingsPage` |
| `wallet` | 积分余额与流水 | 现有 `WalletPage` |
| `providers` | `sub=custom` 自定义供应商 / `sub=credentials` 我的凭证 | 现有 `AIProviderPage` 的 custom 模式 + `CredentialsPage` |
| `assistant` | `sub=agent-configs` / `sub=skills` / `sub=experiments` / `sub=evaluation` | 现有 `AgentConfigListPage`、`SkillsPage`、`ExperimentsPage`、`EvaluationPage` |
| `tools` | `sub=mine` 我的工具 / `sub=marketplace` 工具市场 | 现有 `ToolsPage`、`ToolMarketplacePage` |

- hub 只渲染 tab 栏；子页面保留自己的 `PageHeader`，避免双层页头。
- 组合 tab 用 `sub` 一次只渲染一个子页面；tab 切换用 query，不整页刷新。
- 子页面改写 query 时保留未知参数。
- 策略实验与评估指标是用户级能力（`IsAuthenticated`），不进管理 hub。
- 个人凭证不是平台管理能力；普通用户必须保留 `/settings/credentials` 的可用性。
- 访客只看到登录提示，不挂载会发 token 请求的子页。

## P1-D4 管理 hub

`/admin?tab=review|wallets|channels|ai-providers|tool-reviews|dashboard`

| tab | 内容 | 来源 |
|---|---|---|
| `review` | 管理员审核 | `AdminReviewPage` |
| `wallets` | 钱包管理 | `AdminWalletsPage` |
| `channels` | 发布渠道配置 | `ChannelPage` |
| `ai-providers` | 平台供应商管理 | `AIProviderPage` 的 platform 模式 |
| `tool-reviews` | 工具审核 | `ToolReviewPage` |
| `dashboard` | 供应商/费用/生产/发布看板 | 四个 dashboard；`?view=provider|cost|production|publication` |

- 仅平台管理员可见；未登录访客显示登录提示，已登录非管理员显示 403 Result。
- 四个看板嵌入管理 hub 时，不再各自渲染 `PageHeader` / `DashboardTabs`；`DashboardTabs` 改为 hub 内 `?tab=dashboard&view=` 的视图切换。
- 各看板原有刷新、时间范围、排序/过滤操作不因去页头而丢失。
- `AIProviderPage` 的「健康看板」链接只在平台管理员视角展示。

## P1-D5 素材与声线

- `/assets?tab=public|voices`：公共素材与声线。`/asset-library`、`/voice-profiles` 重定向。
- 声线目录对已认证创作者只读（后端写为 `IsAdminOnly`）；普通用户界面隐藏新增/编辑/删除，平台管理员仍可维护。
- 公共素材库按 `AssetLibraryPermission`：仅 owner 可编辑/删除自己的条目，公共条目对其他人只读。
- 项目资产留在项目 `assets` 阶段（Phase 2），不并入公共素材。

## P1-D6 Phase 1 重定向表

| 旧路由 | 新位置 | 参数保留 |
|---|---|---|
| `/console` | `/plays?view=queue` | — |
| `/asset-library` | `/assets?tab=public` | — |
| `/voice-profiles` | `/assets?tab=voices` | — |
| `/wallet` | `/settings?tab=wallet` | — |
| `/settings/credentials` | `/settings?tab=providers&sub=credentials` | — |
| `/agent-configs` | `/settings?tab=assistant&sub=agent-configs` | — |
| `/agent-configs/new` | 保留独立编辑路由 | — |
| `/agent-configs/:id` | 保留独立编辑路由 | — |
| `/assistant/skills` | `/settings?tab=assistant&sub=skills` | — |
| `/assistant/experiments` | `/settings?tab=assistant&sub=experiments` | — |
| `/assistant/evaluation` | `/settings?tab=assistant&sub=evaluation` | — |
| `/assistant/tools` | `/settings?tab=tools&sub=mine` | — |
| `/assistant/tools/marketplace` | `/settings?tab=tools&sub=marketplace` | — |
| `/ai-providers` | 普通用户 `/settings?tab=providers`；管理员 `/admin?tab=ai-providers`；访客登录提示，不发供应商请求 | 角色感知，等 auth 就绪 |
| `/distribution-channels` | `/admin?tab=channels` | — |
| `/admin/review` | `/admin?tab=review` | — |
| `/admin/wallets` | `/admin?tab=wallets` | — |
| `/assistant/tools/reviews` | `/admin?tab=tool-reviews` | — |
| `/dashboard` / `/dashboard/:view` | `/admin?tab=dashboard&view=:view` | — |

重定向组件只做路径/query 映射，不复制页面逻辑；目标页面仍执行自己的权限判断。

## P1-D7 风险与缓解

| 风险 | 缓解 |
|---|---|
| hub 嵌入双页头 / 双重请求 | hub 只渲染 tab 栏；子页面保留自己的 PageHeader；组合 tab 用 `sub` 只渲染一个子页面 |
| 看板双层页签 | `DashboardTabs` 改为 admin hub 的 `view` 切换 |
| hub 与子页面抢 query | `tab`/`sub`/`view` 由唯一写入方维护；子页面改写 query 时保留未知参数 |
| 角色感知重定向闪烁 | 等 auth store 就绪再分流；路由组件不做乐观角色假设 |
| AI 供应商双角色混淆 | 设置 hub 管 custom/凭证；管理 hub 管 platform；同一角色感知组件，入口分开 |
| 旧 smoke/visual 套件路由过期 | Phase 1 同步迁移 `tests/*smoke.mjs` 与 `tests/visual_audit.mjs` 路由清单 |
