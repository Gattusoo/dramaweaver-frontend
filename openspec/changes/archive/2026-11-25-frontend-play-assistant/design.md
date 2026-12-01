# Design

## 布局

/console/:playId 和 /plays/:id 右上角加「助手」按钮，点击后打开右侧可调宽度的 Drawer（mask=false，主区域仍可操作）。

    +------------------------------+-------------------------+
    | 生成控制台 / 短剧详情        | 创作助手   [会话 v] [x] |
    |                              |-------------------------|
    |                              | 你：第3集结尾反转再狠   |
    |                              |     一点                |
    |                              | ▸ 读取第3集剧本         |
    |                              | 助手：把结尾改成女主当  |
    |                              |   众揭穿……              |
    |                              | ┌ 提案 · 第3集剧本 v2→3 ┐|
    |                              | │ - 她转身离开          │|
    |                              | │ + 她当众撕下请柬      │|
    |                              | │ 影响：12 个下游资产   │|
    |                              | │ [应用] [应用并重做]   │|
    |                              | │ [丢弃]                │|
    |                              | └───────────────────────┘|
    |                              |-------------------------|
    |                              | 流水线运行中，仅可提问  |
    |                              | [输入……]   [发送/停止]  |
    +------------------------------+-------------------------+

## 组件

    src/components/assistant/
      AssistantDrawer.tsx      # 外壳：会话切换、新建会话、状态提示条
      MessageList.tsx          # 渲染 content blocks；text 用纯文本加换行（不渲染 HTML）
      ToolCallChip.tsx         # tool_use + tool_result 合并显示为一行，可展开查看 JSON
      ProposalCard.tsx         # diff、影响数、操作按钮、状态标签
      TextDiff.tsx             # 行级 LCS diff，红绿底色，同时带 +/- 前缀（不只靠颜色区分）
      Composer.tsx             # TextArea；Enter 发送，Shift+Enter 换行；运行中按钮变为「停止」

助手回复按纯文本渲染，V1 不引入 markdown 渲染库，从根上避免 XSS。

## 视觉与交互规范

依据 ui-ux-pro-max：风格用 AI-Native UI，叠加在现有的 Data-Dense Dashboard 上。配色沿用 src/theme/tokens.ts，即 AI 紫 #7C3AED 和青 #0891B2，不采用数据集给的 #6366F1，以免和全站不一致。间距、圆角、缓动全部使用 --sp-* 变量，不写裸 hex。新增的样式统一以 .sp-assistant 为前缀，放在 components.css。

### 创作工作台（2026-11-01 改版，取代右侧抽屉）

抽屉版只有一个对话框，入口藏在两个详情页的页头，用户否决。改为独立页面，借鉴 Claude Artifacts / v0 的「对话 + 常驻工作区」、Devin / Cursor Agent 的步骤时间线、Cursor 的就地 diff 与 @ 引用。代码在 src/pages/studio/。

- 路由：/studio 选剧（待审核的排前）→ /studio/:playId?session=&mention=。session 写回 URL，刷新、分享可回到同一会话；mention（outline / ep:N / char:ID）只在进入时消费一次
- 入口：侧边菜单「创作助手」；详情页、控制台页头「创作助手」按钮；审核弹窗里的「创作助手」（带上当前查看的集）
- 布局：顶栏（返回、标题、状态、本会话费用/上限、生成控制台）+ 三栏：结构导航 260px / 对话 / 工作区。小于 lg 时三栏改为 Segmented 切换
- 结构导航：分集大纲、各集（带状态）、角色、会话历史。点击在工作区打开，@ 按钮插入引用
- 对话：工具调用合并为「执行计划」时间线（运行中展开，结束后折叠为摘要）；提案只显示紧凑卡，点「在工作区审阅」跳到工作区
- 工作区标签：内容（原文；挂着待应用提案时就地显示 diff）、提案（选中的完整卡 + 本会话其他提案）、影响范围（按资产类型列数量，说明 apply 语义）
- 输入框：卡片式，上方是 @ 引用 chip，下方是「@ 引用」下拉和发送/停止。引用以首行「引用：@第3集 …」发给助手，后端协议不变
- diff：行级 LCS + 相邻删/增行的字级高亮（剥公共前后缀，公共部分不足 30% 时不高亮）
- 范围限制（只改前端）：diff 只用于审阅，提案整份应用；执行计划只展示已发生的步骤（后端没有 plan 事件）

