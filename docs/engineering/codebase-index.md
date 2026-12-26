# 前端代码索引与改动导航

> 来源：实际扫描 `src/main.tsx`、`src/router/index.tsx`、所有 `src/**/*.{ts,tsx,css}`、`scripts/smoke_mock.mjs` 和 `tests/visual_audit.mjs`。本文不是从目录名猜测的架构。
>
> **结构事实源**：源码；OpenSpec 仍是规划事实源；后端契约仍以后端 models / serializers / views / urls / tests 为准。目录里的 `admin` / `public` 是历史命名，**不能当作权限边界或页面性质**。

## 1. 最小使用路径

先查需求所在路由或领域，再读入口文件的实际 imports；不要先 Glob 全仓或凭相似文件名修改。

```bash
# 快速查：直接扫描当前源码，不读取旧索引，不修改文件
node scripts/index_codebase.mjs --route console/:playId
node scripts/index_codebase.mjs --file src/api/plays.ts
node scripts/index_codebase.mjs --endpoint /analytics/

# 结构变化后重建；交付前检查一致性
npm run index
npm run index:check
```

- `files[file].dependencies`：该文件直接导入的项目文件。
- `files[file].importedBy`：直接反向依赖，用于改动影响面。
- `files[file].exports`：导出符号及行号。
- `endpoints[]`：REST、下载与 WebSocket 的调用位置、`api对象.方法`、直接消费者、可达路由。
- `routes[]`：路由 → 页面入口 / 重定向。
- `unreachableSourceFiles[]`：从 `main.tsx` 的导入图不可达，不等于可安全删除。
- `tests`：套件入口与静态路由覆盖，**不是通过记录**。
- 文件 hash 用于识别结构变更；只有结构变更时，即使行数变了，`index:check` 也能靠 hash 提醒更新行号。

反向影响是**上限**：`endpoints[].directConsumers` 是 API 模块的所有消费者，不表示每个页面都调用该端点。最终改动范围须核对消费者中实际使用的方法。共享 API 改动先查 `importedBy`，再逐个页面确认。

## 2. 当前结构快照

静态扫描结果（2026-12-26；以重新生成的 JSON 为准）：

| 项目 | 数量 |
|---|---:|
| `src` 下 TS / TSX / CSS 文件 | 228 |
| 从 `main.tsx` 导入图可达 | 225 |
| 路由配置，包括外层布局 / 重定向 / 通配 | 39 |
| 页面路由，排除布局 / 重定向 / 通配 | 16 |
| 重定向路由 | 21 |
| API 调用点，含 REST / 下载 / WebSocket | 181 |
| 未解析的项目内导入 | 0 |

`src/api/` 是接口门面，`src/types/` 是前端类型，`src/mock/` 是开发替身；三者都不是后端存在性或正确性的证明。

### 启动与公共边界

```text
index.html
└─ src/main.tsx                         ConfigProvider / antd App / 全局样式
   └─ src/router/index.tsx              createBrowserRouter；页面懒加载
      └─ src/router/ProtectedRoute.tsx  全局 AuthModal；不是进门登录墙
         └─ src/layouts/MainLayout.tsx  侧栏 / 待办 / 用户菜单 / 权限入口
            └─ src/pages/**             页面级状态与请求
               ├─ src/hooks/**           请求 / 轮询 / 助手生命周期
               ├─ src/components/**     共享或业务组件
               └─ src/api/**            axios 门面 → /api + 后端路径
                  └─ src/api/client.ts  信封 / 401 刷新 / 403 / 错误本地化
                     └─ src/mock/**     仅 VITE_USE_MOCK=true 时按需加载
```

关键入口：

| 关注点 | 实际位置 |
|---|---|
| 路由、懒加载、重定向 | `src/router/index.tsx` |
| 全局布局、导航、管理入口、待办 | `src/layouts/MainLayout.tsx` |
| 登录弹窗挂载与访客策略 | `src/router/ProtectedRoute.tsx`、`src/components/auth/AuthModal.tsx` |
| 登录态持久化 | `src/stores/authStore.ts`（localStorage `shortplay-auth`） |
| 登录弹窗状态 | `src/stores/authModalStore.ts` |
| HTTP 信封、错误码、刷新、二进制 | `src/api/client.ts` |
| 分页 / 全量拉取 | `src/api/list.ts`、`src/hooks/useRequest.ts` |
| 剧内权限 | `src/utils/permissions.ts`、`src/components/assistant/gate.ts` |
| 状态与流水线映射 | `src/utils/statusMap.ts` |
| antd 主题与颜色 | `src/theme/tokens.ts`、`src/index.css`；auth/public 令牌同步见 `.claude/rules/frontend-ui.md` |
| 代理、别名 | `vite.config.ts`（`@` → `src`，`/api` 与 `/media`） |

