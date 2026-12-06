# Spec Delta

## ADDED Requirements

### Requirement: 项目壳层

系统 SHALL 以 `/plays/:id?stage=overview|flow|episodes|characters|assets|runs|publish|settings` 渲染项目壳层。壳层 SHALL 包含持久页头（封面、标题、状态、进度、主操作）与阶段导航；阶段切换 SHALL 只改变 query，不重新初始化壳层、不重复首次加载 play、不整页刷新；`runs` 阶段可继续现有任务/健康轮询。缺省 `stage` SHALL 为 `overview`；非法 stage SHALL 回退 `overview`。壳层 SHALL 以 playId 为 key 重建，避免状态跨剧泄漏。阶段切换若卸载当前阶段，SHALL NOT 静默丢失未提交的表单/抽屉草稿；需要保留挂载、状态提升或切走前 dirty 确认。

#### Scenario: 阶段深链

- **WHEN** 用户打开 `/plays/12?stage=runs`
- **THEN** 壳层加载第 12 部剧并直接展示运行阶段
- **AND** 页头仍展示该剧状态与主操作

#### Scenario: 阶段切换

- **WHEN** 用户在壳层内从概览切到分集
- **THEN** URL 更新为 `?stage=episodes`
- **AND** 不重新初始化壳层或重复首次加载 play
- **AND** 运行阶段的任务/健康轮询按现有逻辑继续
- **AND** 不丢失未提交的局部编辑（保留挂载、状态提升或 dirty 确认）

#### Scenario: 非法阶段

- **WHEN** 用户访问 `?stage=not-a-stage`
- **THEN** 回退到概览
- **AND** 不白屏

#### Scenario: 换剧不串状态

- **WHEN** 用户从 `/plays/12?stage=runs` 导航到 `/plays/13?stage=runs`
- **THEN** 壳层按 playId 重建
- **AND** 上一部剧的弹窗、任务与局部状态不带到下一部

#### Scenario: 创建后进入流程

- **WHEN** 用户从 `/create` 以 `creator_flow=true` 创建短剧，原逻辑带 `state.openFlow` 跳转
- **THEN** 壳层打开 `?stage=flow`
- **AND** 不因默认 `overview` 丢失创建后的下一步

#### Scenario: 导入提示不丢

- **WHEN** 用户从作品页导入短剧，原逻辑带 `state.imported` / `state.importedRemote`
- **THEN** 壳层概览阶段展示导入结果提示
- **AND** 提示可关闭，不阻塞后续阶段

---

### Requirement: 运行与审核在项目内

系统 SHALL 将现有生成控制台能力迁入项目 `runs` 阶段：流水线步骤、任务表、健康卡、审核弹窗、重做、待恢复任务、计费提示与发布前操作 SHALL 保留。`runs` SHALL 复用 `GenerationConsolePage` 的内容 sections，而不直接挂载读取 `useParams().playId` 的旧页面；play 由壳层传入，避免重复首次加载。进入暂停态 SHALL 按现有语义自动弹出审核且同一状态只弹一次。消费 `?action=review|redo` 后 SHALL 只移除 `action`，保留 `stage` 与其他 shell query。`/console/:playId?action=review|redo` SHALL 重定向到 `/plays/:id?stage=runs` 并保留 action；审核弹窗 SHALL 在重定向后仍可打开。

#### Scenario: 审核深链

- **WHEN** 用户打开 `/console/12?action=review`
- **THEN** 跳转到 `/plays/12?stage=runs&action=review`
- **AND** 审核弹窗打开
- **AND** 审核通过后仍按现有流水线语义继续
- **AND** action 被消费后 `stage=runs` 仍保留

#### Scenario: 暂停态自动审核

- **WHEN** 用户进入 `runs` 阶段且短剧处于 `PAUSED_AT_*`
- **THEN** 按现有语义自动弹出审核
- **AND** 同一暂停状态不被轮询重复弹出

#### Scenario: 运行阶段数据

- **WHEN** 用户在 `runs` 阶段查看任务
- **THEN** 展示最近任务、待恢复任务与健康卡
- **AND** 轮询与终态停止逻辑沿用现有实现

---

### Requirement: 分集编辑全屏阶段

系统 SHALL 保留 `/plays/:id/episodes/:episodeId` 作为项目壳层内的全屏分集编辑阶段，并保留 `/subtitles`、`/outputs` 子路由。`?scene=` 与 `?shot=` 深链 SHALL 继续定位到场景/镜头；返回 SHALL 回到项目 `episodes` 阶段。

#### Scenario: 分镜深链

- **WHEN** 用户打开 `/plays/12/episodes/34?scene=5&shot=88`
- **THEN** 分集编辑页打开并定位到对应镜头
- **AND** 返回后回到 `/plays/12?stage=episodes`

#### Scenario: 字幕与产出

- **WHEN** 用户从分集编辑进入字幕或产出子页
- **THEN** 现有路由与能力保持不变
- **AND** 仍能返回当前分集

---

### Requirement: 项目素材与发布

