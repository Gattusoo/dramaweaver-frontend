# Proposal

## Why

智能体配置面板和生成控制台是平台的核心操作界面：用户在这里配置 AI 模型和降级链、启动生产流水线、监控任务进度、在审核检查点做决策、触发重做。

## What Changes

- 实现 AgentConfig 编辑器（模型选择、降级链配置、prompt 模板编辑、风格参数）
- 实现 AIProvider 管理面板（供应商列表、健康状态、连接测试）
- 实现生成控制台（创建短剧后启动流水线、可视化 Pipeline 进度、任务状态实时更新）
- 实现审核界面（在检查点审核产出、通过/驳回/修改）
- 实现重做控制（选择粒度、选择目标、触发重做）

## Capabilities

### New Capabilities

- `frontend/agent-config`: 智能体配置——AgentConfig 编辑器（模型选择下拉、failover 链拖拽排序、prompt 模板编辑、风格参数 JSON 编辑）、AgentConfig 克隆、模板库浏览
- `frontend/generation-console`: 生成控制台——创建短剧后启动流水线、Pipeline 7 步可视化进度、任务状态实时更新（轮询或 WebSocket）、暂停/恢复控制
- `frontend/review-redo`: 审核与重做——审核检查点界面（预览产出 + 通过/驳回/修改）、重做控制（粒度选择 + 目标选择 + 确认触发）

### Modified Capabilities

无

## Impact

- **代码**: src/pages/console/agent-configs/, src/pages/console/ai-providers/, src/pages/console/generation/
- **对接**: 后端 AgentConfig/AIProvider/AIModel API、Play 的 approve/reject/redo 端点、TaskRecord 状态查询
- **前置**: frontend-foundation, frontend-common-components
