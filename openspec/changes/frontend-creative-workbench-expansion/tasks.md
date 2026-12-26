# Tasks: 创作工作台扩展（消费 backend-novel-film-workbench）

> 验收口径（2026-12-25 补）：每条顶层任务至少一条可判定的 `验收：`（命令/断言/截图/真实后端记录）；三态口径为 mock 验证 / 真实后端验证 / 未验证；blocked 写明原因 + owner + 下次验收条件；`[x]` 必须有仓库内证据。
> 契约基准：后端 `2026-11-23-backend-novel-film-workbench`（已归档，`openspec/specs/creation/*` 与 `openspec/specs/production/*`）；端点与字段以实现时只读复核为准。

## 0. 基建

- [ ] 0.1 src/types 新增六组类型（novel/adapt/script-export/canvas/directing/timeline，对齐后端序列化器）
  - 验收：`npx tsc -b` 通过；六组类型字段与后端 `2026-11-23-backend-novel-film-workbench` 序列化器逐项对应（novel：Novel/NovelVolume/NovelChapter/ChapterSnapshot/StoryAsset/EntityRelation；adapt：改编任务与 `EPISODE_SCRIPT` 提案 payload；script export：三格式/历史版本；canvas：Canvas/CanvasNode 含坐标与 versions；director：DirectorScene/DirectorElement/ShotDirecting 含 composition_notes/reference_frames；timeline：Composition/Track/Clip 含 parent 与资产六元组版本引用），差异记录进 3.2 联调清单。
- [ ] 0.2 src/api 新增六组客户端；mock 层补六组路由（演示路径：小说→改编→画布→导演台→剪辑全流程可 mock 走通）
  - 验收：`npx tsc -b` 通过；六组 API 端点与方法同后端（novels/novel-volumes/novel-chapters/chapter-snapshots/story-assets/entity-relations、POST /api/plays/{id}/novel/adapt/、GET /api/plays/{id}/script/export/ 用 `fmt` 非 `format`、canvases/canvas-nodes、director-scenes/director-elements/shot-directing、compositions/tracks/clips）；mock 字段同真实序列化器、权限（viewer 403 / 非成员 404 / 冻结 4003）同后端；`tests/creative_workbench_smoke.mjs`（登记 `scripts/smoke_mock.mjs` 的 `ALL_MOCK_TESTS`）在 mock 下走通 小说→改编→画布→导演台→剪辑 全流程，`npm run smoke -- --test creative_workbench_smoke` 通过。
- [ ] 0.3 Play 详情页新增六模块入口区 + 路由注册（design D2）
  - 验收：Play 详情页渲染六模块入口（小说/改编/剧本导出/画布/导演台/剪辑台）；mock 冒烟断言 `/plays/:id/novel`、`/plays/:id/adapt`、`/plays/:id/canvas/:canvasId?`、`/plays/:id/directing/:sceneId?`、`/plays/:id/editor/:compositionId?` 直达可达，剧本导出打开既有剧本页导出菜单；非读成员入口不可见、直达 404；`npm run visual` 桌面 1440×900 + 移动 390×844 截图入 manifest。

## 1. 一期主线（依赖后端组 1-3）

- [ ] 1.1 小说工作区-卷章树：树导航 + 章节切换 + 新建/删除（软删提示）
  - 验收：mock 冒烟断言卷→章节两级树渲染、章节切换正文更新、新建/删除章节后树即时更新；删除走软删并提示（被改编引用的章节显示引用计数提示）；viewer 无写入口、非成员 404；真实后端 CRUD/权限见 3.3。
- [ ] 1.2 章节编辑器：自动保存（防抖+状态指示）+ 版本快照列表/回看 + 大纲锚点双向跳转
  - 验收：mock 冒烟断言输入停顿后防抖触发保存并显示保存状态指示、无需手动保存；快照列表可打开历史版本正文全文；大纲锚点点击定位到正文字符区间且正文选区可反向定位大纲节点；刷新后正文保留；真实后端快照生成见 3.3。
- [ ] 1.3 设定库页：五类资产列表/筛选 + 类型化动态表单 + 人物绑定角色选择器
  - 验收：mock 冒烟断言人物/势力/技能/伏笔/地点五类列表与类型筛选、新建/编辑表单按类型字段动态渲染、校验错误定位到字段；人物资产可绑定既有角色并回显；viewer 403、非成员 404 与后端一致。
- [ ] 1.4 关系图谱视图：节点边可视化 + 章节时点过滤 + 演变事件点开
  - 验收：mock 冒烟断言图谱渲染节点与关系边；切换第 N 章时点后仅显示截至该章生效的关系边与事件（对齐后端 graph 过滤语义）；演变事件按时间序可点开；无关系时显示空态不报错。
