# Tasks: 工具注册表与市场前端消费

## 1. 类型与 API

- [x] 1.1 `src/types/assistant.ts`：新增 `ToolRegistryEntry`（id/tool_name/tool_type/category/description/input_schema/handler_code?/is_verified/is_active/version/mine/installed_from/avg_rating?/rating_count?/install_count?/has_docs?/my_rating?/review_action?/review_note?/created_at/updated_at）、`MarketplaceTool`（同构 + install_count/has_docs）、`ToolTryRunResult`（ok/result?/error?）、`ToolListResponse` / `MarketplaceResponse` / `ToolReviewQueueResponse` / `ToolInstallResult` / `ToolRateResult` / `ToolDocsResponse`；验证：`npx tsc -b` 通过（另含 `ToolCreatePayload` / `ToolUpdatePayload`（expected_version））
- [x] 1.2 `src/api/assistant.ts` 新增 `toolApi`：list/create/update（带 `expected_version`）/remove/activate/deactivate/tryRun/marketplace（category&q 过滤）/install/rate/docs/reviews/verify/reject/revoke/submit；验证：`npx tsc -b` 通过（试运行路径按 views.py 为 `POST /{id}/try_run/`，不是 proposal 写的 `/try/`）

## 2. 我的工具页

- [x] 2.1 列表 + 创建表单：tool_name/category/description/input_schema（JSON 编辑器，校验 schema 结构）/handler_code（代码编辑器，创建时后端静态检查失败 400 逐字段展示错误）；验证：mock 下创建成功与校验失败双路径（新建 Modal；客户端先校验 JSON 对象，服务端 400 detail 以 Alert 展示且 Modal 不关闭；服务端覆盖重名/非法名/非白名单 import/缺 run/required 未声明五类 400）
- [x] 2.2 编辑（乐观锁）：加载当前 version，PATCH 带 `expected_version`；409 时提示并刷新最新值；验证：mock 并发编辑分支（API 409；UI 保存冲突后 Alert 显示「版本冲突：期望 1，当前 2」并回填最新描述/版本；管理员编辑他人条目时源码留空表示保留）
- [x] 2.3 启停 + 试运行：activate/deactivate 带「≤60 秒生效」提示；try_run 样例 args 输入 → 展示 `{ok, result|error}`（超时/超限错误原样呈现不重试）；验证：mock 试运行成功与沙箱失败双路径（成功展示 result JSON；沙箱失败 HTTP 200 `{ok:false,error}` 显示「确定性错误，不会自动重试」）
- [x] 2.4 删除：确认弹窗（关联评分与安装副本不可恢复的提示）；验证：mock 删除后列表刷新（ConfirmDialog 明示评分/日志不可恢复、安装副本保留但不再与源关联）

## 3. 工具市场页

- [x] 3.1 市场列表：分类过滤 + 关键词搜索；每条展示 avg_rating（两位小数）/rating_count/install_count/has_docs 标记；点开详情渲染 docs Markdown（`GET /{id}/docs/`）；验证：mock 市场浏览（`4.50` + 2 人评分 + 已安装 1 次 + 含参数文档；搜索 q、分类精确过滤；`src/components/ui/Markdown.tsx` 安全渲染标题/表格/代码，无 `dangerouslySetInnerHTML`，文档不含源码）
- [x] 3.2 安装流：安装按钮 → `POST /{id}/marketplace/install/`；`{installed: true}` 提示「已安装副本」并引导去我的工具激活；`{installed: false, id}` 提示「已安装过」；409（副本名占用）提示改名；验证：mock 幂等分支（首次 installed=true 且安装数 +1；重复 installed=false；预置同名副本后 409 文案含「改名后再安装」）
- [ ] 3.3 评分：1-5 星 + 评论（≤200，可置空撤评）；自评 400 / 不可见 404 分流提示；`my_rating` 回显当前值；验证：mock 评分 upsert（评分后均分 4.67、我的评分 Tag；自评 400 与不可见 404 经 API 断言；Rate `allowClear=false` 防止 0 星提交）——**blocked（后端契约缺口）**：真实后端 marketplace/list 序列化上下文不带 `request`，`my_rating` 恒 null，刷新后「我的评分」Tag 不显示（2026-12-17 真实后端确认）。owner：后端 `AssistantToolViewSet` 的 list/marketplace 序列化传 `request`（或显式回显 `my_rating`）。下次验收：真实后端 rate 后 GET marketplace 的 `my_rating` 等于本次评分。

## 4. 审核工作台（平台管理员）

