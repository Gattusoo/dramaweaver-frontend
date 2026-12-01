# Tasks

## 0. 前置修复

- [x] 0.1 prompt 键名改为 outline_system / episode_script_system / storyboard_system（去掉后端不读的“角色定妆照”和不会被替换的 {变量} 提示）；toPayload 合并 prompt_templates，保留未注册的键，留空的键删除以回落默认模板；切换配方时 resetFields，JSONEditor 外部值变化时清错误
- [x] 0.2 useRequest 增加请求序号（只有最新请求写入 data/error/loading）和卸载保护
- [x] 0.3 GenerationConsolePage：已有数据时轮询失败只显示可重试的 Alert；首次加载失败区分 404 与其他错误并提供重试

## 1. 类型与 API

- [x] 1.1 src/types/assistant.ts：AssistantSession、AssistantMessage（content blocks）、AssistantProposal、AssistantEvent 联合类型
- [x] 1.2 src/api/assistant.ts：sessions（create、list、get）、sendMessage、pollEvents(cursor, wait, signal)、cancel、proposals（list、apply、discard）；pollEvents 单独设置 timeout 为 35s
- [x] 1.3 mock 路由与脚本化事件序列；apply 更新 seed 中的资产版本；验证：`tests/assistant_smoke.mjs`（playwright-core + Edge，2026-11-25，13/13）在 mock 下完整走查：对话 → 脚本化事件（计划/工具调用）→ 提案（待应用）→ 工作区 diff → 应用；内容页签显示 v1 → v2 与提案后的正文

## 2. Hook

- [x] 2.1 useAssistantSession：加载会话、发送消息、cursor 轮询循环、事件归并、指数退避、AbortController、卸载清理
- [x] 2.2 打开时如果存在 running_task_id，就从 last_cursor 续接；验证：`tests/assistant_smoke.mjs` 在运行中 SPA 离开工作台、再带 `?session=` 返回，补收离开期间的事件、提案与 done（停止按钮消失）。注：mock 的会话/事件保存在模块内存，整页硬刷新会重置，属 mock 限制；真实后端由服务端持久化支撑同样的续接逻辑（6.2 已覆盖真实会话/提案链路）

## 3. 组件

- [x] 3.1 会话工作台（原 AssistantDrawer 已演进为 `/studio/:playId` 三栏 StudioWorkspace）：结构导航、会话切换、新建会话、状态提示条（运行中 / 仅可提问 / 超预算）、窄屏标签页
- [x] 3.2 MessageList + ToolCallChip：用纯文本渲染，工具调用默认折叠，aria-live
- [x] 3.3 TextDiff：行级 LCS 实现，带 +/- 前缀
- [x] 3.4 ProposalCard：按状态显示（PENDING / APPLIED / DISCARDED / STALE）；按写入门禁表控制按钮；「应用并重做」需二次确认；STALE 时提供快捷重做入口
- [x] 3.5 Composer：Enter 发送，Shift+Enter 换行；运行中显示「停止」按钮并调用 cancel；收到 409 时提示“上一轮还在进行”

## 4. 接入页面

- [x] 4.1 PlayDetailPage、GenerationConsolePage、审核检查点弹窗加「创作助手」入口（进入 /studio/:playId）；应用后刷新宿主页面数据
- [x] 4.2 PAUSED_AT_* 状态下应用成功后，提示需在审核面板点击“通过”

## 5. AgentConfig 编辑器

- [x] 5.1 助手模型 Select（只列出 supports_tools 为真的 LLM 模型）与助手降级链
- [x] 5.2 助手预算表单：max_cost、max_iterations、max_tool_calls
- [x] 5.3 Prompt Tab 新增 assistant_system

## 6. 验证

- [x] 6.1 npx tsc -b 与 oxlint 通过
- [x] 6.2 对接真实后端：`tests/smoke_assistant.py`（隔离 Django/临时 sqlite、脚本化模型响应、就地执行助手轮次与分镜、跳过付费媒体任务）+ `tests/assistant_backend_smoke.mjs`（2026-11-25，12/12）。PAUSED_AT_SCRIPT 下第 3 集 v1 → 提案 → 应用生成 v2；EpisodeEditor 立即显示应用后的场景描述（审核前镜头不变）；审核控制台显示「分集剧本 v2」，通过后真实 generate_storyboard 任务 SUCCESS，EpisodeEditor 显示 2 个新分镜。说明：当前 EpisodeEditor 不展示剧本文本版本，剧本 v2 在审核面板与资产版本中核验
- [x] 6.3 键盘可完成全部操作；`tests/assistant_smoke.mjs`（13/13）：Tab 聚焦「创作助手」→ Enter 进入工作台 → 输入 → Enter 发送 → Tab 聚焦「应用」→ Enter 应用 → Tab 聚焦「返回短剧详情」→ Enter 关闭

## 后端接口契约（已迁至后端 openspec）

> 原「需后端序列化器提供」的字段清单属后端规划，已移出前端 openspec，由后端仓库跟踪并已归档：
> `ShortPlayGenerating/openspec/changes/archive/2026-11-14-backend-assistant-api-contract/`。
> 前端实现以 `src/types/assistant.ts` 与后端实际返回为准。
