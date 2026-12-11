# Spec Delta

## ADDED Requirements

### Requirement: 待拍板置顶于作品列表

系统 SHALL 在 /plays（作品列表页）将处于审核暂停状态（isPausedStatus）的短剧排在作品网格最前，组内次序沿用当前排序键（最近更新/最近创建/按标题）。待拍板卡 SHALL 复用作品卡的审核暂停高亮（描边 + 状态角标），SHALL NOT 为待拍板新增横幅、通栏、下拉或独立区块。

#### Scenario: 待拍板排在最前

- **WHEN** 作品列表中同时存在审核暂停（如 PAUSED_AT_OUTLINE）与非暂停的短剧
- **THEN** 审核暂停的卡出现在网格最前
- **AND** 同一暂停/非暂停分组内仍按当前排序键排序

#### Scenario: 无待拍板时网格无变化

- **WHEN** 没有短剧处于审核暂停
- **THEN** 网格排序完全由当前排序键决定，无置顶项、无额外区块

### Requirement: 作品卡「去审核」快捷操作

作品卡（WorkCard）SHALL 提供可选的「去审核」hover 快捷操作：仅当页面传入 `reviewTo` 且该作品处于审核暂停时渲染，点击直达 `/console/:id?action=review`。/plays SHALL 仅对当前用户有写权限（canWritePlay）的审核暂停作品传入 `reviewTo`；viewer 等只读成员 SHALL NOT 看到该操作。未传入 `reviewTo` 的页面 SHALL 保持原有 hover 操作（打开详情 / 进入助手），DOM 不新增元素。触屏设备无 hover 语义，操作区按既有 `@media (hover: none)` 隐藏，用户经详情页审核入口操作。

#### Scenario: owner 在 /plays 显示去审核

- **WHEN** 有写权限的用户在 /plays hover 一部审核暂停的作品卡
- **THEN** hover 操作区出现「去审核」操作
- **AND** 点击导航到 `/console/:id?action=review`

#### Scenario: viewer 不显示去审核

- **WHEN** 只有查看权限的成员在 /plays hover 一部审核暂停的作品卡
- **THEN** hover 操作区不出现「去审核」操作

#### Scenario: 未传 reviewTo 的页面不受影响

- **WHEN** 其它未传 `reviewTo` 的页面 hover 作品卡
- **THEN** hover 操作区仍为「打开详情 / 进入助手」，不出现「去审核」
