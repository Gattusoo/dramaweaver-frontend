# 回溯验收附录：2026-12-09-frontend-provider-model-badges

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `a350f0d`（tag `frontend-provider-model-badges-archived`，feat commit `893b52f`，spec delta `frontend`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：14/14（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`model_badges_smoke`（mock，1.5s）、`provider_badges_smoke`（mock，5.3s）、`provider_discovery_smoke`（真实后端 23/23）、`smoke:all` 24 套件、全量视觉 `--full` 62/62 + 基线 diff、`gate:full`、`contract:check`、`openspec validate --all` 38/0。
- 本次未重跑：review 原文复核、`/ai-providers` 专属标签截图（当前路由已迁移至 `/settings?tab=providers` / `/admin?tab=ai-providers`，见 §4）、后端交接目录（只读仓库外）核对。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 新增 `src/utils/modelBadges.ts`：类型 / 多模态 / 免费 / 上下文；显式字段才展示，零价不推断免费 | `model_badges_smoke` 14/14；`npm run smoke` 8/8 | `model_badges_smoke` 本次 PASS（1.5s，`retro-smoke-all.log`）；只读核对 `src/utils/modelBadges.ts` 存在（后续 import 组织变动未改语义） | 复跑✓ |
| 1.2 | `ProviderCard` 模型 chip 内联标签；类型标签仅在模型类型与供应商类型不同时展示 | `ProviderCard.tsx` 使用 `modelBadges(m, { showType: m.model_type !== p.provider_type })`；截图 | `provider_badges_smoke` 本次 PASS（5.3s，`retro-smoke-all.log`） | 复跑✓ |
| 1.3 | `ProviderModelDrawer`（原 `ModelDiscoveryModal`）模型行展示标签；类型标签保留，标签不重复类型 | `provider_badges_smoke` `drawer-multimodal` / `drawer-context` / `drawer-type-label-zh` / `drawer-has-add-sections` | `provider_badges_smoke` PASS（含抽屉相关断言） | 复跑✓ |
| 1.4 | `providers.css` 新增 `.sp-prov__badge*` 仅用 `--sp-color-*` 令牌，不新增十六进制/rgba | 样式改动、无新增原始色值 | `npm run gate` PASS：原始颜色 0 绕过 / 0 文件、token mismatches 0（`retro-gate-2026-12-26.log`） | 复跑✓ |
| 2.1 | `src/mock/seed.ts` 为部分模型补充 `supports_vision` / `context_window` / `is_free` / `cost_config`（GPT-4o 多模态+128K、DeepSeek-V3 128K、Qwen-Max 32.8K、SD-XL `is_free`、Flux/Kling `cost_config`） | seed 改动清单 | `model_badges_smoke` / `provider_badges_smoke` PASS（断言依赖这些种子） | 复跑✓（间接） |
| 2.2 | `src/mock/routes.ts` 发现结果返回 `capabilities` / `cost_config`，导入时保留元数据（`MODEL_CATALOG_META`） | `MODEL_CATALOG_META` 用于 GET models 与 import；弹窗显示 GPT-4o 标签 | `provider_badges_smoke` PASS；`provider_badges_smoke.mjs` 已随 `only-export-components-strict` 更新动态导入路径 | 复跑✓ |
| 2.3 | 确认 mock 字段只使用真实序列化器已有的 `capabilities` / `cost_config` 自由 JSON，不新增顶层字段 | `ProviderModelOption` 未改；`AIModelSerializer` 字段未变 | `npm run contract:check` PASS（AIProvider 19/19，`retro-ia-contract.log`） | 复跑✓ |
| 3.1 | 新增 `tests/model_badges_smoke.mjs` 并加入 `scripts/smoke_mock.mjs` 核心套件；覆盖零价不免费、上下文缺省/0/非法不展示 | 核心套件通过；新增用例 | `model_badges_smoke` PASS（1.5s）；已在 `CORE_TESTS` 名单（`scripts/smoke_mock.mjs:36`） | 复跑✓ |
| 3.2 | 新增 `tests/provider_badges_smoke.mjs`，验证 mock 页面正例；2026-12-07 抽屉迁移后断言为 `drawer-multimodal` 等 | 2 套件 PASS 2/2 | `provider_badges_smoke` PASS（5.3s） | 复跑✓ |
| 3.3 | `npm run smoke` 通过 | PASS 8/8（157.0s） | `smoke:all` 24 套件全通过（含补跑，见 §3） | 复跑✓ |
| 3.4 | `npm run gate:full` 通过 | 类型检查/lint/build/openspec validate 全通过 | 2026-12-25 `npm run gate:full` PASS（`retro-ia-gate-full.log`） | 复跑✓ |
| 3.5 | 视觉审计：`/ai-providers` 桌面 + 移动截图，含 LLM 与 IMAGE 标签 | `visual-provider-badges/`、`visual-provider-badges-image/`、`visual-provider-badges-full/` 截图 | 全量视觉 `--full` 62/62 + 基线 diff PASS（当前 `/ai-providers` 已重定向；供应商页在 `/settings?tab=providers` 与 `/admin?tab=ai-providers` 中覆盖，见 §4） | 复跑✓（全路由） |
| 3.6 | 隔离真实后端：显式元数据正例（多模态/免费/128K）与缺省元数据负例均验证通过 | `provider_discovery_smoke` 23/23（隔离 Django、临时 sqlite、stub Celery） | 2026-12-25 `smoke:backend` 全量中 `provider_discovery_smoke` PASS 23/23（`retro-smoke-backend-all.log` / `smoke-backend.jsonl`） | 复跑✓ |
| 4.1 | 后端需求落到后端 `openspec/changes/`（发现接口透传 `context_window` / `is_free` / `supports_vision`），前端 change 只留依赖门控 | 后端 `openspec/changes/2026-12-03-backend-provider-model-metadata/` 存在 | 后端仓库为只读、本次未核对；归档 evidence 记录保留 | 历史 |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke:all` | 24 套件全通过：`model_badges_smoke` 1.5s、`provider_badges_smoke` 5.3s | `test-results/retro-smoke-all*.log` |
| `npm run smoke:backend`（全量 23 套件） | `provider_discovery_smoke` 23/23 PASS（`approval_backend_smoke` 首跑失败、修 seeder 后单跑 79/79，见 §4） | `test-results/retro-smoke-backend-all.log`、`test-results/observability/smoke-backend.jsonl` |
| `npm run gate` | PASS（颜色 0 绕过、token mismatches 0） | `test-results/retro-gate-2026-12-26.log` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + `visual:diff` PASS | `test-results/retro-ia-visual-full.log`、`retro-ia-visual-diff.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **`/ai-providers` 路由已迁移**：`frontend-ia-project-shell-phase1` 后 `/ai-providers` 按角色重定向（普通用户 `/settings?tab=providers`、管理员 `/admin?tab=ai-providers`），`ia_shell_smoke` 本次 PASS（31.2s）覆盖该迁移；本 change 的标签断言在 `provider_badges_smoke`（mock）与 `provider_discovery_smoke`（真实后端）中仍通过。
2. **测试动态导入路径已变**：`only-export-components-strict` 将 `normalizeProtocol` / `importProtocolFor` 迁至 `protocols.ts`，`provider_badges_smoke` 未直接依赖这些符号（不受影响，本次 PASS）。
3. **未复核后端交接目录**：任务 4.1 指向后端仓库 `openspec/changes/2026-12-03-backend-provider-model-metadata/`，前端会话对后端只读，本次未进入核对。
4. **视觉截图归档为 2026-12-08 的 `/ai-providers`**：当前路由结构下该路径为旧路由，本次由全路由 62/62 与 diff 通过覆盖当前供应商页面。
