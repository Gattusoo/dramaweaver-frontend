# Evidence: frontend-provider-model-management

## Gate 报告：frontend-provider-model-management

**范围**：供应商模型工作台统一重做（`ProviderModelDrawer`：状态分组 + 搜索/类型筛选 + 逐行/全部添加 + 批量生命周期 + 冲突处理 + 参数摘要）、provider test 选模型回显、五类协议家族（`openai_compat` / `openai_responses` / `anthropic_messages` / `gemini_generate` / `custom`）前端消费与表单编辑、admin-only 权限边界。
**验证状态**：mock 通过 / 真实后端通过（隔离 Django + 临时 sqlite + stub Celery）/ 视觉通过。
**review**：独立 reviewer 两次复核：初次「可修后通过」（7 项 findings），修复后二次复核 **通过（无阻断）**；findings 与处置见 `test-results/review-frontend-provider-model-management.md`。
**变更文件**：`src/pages/console/ai-providers/ProviderModelDrawer.tsx`（新增，统一工作台）、`ProviderCard.tsx`、`ProviderFormModal.tsx`、`AIProviderPage.tsx`、`providers.css`；删除 `ModelDiscoveryModal.tsx`；`src/api/resources.ts`、`src/types/api.ts`、`src/types/models.ts`、`src/utils/modelBadges.ts`；`src/mock/routes.ts`、`src/mock/seed.ts`；`tests/provider_management_smoke.mjs`（新增）、`tests/provider_management_backend_smoke.mjs`（新增）、`tests/provider_management_ui_backend_smoke.mjs`（新增）、`tests/smoke_provider_management.py`（新增）、`tests/provider_badges_smoke.mjs`、`tests/provider_discovery_smoke.mjs`、`tests/index_smoke.mjs`；`scripts/smoke_mock.mjs`、`scripts/smoke_backend_runner.mjs`、`scripts/claude_hooks.mjs`；`docs/engineering/codebase-index.*`、`tests/visual-baseline.json`；change 四件套与 badges change 文档。

**契约**：
- `GET /api/ai-gateway/adapters/`：`{count:5, families:[{family,label,types,protocols:[{protocol,label,types}]}], protocols:{LLM,IMAGE,TTS,VIDEO,CUSTOM}}`；admin-only，owner 403、匿名 401。
- `GET /api/ai-gateway/providers/{id}/models/`：`source/models[{model_name,display_name,model_type,capabilities,suggested_model_type,suggested_protocol,model_type_source,confidence}]/existing/existing_models[{model_name,model_type,api_protocol,is_active}]/models_truncated`。
- `POST /api/ai-gateway/providers/{id}/models/import/`：`{models:[{model_name,model_type,api_protocol?}]}`；空→400 `selection_required`；legacy `model_names`→`warnings:["legacy_default_type"]`；冲突进 `conflicts` 不覆盖；响应 `imported/skipped/failed/conflicts/warnings`。
- `POST /api/ai-models/bulk/`：`{ids, action}`；`updated` 含请求中存在的全部 id；delete 被引用返回 `blocked[{id,references[{config_id,config_name,field}]}]`；单项删除 409 `model_in_use` + 顶层 `references`。
- `POST /api/ai-gateway/providers/{id}/test/`：`{model_id?,mode?,confirm_cost?}`；回显 `model_id/model_name/model_type/api_protocol`；IMAGE/VIDEO 无 `confirm_cost` → `requires_confirm:true`；`no_model_for_provider_type` 200 业务错误；非法 model_id → 400 `model_not_found`。
- 供应商写侧：`api_protocol` 单字段提交（不提交 `adapter_type`）；`protocol_config` 仅 `openai_compat` 合法（键仅 `models_path/chat_path/images_path/audio_path/videos_path`）；`protocol_capability_mismatch`, `protocol_conflict`, `未知的 api_protocol`；后端读写两侧归一已存储的协议名，legacy `adapter_type`（api_protocol=null）由前端本地 alias 兜底。

