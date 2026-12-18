# Spec Delta

## ADDED Requirements

### Requirement: 项目右侧 Agent 面板

系统 SHALL 在项目壳层提供可折叠的右侧 Agent 面板；桌面默认约 360px，窄屏变为标签页或抽屉。面板与 `script` 阶段 SHALL 共用壳层级单一 `useAssistantSession` 实例：面板首次打开才挂载，折叠只隐藏不卸载，playId 变化重置；SHALL NOT 创建第二个会话/事件订阅实例。`?assistant=1&session=<id>` SHALL 可恢复会话；`/studio/:playId?session=` 重定向后 SHALL 保留 `session`、`episode`、`mention`。只读成员 SHALL 可查看会话与提案，应用提案仍受 `gateReason` 与后端权限限制。审批槽位 SHALL 复用已交付的 `frontend-policy-approvals-consumption`（按需挂载）；变更集、运行摘要槽位在依赖 change 落地前 SHALL 隐藏，不显示假按钮。面板或 `script` 阶段 SHALL 保留现有运行诊断、会话费用/预算、记忆、影响范围、划选引用、取消计划与结构树入口。

#### Scenario: 会话不重复订阅

- **WHEN** 用户同时打开 `script` 阶段与右侧 Agent 面板
- **THEN** 两者消费同一份会话状态
- **AND** 不产生第二个 `useAssistantSession` 长轮询实例

#### Scenario: 折叠与恢复

- **WHEN** 用户折叠 Agent 面板后重新展开
- **THEN** 会话、消息与提案状态不丢失
- **AND** 面板折叠期间不卸载会话

#### Scenario: 会话深链

- **WHEN** 用户打开 `/studio/12?session=42&episode=7&mention=outline`
- **THEN** 跳转到 `/plays/12?stage=script&assistant=1&session=42&episode=7&mention=outline`
- **AND** 会话与分集焦点被恢复

#### Scenario: 只读成员

- **WHEN** viewer 打开 Agent 面板
- **THEN** 可查看会话与提案
- **AND** 应用/重做按钮按 `gateReason` 禁用或隐藏

#### Scenario: 未落地槽位

- **WHEN** 变更集或运行摘要的依赖 change 尚未落地
- **THEN** 对应槽位不渲染假按钮或占位数据
- **AND** 审批槽位按 `frontend-policy-approvals-consumption` 的已交付能力挂载，现有会话功能不受影响

---

### Requirement: script 阶段与提案联动

系统 SHALL 提供 `script` 阶段承载大纲 / 剧本文本、版本与提案 diff。`script` 阶段 SHALL 保留 StudioCanvas 的 content/proposals/impact/memory 四个能力；MemoryPanel SHALL 在阶段切换后保持挂载。提案 diff SHALL 支持点击定位到对应资产/版本；`?episode=` SHALL 聚焦大纲或某集；面板保留提案列表，不复制第二套 diff 状态。

#### Scenario: 提案定位

- **WHEN** 用户在 Agent 面板点击一条提案
- **THEN** `script` 阶段打开对应资产/版本
- **AND** 若带 `episode` 参数则聚焦对应分集

#### Scenario: 记忆面板保持

- **WHEN** 用户从 `script` 阶段切到 `runs` 阶段再切回
- **THEN** MemoryPanel 不卸载
- **AND** 记忆与影响范围内容不丢失

---

### Requirement: 旧路由兼容（Phase 3）

系统 SHALL 为 `/studio/:playId` 提供重定向，并保留 `session`、`episode`、`mention` 查询参数。旧书签 SHALL NOT 因 IA 收敛落到 404。重定向 SHALL NOT 绕过目标页面的权限判断。

#### Scenario: 工作台深链

- **WHEN** 用户打开 `/studio/12?session=42`
- **THEN** 跳转到 `/plays/12?stage=script&assistant=1&session=42`
- **AND** 会话被恢复

---

### Requirement: 权限与失败语义（Phase 3）

系统 SHALL 将 UI 可见性视为产品分层，不替代后端权限。项目写操作 SHALL 继续使用 `canWritePlay` / `canManagePlay`；后端 403/404 SHALL 作为事实源。403/404 SHALL 展示页面级结果或空态，SHALL NOT 放大为全局 toast。可选端点 SHALL 支持静默降级。平台管理员入口 SHALL NOT 改变剧内角色权限。

#### Scenario: 只读成员

- **WHEN** viewer 打开项目壳层与 Agent 面板
- **THEN** 可查看阶段内容与会话
- **AND** 写操作禁用
- **AND** 应用提案按现有 `gateReason` 处理

#### Scenario: 非成员

- **WHEN** 非成员直接打开 `/plays/:id` 或 `/studio/:playId`
- **THEN** 按后端返回展示 404 或等价结果
- **AND** 不泄漏项目内容

#### Scenario: 可选端点 403

- **WHEN** 声线、供应商或信任分级等可选端点返回 403
- **THEN** 对应区块静默隐藏或降级
- **AND** 不弹出全局错误 toast

---

### Requirement: Phase 3 验收与回滚

系统 SHALL 按 Phase 3 独立交付：右侧 Agent 面板、script 阶段、`/studio/:playId` 重定向。Phase 3 SHALL 独立可回滚，并在完成时提供路由/权限 smoke 与桌面 + 移动视觉证据。Phase 3 SHALL 同步迁移受影响的现有 `tests/*smoke.mjs` 与 `tests/visual_audit.mjs` 路由清单，SHALL NOT 只新增测试而让旧套件失效。归档前 SHALL 通过全量门禁与主 spec 同步。

#### Scenario: Phase 3 可独立发布

- **WHEN** 只完成 Phase 3
- **THEN** 右侧 Agent 面板与 script 阶段可用
- **AND** `/studio/:playId` 重定向到 `/plays/:id?stage=script&assistant=1`
- **AND** session/episode/mention 保留

#### Scenario: 阶段回滚

- **WHEN** Phase 3 出现回归
- **THEN** 可单独 revert 该 phase 的提交
- **AND** `/studio/:playId` 重定向可恢复

#### Scenario: 归档证据

- **WHEN** 准备归档本 change
- **THEN** 每个 `[x]` 任务有命令、测试、截图或真实后端记录
- **AND** `npm run gate -- --change frontend-ia-project-shell-phase3 --require-complete` 与 `npm run gate:full` 通过
- **AND** 主 spec 中受影响的 capability 已同步
