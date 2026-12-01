# Proposal

## Why

B 端后台需要完整的作品管理体系：短剧列表与详情、Episode/Scene/Shot 树形编辑、公共素材库和声线库管理。这是日常使用最频繁的功能模块。

## What Changes

- 实现短剧列表页（卡片网格 + 筛选 + 搜索 + 新建）
- 实现短剧详情页（基本信息 + 状态 + 生产进度 + TaskTree 展示）
- 实现短剧创建/编辑表单（title/synopsis/genre/total_episodes/agent_config 选择）
- 实现 Episode 列表与编辑（集号/标题/摘要/状态）
- 实现 Scene 列表与编辑（场景号/地点/时段/情绪/描述）
- 实现 Shot 列表与编辑（分镜号/镜头类型/画面prompt/对白/角色/时长）
- 实现 AssetLibrary 管理页（BGM/转场/片头片尾的 CRUD）
- 实现 VoiceProfile 管理页（声线 CRUD + 试听）

## Capabilities

### New Capabilities

- `frontend/play-management`: 作品管理——短剧列表（卡片网格/筛选/搜索/新建）、详情页（基本信息/状态/进度/TaskTree）、创建编辑表单
- `frontend/episode-editor`: 剧本编辑——Episode/Scene/Shot 三级树形编辑器、Shot 的 visual_prompt/dialogue 编辑、Character 关联选择
- `frontend/asset-voice-mgmt`: 素材与声线管理——AssetLibrary CRUD（BGM/转场/片头片尾）、VoiceProfile CRUD + 试听预览

### Modified Capabilities

无

## Impact

- **代码**: src/pages/admin/plays/, src/pages/admin/episodes/, src/pages/admin/assets/
- **对接**: 后端 Play/Episode/Scene/Shot/AssetLibrary/VoiceProfile API
- **前置**: frontend-foundation, frontend-common-components