**不要误判**：`ProtectedRoute` 当前不校验 token；平台管理员与剧内 owner/editor/viewer 不是同一套权限；`pages/admin/**` 下有普通用户的作品与编辑器页面；`pages/public/public.css` 不在入口导入图中。

## 3. 路由 → 页面入口

### 创作与生产

| 路由 | 页面入口 | 主要关联模块 |
|---|---|---|
| `/create` | `src/pages/create/CreateHomePage.tsx` | `ArchiveItem.tsx`、`references.ts`、`create.css`；`playsApi`；`aiModelApi` / `agentConfigApi` |
| `/plays` | `src/pages/admin/plays/PlayListPage.tsx` | `view=all` 作品墙 / `view=queue` 生产队列（`PlayQueueView.tsx`、`playQueue.css`）；`WorkCard.tsx`、`ImportPlayModal.tsx`、`MyInvitationsCard.tsx` |
| `/plays/:id` | `src/pages/admin/plays/PlayDetailPage.tsx` | `EpisodeCards.tsx`、`CharacterList.tsx`、`PlaySettingsDrawer.tsx`、`CreatorFlowPanel.tsx` |
| `/plays/:id/episodes/:episodeId` | `src/pages/admin/episodes/EpisodeEditorPage.tsx` | `ShotCards.tsx`、`ShotEditDrawer.tsx`、`SceneEditModal.tsx`、`BatchGenerateModal.tsx`、`ScriptVersionsDrawer.tsx` |
| `/plays/:id/access` | `src/pages/admin/plays/PlayAccessPage.tsx` | 成员 / 邀请 / 转让；`permissions.ts` |
| `/console/:playId` | `src/pages/console/generation/GenerationConsolePage.tsx` | `ConsoleSections.tsx`、`ReviewModal.tsx`、`RedoModal.tsx`、`HealthCard.tsx`、`TaskRecoveryModal.tsx`（旧 `/console` 重定向 `/plays?view=queue`） |
| `/studio/:playId` | `src/pages/studio/StudioPage.tsx` → `StudioWorkspace.tsx` | `StudioNavigator.tsx`、`StudioCanvas.tsx`、`useAssistantSession.ts`、`useAssistantRealtime.ts`、`components/assistant/**` |
| `/inspirations` | `src/pages/inspirations/InspirationsPage.tsx` | `?play=<id>&scope=all|play|global` 深链；`meta.ts`、`InspirationFormModal.tsx`、`inspirations.css`；`inspirationApi`；入口在 `/create` 与剧内左栏（`StudioNavigator.tsx`） |

旧自动流程控制台与五步 creator flow 并存：修改创建或生产流程时，先读 `CreateHomePage.tsx`、`PlayDetailPage.tsx`、`GenerationConsolePage.tsx` 与 `components/creator-flow/CreatorFlowPanel.tsx` 的实际分支，不能假设只有一条链。旧 `ConsoleIndexPage` 已删除，队列复用 `PlayQueueView` 与同一份 `playsApi.list()`。

### 资源、供应商与配置

| 路由 | 页面入口 | 主要关联模块 |
|---|---|---|
| `/assets` | `src/pages/admin/assets/AssetsHubPage.tsx` | `tab=public` 公共素材 `AssetLibraryPage.tsx`；`tab=voices` 声线 `VoiceProfilePage.tsx`（非管理员只读，写操作仅管理员） |
| `/settings` | `src/pages/settings/SettingsHubPage.tsx` | `tab=account` `SettingsPage.tsx`；`tab=wallet` `WalletPage.tsx`；`tab=providers` `AIProviderPage.tsx`（`sub=custom` 自定义供应商 / `sub=credentials` `CredentialsPage.tsx`）；`tab=assistant`（`sub=agent-configs` 配方列表 / `sub=skills` / `sub=experiments` / `sub=evaluation`）；`tab=tools`（`sub=mine` / `sub=marketplace`） |
| `/agent-configs/:id` | `src/pages/console/agent-configs/AgentConfigEditorPage.tsx` | `ModelSections.tsx`、表单选择器 / 降级链 |
| `/ai-providers`（重定向） | `AIProvidersRedirect` | 管理员 → `/admin?tab=ai-providers`；普通用户/访客 → `/settings?tab=providers` |

