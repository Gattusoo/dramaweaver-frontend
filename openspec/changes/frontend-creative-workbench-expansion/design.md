# Design: 创作工作台扩展

## D1 变更边界与对接契约

本变更纯消费：六组 API 契约以后端 `2026-11-23-backend-novel-film-workbench` 的 spec 为准（novel-workspace / novel-adaptation / script-layout / canvas-board / director-stage / timeline-editing）。后端未实施的端点本侧不做先行 mock 之外的实现；实施顺序以后端组序为前置（见 D6 分期）。

## D2 信息架构：Play 详情页 → 六模块

Play 详情页新增工作台入口区（小说 / 改编 / 剧本导出 / 画布 / 导演台 / 剪辑台）。路由：
- /plays/:id/novel（章节树+编辑器+设定库+关系图谱，标签页切换）
- /plays/:id/adapt（改编发起与进度）
- /plays/:id/canvas/:canvasId?（多画布切换）
- /plays/:id/directing/:sceneId?
- /plays/:id/editor/:compositionId?
剧本导出为既有剧本页的菜单项，不新开路由。

## D3 画布选型：React Flow

节点式画布用 React Flow（@xyflow/react）：四类自定义节点（分镜段落/定妆/资产引用/生图流），父子边用 AssetDependency 语义的后端返回数据；坐标双向同步（拖动 PATCH position，节流）。生图流节点的版本序列、画布节点内触发生成按钮走既有 generation-console 的派发状态消费模式（402/403/4003/409 错误信封统一提示）。

## D4 剪辑台：timeline 库选型

六轨时间线自研轻量实现（不引入重型视频编辑库）：轨为横向泳道 + 片段矩形（入出点/时长），拖拽排序用既有 dnd 方案；分割操作调后端 Clip 分割端点。**不做帧级预览播放器**（V1）：片段预览用资产 URL 静态展示；播放预览走导出产物。「导入自动合成」按钮消费后端一键初始态端点。

## D5 导演台：SVG 平面编辑

2D 布景平面用 SVG 自绘（不引入 2D 编辑库）：网格背景 + 机位点（扇形朝向指示）+ 角色摆位（图标）+ 运镜路径（polyline 编辑）。构图检查视图为图片 + 标注点叠加。数据形状对齐后端 DirectorScene JSON（未来 3D 升级不改前端数据层）。

## D6 实施分期（对齐后端组序）

一期（后端组 1-3 就绪后）：小说工作区 → 改编入口 → 剧本导出（串行主线，改编依赖设定库）。
二期（后端组 4-6 可并行）：画布 → 导演台 → 剪辑台（三模块互相独立，可与后端对应组并行开发、联调收口）。
每期收口含 mock 演示路径 + 浏览器手动走查记录。

## D7 既有模式复用清单

- 提案审阅：ProposalCard（改编/写设定提案直接复用，不另做卡片）
- 任务进度：GenerationConsole 的任务状态/事件轮询模式（改编断点续跑提示）
- 错误信封：api-client 统一 {code, msg, data} 处理与业务码映射（4003 冻结/402 计费/409 在跑）
- 助手 Drawer：小说工作区挂载；写设定提案落设定库审阅入口
