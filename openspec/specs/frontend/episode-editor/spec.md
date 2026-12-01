# frontend/episode-editor Specification

## Purpose
定义前端 Episode/Scene/Shot 三级树形编辑器。

## Requirements

### Requirement: Episode 列表与编辑

系统 SHALL 在短剧详情页展示 Episode 列表，每集显示集号、标题、状态（StatusBadge）、摘要。点击进入 Episode 编辑，可修改标题和摘要。

#### Scenario: 查看 Episode 列表

- **WHEN** 用户在短剧详情页
- **THEN** 展示 Episode 列表，每集显示集号/标题/状态/摘要

### Requirement: Shot 编辑

系统 SHALL 在 Scene 详情下展示 Shot 列表，每个 Shot 可编辑 visual_prompt（画面 prompt）、dialogue（对白）、dialogue_character（角色选择）、action_note（动作指示）、duration_estimate。编辑后调用 PATCH /api/shots/{id}/。

#### Scenario: 编辑分镜对白

- **WHEN** 用户修改 Shot 1 的 dialogue 为"你以为你还能逃吗"，选择 dialogue_character 为"霸总"
- **THEN** 调用 PATCH /api/shots/1/ 更新