- [ ] 1.5 助手联动：小说工作区挂助手 Drawer + 写设定提案在设定库页审阅应用
  - 验收：mock 冒烟断言小说工作区挂载既有助手 Drawer；`story_asset_propose` 产出 `STORY_ASSET` 提案后设定库页出现待审阅卡片（复用 ProposalCard），应用后资产入列表；真实后端工具调用与提案闸见 3.3。
- [ ] 1.6 改编页：章节范围选择 + 发起 + 分块进度 + 断点续跑重试
  - 验收：mock 冒烟断言单章/多章/整卷范围选择与发起；进度视图展示分块状态，模拟第 4 块失败时保留前 3 块并显示失败块与续跑按钮，重试走 resume 语义；无小说 400、冻结 4003、在跑 409 按业务码提示；真实后端见 3.3。
- [ ] 1.7 改编提案审阅：ProposalCard 复用 + 已有剧集覆盖二次确认 + 设定注入标注链接
  - 验收：mock 冒烟断言提案以既有 ProposalCard 呈现场次/对白/动作 diff 且应用/丢弃可用；目标剧集已有内容时先弹覆盖影响二次确认框，确认后才带 `confirm_overwrite` 提交；设定注入标注可点开对应设定资产；真实后端见 3.3。
- [ ] 1.8 剧本页导出菜单：格式/版本选择 + 文件流下载 + 错误信封提示
  - 验收：mock 冒烟断言导出菜单提供 fountain/txt/pdf 与当前/历史版本选择，请求参数用 `fmt` 与 `script_version_id`，响应按文件流下载（不包 JSON 信封）；错误信封按业务码统一提示不静默；非读成员入口不可见；真实后端三格式/历史版本内容见 3.3。
- [ ] 1.9 一期收口：mock 演示走查 + 浏览器手动验证记录（小说→改编→剧本导出）
  - 验收：`npm run smoke -- --test creative_workbench_smoke` 走通 小说→改编→剧本导出 主流程并全绿（日志落 `test-results/`）；浏览器手动走查记录（步骤 + 截图路径）写入本 change `evidence.md`；`npm run visual` 一期页面截图入 manifest。

## 2. 二期模块（依赖后端组 4-6，可并行）

- [ ] 2.1 引入 @xyflow/react；画布页骨架：多画布切换 + 四类节点卡片 + 父子连线
  - 验收：`package.json` 依赖含 `@xyflow/react`；mock 冒烟断言多画布切换、分镜段落/角色定妆/资产引用/生图流四类节点卡片渲染与父子连线；节点锚类型校验与后端一致（分镜段落→场景、定妆→角色、资产引用/生图流→资产）。
- [ ] 2.2 画布交互：节点拖动节流 PATCH 持久化 + 节点新建/删除
  - 验收：mock 冒烟断言拖动节点停顿后触发节流 PATCH（非逐帧请求）、刷新后坐标保持；节点新建/删除即时更新；跨画布父/非法锚被拒并提示；viewer 无写入口、403 与后端一致。
- [ ] 2.3 节点生成触发：派发状态 + 402/4003/409 业务码统一提示 + 任务控制台跳转
  - 验收：mock 冒烟断言节点内触发生成调用 `POST /api/canvas-nodes/{id}/generate/` 语义；402 计费、4003 冻结、409 在跑按错误信封业务码统一提示且冻结/计费不静默；409 提供跳转任务控制台入口；`skipped: already_ready|in_progress` 明示；真实后端派发闸见 3.3。
- [ ] 2.4 生图流版本序列侧栏：缩略图/当前标记/历史切换
  - 验收：mock 冒烟断言版本序列侧栏按 `versions`（新→旧，含 SUPERSEDED）展示缩略图与当前版本标记；切换历史版本后节点展示该版本并标明查看历史（非当前版本）；无版本空态不报错。
- [ ] 2.5 导演台-SVG 平面编辑：网格 + 机位（拖动/朝向）+ 摆位 + 运镜路径，自动保存
  - 验收：mock 冒烟断言 SVG 网格、机位点拖动与朝向调整、角色摆位拖动、运镜 polyline 编辑（`[[x,y],...]` 形状）；停顿自动保存 PATCH，重新进入页面位置与朝向保持；非法元素（摆位未引角色/跨剧 scene）提示与后端一致。
- [ ] 2.6 镜头绑定面板 + 绑定列表 + 视角描述展示
  - 验收：mock 冒烟断言绑定机位到镜头后绑定列表即时更新、镜头卡片展示后端 `describe()` 视角描述；解绑后描述消失；重复绑定或非 CAMERA 槽 400 提示；viewer 403 与后端一致。
