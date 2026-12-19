# Proposal: 工具注册表与市场前端消费

## Why

后端 `2026-11-20-backend-tool-registry-sandbox` 与 `2026-11-21-backend-tool-marketplace` 已归档：ToolRegistry 沙箱自定义工具（创建/启停/试运行/评分/文档）、市场目录（verified OFFICIAL 列表/复制式安装）、审核流（submit/verify/reject/revoke + 审核队列）、`chain_tools` 与 `web_fetch` 内置工具。前端零封装零页面——用户无法创建与管理自定义工具，市场与审核流对管理员不可用，新工具名（`chain_tools` 等）在对话流中会退化为「执行操作」。

## What Changes

- **我的工具页**：`GET/POST/PATCH/DELETE /api/assistant/tools/`——列表（普通用户=自己的 + verified OFFICIAL；管理员全部）、创建（tool_name/category/description/input_schema/handler_code，创建即静态检查失败 400 逐项展示）、编辑（乐观锁 `expected_version` 409 提示）、启停（activate/deactivate，延迟 ≤60s 生效提示）、试运行（`POST /{id}/try/` 样例入参 → `{ok, result|error}`）、删除
- **工具市场页**：`GET /api/assistant/tools/marketplace/?category=&q=`（verified OFFICIAL 目录，附 avg_rating/rating_count/install_count/has_docs）；安装 `POST /{id}/marketplace/install/`（复制式，响应 `{installed, id}` 幂等提示）；评分 `POST /{id}/rate/`（1-5 星 + 评论 ≤200，作者不可自评）；文档 `GET /{id}/docs/`（Markdown 渲染）
- **审核工作台（平台管理员）**：审核队列 `GET /api/assistant/tools/reviews/`（最新动作 SUBMIT 且其后无终审的条目）；verify（带 note）/ reject（note 必填）/ revoke（note 必填，下架已 verified）；全部动作落审计的提交前确认
- **开关降级**：`GET /api/assistant/tools/` 返回 `{tools: [], enabled: false}`（开关 `ENABLE_TOOL_REGISTRY` 关闭）时页面显示「未启用」空态；`web_fetch` 类内置工具不在此页管理
- **对话流工具名标注**：`toolLabel` 补 `chain_tools`（链式调用工具）、`web_fetch`（抓取网页资料）、注册表工具的通用兜底（未知名不退化为「执行操作」，按 category 映射）
- **类型、API 与 mock**：`ToolRegistryEntry` / `MarketplaceTool` / `ToolRating` 类型、`assistantApi` 扩展、mock 路由（含 expected_version 409、自评 400、市场空态、审核流转）

## Non-goals

- 不做沙箱安全（后端 `python -I` 子进程隔离已交付；Windows 无 RLIMIT 属后端事实，前端不承诺内存隔离）
- 不做跨机市场同步/社区联网（企业扩展期）
- 不做 `web_fetch` 白名单配置界面（`WEB_FETCH_ALLOWED_HOSTS` 属后端 env）
- 不在 `toolLabel` 虚构工具语义——未知名按 category 给通用中文短语

## Capabilities

### New Capabilities

- `frontend/assistant-tool-registry-consumption`：我的工具管理、市场安装与评分、审核工作台、对话流工具标注。

## Impact

- **前端**：`src/types/assistant.ts`、`src/api/assistant.ts`、新增我的工具页 + 市场页 + 审核工作台（管理区）、`src/components/assistant/labels.ts`、`src/mock/*`、路由与导航
- **后端参考**：`ShortPlayGenerating/docs/API.md`「工具注册表」646-727 行；`apps/creation/assistant/views.py`（AssistantToolViewSet + marketplace/install/rate/docs 1353-1436 + reviews 1333）
- **联调开关**：全部能力需 `ENABLE_TOOL_REGISTRY` 开启；审核动作需平台管理员身份
- **依赖**：审核工作台的「平台管理员」判断依赖 `frontend-play-membership-consumption` 1.x 的 `is_platform_admin` 语义——先落地该变更或临时以现有 admin 判断对接（mock 不受影响）
