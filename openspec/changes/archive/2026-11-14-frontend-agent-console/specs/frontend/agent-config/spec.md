# Spec Delta

## Purpose

定义前端智能体配置——AgentConfig 编辑器、模型选择、降级链配置、prompt 模板编辑、克隆。

## ADDED Requirements

### Requirement: AgentConfig 编辑器

系统 SHALL 实现 AgentConfig 编辑页面，包含模型选择（LLM/TTS/IMAGE/VIDEO 各一个下拉，数据来自 GET /api/ai-models/）、降级链配置（拖拽排序 AIModel ID 数组）、prompt 模板编辑（按步骤分 Tab 的 TextArea）、默认行为参数选择、风格参数 JSON 编辑。保存调用 PUT /api/agent-configs/{id}/。

#### Scenario: 配置降级链

- **WHEN** 用户在 LLM 降级链区域拖拽排序 [GPT-4o, Qwen-Max]
- **THEN** llm_failover 数组更新为 [GPT-4o_id, Qwen-Max_id]，保存时写入

### Requirement: AgentConfig 克隆

系统 SHALL 提供克隆按钮，调用 POST /api/agent-configs/{id}/clone/，克隆后跳转到新配方的编辑页。

#### Scenario: 克隆模板

- **WHEN** 用户点击"克隆"按钮
- **THEN** 调用 clone API，跳转到新 AgentConfig 编辑页