`AIProviderPage` 按 `mode` 分视图：`custom`（平台目录 + 本人自定义，仅本人自定义可编辑）、`platform`（仅平台供应商，管理员管理）、`all`（默认）。`SettingsHubPage` 只渲染 tab 栏，子页面保留自己的 PageHeader。

### 助手管理与学习

以下页面作为设置 hub 子页渲染，保留各自入口文件与 PageHeader；旧独立路由全部重定向到对应 `sub`：

| 规范地址 | 页面入口 | 主要关联模块 |
|---|---|---|
| `/settings?tab=assistant&sub=agent-configs` | `src/pages/console/agent-configs/AgentConfigListPage.tsx` | 配方列表；`resources.ts` |
| `/settings?tab=assistant&sub=skills` | `src/pages/console/assistant/SkillsPage.tsx` | `api/learning.ts`、剧内权限、技能库 |
| `/settings?tab=assistant&sub=experiments` | `src/pages/console/assistant/ExperimentsPage.tsx` | `api/learning.ts`、实验报告 / outcome |
| `/settings?tab=assistant&sub=evaluation` | `src/pages/console/assistant/EvaluationPage.tsx` | `api/learning.ts`、`playsApi` |
| `/settings?tab=tools&sub=mine` | `src/pages/console/assistant/ToolsPage.tsx` | `api/assistant.ts` 中 `toolApi` |
| `/settings?tab=tools&sub=marketplace` | `src/pages/console/assistant/ToolMarketplacePage.tsx` | 市场 / 安装 / 评分 |
| `/admin?tab=tool-reviews` | `src/pages/console/assistant/ToolReviewPage.tsx` | 平台管理员审核队列 |

助手 UI 组件与管理页面分开：会话、消息、提案、记忆、Harness 在 `src/components/assistant/`；CRUD 工作台在上述 `pages/console/assistant/`。

### 发布、看板、管理

| 路由 | 页面入口 | 主要关联模块 |
|---|---|---|
| `/plays/:id/episodes/:episodeId/subtitles` | `src/pages/distribution/SubtitlePage.tsx` | `SubtitleEditor.tsx`、`api/distribution.ts` |
| `/plays/:id/episodes/:episodeId/outputs` | `src/pages/distribution/EpisodeOutputsPage.tsx` | `plays.ts`、`AssetDownloadButton.tsx` |
| `/publications` | `src/pages/distribution/PublicationPage.tsx` | `PublicationEditor.tsx`、`api/distribution.ts` |
| `/admin` | `src/pages/admin/AdminHubPage.tsx` | `tab=review` `AdminReviewPage.tsx`；`tab=wallets` `AdminWalletsPage.tsx`；`tab=channels` `ChannelPage.tsx`；`tab=ai-providers` `AIProviderPage.tsx`（平台视图）；`tab=tool-reviews` `ToolReviewPage.tsx`；`tab=dashboard&view=provider|cost|production|publication` 四看板（`DashboardTabs.tsx`，嵌入时不渲染各自 PageHeader）；访客登录提示，非管理员 403 |
| `/dev/components` | `src/pages/dev/ComponentsPreviewPage.tsx` | 开发组件预览 |
| `*` | `src/pages/NotFoundPage.tsx` | 兜底页面 |

