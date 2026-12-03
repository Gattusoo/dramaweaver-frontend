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

作品卡（WorkCard）SHALL 提供可选的「去审核」hover 快捷操作：仅当页面传入 `reviewTo` 且该作品处于审核暂停时渲染，点击直达 `/console/:id?action=review`。未传入 `reviewTo` 的页面（如 /create 最近作品）SHALL 保持原有 hover 操作（打开详情 / 进入助手），DOM 不新增元素。

#### Scenario: /plays 传入 reviewTo 时显示去审核

- **WHEN** 用户在 /plays hover 一部审核暂停的作品卡
- **THEN** hover 操作区出现「去审核」操作
- **AND** 点击导航到 `/console/:id?action=review`

#### Scenario: 未传 reviewTo 的页面不受影响

- **WHEN** 用户在 /create 等未传 `reviewTo` 的页面 hover 作品卡
- **THEN** hover 操作区仍为「打开详情 / 进入助手」，不出现「去审核」

## MODIFIED Requirements

### Requirement: 创作助手工作台

系统 SHALL 在 /plays/:id、/console/:playId（含审核检查点弹窗）、作品卡 hover 快捷操作与直接 URL 提供「创作助手」入口，进入 /studio/:playId 三栏工作台：左侧为短剧结构与会话列表，中间为对话，右侧为工作区。对话 SHALL 包含消息列表（纯文本渲染，工具调用默认折叠）、计划进度 / ToT 探索摘要、提问卡、提案摘要卡与输入区；输入区 SHALL 支持 Enter 发送、Shift+Enter 换行、@ 引用剧集或角色，运行中同一位置切换为「停止」。工作区 SHALL 提供内容（原文，待审提案就地在原文位置展示 diff）、提案、影响范围、记忆四个页签。窄屏（< lg）SHALL 退化为「结构 / 对话 / 工作区」三个标签页。

主导航 SHALL NOT 提供「助手」一级入口；/studio 列表首页 SHALL NOT 存在，仅保留 /studio/:playId 工作台路由。

#### Scenario: 经作品卡进入工作台

- **WHEN** 用户在 /plays hover 任意作品卡并点击「助手」
- **THEN** 导航到 /studio/:playId 三栏工作台

#### Scenario: /studio 列表页不存在

- **WHEN** 用户访问 /studio（无 playId）
- **THEN** 落到 404 页；主导航中无指向该地址的「助手」一级入口

#### Scenario: 发送消息

- **WHEN** 用户在工作台输入区输入文本并按 Enter
- **THEN** 消息发送给助手并出现在消息列表

#### Scenario: 上一轮未结束

- **WHEN** 助手仍在处理上一轮
- **THEN** 输入区同一位置显示「停止」，可中断当前轮次

#### Scenario: 工作区审阅

- **WHEN** 助手产生待审提案且其目标资产正在工作区展示
- **THEN** 提案 diff 就地在原文位置展示，用户确认后才会写入新版本