系统 SHALL 在项目壳层提供 `assets` 与 `publish` 阶段。`assets` 阶段 SHALL 只展示当前剧的项目资产，不混入全局公共素材。`publish` 阶段 SHALL 展示本剧发布记录与发布操作，并直接以当前项目为作用域，不依赖 URL 中另带 `?play=`；`/publications` SHALL 保留为跨项目发布记录入口。项目 `settings` 阶段 SHALL 聚合制作规则、授权与危险操作。

#### Scenario: 项目资产

- **WHEN** 用户在项目壳层打开 `assets` 阶段
- **THEN** 只展示当前剧的项目资产
- **AND** 不混入全局公共素材

#### Scenario: 项目发布作用域

- **WHEN** 用户在 `/plays/12?stage=publish` 查看发布
- **THEN** 只展示第 12 部剧的发布记录
- **AND** 不要求 URL 再带 `?play=12`

#### Scenario: 发布记录

- **WHEN** 用户在项目 `publish` 阶段查看发布
- **THEN** 展示本剧的发布记录与发布操作
- **AND** `/publications` 仍可作为跨项目记录页进入

#### Scenario: 项目设置

- **WHEN** 用户在 `/plays/12?stage=settings` 查看设置
- **THEN** 可编辑制作规则、授权与危险操作
- **AND** `/plays/12/access` 重定向到 `/plays/12?stage=settings&section=access`

---

### Requirement: 旧路由兼容（Phase 2）

系统 SHALL 为 Phase 2 被收敛的旧路由提供重定向，并保留影响目标页面的查询参数。旧书签 SHALL NOT 因 IA 收敛落到 404。重定向 SHALL NOT 绕过目标页面的权限判断。

#### Scenario: 旧 tab 参数

- **WHEN** 用户打开 `/plays/12?tab=assets`
- **THEN** 跳转到 `/plays/12?stage=assets`
- **AND** 其它查询参数保留

#### Scenario: 旧编辑深链

- **WHEN** 用户打开 `/plays/12/edit`
- **THEN** 跳转到 `/plays/12?stage=settings`
- **AND** 作品设置/制作规则入口可用

#### Scenario: 访问页深链

- **WHEN** 用户打开 `/plays/12/access`
- **THEN** 跳转到 `/plays/12?stage=settings&section=access`

---

### Requirement: 权限与失败语义（Phase 2）

系统 SHALL 将 UI 可见性视为产品分层，不替代后端权限。项目写操作 SHALL 继续使用 `canWritePlay` / `canManagePlay`；后端 403/404 SHALL 作为事实源。403/404 SHALL 展示页面级结果或空态，SHALL NOT 放大为全局 toast。可选端点 SHALL 支持静默降级。平台管理员入口 SHALL NOT 改变剧内角色权限。

#### Scenario: 只读成员

- **WHEN** viewer 打开项目壳层
- **THEN** 可查看阶段内容
- **AND** 写操作禁用
- **AND** 应用提案按现有 `gateReason` 处理

#### Scenario: 非成员

- **WHEN** 非成员直接打开 `/plays/:id`
- **THEN** 按后端返回展示 404 或等价结果
- **AND** 不泄漏项目内容

#### Scenario: 可选端点 403

- **WHEN** 声线、供应商或信任分级等可选端点返回 403
- **THEN** 对应区块静默隐藏或降级
- **AND** 不弹出全局错误 toast

---

### Requirement: Phase 2 验收与回滚

系统 SHALL 按 Phase 2 独立交付：项目壳层骨架、overview/flow/episodes/characters/assets/runs/publish/settings 阶段、分集编辑全屏阶段、Phase 2 旧路由重定向。Phase 2 SHALL 独立可回滚，并在完成时提供路由/权限 smoke 与桌面 + 移动视觉证据。Phase 2 SHALL 保留 `/studio/:playId` 旧工作台可用；`/studio` 重定向 SHALL 在 Phase 3 面板可用后再启用。Phase 2 SHALL 同步迁移受影响的现有 `tests/*smoke.mjs` 与 `tests/visual_audit.mjs` 路由清单，SHALL NOT 只新增测试而让旧套件失效。归档前 SHALL 通过全量门禁与主 spec 同步。

#### Scenario: Phase 2 可独立发布

- **WHEN** 只完成 Phase 2
- **THEN** 项目壳层与 runs/publish/settings 阶段可用
- **AND** `/studio/:playId` 旧工作台仍可访问
- **AND** 不会因 `/studio` 已重定向而找不到助手

#### Scenario: 阶段回滚

- **WHEN** Phase 2 出现回归
- **THEN** 可单独 revert 该 phase 的提交
- **AND** 旧路由重定向可恢复

#### Scenario: 归档证据

- **WHEN** 准备归档本 change
- **THEN** 每个 `[x]` 任务有命令、测试、截图或真实后端记录
- **AND** `npm run gate -- --change frontend-ia-project-shell-phase2 --require-complete` 与 `npm run gate:full` 通过
- **AND** 主 spec 中受影响的 capability 已同步
