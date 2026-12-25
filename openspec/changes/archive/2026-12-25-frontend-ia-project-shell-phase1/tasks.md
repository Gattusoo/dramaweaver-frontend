# Tasks: Phase 1 — 一级导航与 hub

> 状态：Phase 1 实现与验证完成（16/16），待归档。
> 依赖：`frontend-assistant-entry-consolidation`（已完成，保留其删除 /studio 列表与待拍板置顶）；`frontend-user-credentials-consumption`（个人凭证/自定义供应商）；`frontend-assistant-learning-evaluation-consumption`（策略实验/评估指标）；`frontend-assistant-tool-registry-consumption`（我的工具/市场）；`frontend-provider-model-badges`（供应商页标签）。

## 1. 规划与契约

- [x] 1.1 读取路由、布局、四个项目工作面与设置/管理页，形成页面清单与现状诊断
  - 证据：母变更 `frontend-ia-project-shell` proposal/design；核对 `src/router/index.tsx`、`src/layouts/MainLayout.tsx`
- [x] 1.2 核实同品类参考并记录 URL/截图，标注未覆盖边界
  - 证据：母变更 design D1；即梦官方手册 + 可灵公开 app 截图
- [x] 1.3 定义一级 IA、重定向表、权限矩阵
  - 证据：本 change design P1-D1 ~ P1-D7；母变更 D2、D3、D6、D7、D8、D9、D10
- [x] 1.4 四件套通过 `openspec validate --all`
  - 证据：规划阶段 `openspec validate frontend-ia-project-shell-phase1 --strict` 通过；`openspec validate --all` 当时快照 `Totals: 44 passed, 0 failed (44 items)`（历史值，未落独立日志）；归档前最终工作树复核 `npx openspec validate --all` → `Totals: 37 passed, 0 failed (37 items)`（日志 `test-results/openspec-validate-ia-fix.log`；另有 3 条既有 overview Purpose warning）

## 2. Phase 1：一级导航与 hub

- [x] 2.1 `MainLayout` 改为普通创作者 3 项（创作/作品/素材）+ 平台管理员「管理」；账号菜单保留钱包/设置/退出；保留待办铃铛，移动端管理员保留「管理」入口
  - 验收：普通用户与管理员两种身份截图；导航无管理/运维工具项；待办铃铛不丢失
  - 证据：`src/layouts/MainLayout.tsx`（导航三项；管理员桌面 `aria-label="管理"` + 移动端用户菜单「管理」；待办铃铛保留 `/console/:id`；账号菜单钱包 `/settings?tab=wallet`、设置 `/settings`、退出）；`tests/ia_shell_smoke.mjs`：`nav-admin-rail`、`nav-admin-entry`、`nav-admin-bell`、`nav-admin-account-menu`、`nav-user-rail`、`nav-user-no-admin-entry`、`nav-user-bell`、`nav-user-account-menu`、`nav-mobile-admin-rail-hidden`、`nav-mobile-admin-menu-entry`、`nav-mobile-admin-navigates`（日志 `test-results/smoke-core-ia-final3.log` 9/9）；截图 `test-results/visual-full/desktop__create.png`、`mobile__create.png`（管理员）与 `test-results/visual-user/desktop__create.png`、`mobile__create.png`（普通用户，`test-results/visual-user/manifest.json` role=user 12/12）
