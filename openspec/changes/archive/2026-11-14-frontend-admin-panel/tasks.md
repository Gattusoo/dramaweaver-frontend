# Tasks

## 1. 短剧列表页

- [x] 1.1 实现 /plays 列表页（antd Card 网格）
- [x] 1.2 实现搜索框 + 状态筛选 + 类型筛选
- [x] 1.3 实现新建短剧按钮跳转 /plays/new
- [x] 1.4 调用 GET /api/plays/ 获取列表数据

## 2. 短剧创建/编辑

- [x] 2.1 实现 /plays/new 创建表单
- [x] 2.2 表单字段: title, synopsis, genre, total_episodes, agent_config
- [x] 2.3 AgentConfig 选择下拉（GET /api/agent-configs/）
- [x] 2.4 审核模式/重做粒度/一致性方案选择
- [x] 2.5 调用 POST /api/plays/ 创建
- [x] 2.6 实现编辑表单（GET + PUT /api/plays/{id}/）

## 3. 短剧详情页

- [x] 3.1 实现 /plays/:id 详情页
- [x] 3.2 展示基本信息 + StatusBadge + 进度
- [x] 3.3 嵌入 TaskTree 组件（展开 Episode->Scene->Shot）
- [x] 3.4 操作按钮（启动生成/审核/重做/发布）
- [x] 3.5 调用 GET /api/plays/{id}/ 获取详情

## 4. Episode/Scene/Shot 编辑

- [x] 4.1 实现 Episode 列表（antd Table）
- [x] 4.2 实现 Episode 编辑表单（标题/摘要/状态只读）
- [x] 4.3 实现 Scene 列表（场景号/地点/时段/情绪）
- [x] 4.4 实现 Scene 编辑表单
- [x] 4.5 实现 Shot 列表（分镜号/镜头类型/对白/角色）
- [x] 4.6 实现 Shot 编辑表单（visual_prompt/dialogue/action_note）

## 5. 素材库管理

- [x] 5.1 实现 /asset-library 页面
- [x] 5.2 AssetLibrary 列表（按 asset_type 分 tab: BGM/转场/片头/片尾）
- [x] 5.3 实现 AssetLibrary CRUD（antd Form + Modal）
- [x] 5.4 BGM 试听（复用 AudioWaveform）

## 6. 声线管理

- [x] 6.1 实现 /voice-profiles 页面
- [x] 6.2 VoiceProfile 列表（名称/性别/供应商/voice_id）
- [x] 6.3 实现 VoiceProfile CRUD
- [x] 6.4 试听预览（preview_url）

## 7. 验证

- [x] 7.1 测试列表页渲染 + 筛选
- [x] 7.2 测试创建/编辑短剧
- [x] 7.3 测试详情页 TaskTree
- [x] 7.4 测试 Episode/Scene/Shot 编辑
- [x] 7.5 测试素材库/声线管理

## 依赖关系

- 前置: frontend-foundation, frontend-common-components
- 后端依赖: backend-data-model API

> 2026-11-14 任务状态回填：本变更全部任务此前已随代码完成（client/组件/页面均已存在且 build 通过），tasks.md 勾选未同步，今日逐条核对现存代码后全量勾选。手测项（登录流、组件预览页、列表筛选）经 mock 模式与 tests/browser_smoke.mjs 验证；对接真实后端的项在 2026-11-03/2026-11-11 联调中验证（见 shortplayweb 前端记忆：信封解封、start 链路 6/6）。
