# 回溯验收附录：2026-12-19-frontend-assistant-tool-registry-consumption

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `1b22960`（tag `frontend-assistant-tool-registry-consumption-archived`，feat commit `1e83207`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d` 上执行（工具/市场/审核路由已随 phase1 迁移，见 §4）。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：15/15（`[x]`）。归档时 `tasks.md` 以「（证据：…）」内联记录，未写 `验收：` 行。
- 本次实际重跑：`tool_registry_smoke`（mock，40.7s）、`tool_registry_backend_smoke`（真实后端 90/90）、`smoke:all` 24 套件、`smoke:backend` 23 套件、`gate:full`、`contract:check`、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：真实后端开关关闭路径（归档时亦未重复起第二套隔离环境）、review 原文复核、真实模型供应商。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | `src/types/assistant.ts` 新增 `ToolRegistryEntry`（id/tool_name/tool_type/category/description/input_schema/handler_code?/is_verified/is_active/version/mine/installed_from/avg_rating?/rating_count?/install_count?/has_docs 等） | 类型改动、tsc | `gate:full` PASS（tsc）；`tool_registry_smoke` PASS（40.7s） | 复跑✓ |
| 1.2 | `src/api/assistant.ts` 新增 `toolApi`：list/create/update（带 `expected_version`）/remove/activate/deactivate/tryRun/marketplace（category&q）/install/rate/docs/reviews/verify/reject/revoke/submit；tsc 通过 | API 改动 | `tool_registry_smoke` PASS；`tool_registry_backend_smoke` 本次 PASS **90/90**（`retro-smoke-backend-all.log`） | 复跑✓ |
| 2.1 | 列表 + 创建表单：`tool_name/category/description/input_schema`（JSON 编辑器校验结构）/`handler_code`（创建时后端静态检查失败 400 逐字段展示错误） | mock 断言 | `tool_registry_smoke` PASS；`tool_registry_backend_smoke` 90/90（五类静态检查） | 复跑✓ |
| 2.2 | 编辑（乐观锁）：加载当前 version，PATCH 带 `expected_version`；409 时提示并刷新最新值 | mock 并发编辑分支（Alert「版本冲突：期望 1，当前 …」） | `tool_registry_smoke` PASS；`tool_registry_backend_smoke` 90/90（409） | 复跑✓ |
| 2.3 | 启停 + 试运行：activate/deactivate 带「≤60 秒生效」提示；try_run 样例 args → 展示 `{ok, result|error}`（超时/超限错误原样呈现不重试） | mock 试运行成功与沙箱失败分支 | `tool_registry_smoke` PASS；`tool_registry_backend_smoke` 90/90（try_run） | 复跑✓ |
| 2.4 | 删除：确认弹窗（关联评分与安装副本不可恢复的提示） | mock 删除后列表刷新（ConfirmDialog 文案） | `tool_registry_smoke` PASS | 复跑✓ |
| 3.1 | 市场列表：分类过滤 + 关键词搜索；展示 `avg_rating`（两位小数）/`rating_count`/`install_count`/`has_docs`；点开详情渲染 docs Markdown（`GET /{id}/docs/`） | mock 市场浏览 | `tool_registry_smoke` PASS | 复跑✓ |
| 3.2 | 安装流：`POST /{id}/marketplace/install/`；`{installed:true}` 提示「已安装副本」并引导激活；`{installed:false,id}` 提示「已安装过」；409（副本名占用）提示 | mock 安装流 | `tool_registry_smoke` PASS；`tool_registry_backend_smoke` 90/90（复制式安装） | 复跑✓ |
| 3.3 | 评分：1-5 星 + 评论（≤200，可置空撤评）；自评 400 / 不可见 404 分流提示；`my_rating` 回显当前值 | mock 评分 upsert（评分后均分 4.67） | `tool_registry_smoke` PASS；`tool_registry_backend_smoke` 90/90（3.3 已收口） | 复跑✓ |
| 4.1 | 审核队列：`GET /api/assistant/tools/reviews/`（附送审时间与附注）；verify（note 可选）/reject（note 必填）/revoke（note 必填）均带提交确认（审计提示） | mock 审核断言 | `tool_registry_smoke` PASS；`tool_registry_backend_smoke` 90/90（审核流） | 复跑✓ |
| 4.2 | 驳回原因可见性：作者视角工具详情显示 `review_action`/`review_note`（最新驳回原因）；非作者不可见 | mock 两种视角对照 | `tool_registry_smoke` PASS；`tool_registry_backend_smoke` 90/90（4.2 已收口，后端 `show_review_note`） | 复跑✓ |
| 5.1 | `src/components/assistant/labels.ts`：`toolLabel` 补 `chain_tools`（「链式调用工具」）、`web_fetch`（「抓取网页资料」）、`pipeline_status`/`pipeline_next_steps` 等 | labels 改动 | `tool_registry_smoke` PASS；`gate:full` PASS（tsc） | 复跑✓ |
| 5.2 | `src/mock`：tools CRUD/try_run/marketplace/install/rate/docs/reviews 全套路由（开关关闭空态、`expected_version` 409、自评 400、非作者源码不回显） | `src/mock/tools.ts` 改动 | `tool_registry_smoke` PASS（40.7s） | 复跑✓ |
| 5.3 | 静态门：`tsc -b` / `npm run lint` / `npm run build` 全通过；`openspec validate` 通过 | 静态门通过 | 2026-12-25/26 `gate:full` PASS、`npm run lint` 0/0、`openspec validate --all` 38/0 | 复跑✓ |
| 5.4 | 真实后端联调（需后端开 `ENABLE_TOOL_REGISTRY`）：创建→试运行→送审→verify→市场可见→安装→评分→对话中调用链路全走通；记录契约差异 | 归档 evidence：2026-12-19 后端归档后最终复跑隔离 Django + 临时 sqlite + 临时 MEDIA_ROOT + stub Celery，**90/90**（5 条原 `KNOWN_GAP` 转正向断言） | 2026-12-25 `smoke:backend` 全量中 `tool_registry_backend_smoke` PASS **90/90**（`retro-smoke-backend-all.log` / `smoke-backend.jsonl`） | 复跑✓ |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke:all` | `tool_registry_smoke` PASS（40.7s）；24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `npm run smoke:backend`（全量 23 套件） | `tool_registry_backend_smoke` 90/90 PASS（`approval_backend_smoke` 首跑失败、修 seeder 后单跑 79/79，见 §4） | `test-results/retro-smoke-backend-all.log`、`test-results/observability/smoke-backend.jsonl` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + `visual:diff` PASS | `test-results/retro-ia-visual-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **路由迁移**：`frontend-ia-project-shell-phase1` 将 `/assistant/tools` → `/settings?tab=tools&sub=mine`、`/assistant/tools/marketplace` → `/settings?tab=tools&sub=marketplace`、`/assistant/tools/reviews` → `/admin?tab=tool-reviews`；`tool_registry_smoke` 本次 PASS，说明页面迁移后交互未回归（具体断言 URL 未逐条重读）。
2. **3.3 / 4.2 收口（2026-12-18）**：后端 `2026-12-18-backend-frontend-alignment-gaps` 补齐 `request` 上下文与 `show_review_note`，原 5 条 known-gap 转正向断言；本次 90/90 PASS。
3. **后端仍无 `GET /tools/{id}/` 详情（405）**：不影响 4.2（作者/管理员通过 list 读取 `review_action`/`review_note`），保留为契约差异。
4. **真实后端开关关闭路径未重复起第二套隔离环境**：由后端单测 + mock 空态覆盖；真实模型供应商未验证。
5. **测试夹具与既有风险**：seeder 将 `MESSAGE_RPM` 调高到 1000（仅隔离进程内生效）；runner `taskkill /F` 导致 seeder `TemporaryDirectory` 清理不执行（同类 seeder 共有，pre-existing）。