以下「消息」「工具调用条」「提案卡片」等小节仍适用于工作台中的对应组件。

### 消息

- 用户消息：右对齐气泡，背景 --sp-color-muted，最大宽度 85%
- 助手消息：左对齐，不加气泡，左侧 2px 紫色竖线，顶部小字「助手 · AI 生成」，明确告诉用户这是 AI 内容
- 两条消息间距 --sp-space-4，同一轮里的块间距 --sp-space-2
- 运行中：三点脉冲动画，配上当前步骤文案（来自 tool_call 事件，比如「正在读取第3集剧本…」）。V1 没有逐字流式输出，所以靠步骤进度避免出现超过 10 秒的纯转圈。prefers-reduced-motion 时三点改为静态
- 新消息进入时 150ms 淡入，加 4px 位移，使用 --sp-ease；减少动效时关闭
- 本轮失败时，在列表里插入一条错误块，写明原因，附「重试」按钮，点击重发上一条用户消息

### 工具调用条

- 一行展示：图标、动词短语、状态。工具名映射成中文，例如 get_episode_script 显示为「读取第 3 集剧本」，不显示原始函数名
- 状态同时用图标和文字表示：进行中 / 完成 / 失败
- 默认折叠，用 button[aria-expanded] 展开。展开后是 sp-mono 的 JSON，最高 240px，超出滚动
- 同一轮连续 3 条以上时，合并为「执行了 5 个步骤」，可以展开

### 提案卡片

    ┌─────────────────────────────────────────┐
    │ [分集剧本] 第 3 集 · v2 → v3   ● 待应用 │
    │ 把结尾改为女主当众揭穿……（summary）    │
    │ ┌ - │ 她转身离开                      ┐ │
    │ │ + │ 她当众撕下请柬                  │ │
    │ │   │ … 12 行未改动（展开）           │ │
    │ └───┴─────────────────────────────────┘ │
    │ 影响 12 个下游资产：分镜 4 · 图片 4 · 配音 4 │
    │ [应用] [应用并重做 ¥] [丢弃]            │
    └─────────────────────────────────────────┘

- 卡片为白底，加 --sp-shadow-sm，左边框 3px，颜色随状态变化
- diff 左侧有固定宽度的 gutter 显示 +/-，内容用 sp-mono。新增行：背景 #F0FDF4、文字 #166534；删除行：背景 #FEF2F2、文字 #991B1B，对比度分别为 6.8:1 和 7.6:1（实测，高于 4.5:1）。不只靠颜色区分。连续超过 3 行未改动时折叠
- 状态 Tag 同时带图标和文字：
  - PENDING：紫色「待应用」
  - APPLIED：绿色「已应用」，diff 默认折叠
  - DISCARDED：灰色「已丢弃」，整卡折叠为一行
  - STALE：琥珀色「已过期」，虚线边框，按钮换成「基于最新版本重新生成」
- 按钮：「应用」为 primary；「应用并重做」为 default，带费用图标；「丢弃」为 text。不可用时，按钮下方直接显示一行原因（比如「流水线运行中，暂停或完成后可应用」），不能只放在 hover tooltip 里
- 「应用并重做」的确认框列出受影响资产的类型、数量，以及“会产生生成费用”。确认按钮写成「应用并重做 12 个资产」，不用笼统的「确定」
- 应用成功后，toast 提示，卡片内同时切换为 APPLIED，两种反馈都有

### 输入区

- TextArea 自适应 1–6 行，最多 2000 字，超过 1800 字时显示计数
- Enter 发送，Shift+Enter 换行。中文输入法正在组词时（e.nativeEvent.isComposing）按 Enter 不发送
- 发送按钮 40×40 px，aria-label="发送"。运行中切换为「停止」，同一位置、同一尺寸，按钮不跳动
- 空会话时在输入框上方显示 3 个快捷提示：「检查第 1 集节奏」「加强结尾反转」「统一角色口吻」，点击后填入输入框，不直接发送