纯重定向（共 21 条，P1-D6）：`/` → `/create`；`/plays/new` → `/create`；`/plays/:id/edit` → `/plays/:id`；`/console` → `/plays?view=queue`；`/asset-library` → `/assets?tab=public`；`/voice-profiles` → `/assets?tab=voices`；`/wallet` → `/settings?tab=wallet`；`/settings/credentials` → `/settings?tab=providers&sub=credentials`；`/agent-configs` → `/settings?tab=assistant&sub=agent-configs`；`/assistant/skills` → `/settings?tab=assistant&sub=skills`；`/assistant/experiments` → `/settings?tab=assistant&sub=experiments`；`/assistant/evaluation` → `/settings?tab=assistant&sub=evaluation`；`/assistant/tools` → `/settings?tab=tools&sub=mine`；`/assistant/tools/marketplace` → `/settings?tab=tools&sub=marketplace`；`/assistant/tools/reviews` → `/admin?tab=tool-reviews`；`/ai-providers` → 管理员 `/admin?tab=ai-providers`，其余 `/settings?tab=providers`；`/admin/review` → `/admin?tab=review`；`/admin/wallets` → `/admin?tab=wallets`；`/distribution-channels` → `/admin?tab=channels`；`/dashboard` → `/admin?tab=dashboard&view=provider`；`/dashboard/:view` → `/admin?tab=dashboard&view=:view`。

## 4. 领域 → API / 类型 / mock

| 领域 | API 门面 | 类型 | mock |
|---|---|---|---|
| 登录 / 登出 / 手机验证码 | `api/auth.ts` | `types/api.ts` | `mock/routes.ts` |
| 作品、分集、场、镜头、角色、成员、资产、任务、平台审核 | `api/plays.ts` | `types/models.ts`、`types/assetOptimization.ts` | `mock/routes.ts`、`mock/seed.ts` |
| 公共素材、声线、供应商、模型、网关、配方、渠道、分析 | `api/resources.ts` | `types/models.ts`、`types/api.ts`、`types/distribution.ts` | `mock/routes.ts` |
| 字幕 / 发布 | `api/distribution.ts` | `types/distribution.ts` | `mock/distribution.ts` |
| 钱包 / 管理调整 | `api/wallet.ts` | `types/models.ts` | `mock/billing.ts` |
| 用户供应商凭证 | `api/credentials.ts` | `types/models.ts` | `mock/credentials.ts` |
| 助手会话 / 提案 / 记忆 / 工具 | `api/assistant.ts` | `types/assistant.ts` | `mock/assistant.ts`、`mock/tools.ts` |
| 技能 / 实验 / 评估 / 剧本版本 | `api/learning.ts` | `types/learning.ts` | `mock/learning.ts` |
| 创作者五步流程 | `api/flow.ts`、`hooks/useCreatorFlow.ts` | `types/creatorFlow.ts` | `mock/creatorFlow.ts` |
| 灵感库 | `api/inspiration.ts` | `types/inspiration.ts` | `mock/inspiration.ts` |
| 健康 / 取消 / 重试 / 恢复 / 保存 / 导入导出 / 缓存 / 下载 | `api/workbench.ts` | `types/workbench.ts` | `mock/routes.ts` |

公共入口：`api/client.ts` 负责 dvadmin 信封解包、错误规整、401 刷新与重试、4003 / 4001 / 4029、英文错误本地化、二进制下载；`api/list.ts` 负责 `fetchAll` 与分页列表解包。新增接口先找已有 facade，不要让页面绕过它们直接请求。

助手的高风险状态边界集中在 `hooks/useAssistantSession.ts`（会话切换、cursor 长轮询、409 / 提案 / Harness）和 `hooks/useAssistantRealtime.ts`（WebSocket / 降级）；UI 入口是 `StudioWorkspace.tsx`，不是单独重建一套消息状态。

## 5. 测试与验证定位

| 目的 | 入口 | 静态范围 / 注意事项 |
|---|---|---|
| 核心 mock 回归 | `npm run smoke` → `scripts/smoke_mock.mjs` | 9 个核心套件（含 `ia_shell_smoke.mjs`） |
| 扩展 mock 回归 | `npm run smoke:all` | 25 个套件，串行（含 `creator_flow_smoke.mjs`、`inspiration_smoke.mjs`） |
| 桌面 / 移动截图 | `npm run visual` / `npm run visual:full` | 默认 26 路由；full 静态清单 33 个具体地址（含默认 26） |
| 隔离真实后端 | `tests/smoke_*.py` + 对应 `*_backend_smoke.mjs` | 按脚本说明启动；临时 sqlite，stub Celery，不碰真实 DB；IA 权限矩阵见 `ia_shell_backend_smoke.mjs` + `smoke_ia_shell.py`，灵感库见 `inspiration_backend_smoke.mjs` + `smoke_inspiration.py` |
| 静态 / 全量门禁 | `npm run gate` / `npm run gate:full` | 索引一致性已纳入静态 gate；full 另执行索引回归 |