- [x] 4.1 审核队列：`GET /api/assistant/tools/reviews/` 列表（附送审时间与附注）；verify（note 可选）/reject（note 必填）/revoke（note 必填）三个动作，全部带提交确认（审计提示）；验证：mock 审核流转（队列展示送审说明；验证后移出队列；驳回/下架空原因被拦截；下架已上架工具后市场消失；「已上架」Tab 提供 revoke 入口）
- [ ] 4.2 驳回原因可见性：作者视角的工具详情显示 `review_action`/`review_note`（最新驳回原因）；非作者不可见；验证：mock 两种视角对照（作者/管理员列表回显「审核意见」；非管理员看不到他人未验证条目，天然不泄露）。**blocked（后端契约缺口）**：`AssistantToolViewSet` 没有 retrieve 端点，list 也未传 `show_review_note`，真实后端作者无法读到历史驳回原因（2026-12-17 真实后端确认）。owner：后端 list/retrieve 传 `show_review_note`（作者/管理员）。下次验收：真实后端驳回后作者 GET list 得到 `review_action`/`review_note`；届时删除真实后端套件中的 `known-gap-reject-note-hidden-in-author-list` 并改正向断言。

## 5. 对话流标注与 mock

- [x] 5.1 `src/components/assistant/labels.ts`：`toolLabel` 补 `chain_tools`（「链式调用工具」）、`web_fetch`（「抓取网页资料」）、`pipeline_status`/`pipeline_next_steps`（「查看流水线状态」/「给出下一步建议」）、`inspiration_save`/`inspiration_search`/`inspiration_recommend`（灵感库三件套）、`memory_record_save`/`memory_record_search`（结构化记忆）、`list_skills`/`load_skill`（检索技能库）、`analyze_generated_image`（分析生成图片）、`story_asset_read`/`story_asset_search_chapters`/`story_asset_propose`（小说设定三件套）、`propose_multiple`（拟定多方案）；未知名兜底按 category 给通用短语（`rememberToolCategories` 登记 + 第三参显式分类；`__u` 副本回落「调用已安装工具」）；验证：mock 触发各工具事件渲染中文短语（labels 单测：10 个新工具名 + 分类兜底 + 已安装副本）
- [x] 5.2 `src/mock`：tools CRUD/try_run/marketplace/install/rate/docs/reviews 全套路由（开关关闭空态、expected_version 409、自评 400、非作者源码不回显）；验证：mock 演示全流程（`src/mock/tools.ts`；localStorage `sp-mock-tool-registry=off` 空态；列表只回作者源码；审核日志与驳回原因按作者/管理员回显）
- [x] 5.3 静态门：`npx tsc -b` / `npm run lint` / `npm run build` 全通过；`openspec validate` 通过
- [x] 5.4 真实后端联调（需后端开 `ENABLE_TOOL_REGISTRY`）：创建→试运行→送审→verify→市场可见→安装→评分→对话中调用链路全走通；记录契约差异——证据：`tests/smoke_tools.py` + `tests/tool_registry_backend_smoke.mjs` **90/90 passed**（2026-12-17，`npm run smoke:backend -- --test tool_registry_backend_smoke`，日志 `test-results/smoke-tools-backend.log`）；契约差异见 `evidence.md`
  - 已核对的契约差异（2026-11-25，对照 views.py/serializers.py，未改后端）：
    1. 试运行路径是 `/try_run/`；proposal 的 `/try/` 不存在。
    2. 沙箱失败返回 HTTP 200 `{ok:false,error}`（不是 4xx/5xx）。
    3. 后端没有 `GET /tools/{id}/` 详情；list 不传 `show_review_note`，作者的驳回原因目前无法经 REST 读取（API.md 的「详情」表述与实现不符）。
    4. list 的序列化上下文 `is_admin=False`：管理员列表也只对本人条目回 `handler_code`；前端已支持「管理员编辑他人条目时源码留空=保留」。
    5. 市场 `avg_rating` 为两位小数字符串或 null；`has_docs` 仅表示 input_schema 为非空对象（后端 `bool(input_schema)`，不要求有 properties），不代表文档端点不可用。
  - 真实后端确认（2026-12-17）：list/marketplace 的手工序列化上下文不带 `request`，`mine` 恒 false、`my_rating` 恒 null；3.3/4.2 的用户可见展示因此仍 blocked（见对应任务），其余联调项由 5.4 证据覆盖。

## 验证记录

- 2026-11-25：`tests/tool_registry_smoke.mjs` **41/41 passed**（mock + Edge headless）：列表作者/管理员可见性、创建客户端 JSON 与服务端五类 400、试运行成功/沙箱失败/args 400、乐观锁 API 409 与 UI 冲突回填、启停 ≤60s、送审→审核队列→验证→下架/驳回（原因必填）、驳回原因回显、市场聚合/文档 Markdown/搜索/分类、复制式安装幂等与 409、评分 upsert/自评 400/不可见 404、工具名中文标注与分类兜底、非管理员审核页 403/只读/自评禁用、开关关闭空态。
- 回归：`local_workbench_smoke` 31/31、`asset_optimization_smoke` 24/24、`learning_smoke` 17/17、`correctness_smoke` 11/11、`mock_409_smoke` 10/10、`assistant_smoke` 13/13、`harness_smoke` 23/23。
- `npx tsc -b` exit 0；`npm run lint` 0 error（仅既有类别 warning）；`npm run build` ✓；`npx openspec validate --all` 34 passed / 0 failed。
- 顺带修复 `tests/correctness_smoke.mjs` 的 Vite `?t=` 双实例问题（加载已挂载的 `/src/api/assistant.ts` 实例后再注入失败）。