**测试**：
- `npm run smoke:all`：18/18 套件 PASS（529.6s，2026-12-07）；`provider_management_smoke.mjs` 61/61 PASS（2026-12-08 复跑 77.1s；含脏数据协议回退回归 + D-034 发现来源回归：openai_compat IMAGE → live、custom 家族 → static）。
- 真实后端：`npm run smoke:backend -- --test provider_management_backend_smoke.mjs --test provider_management_ui_backend_smoke.mjs --test provider_discovery_smoke` 3/3 套件 PASS（27/27 API + 5/5 浏览器 + 15/15 discovery；隔离 Django :8011，临时 sqlite，stub Celery，无付费生成）。浏览器套件实测 UI 导入 payload `fake-image-1: IMAGE + openai_compat`、真实落库、刷新后已导入、custom 属主三按钮置灰；discovery 套件实测 live/static 来源、导入后 ModelSelector、可灵/海螺提示。
- 2026-12-08 后端 D-034 最终落地（openai_compat 家族全部能力实时拉取；custom 家族仍静态）后复跑 `npm run smoke:backend -- --test provider_discovery_smoke --test provider_management_ui_backend_smoke`：2/2 套件 PASS（5/5 浏览器 + 15/15 discovery；隔离 Django :8011，无付费生成），LLM live / 可灵 custom static 来源标签与导入链路不变。
- mock 发现来源与 D-034 最终行为对齐：`src/mock/routes.ts` 按 `resolveProviderProtocol` 家族判定（openai_compat/未配置 → live；responses/anthropic/gemini 仅 LLM → live；custom → static），回归 `discover-source-openai-compat-image-live` / `discover-source-custom-family-static`。
- 视觉：`npm run visual` 16/16 截图 PASS；`npm run visual:diff` 52/52 与基线一致；抽屉截图 `test-results/visual-provider-workbench/{desktop,mobile}__drawer.png`（manifest 2/2）。
- `npm run gate:full`：tsc / lint / build / 代码索引回归 / openspec validate 全 ✓（WARN 仅存量色值与归档项；2026-12-08 复跑）。
- `npm run contract:check`：PASS（AIProvider 19/19）。
- `npm run gate -- --change frontend-provider-model-management --require-complete --require-evidence`：PASS（45/45，WARN 仅存量色值/归档项，无 FAIL；2026-12-08 复跑前已 `npm run index` 刷新索引）。
- OpenSpec：`npx openspec validate frontend-provider-model-management --type change --strict` PASS。
- 归档门禁：`bash scripts/gate_check.sh frontend-provider-model-management` 通过（gate 45/45 + contract:check + gate:full + smoke 8/8，161.2s；2026-12-08 复跑通过）。

**同类扫描**：
- 路由参数：本 change 未新增路由参数；抽屉由页面 state 控制，`provider` 快照按 id 取最新引用。
- effect：`ProviderModelDrawer` 的 `existingNames` 合并父级 models 与 discovery 的 existing 快照，导入后两侧任一刷新都不会重复出现在「可添加」；`ProviderCard` 在 `p.models` 变化时清理失效的测试模型选择，回退「自动（默认）」。
- `useRequest(manual)`：无新增 manual 请求；刷新 = 父级 provider 与 discovery 并行重拉，任一失败不提示成功。
- 并发：导入/逐行添加/全部添加/行内启停/批量操作共用 `mutationRef` 串行锁；批量只作用于当前筛选可见的选中行，footer 明示隐藏选中项不参与。
- 空态/错误态：发现失败展示 Alert 但已有模型仍可管理；各分组空态按 `viewCounts`/`allVisibleCount` 正确展示；截断提示。
- 表单 payload：`onFinish` 外无遗漏字段；`adapter_type` 仅作表单展示/归一，不进入 payload；`protocol_config` 仅 `openai_compat` 提交；发现导入每行显式提交 `api_protocol`（suggested 优先，跨能力回退 `openai_compat`）；历史脏数据（provider 默认协议不支持所选能力）也回退 `openai_compat`，回归 `drawer-import-protocol-fallback-dirty-provider`。
- 测试注册：`provider_discovery_smoke.mjs` 已注册进 `smoke_backend_runner.mjs`（`smoke_provider_discovery.py`），避免迁移后成为孤儿套件；`provider_badges_smoke.mjs` / `provider_management_smoke.mjs` 在 mock 套件中。
- 权限：admin / custom 属主 / 普通成员 / 匿名在 mock 与真实后端 smoke 均覆盖（custom 属主 403 为后端 5.6 缺口，前端置灰 + tooltip）。
- 知识时效：`docs/engineering/codebase-index.md` 已指向 `ProviderModelDrawer.tsx`；badges change 文档已从 `ModelDiscoveryModal` 迁移；change 四件套移除旧协议名断言。

**未完成 / 风险**：
- custom 属主自助发现/导入/测试：依赖后端 tasks 5.6 另立 change 解除 `IsAdminOnly`，本期前端按设计置灰（非阻塞）。
- probe 检测入口为第二期 `frontend-provider-probe-consumption`；本期仅在表单 footer 留 disabled「检测协议（第二期）」占位。
- 无用户明确批准前不 commit、不归档。

**下一步**：等待用户确认提交（一个 change 一个 commit）与归档，不在本轮自动 commit。