- [x] 2.2 新增设置 hub `/settings?tab=account|wallet|providers|assistant|tools`，复用现有页面内容
  - 子 tab：providers（自定义供应商/我的凭证）、assistant（智能体配方/技能库/策略实验/评估指标）、tools（我的工具/工具市场）
  - 验收：各 tab 可达；`/wallet`、`/settings/credentials`、`/agent-configs`、`/assistant/skills`、`/assistant/experiments`、`/assistant/evaluation`、`/assistant/tools`、`/assistant/tools/marketplace` 重定向；`/agent-configs/new|:id` 编辑路由保留
  - 验收：hub 只渲染 tab 栏，子页面保留自己的 PageHeader，无双层页头；`/ai-providers` 角色分流，个人凭证不 admin gating
  - 验收：`tab`/`sub` 由 URL 唯一驱动，子页面改写 query 时保留未知参数；访客只看到登录提示，不挂载会发 token 请求的子页
  - 证据：`src/pages/settings/SettingsHubPage.tsx`、`src/components/ui/HubTabs.tsx`、`src/components/ui/LoginPrompt.tsx`、`src/router/index.tsx`；`tests/ia_shell_smoke.mjs`：`redirect-wallet`、`redirect-settings-credentials`、`redirect-agent-configs`、`redirect-assistant-skills`、`redirect-assistant-experiments`、`redirect-assistant-evaluation`、`redirect-assistant-tools`、`redirect-assistant-tools-marketplace`、`agent-config-new-kept`、`agent-config-edit-kept`、`settings-hub-preserves-unknown-param`、`settings-hub-subtab-renders-one-child`、`redirect-ai-providers-user`、`redirect-ai-providers-guest`、`redirect-ai-providers-guest-no-child`、`guest-settings-login-prompt`（日志 `test-results/smoke-core-ia-final3.log`）；截图 `test-results/visual-full/{desktop,mobile}__settings_tab_*.png`（account、wallet、providers/custom、providers/credentials、assistant 4 子页、tools 2 子页，manifest 62/62）
- [x] 2.3 新增管理 hub `/admin?tab=review|wallets|channels|ai-providers|tool-reviews|dashboard`，仅平台管理员
  - 验收：非管理员 403 结果；未登录访客登录提示；旧管理路由重定向；四看板 `view` 切换；策略实验/评估指标不进入管理 hub
  - 验收：`AIProviderPage` 健康看板链接仅管理员展示；工具审核/市场内部链接改到新 hub；角色判断等 auth 就绪，避免重定向闪烁
  - 验收：四个 dashboard 嵌 hub 后不再渲染各自 PageHeader/DashboardTabs；`DashboardTabs` 改为 `?tab=dashboard&view=` 切换
  - 验收：各看板原有刷新、时间范围、排序/过滤操作不因去页头而丢失
  - 验收：`/ai-providers` 访客不请求供应商列表；普通用户/管理员分流正确
  - 证据：`src/pages/admin/AdminHubPage.tsx`、`src/components/ui/AdminRequired.tsx`、`src/pages/dashboard/DashboardTabs.tsx`、四个看板 `embedded` 属性、`src/pages/console/ai-providers/AIProviderPage.tsx`（`mode` 角色分流、健康看板链接仅管理员、未登录不请求供应商）；`tests/ia_shell_smoke.mjs`：`admin-hub-no-learning-tabs`、`embedded-dashboard-no-pageheader`、`admin-dashboard-tabs-preserve-unknown-param`、`redirect-assistant-tools-reviews`、`redirect-distribution-channels`、`redirect-admin-review`、`redirect-admin-wallets`、`redirect-dashboard-root`、`redirect-dashboard-provider`、`redirect-dashboard-cost`、`redirect-dashboard-production`、`redirect-dashboard-publication`、`redirect-ai-providers-admin`、`guest-admin-login-prompt`；真实后端 `tests/ia_shell_backend_smoke.mjs` 30/30（`ui-user-admin-hub-403`、`ui-user-no-admin-status-request`、`ui-admin-dashboard-embedded`、`ui-admin-old-ai-providers-redirect`、`ui-guest-ai-providers-no-provider-request`，日志 `test-results/smoke-backend-ia-final2.log`）；截图 `test-results/visual-full/{desktop,mobile}__admin_tab_*.png`（6 tab，dashboard 4 view）