### 状态条

一行，图标加文字，role="status"，只在有状态时出现：

| 场景 | 样式 | 文案 |
|---|---|---|
| 流水线运行中 | info | 流水线运行中，可以提问，修改提案需在暂停或完成后应用 |
| 超出预算 | warning | 本会话已达费用上限 ¥X，请联系管理员调整 |
| 无写权限 | 中性 | 你对该短剧只有查看权限，可以提问，不能应用修改 |

## 数据流

    useAssistantSession(playId, sessionId?)
      load:   GET session（含 messages）+ GET proposals?play=&session=
      send:   POST messages → {cursor} → startPolling(cursor)
      poll:   loop GET events?cursor&wait=25
              ├ message / tool_result → 追加到 messages
              ├ proposal              → upsert proposals
              ├ done / cancelled / budget_exceeded / error → 停止，设置 running=false
              └ 网络错误 → 指数退避（1s→2s→5s，最多 30s）后用同一 cursor 重试
      unmount: AbortController 中止当前请求；只有当 seq 等于最新值时才写入状态

- 长轮询走 src/api/client.ts（已有 JWT 刷新逻辑），为该请求单独设置 timeout = 35s
- 打开页面时如果会话有运行中的轮次（session.running_task_id），自动从 session.last_cursor 开始续接
- 状态放在 hook 本地，不放进 zustand，因为它只属于单个面板实例

## 写入门禁

| play.status | 输入框 | 提案按钮 |
|---|---|---|
| PAUSED_AT_* / COMPLETED | 可用 | 可用 |
| 运行中（OUTLINING…COMPOSING） | 可用，提示"仅可提问" | 禁用，tooltip 说明原因 |
| DRAFT / PUBLISHED | 可用 | 禁用 |
| 无写权限 | 可用 | 隐藏 |

门禁在前端只是提示，最终以后端 409 为准。收到 409 STALE 时，卡片切换为"已过期"，并提供「让助手基于最新版本重做」快捷按钮，点击后发送预设消息。

## 提案应用

- 「应用」：POST apply，成功后 toast 提示，触发宿主页面 refresh（通过 onApplied 回调），卡片标记为已应用
- 「应用并重做」：先弹 Modal.confirm 列出受影响的资产类型和数量，提示会产生生成费用，确认后 POST apply {redo:true}
- 处于 PAUSED_AT_* 时，应用成功后提示"内容已更新，仍需在审核面板点击通过以继续流水线"

## AgentConfig 编辑器

- 模型区新增「助手模型」Select，只列出 capabilities.supports_tools 为真的 LLM 模型，留空表示使用 LLM 主模型；新增助手降级链
- 新增「助手预算」：单会话费用上限、单轮最大迭代次数、最大工具调用次数
- Prompt Tab 新增 assistant_system，键名统一为 outline_system / episode_script_system / storyboard_system / assistant_system；保存时与原 prompt_templates 深合并，未在表单中注册的键保留不动

## Mock

mock/routes.ts 增加 assistant 路由，事件按照预设剧本输出：读取剧本 → 回复 → 提案，每个事件间隔 800ms，wait 参数在 mock 中用 setTimeout 模拟。apply 在 mock 中更新 seed 里的资产版本。

## 可访问性

- Drawer 打开后焦点移到输入框，焦点在面板内时按 Esc 关闭，关闭后焦点回到「助手」按钮。桌面端是非模态面板，不加焦点陷阱；移动端全屏时加
- 只设一个 role="status" aria-atomic 的播报区域，播报有意义的完整句子，比如「助手已回复」「生成了 1 个修改提案」「提案已应用」。不把整个消息列表设为 live region，避免多个区域同时播报互相打断
- 所有可交互元素保留可见的焦点环，不可用的按钮同时降低透明度并显示原因文字
- diff 行同时用前缀符号和颜色区分，满足色觉障碍用户的需求
