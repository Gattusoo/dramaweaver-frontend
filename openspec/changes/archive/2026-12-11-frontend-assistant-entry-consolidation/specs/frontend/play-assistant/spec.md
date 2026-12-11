# Spec Delta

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

- **WHEN** 用户输入"第3集结尾反转再狠一点"并按 Enter
- **THEN** 调用 POST messages，输入按钮变为「停止」，随后按事件依次显示工具调用、回复和提案卡片

#### Scenario: 上一轮未结束

- **WHEN** 后端返回 409
- **THEN** 提示"上一轮还在进行"，输入内容保留

#### Scenario: 工作区审阅

- **WHEN** 助手生成提案
- **THEN** 对话中出现摘要卡；工作区自动切到「提案」并展示完整 diff，「内容」页签在目标原文位置展示同一份 diff
- **AND** 用户可先在「预览」中查看成本估算再决定应用