- [x] 2.4 `/plays` 增加 `view=all|queue`；`/console` 重定向到队列；保留搜索/类型筛选/排序/待拍板置顶
  - 队列复用 `ConsoleIndexPage` 统计卡与分组逻辑，状态多选由分组替代；不新增第二次 `playsApi.list()`
  - 队列保留 15s 轮询（仅 queue 开启）；卡片/行进入 `?stage=runs`，待审核带 `action=review`；`view=all` 打开概览
  - WorkCard 增加可选打开目标或队列包装，避免把 runs 目标硬编码进 all view；待审核快捷操作仍保留
  - 明确取舍：旧 ConsoleIndex 表格/迷你流水线不搬迁；队列卡承担状态与分集进度，流水线明细进 runs
  - 验收：队列数据与作品页同源；`/console` 重定向；`frontend-assistant-entry-consolidation` 行为不回归
  - 验收：切到 queue 时状态多选清空/停用；非法 view 回退 all；`/publications` 在作品页有次级入口
  - 证据：`src/pages/admin/plays/PlayListPage.tsx`（单一 `playsApi.list()`、仅 queue 开启 15s 轮询、非法 view 回退 all、PageHeader Segmented 作品墙/队列）、`PlayQueueView.tsx`、`src/components/work/WorkCard.tsx`（`openTo` 可选目标）、`PlayDetailPage.tsx`（`?stage=runs` 兼容桥接到 `/console/:id` 并保留 `action` 等 query）、`src/router/index.tsx`（`/console`→`/plays?view=queue`）；`tests/ia_shell_smoke.mjs`：`redirect-console-queue`、`queue-groups-order`、`queue-card-targets-runs`、`queue-review-card-action`、`queue-open-bridges-to-console`、`queue-bridge-preserves-review-action`（记录 replaceState 目标确认桥接保留 `action=review`，不被暂停态自动弹窗掩盖）、`queue-review-bridges-to-review-modal`（实际点击打开详情/去审核）、`all-view-opens-overview`、`plays-publications-entry`、`invalid-view-falls-back-all`；截图 `test-results/visual-full/{desktop,mobile}__plays.png`、`{desktop,mobile}__plays_view_queue.png` 与 `test-results/visual-user/{desktop,mobile}__plays_view_queue.png`
- [x] 2.5 `/assets?tab=public|voices`；`/asset-library`、`/voice-profiles` 重定向
  - 验收：公共素材与声线两 tab；项目资产不混入
  - 验收：非管理员声线只读，新增/编辑/删除按钮不渲染；公共素材仅 owner 显示编辑/删除
  - 证据：`src/pages/admin/assets/AssetsHubPage.tsx`、`VoiceProfilePage.tsx`、`VoiceCard.tsx`（非管理员只读：不渲染新增/编辑/删除，复制保留）；`tests/ia_shell_smoke.mjs`：`redirect-asset-library`、`redirect-voice-profiles`、`assets-hub-tab-switch`、`voice-user-readonly`、`voice-user-menu-no-write`、`voice-admin-can-manage`、`public-asset-non-owner-readonly`；真实后端 `tests/ia_shell_backend_smoke.mjs` 30/30（`api-voice-read-open-write-admin`、`api-voice-admin-write`、`api-asset-library-owner-only-write`，日志 `test-results/smoke-backend-ia-final2.log`）；截图 `test-results/visual-full/{desktop,mobile}__assets_tab_{public,voices}.png`、`test-results/visual-user/{desktop,mobile}__assets_tab_voices.png`
- [x] 2.6 Phase 1 测试与视觉
  - 验收：2.1–2.5 每项完成即做桌面 + 移动截图，不等到全部改完；Phase 1 按任务组拆小 commit
  - 验收：route/nav smoke 通过；同步更新 `tests/visual_audit.mjs` 路由清单；`npm run smoke` 通过
  - 验收：现有 smoke 套件中引用旧路由/选择器的断言已随本 phase 迁移，不靠「重跑就过」
  - 证据：`tests/visual_audit.mjs`（DEFAULT_ROUTES 24 / FULL_ROUTES 31 / `--role admin|user`）；全路由视觉审计 `test-results/visual-full-ia-final.log` PASS 62/62、`test-results/visual-full/manifest.json`（failed 0 / blank 0 / pageErrors 0 / consoleErrors 8 为既有 antd deprecation 警告）；普通用户 `test-results/visual-audit-user.log` 12/12（最终工作树重跑，`test-results/visual-user/manifest.json` role=user，generatedAt 2026-12-25T02:49:56Z）；基线 `tests/visual-baseline.json` 62 条，`test-results/visual-diff-ia-final.log` PASS；`npm run smoke` PASS 9/9（`test-results/smoke-core-ia-final3.log`；补独立断言后 `ia_shell_smoke.mjs` 60 项单跑 PASS `test-results/smoke-ia-shell-final4.log`，归档前 `gate-check-ia.log` 重跑核心 9/9）；旧路由/选择器断言迁移见 3.1。说明：截图在各阶段审计中采集并在最终工作树重跑；提交按仓库惯例为单 feat commit + 归档 commit，未按任务组拆 commit

## 3. 验证与收口

