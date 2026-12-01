# Tasks

## 1. AgentConfig 编辑器

- [x] 1.1 实现 /agent-configs 列表页
- [x] 1.2 实现 /agent-configs/:id 编辑页
- [x] 1.3 模型选择下拉（LLM/TTS/IMAGE/VIDEO 各一个 antd Select，数据来自 GET /api/ai-models/）
- [x] 1.4 降级链配置（antd List + 拖拽排序，选 AIModel ID 数组）
- [x] 1.5 prompt 模板编辑器（antd Input.TextArea，按步骤分 Tab）
- [x] 1.6 默认行为参数选择（审核模式/重做粒度/一致性方案 Select）
- [x] 1.7 克隆按钮（POST /api/agent-configs/{id}/clone/）

## 2. AI 供应商管理

- [x] 2.1 实现 /ai-providers 页面
- [x] 2.2 按 provider_type 分 Tab（LLM/TTS/IMAGE/VIDEO）
- [x] 2.3 供应商列表（名称/健康状态/priority/操作按钮）
- [x] 2.4 供应商配置弹窗（name/base_url/api_key/rate_limit/timeout/retry/priority）
- [x] 2.5 连接测试按钮（POST /api/ai-gateway/providers/{id}/test/）
- [x] 2.6 健康状态展示（调 GET /api/ai-gateway/status/ 获取熔断器状态）

## 3. 生成控制台

- [x] 3.1 实现 /console/:playId 生成控制台页面
- [x] 3.2 Pipeline 7 步进度可视化（Step 步骤条组件）
- [x] 3.3 Episode 进度网格（每集状态徽章）
- [x] 3.4 启动生成按钮（POST 触发流水线）
- [x] 3.5 任务列表（最近 TaskRecord，状态 + 时间）
- [x] 3.6 轮询更新（每 5s GET /api/plays/{id}/ 刷新状态）

## 4. 审核界面

- [x] 4.1 审核检查点弹窗（根据暂停状态自动弹出）
- [x] 4.2 产出预览（AssetPreview 渲染待审核 Asset）
- [x] 4.3 通过按钮（POST /api/plays/{id}/approve/）
- [x] 4.4 驳回按钮（POST /api/plays/{id}/reject/ + 审核意见输入）
- [x] 4.5 修改后通过（编辑产出内容 + 提交 modifications）

## 5. 重做控制

- [x] 5.1 重做弹窗（粒度 Radio: 镜头/场景/集）
- [x] 5.2 目标选择（根据粒度显示 Shot/Scene/Episode 下拉）
- [x] 5.3 级联失效预览（展示将失效的 Asset 列表）
- [x] 5.4 确认重做按钮（POST /api/plays/{id}/redo/）

## 6. 验证

- [x] 6.1 测试 AgentConfig 编辑器（模型选择 + 降级链排序）
- [x] 6.2 测试供应商管理 + 连接测试
- [x] 6.3 测试生成控制台进度更新
- [x] 6.4 测试审核流程（通过/驳回/修改）
- [x] 6.5 测试重做流程

## 依赖关系

- 前置: frontend-foundation, frontend-common-components
- 后端依赖: backend-ai-gateway, backend-pipeline-engine API

> 2026-11-14 任务状态回填：本变更全部任务此前已随代码完成（client/组件/页面均已存在且 build 通过），tasks.md 勾选未同步，今日逐条核对现存代码后全量勾选。手测项（登录流、组件预览页、列表筛选）经 mock 模式与 tests/browser_smoke.mjs 验证；对接真实后端的项在 2026-11-03/2026-11-11 联调中验证（见 shortplayweb 前端记忆：信封解封、start 链路 6/6）。
