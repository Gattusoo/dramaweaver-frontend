# Design

## Context

见 proposal.md - Why。前端已具备 `frontend-play-assistant` 提供的面板骨架（~~AssistantDrawer~~ StudioWorkspace/MessageList/ProposalCard）与事件轮询基础设施（`useAssistantSession.applyEvent`/`pollEvents`）；后端已提供 `GET /api/assistant/proposals/{id}/preview/`（preview.py `proposal_preview`）与 `plan_created`/`tot_explored`/`plan_progress`/`plan_finished` 事件（runner/planning 已 emit，验证绿）。本设计仅补齐前端消费层。

> **2026-12-17 联调收口**：1.x–4.2 全部完成（见 tasks.md 与 evidence.md）；真实后端在隔离 Django 下开启 ENABLE_PLANNING / ENABLE_PLANNING_TOT 验收通过。review 修复：plan_progress 0–1 → 百分比换算、preview_episode breakdown 归一化、requires_confirm 高成本提示。

## Goals / Non-Goals

- **Goals**：提案卡片可打开预览（成本+diff+过期原因）；助手面板消费 plan/tot 事件并渲染进度/探索 UI
- **Non-Goals**：不做 token 流式渲染；不改后端；不改 `frontend-play-assistant` 变更本身；不改 `frontend/agent-config` 主 spec（独立阻塞链）

## Decisions

### D1: 预览数据接入方式——惰性加载而非内嵌

`ProposalCard` 当前用提案本地 `payload` 拼 diff。改用**惰性加载**：点击「预览」才调 `getProposalPreview(id)`，结果缓存于组件 state（按 proposal.id 缓存 Map，避免重复请求）。

- **理由**：`payload` 是提案提交时的快照，可能已过期（`stale_reason` 揭示）；预览端点是权威（含后端实时 `before` + `cost_estimate`）。内嵌到卡片列表会 N 个提案 × 1 请求，惰性按需更省。
- **替代**：内嵌进列表（被否——N+1 请求 + 过期内嵌失去"新鲜"意义）。

**实现适配 D1'**：缓存简化为弹窗内单次 state（`preview | null`）而非跨打开的 Map 缓存——Modal 每次打开重拉，保证 `stale_reason`/成本永远是最新快照；重复打开的请求开销可忽略（用户主动点击才触发）。骨架屏 + 失败重试就位。

### D2: 预览 UI 形态——Modal 而非卡片内嵌

新增 `ProposalPreviewModal`（antd Modal），卡片点「预览」打开，展示 before/after diff + `cost_estimate` breakdown（antd Descriptions/Table）+ `stale_reason` Alert。

- **理由**：预览含完整 diff + 成本表，空间需求大；卡片保持紧凑（现状）；Modal 不干扰消息流滚动。
- **替代**：卡片内展开区（被否——挤占消息列表，diff 长）。

**实现适配 D2'**：diff **未复用 `TextDiff`**——preview 端点返回的是结构化字段级 diff（`{field, old, new, change: added|removed|modified}`），非纯文本对；按三态渲染（added 显 `+`、removed 显 `-`、modified 显删除线旧值 → 新值）。成本表区分按秒/按个单价（`seconds` 列存在与否）并带合计行；`stale_reason` 告警内嵌「基于最新版本重新生成」直达（PENDING 时）。

### D3: 事件类型扩展——联合类型加成员，switch 加分支

`AssistantEvent` 联合新增成员；`applyEvent` switch 新增 case（返回 `false` 不终止轮询）。未知事件**默认忽略**（保留现有 `done` 终止逻辑）。

- **理由**：后端事件是开放集（新增事件不应导致前端崩溃）；`plan_finished`/`done` 是终止信号，其余继续轮询。
- **替代**：把事件处理抽出为注册表（被否——当前 switch 简单清晰，过设计）。

**实现适配 D3'**：比任务清单多接了 `plan_abandoned`（`plan/cancel` 端点会 emit，遗漏会漏终态）；`planState` 带 `planId`，多轮计划按 id 区分、新 `plan_created` 覆盖上一轮残留。`budget_exceeded` 补 `limit?` 字段（标明触发的上限：max_cost/max_iterations/max_tool_calls）。switch 已穷尽（TS 联合全覆盖），“未知事件”容错由类型层联合的开放性保证——后端将来新增事件需前端加成员才进 switch，否则不会到这里（现状与 D3 意图一致，不抛错不中断）。

### D4: 进度/探索 UI 归属——面板顶部独立区

`PlanProgressIndicator`（antd Progress + Steps）与 `TotExploredBadge`（antd Tooltip 徽标）挂在面板内、消息列表上方的独立区域，状态由 `useAssistantSession` 新增 `planState`/`totState` 驱动。

- **理由**：计划进度是会话级状态（非单条消息），放消息列表会随滚动丢失；独立区常驻。
- **替代**：作为特殊消息块插入列表（被否——非持久消息，刷新后无对应会话条目）。

**实现适配 D4'**：宿主从 ~~AssistantDrawer~~ **StudioWorkspace**（2026-11-12 工作台重构，Drawer 已不存在）：挂在 `sp-studio__scroll` 顶部 `sp-studio__planstrip` 独立条，planState/totState 任一非空时渲染；切换会话时随 `resetView` 清空。`TotExploredBadge` 用 Tooltip（悬浮列全部候选方案：描述 + 评分 + ✓ 已选 + decision 摘要），比静态 Tag 信息密度更高。

## Risks / Trade-offs

- [后端 preview 404（提案已删）] → 预览 Modal 显示错误 + 提供「基于最新版本重新生成」；不阻塞卡片其他操作 ✅ 已实现
- [事件类型前后端不同步（后端新增未知事件）] → 联合类型穷尽 + switch 覆盖，未加成员的事件不进处理（轮询不中断） ✅ 已实现
- [cost_estimate 可能为空（无 impacted_asset_ids）] → 预览中成本区不渲染（`estimated_cost !== '0'` 才显示表格） ✅ 已实现
- [Decimal 精度：estimated_cost 为字符串] → 前端直接展示字符串，不做浮点运算（避免 2.7E+2 类精度问题） ✅ 已实现

## Migration Plan

纯前端增量，无数据库迁移、无后端改动。部署即热更新（Vite HMR / 构建产物替换），回滚 = 还原提交。

## Open Questions

- 预览是否要内嵌进「应用并重做」二次确认弹窗（直接展示费用而非另开 Modal）？→ 可后续按 UX 反馈决定，不改变 spec（成本展示需求已覆盖）。（2026-11-14：仍未做，预览与确认弹窗分开；做的话是纯前端小改动。）
