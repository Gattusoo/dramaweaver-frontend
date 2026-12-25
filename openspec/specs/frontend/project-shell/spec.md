# frontend/project-shell Specification

## Purpose
提供角色分层的一级导航与项目壳层 Phase 1：普通创作者只看到创作、作品、素材与设置 hub，平台管理员额外拥有管理 hub；作品页承载作品墙与生产队列，素材与声线收进 `/assets`，旧路由重定向兼容，权限仍以后端为准。

## Requirements

### Requirement: 角色分层的一级导航

系统 SHALL 按角色渲染一级导航：普通创作者只显示「创作 / 作品 / 素材」；平台管理员额外显示「管理」。账号菜单 SHALL 提供钱包、设置与退出。创作者一级导航 SHALL NOT 出现智能体配置、技能库、我的工具、工具市场、AI 供应商、策略实验、评估指标、数据看板、发布渠道、管理员审核、钱包管理等创作者工具或平台运维入口。

#### Scenario: 普通创作者导航

- **WHEN** 普通创作者登录并进入任意受保护页面
- **THEN** 一级导航只有创作、作品、素材
- **AND** 不显示「管理」
- **AND** 账号菜单可进入钱包与设置

#### Scenario: 平台管理员导航

- **WHEN** `is_platform_admin` 为真的用户进入受保护页面
- **THEN** 一级导航显示创作、作品、素材、管理
- **AND** 「管理」进入管理 hub

#### Scenario: 平台管理员不自动获得剧内写权限

- **WHEN** 平台管理员不是某部剧的成员或只有只读角色
- **THEN** 项目壳层仍按 `canWritePlay` / `canManagePlay` 禁用写操作
- **AND** 不因「管理」入口而提权

---

### Requirement: 作品页是唯一跨项目列表

系统 SHALL 以 `/plays` 作为唯一跨项目作品列表。该页 SHALL 支持 `view=all|queue`：`all` 保留现有作品卡、搜索、筛选、排序与待拍板置顶；`queue` 以同一批 `playsApi.list()` 数据按审核暂停 / 生成中 / 草稿 / 已完成分组，复用统计卡，保留搜索与类型筛选，状态多选由分组替代。队列视图 SHALL 保留 15 秒轮询（仅 `view=queue` 开启），队列卡片/行 SHALL 进入 `/plays/:id?stage=runs`，待审核卡 SHALL 保留 `action=review`；`view=all` 的作品卡 SHALL 仍打开概览。Phase 1 尚未实现项目壳层 `runs` 阶段，`PlayDetailPage` SHALL 将 `/plays/:id?stage=runs` 兼容重定向到 `/console/:id` 并保留 `action` 等其余 query（`action=review` 由控制台打开审核弹窗）；Phase 2 落地 `runs` 阶段后移除该桥接。旧 `ConsoleIndexPage` 的表格与迷你流水线视图 SHALL NOT 作为队列的第二套页面保留，流水线明细由项目 `runs` 阶段承载。系统 SHALL NOT 再提供独立的 `/console` 索引页作为一级目的地；`/console` SHALL 重定向到 `/plays?view=queue`。

#### Scenario: 访问旧控制台索引

- **WHEN** 用户访问 `/console`
- **THEN** 跳转到 `/plays?view=queue`
- **AND** 队列视图展示与作品页相同的数据源

#### Scenario: 待拍板置顶保持

- **WHEN** 作品页存在审核暂停的短剧
- **THEN** 审核暂停卡排在网格最前
- **AND** 保留 `frontend-assistant-entry-consolidation` 已实现的「去审核」快捷操作

#### Scenario: 队列不是第二份数据

- **WHEN** 用户从 `view=all` 切到 `view=queue`
- **THEN** 页面不新增独立列表请求或第二套状态源
- **AND** 搜索与类型筛选保留，状态多选由分组替代
- **AND** 队列开启 15 秒轮询，`view=all` 不开启

#### Scenario: 队列进入运行阶段

- **WHEN** 用户在 `view=queue` 点击一部生成中的短剧
- **THEN** 进入 `/plays/:id?stage=runs`
- **AND** Phase 1 兼容桥接重定向到 `/console/:id`
- **AND** 待审核卡仍能直接带 `action=review` 打开审核弹窗

---

### Requirement: 创作者设置 hub