- [x] 3.1 Phase 1 旧路由重定向 smoke：逐条断言最终 path/query 与目标页面可渲染
  - 验收：P1-D6 表每行至少一条断言；无 404
  - 验收：现有 `tests/*smoke.mjs`（assistant/billing/credentials/harness/tool_registry/membership/envelope/mock_409/correctness 等）中引用旧路由或旧选择器的断言已迁移；`npm run smoke` 与相关真实后端套件保持通过
  - 证据：`tests/ia_shell_smoke.mjs` 重定向 24 条断言（P1-D6 21 条 + `/ai-providers` 管理员/普通用户/访客三种身份），逐条断言最终 path/query 与目标页面可渲染，无 404（`test-results/smoke-core-ia-final3.log`）。已迁移/适配旧路由或选择器的套件：`tests/{correctness,billing,credentials,provider_badges,provider_management,cost_optimization,learning,tool_registry,asset_library,local_workbench,membership_backend,billing_backend,credentials_backend,learning_backend,tool_registry_backend,provider_management_ui_backend,cost_optimization_backend,bgm_library_backend,provider_discovery,mock_409,index,browser}_smoke.mjs` 与 `tests/membership_identities.mjs`、`tests/visual_audit.mjs` 路由清单。日志：`npm run smoke:all` PASS 23/23（`test-results/smoke-all-ia.log`，采集于 runsBridge/会话竞态修复前）；最终工作树 `npm run smoke` PASS 9/9（`test-results/smoke-core-ia-final3.log`）与助手相关扩展 6 套件（`test-results/smoke-assistant-ia-final.log`）；真实后端批次 `test-results/smoke-backend-ia.log`（billing 48/48、credentials 63/63、learning 52/52、tool_registry 90/90、provider_discovery 23/23、cost_optimization 36/36、bgm_library 34/34；`provider_management_ui_backend_smoke` 首轮 4/5 因标题 strict 定位失败，修复后复跑 5/5 PASS `test-results/smoke-backend-pm-ui.log`）；`membership_backend_smoke` 45/45（`test-results/observability/smoke-backend.jsonl` 2026-12-24 记录）；`ia_shell_backend_smoke` 30/30（最终工作树 `test-results/smoke-backend-ia-final2.log`）
- [x] 3.2 权限矩阵 smoke：普通用户/平台管理员/未登录访客；管理 hub 403；可选端点静默降级
  - 验收：隔离真实后端验证 403/404；mock 不得代替
  - 证据：隔离真实后端 `tests/ia_shell_backend_smoke.mjs`（seed `tests/smoke_ia_shell.py`，临时 sqlite、stub Celery、不触付费生成）30/30：`api-guest-401`、`api-user-provider-visibility`、`api-user-provider-write-matrix`、`api-admin-provider-write`、`api-user-admin-endpoints-403`、`api-admin-endpoints-200`、`api-voice-read-open-write-admin`、`api-voice-admin-write`、`api-asset-library-owner-only-write`、`api-play-membership-404-admin-not-bypass`、`api-play-list-server-filtered`、`ui-user-admin-hub-403`、`ui-user-settings-providers`、`ui-user-no-admin-status-request`、`ui-user-old-ai-providers-redirect`、`ui-admin-*`、`ui-guest-*`、30/30（日志 `test-results/smoke-backend-ia-final2.log`）；mock 侧 `tests/ia_shell_smoke.mjs` 补充访客/普通用户/管理员 UI 分流；可选端点 403 静默降级由迁移后的 `provider_badges_smoke` / `credentials_smoke` 等覆盖
- [x] 3.3 全路由视觉审计：桌面 1440×900 + 移动 390×844；manifest 与截图路径入 tasks
  - 验收：`node tests/visual_audit.mjs` 通过；新增路由全部列入；旧路由/重定向路由不再按旧页面截图
  - 验收：`/settings` 各 tab、`/admin` 各 tab、`/assets` 两 tab、`/plays?view=queue` 均有截图
  - 证据：`test-results/visual-full-ia-final.log` PASS 62/62（31 路由 × 桌面 1440×900 + 移动 390×844）；`test-results/visual-full/manifest.json`（total 62 / failed 0 / blank 0 / pageErrors 0 / consoleErrors 8 既有 antd deprecation 警告）；截图：`/settings` 各 tab `test-results/visual-full/{desktop,mobile}__settings_tab_*.png`（account、wallet、providers/custom、providers/credentials、assistant/agent-configs、assistant/skills、assistant/experiments、assistant/evaluation、tools/mine、tools/marketplace）、`/admin` 各 tab `{desktop,mobile}__admin_tab_*.png`（review、wallets、channels、ai-providers、tool-reviews、dashboard view=provider/cost/production/publication）、`/assets` 两 tab `{desktop,mobile}__assets_tab_{public,voices}.png`、`/plays?view=queue` `{desktop,mobile}__plays_view_queue.png`；普通用户身份 `test-results/visual-audit-user.log` 12/12（最终工作树重跑，`test-results/visual-user/manifest.json` role=user，generatedAt 2026-12-25T02:49:56Z，含 `settings_tab_account`、`plays_view_queue`、`assets_tab_{public,voices}`）；重定向路由不在截图清单中（由 `tests/visual_audit.mjs` 路由清单与 `tests/index_smoke.mjs` 断言）