- [ ] 2.7 构图检查视图：图片 + 标注点叠加 + 标注保存 + 重生成入口
  - 验收：mock 冒烟断言预览/生成图叠加标注点与备注，保存走 `POST /api/shot-directing/{id}/composition-check/` 语义（append 追加与覆盖两档）；点击重生成走既有派发闸提示且标注保留供对比；无预览图时显示空态不报错。
- [ ] 2.8 剪辑台-六轨时间线：泳道 + 片段矩形 + 拖拽排序 + 分割操作
  - 验收：mock 冒烟断言视频/叠加/对白/音效/音乐/字幕六轨泳道与片段矩形（入出点/时长）；同轨拖拽排序保存，跨轨按轨类型允许或拒绝；分割走 `POST /api/compositions/{id}/clips/split/` 语义，两段父链完整且同轨后续序顺延。
- [ ] 2.9 剪辑台-字幕轨：SRT 产物引用 + 手工字幕
  - 验收：mock 冒烟断言字幕轨片段可引用既有 SRT 产物或创建手工字幕文本；二选一校验（同时填或都不填提示）；非字幕轨必引素材；编辑保存后刷新保持。
- [ ] 2.10 导入自动合成一键初始态 + 素材版本切换
  - 验收：mock 冒烟断言「导入自动合成」走 `POST /api/compositions/import/` 语义（episode_id 取最新 READY VIDEO；同来源重复导入幂等返回既有工程）；六轨一次铺满（视频=镜头 IMAGE、对白=镜头 AUDIO、字幕=对白文本、音乐=已授权 BGM，未授权 BGM 不上轨）；片段切换素材历史版本走 `POST /api/clips/{id}/switch-version/` 六元组匹配并保留父链；冻结 4003 提示。
- [ ] 2.11 导出流程：校验错误明细列表（点击定位片段）+ 导出任务状态 + 产物下载
  - 验收：mock 冒烟断言导出前校验返回 `empty_reference`/`asset_unavailable`/`out_of_bounds` 明细列表并阻断导出，点击错误项定位到对应片段；校验通过后展示导出任务状态（`TIMELINE_EXPORT`），完成后提供产物下载；在跑 409、冻结 4003 按业务码提示；真实后端渲染产物见 3.3。
- [ ] 2.12 二期收口：mock 演示走查 + 浏览器手动验证记录（画布生成→导演台→剪辑导出）
  - 验收：`npm run smoke -- --test creative_workbench_smoke` 走通 画布生成→导演台→剪辑导出 主流程并全绿（日志落 `test-results/`）；浏览器手动走查记录（步骤 + 截图路径）写入本 change `evidence.md`；`npm run visual` 二期页面截图入 manifest。

## 3. 收尾

- [ ] 3.1 六模块入口在 mock 模式全可达；错误信封业务码映射单测
  - 验收：mock 冒烟断言六模块入口全可达且无 404/空白页；错误信封业务码映射断言（402 计费 / 4003 冻结 / 409 在跑 / 403 / 404 及文案）由 `tests/creative_workbench_smoke.mjs` 或独立 node 断言脚本覆盖并通过。
- [ ] 3.2 openspec validate --strict 通过；与后端变更联调清单（契约字段差异记录）
  - 验收：`npx openspec validate frontend-creative-workbench-expansion --strict` 与 `npx openspec validate --all`（0 failed）通过；与后端变更联调清单（六组端点/字段差异与处理结论）写入本 change `evidence.md` 或 `docs/engineering/reference/backend-frontend-alignment.md`。
- [ ] 3.3 真实后端联调验收：六组 API 在隔离 Django + 非 mock Vite 下走通 小说→改编→剧本导出 与 画布→导演台→剪辑导出 两条主线
  - 验收：新增 `tests/creative_workbench_backend_smoke.mjs` + seeder `tests/smoke_creative_workbench.py` 并登记 `scripts/smoke_backend_runner.mjs` 的 `SUITES`；隔离 Django（临时 sqlite、外部 LLM/媒体网关 stub、不碰真实 DB、不触发付费生成）+ 非 mock Vite 下断言：novel 卷章/快照/设定/关系过滤、adapt 发起→进度→提案应用（含覆盖确认）、script export 三格式文件流、canvas 节点 CRUD/版本序列、director 绑定/构图标注、timeline 导入/分割/校验阻断/导出，以及 viewer 403/非成员 404 与 402/4003/409 业务码；`npm run smoke:backend -- --test creative_workbench_backend_smoke` 通过，日志落 `test-results/` 并追加 `test-results/observability/smoke-backend.jsonl`。