领域到回归入口：

| 改动领域 | 优先套件 |
|---|---|
| 路由身份 / 详情 / 弹窗 / 请求 | `correctness_smoke.mjs` |
| 创作参数 / 创建 | `gen_params_smoke.mjs`；真实契约另用 `smoke_gen_params.py` + `gen_params_backend_smoke.mjs` |
| 成员 / 邀请 / 权限 | `membership_smoke.mjs`、`membership_identities.mjs` |
| 钱包 / 计费提示 | `billing_smoke.mjs` |
| 用户凭证 / 供应商 | `credentials_smoke.mjs`、`provider_badges_smoke.mjs` |
| 助手会话 / 提案 | `assistant_smoke.mjs` |
| Harness / 实时 / 信任 | `harness_smoke.mjs`、`realtime_trust_smoke.mjs` |
| 技能 / 实验 / 评估 / 版本 | `learning_smoke.mjs` |
| 资产优化 | `asset_optimization_smoke.mjs` |
| 本地工作台 | `local_workbench_smoke.mjs` |
| 工具注册表 | `tool_registry_smoke.mjs` |
| 灵感库 | `inspiration_smoke.mjs`；真实契约另用 `smoke_inspiration.py` + `inspiration_backend_smoke.mjs` |
| 409 / 错误本地化 / 模型标签 | `mock_409_smoke.mjs`、`error_message_smoke.mjs`、`model_badges_smoke.mjs` |

`creator_flow_smoke.mjs` 有对应真实后端脚本，但当前**未列入** `smoke_mock.mjs` 的 `--all` 清单；需要时通过 `--test creator_flow_smoke.mjs` 显式执行，不要声称 `smoke:all` 已覆盖它。`provider_discovery_smoke.mjs` 虽以 `_smoke.mjs` 命名，实际要求隔离 Django。

`visual:full` 使用 `DEFAULT_ROUTES`（26 条：一级导航、设置/管理/素材 hub 各 tab、队列、四看板、`/inspirations` 本剧与全局视图）+ 7 条详情/保留地址（`/`、`/plays/1`、`/studio/1`、`/console/4`、`/agent-configs/new`、`/publications`、`/dev/components`）；纯重定向路由不按旧页面截图，由 `ia_shell_smoke.mjs` 逐条断言最终地址。`unreachableSourceFiles` 中两个 TSX 是 `ShotTable.tsx` 与 `EpisodeTable.tsx`，另一个是入口不可达的 `pages/public/public.css`；先核实用途，再决定复用或删除，不要把它们误当现行编辑器。

## 6. 修改时的最短核对路径

1. **定位**：`--route` 找页面；读页面 imports；必要时 `--file` 找反向影响。
2. **接口**：查对应 `api` facade 与类型；按 R3 读后端契约，再核对 mock 分发与字段。
3. **身份**：检查路由参数、key、effect 依赖、旧请求 / 订阅清理，不能只看渲染。
4. **权限**：查 `permissions.ts`、具体页面门禁、全局错误拦截和后端权限；菜单隐藏不是授权。
5. **回归**：选上表已有套件；没有则新增稳定套件，优先接入 smoke runner。
6. **结构同步**：路由、页面、导入、端点、模块新增/删除后运行 `npm run index`；`npm run gate` 会检查索引是否过期。
7. **交付**：按 `.claude/skills/frontend-delivery-quality-gate/SKILL.md` 的 UI / 真实后端 / gate 要求验证；索引和构建通过不是验收证据。

### 索引的已知边界

- 这是轻量正则静态索引，不是 TypeScript AST / bundler 完整分析；仅解析当前项目使用的静态字符串 import、字面量 API 路径和集中式路由写法。
- 不推断动态运行时 URL、表达式路由、JS 跨模块调用链；实际修改前仍读目标文件。
- `reachable` 表示模块能从入口导入，不表示按钮一定可见、功能有后端或测试通过。
- `npm run index:check` 是结构新鲜度检查，不替代 `gate:full`。