- [x] 3.4 全量门禁：`npm run gate -- --change frontend-ia-project-shell-phase1 --require-complete`、`npm run gate:full`、`npm run smoke`
  - 验收：tsc / lint / build / openspec validate / smoke 全通过
  - 证据：最终工作树 `npx tsc -b --force`、`npm run lint` 通过（`test-results/tsc-ia-fix.log`、`test-results/lint-ia-fix.log`）；`npm run gate` PASS（`test-results/gate-ia-fix.log`）；`npm run gate:full` PASS（类型检查 / lint / build / 索引回归 / openspec validate，`test-results/gate-full-ia-fix.log`）；`npm run contract:check` PASS（`test-results/contract-ia-fix.log`）；`npx openspec validate --all` 37 passed / 0 failed（`test-results/openspec-validate-ia-fix.log`）；`npm run smoke` PASS 9/9（`test-results/smoke-core-ia-final3.log`）；归档前 `npm run gate -- --change frontend-ia-project-shell-phase1 --require-complete --require-evidence` 与 `bash scripts/gate_check.sh frontend-ia-project-shell-phase1` 见 `test-results/gate-check-ia.log` 与 `evidence.md`
- [x] 3.5 归档前同步主 spec（app-infrastructure、play-management、agent-config、asset-voice-mgmt、cost-dashboard、provider-dashboard、publication-dashboard）
  - 验收：主 spec 与实现一致；旧描述（公开区、`/plays/new` 等）逐条修正
  - 验收：本 change 的 delta 只新增 `project-shell`；受影响 capability 的旧 requirement 不会被 ADDED 自动覆盖。归档前必须逐条 MODIFIED/REMOVE，或 `openspec archive --skip-specs` 后手工同步，并记录证据
  - 验收：声线写权限（普通只读/管理员写）、`/console`→队列、看板→管理 hub 已在主 spec 对齐
  - 证据：主 spec 已同步 `openspec/specs/frontend/{app-infrastructure,play-management,agent-config,asset-voice-mgmt,cost-dashboard,creation-params,provider-dashboard,publication-dashboard}/spec.md`（含 `project-shell` 相关的导航/hub/队列/声线只读/看板嵌入/`/console`→队列/runs 兼容桥接场景）；delta 仅新增 `specs/frontend/project-shell/spec.md`（带 Purpose，归档时由 `openspec archive` 生成主 spec，不使用 `--skip-specs`）；`npx openspec validate --all` 37 passed / 0 failed（`test-results/openspec-validate-ia-fix.log`）；旧描述逐条核对：公开区入口、`/plays/new`→`/create`、`/console` 索引、看板路由、声线权限
- [x] 3.6 清理旧路由或保留永久重定向；确认没有并发写者与跨 change 冲突
  - 验收：重定向回归通过；commit/tag 按 change 归档；PROGRESS 摘要更新
  - 证据：旧路由保留为永久重定向（P1-D6 21 条，`src/router/index.tsx`），回归 `tests/ia_shell_smoke.mjs` 24 条重定向断言 + `tests/ia_shell_backend_smoke.mjs` 旧 `/ai-providers` 重定向（`test-results/smoke-backend-ia-final2.log`）；单一写会话，工作树变更全部属于本 change；feat commit 信息含 `frontend-ia-project-shell-phase1`，归档后打 tag `frontend-ia-project-shell-phase1-archived` 并更新 `openspec/PROGRESS.md` 快照（git log/tag 与归档后 `npm run status` 为准）
