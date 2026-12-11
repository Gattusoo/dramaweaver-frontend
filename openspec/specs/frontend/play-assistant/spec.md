# frontend/play-assistant Specification

## Purpose
定义前端创作助手：/studio/:playId 三栏创作工作台（结构导航、对话、工作区）、会话列表与 URL 会话恢复、cursor 长轮询事件订阅与续接、提案对照原文审阅与应用、写入门禁与键盘可达性。

## Requirements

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

- **WHEN** 用户输入"第3集结尾反转再狠一点"并按 Enter
- **THEN** 调用 POST messages，输入按钮变为「停止」，随后按事件依次显示工具调用、回复和提案卡片

#### Scenario: 上一轮未结束

- **WHEN** 后端返回 409
- **THEN** 提示"上一轮还在进行"，输入内容保留

#### Scenario: 工作区审阅

- **WHEN** 助手生成提案
- **THEN** 对话中出现摘要卡；工作区自动切到「提案」并展示完整 diff，「内容」页签在目标原文位置展示同一份 diff
- **AND** 用户可先在「预览」中查看成本估算再决定应用

### Requirement: 事件订阅与续接

系统 SHALL 通过 cursor 长轮询订阅事件（独立的 35 秒超时），网络错误时 SHALL 以指数退避方式用同一 cursor 重试；工作台卸载时 SHALL 中止请求。会话 id SHALL 写入 URL 的 `?session=`，刷新或分享链接能回到同一会话。打开工作台时如果会话存在运行中的轮次，SHALL 从 `running_task_id` 对应的 `last_cursor` 续接。

#### Scenario: 刷新续接

- **WHEN** 一轮对话进行中用户刷新页面（或离开后重新进入工作台）
- **THEN** URL 中的会话被恢复，显示已落库的消息，并继续收到后续事件直到 done

#### Scenario: 网络抖动

- **WHEN** 长轮询因网络错误失败
- **THEN** 使用同一 cursor 按退避间隔重试；4xx（非 408/429）停止本轮并给出可理解提示

### Requirement: 提案审阅与应用

提案卡片 SHALL 展示目标、版本变化、行级 diff（同时使用 +/- 前缀和颜色）以及受影响资产的数量。「应用」只在短剧状态为 PAUSED_AT_* 或 COMPLETED、且用户有写权限时可用；「应用并重做」与生成请求 SHALL 先二次确认，提示会产生费用。应用成功后 SHALL 刷新宿主短剧数据；在审核暂停态应用后 SHALL 提示仍需在生成控制台点击「通过」。提案过期时 SHALL 提供「基于最新版本重新生成」；已应用 / 已丢弃的提案 SHALL 保持可回看。

#### Scenario: 运行中不可应用

- **WHEN** 短剧状态为 STORYBOARDING
- **THEN** 应用按钮禁用，并直接展示"流水线运行中，暂停或完成后可应用"

#### Scenario: 提案过期

- **WHEN** 应用时后端返回 409 STALE
- **THEN** 卡片标记为"已过期"，并显示「基于最新版本重新生成」按钮

#### Scenario: 审核点应用

- **WHEN** 在 PAUSED_AT_SCRIPT 状态下应用成功
- **THEN** 工作区内容与短剧数据刷新，并提示仍需在审核面板点击"通过"以继续流水线