系统 SHALL 提供 `/settings?tab=account|wallet|providers|assistant|tools` 作为创作者工具的唯一入口。`providers` tab SHALL 包含用户自定义 AI 供应商与个人凭证；`assistant` tab SHALL 包含智能体配方、技能库、策略实验与评估指标；`tools` tab SHALL 包含我的工具与工具市场。组合 tab SHALL 用 `sub` 一次只渲染一个子页，避免同一 tab 内多个页头叠加。个人凭证 SHALL NOT 被归入平台管理。旧路由 `/wallet`、`/settings/credentials`、`/agent-configs`、`/assistant/skills`、`/assistant/experiments`、`/assistant/evaluation`、`/assistant/tools`、`/assistant/tools/marketplace` SHALL 重定向到对应 tab/子 tab；`/agent-configs/new` 与 `/agent-configs/:id` 编辑路由 SHALL 保留。

#### Scenario: 个人凭证仍可用

- **WHEN** 普通用户访问 `/settings/credentials`
- **THEN** 跳转到 `/settings?tab=providers&sub=credentials`
- **AND** 可管理仅本人可见的自定义供应商 API Key
- **AND** 不需要平台管理员权限

#### Scenario: 自定义供应商入口

- **WHEN** 普通用户进入设置 hub 的 `providers` tab
- **THEN** 只看到平台目录与本人创建的自定义供应商
- **AND** 只能管理本人创建的 custom 行

#### Scenario: 创作者工具不再占用管理下拉

- **WHEN** 普通用户打开一级导航与账号菜单
- **THEN** 智能体配方、技能库、策略实验、评估指标、我的工具、工具市场通过设置 hub 进入
- **AND** 不出现在平台「管理」hub

#### Scenario: 策略实验与评估指标对普通用户可用

- **WHEN** 普通用户进入设置 hub 的 `assistant` tab
- **THEN** 可查看/创建自己的策略实验，并查看自己可访问短剧的评估指标
- **AND** 不需要平台管理员权限

---

### Requirement: 平台管理 hub

系统 SHALL 提供 `/admin?tab=review|wallets|channels|ai-providers|tool-reviews|dashboard` 作为平台运维入口，仅对 `is_platform_admin` 用户渲染。非平台管理员直接访问管理 hub SHALL 展示 403 或等价无权限结果，SHALL NOT 通过全局 toast 伪装成功或静默降级。旧管理路由 SHALL 重定向到对应 tab。策略实验与评估指标 SHALL NOT 出现在管理 hub。四个数据看板 SHALL 通过 `?view=provider|cost|production|publication` 切换；管理 hub 内 SHALL NOT 再渲染第二套看板页签或看板页头。

#### Scenario: 非管理员直接访问

- **WHEN** 普通用户直接打开 `/admin?tab=review`
- **THEN** 展示无权限结果
- **AND** 不渲染管理数据
- **AND** 不弹出全局成功提示

#### Scenario: 管理员看板

- **WHEN** 平台管理员打开 `/admin?tab=dashboard&view=cost`
- **THEN** 展示费用分析看板
- **AND** 四个看板通过 `view` 切换，而不是四条一级入口

#### Scenario: 旧管理路由兼容

- **WHEN** 管理员访问 `/distribution-channels`、`/admin/review`、`/admin/wallets`、`/assistant/tools/reviews` 或 `/dashboard/:view`
- **THEN** 跳转到管理 hub 的对应 tab
- **AND** 目标页面继续执行自己的权限判断
- **AND** `/assistant/experiments` 与 `/assistant/evaluation` 不进入管理 hub，而是进入设置 hub

---

### Requirement: 素材、声线与发布

系统 SHALL 以 `/assets?tab=public|voices` 承载公共素材与声线；`/asset-library`、`/voice-profiles` SHALL 重定向到对应 tab。声线目录对已认证创作者 SHALL 只读；新增/编辑/删除 SHALL 仅平台管理员可用，普通用户界面 SHALL NOT 展示会返回 403 的写按钮。公共素材库的编辑/删除 SHALL 仅对条目 owner 展示，公共条目对其他人只读。项目资产 SHALL 留在项目 `assets` 阶段，不并入公共素材。`/publications` SHALL 保留为跨项目发布记录入口；发布渠道配置 SHALL 位于管理 hub。

#### Scenario: 素材与声线

- **WHEN** 用户访问 `/voice-profiles`
- **THEN** 跳转到 `/assets?tab=voices`
- **AND** 声线管理能力保持

#### Scenario: 普通创作者查看声线

- **WHEN** 非平台管理员打开 `/assets?tab=voices`
- **THEN** 可查看与试听声线目录
- **AND** 不显示新增、编辑、删除按钮
- **AND** 不向仅管理员端点发起写请求

