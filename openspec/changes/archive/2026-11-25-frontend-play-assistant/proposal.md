# Proposal

## Why

后端 backend-play-assistant 提供了对话式创作助手：会话、长轮询事件流、修改提案、提案应用。前端需要提供一个对话面板，让用户在查看短剧时直接用自然语言提修改，审阅 diff 后应用。

## What Changes

- 新增 PlayAssistant 三栏创作工作台（/studio/:playId：结构导航 / 对话 / 工作区；入口在 /console/:playId、/plays/:id 与审核弹窗），包括消息列表、工具调用折叠条、计划/ToT 摘要、提问卡、提案卡片（diff、预览、应用、丢弃）、输入框和取消按钮
- 新增 src/api/assistant.ts 和 src/types/assistant.ts，与后端序列化器对齐
- 新增 useAssistantSession hook：负责会话加载、cursor 长轮询、断线续接和卸载清理
- 提案应用分两档：「应用」只改文本；「应用并重做」会产生费用，需二次确认
- AgentConfig 编辑器新增助手模型、降级链和预算配置
- mock 层补充助手相关路由和脚本化事件，mock 模式下可以完整演示
- 前置修复：AgentConfig 编辑器的 prompt_templates 键名对齐后端（outline_system 等），保存时做深合并；useRequest 增加请求序号，防止旧响应覆盖新响应

## Non-goals

- 不做 token 级流式渲染（V1 后端按消息整块推送）
- 不做跨短剧的全局助手入口

## Capabilities

### New Capabilities

- `frontend/play-assistant`：对话面板、提案审阅与应用

### Modified Capabilities

- `frontend/agent-config`：新增助手模型、预算字段，修正 prompt 模板键名

## Impact

- **代码**：src/components/assistant/、src/pages/studio/、src/api/assistant.ts、src/types/assistant.ts、src/hooks/useAssistantSession.ts、src/mock/assistant.ts、src/mock/adapter.ts、src/pages/admin/plays/PlayDetailPage.tsx、src/pages/console/generation/GenerationConsolePage.tsx、src/pages/console/agent-configs/、tests/assistant_smoke.mjs、tests/smoke_assistant.py、tests/assistant_backend_smoke.mjs
- **依赖**：无新增，diff 用简单的行级 LCS 自行实现
- **前置**：backend-play-assistant 的接口（mock 模式下可以先并行开发）

## 状态（2026-11-25）

21/21 完成（0.x 前置修复 + 1–6 全部实现与验证）。**宿主已演进**：原方案的助手 Drawer 已在 2026-11-12 工作台重构中升级为 `/studio/:playId` 三栏工作台（StudioWorkspace：结构导航/对话/工作区，提案在工作区对照原文审阅），比原 Drawer 设计更完整；本变更的 spec delta 与任务描述已同步为工作台形态。

2026-11-14 全量 code review 修复一批本变更范畴内的问题：① `gate.ts` 写权限与后端 `can_write_play` 对齐（producer/editor 统一「创建者或被授权成员」，去掉前端自行收紧的角色拆分）；② 大纲/剧本提案空 `base_snapshot` 时按 `target_asset` 回读当前文本做真 diff；③ 嵌套快照 `[object Object]` 递归展开；④ 预算 409 与忙碌 409 分流（send 返回 `'budget'`）。详见 [[shortplayweb-frontend]] 记忆。

2026-11-25 补齐最后验证：`tests/assistant_smoke.mjs`（mock，13/13）覆盖对话 → 提案 → 应用（v1 → v2）、运行中离开再返回的 `last_cursor` 续接、纯键盘全流程；`tests/smoke_assistant.py` + `tests/assistant_backend_smoke.mjs`（隔离 Django，12/12）覆盖真实后端的 PAUSED_AT_SCRIPT 第 3 集改写 → 应用 v2 → 审核通过 → generate_storyboard 成功 → EpisodeEditor 显示新场景与新分镜。mock 的会话/事件存在模块内存，硬刷新会重置（mock 限制）；真实后端由服务端持久化支撑。