#### Scenario: 公共素材权限

- **WHEN** 普通用户打开 `/assets?tab=public`
- **THEN** 仅对自己拥有的条目显示编辑/删除
- **AND** 公共条目对其他人只读

#### Scenario: 发布记录入口

- **WHEN** 用户想查看跨项目发布记录
- **THEN** `/publications` 仍可作为跨项目记录页进入
- **AND** 发布渠道配置位于管理 hub

---

### Requirement: 旧路由兼容（Phase 1）

系统 SHALL 为 Phase 1 被收敛的旧路由提供重定向，并保留影响目标页面的查询参数。旧书签 SHALL NOT 因 IA 收敛落到 404。重定向 SHALL NOT 绕过目标页面的权限判断。

#### Scenario: 访问旧素材路由

- **WHEN** 用户访问 `/asset-library` 或 `/voice-profiles`
- **THEN** 跳转到 `/assets?tab=public` 或 `/assets?tab=voices`

#### Scenario: 配方编辑路由保留

- **WHEN** 用户从设置 hub 点击新建或编辑配方
- **THEN** `/agent-configs/new` 或 `/agent-configs/:id` 独立编辑路由可用
- **AND** 不把编辑器塞进 tab 后丢失未保存状态

#### Scenario: 旧看板根路径

- **WHEN** 管理员打开 `/dashboard`
- **THEN** 跳转到 `/admin?tab=dashboard&view=provider`

#### Scenario: 普通用户访问 AI 供应商

- **WHEN** 普通用户打开 `/ai-providers`
- **THEN** 跳转到设置 hub 的 `providers` tab
- **AND** 可管理自己的自定义供应商与凭证

#### Scenario: 管理员访问 AI 供应商

- **WHEN** 平台管理员打开 `/ai-providers`
- **THEN** 跳转到管理 hub 的 `ai-providers` tab
- **AND** 可管理平台供应商目录

#### Scenario: 未登录访客访问 AI 供应商

- **WHEN** 未登录访客打开 `/ai-providers`
- **THEN** 展示登录提示或登录弹层
- **AND** 不发起需要 token 的供应商列表请求

---

### Requirement: 权限与失败语义（Phase 1）

系统 SHALL 将 UI 可见性视为产品分层，不替代后端权限。后端 403/404 SHALL 作为事实源。403/404 SHALL 展示页面级结果或空态，SHALL NOT 放大为全局 toast。可选端点 SHALL 支持静默降级。平台管理员入口 SHALL NOT 改变剧内角色权限。

#### Scenario: 未登录访客

- **WHEN** 未登录访客打开 `/admin`
- **THEN** 展示登录提示或登录弹层
- **AND** 不渲染管理数据
- **WHEN** 未登录访客打开 `/settings`
- **THEN** 个人数据区提示登录，不发起需要 token 的请求

#### Scenario: 可选端点 403

- **WHEN** 声线、供应商或信任分级等可选端点返回 403
- **THEN** 对应区块静默隐藏或降级
- **AND** 不弹出全局错误 toast

---

### Requirement: Phase 1 验收与回滚

系统 SHALL 按 Phase 1 独立交付：一级导航、设置 hub、管理 hub、作品队列、素材 tabs、一级导航相关旧路由重定向。Phase 1 SHALL 独立可回滚，并在完成时提供路由/权限 smoke 与桌面 + 移动视觉证据。Phase 1 SHALL 同步迁移受影响的现有 `tests/*smoke.mjs` 与 `tests/visual_audit.mjs` 路由清单，SHALL NOT 只新增测试而让旧套件失效。归档前 SHALL 通过全量门禁与主 spec 同步。

#### Scenario: Phase 1 可独立发布

- **WHEN** 只完成 Phase 1
- **THEN** 一级导航、设置/管理 hub、作品队列、素材 tabs 可用
- **AND** 四个旧项目页仍可访问
- **AND** 一级导航相关旧路由已重定向

#### Scenario: 阶段回滚

- **WHEN** Phase 1 出现回归
- **THEN** 可单独 revert 该 phase 的提交
- **AND** 旧路由重定向可恢复

#### Scenario: 归档证据

- **WHEN** 准备归档本 change
- **THEN** 每个 `[x]` 任务有命令、测试、截图或真实后端记录
- **AND** `npm run gate -- --change frontend-ia-project-shell-phase1 --require-complete` 与 `npm run gate:full` 通过
- **AND** 主 spec 中受影响的 capability 已同步
