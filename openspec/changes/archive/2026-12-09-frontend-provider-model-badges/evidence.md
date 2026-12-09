# Gate 报告：frontend-provider-model-badges

**范围**：AI 供应商页模型只读分类标签（类型 / 多模态 / 免费 / 上下文）；显式字段驱动、不按名推断；供应商卡片与统一模型抽屉（`ProviderModelDrawer`，2026-12-07 由 `frontend-provider-model-management` 迁移）展示。

**验证状态**：mock 通过 / 真实后端通过（隔离 Django + 临时 sqlite + stub Celery）/ 视觉通过

**review**：独立 reviewer 三轮复核：第一轮「可修后通过」（R1-1～R1-4）、第二轮「可修后通过」（R2-1～R2-3）、第三轮「可修后通过」（R3-1 文档 nit 已修）→ 最终通过；findings 见 `test-results/review-frontend-provider-model-badges.md`

**变更文件**：
- `src/utils/modelBadges.ts`（新增）
- `src/pages/console/ai-providers/ProviderCard.tsx`、`ProviderModelDrawer.tsx`（迁移后徽标行）、`providers.css`
- `src/mock/seed.ts`、`src/mock/routes.ts`
- `tests/model_badges_smoke.mjs`（新增）、`tests/provider_badges_smoke.mjs`（新增）、`tests/provider_discovery_smoke.mjs`、`tests/smoke_provider_discovery.py`
- `scripts/smoke_mock.mjs`
- change 四件套与 evidence

**契约**：
- `AIModel` / 发现模型仅使用既有 `model_type` + `capabilities` / `cost_config` 自由 JSON，不新增顶层字段。
- `GET /api/ai-gateway/providers/{id}/models/`（admin-only）返回 `models[].capabilities`（`context_window` / `supports_vision` / `is_free` 等，由后端从 live 上游显式映射）。
- 导入 `POST .../models/import/` 保留 `capabilities` / `cost_config` 落库。
- 只读口径：空 `cost_config` / 单价 0 不推断免费；上下文缺失 / 0 / 非法不展示；不按模型名推断。

**测试**：
- `node scripts/smoke_mock.mjs --test model_badges_smoke.mjs --test provider_badges_smoke.mjs`：PASS 2/2（7.6s，2026-12-08）
- `npm run smoke`：PASS 8/8（157.0s，2026-12-08）
- 真实后端：`npm run smoke:backend -- --test provider_discovery_smoke` 23/23（0.6min；隔离 Django :8011 + 临时 sqlite + stub Celery；无付费生成；`test-results/observability/smoke-backend.jsonl` 2026-12-08T13:45:33Z）
  - 正例：假上游显式 `context_length=128000` / `architecture.input_modalities=[text,image]` / `pricing{0,0}` → 抽屉与导入后已启用行显示「多模态 / 免费 / 128K 上下文」；导入回读 capabilities 保持。
  - 负例：`fake-deepseek-v3` 无元数据不显示免费/上下文；`fake-gpt-4o` 空 capabilities 不按名推断；可灵静态清单无不实标签。
- `npm run gate:full`：通过（tsc / lint / build / 索引回归 / openspec validate；WARN 为既有条目 + 本 change「任务已完成未归档」，归档后消失）
- `npm run contract:check`：PASS（2026-12-08）
- 视觉：`test-results/visual-provider-badges*`（desktop 1440×900 + mobile 390×844 + manifest）；标签样式仅用 `--sp-color-*` / `color-mix`
- 归档门禁：`npm run gate -- --change frontend-provider-model-badges --require-complete --require-evidence` PASS（14/14，无 FAIL）；`bash scripts/gate_check.sh frontend-provider-model-badges` 通过（gate + contract:check + gate:full + mock smoke 8/8，157.0s）

**同类扫描**：
- 不按名推断：空 capabilities 的 gpt-4o 旧行断言无徽标；负例 deepseek / 可灵。
- 免费口径：仅 `is_free === true`，零价不推断；免费徽标带供应商侧提示。
- 类型去重：抽屉统一 `showType:false`，断言 `.sp-prov__badge.is-type` 为 0；卡片按模型/供应商类型差异展示。
- 契约：mock 与真实后端均使用自由 JSON 字段，未发明字段；导入保留元数据。
- 重跑幂等：徽标行定位兼容「可添加 / 已启用」两种状态（静态核查；同库重跑分支未单独执行，fresh 运行已覆盖导入后已启用行的徽标与元数据回读）。
- 生命周期 / 权限：本 change 未新增请求与路由参数；发现端点为 admin-only（既有冒烟覆盖）。

**未完成 / 风险**：
- 无未完成任务（14/14）；后端 change `2026-12-03-backend-provider-model-metadata` 尚未归档，其 4.3 跨仓验收由本证据满足（后端仓库只读）。
- 用户已批准提交与归档（2026-12-09）：先提交本收尾，再 `openspec archive` 并打 tag，不 squash/amend。

**下一步**：已获批准（2026-12-09）——提交收尾 → 归档并打 tag `frontend-provider-model-badges-archived`，不 squash/amend。

## 归档门禁

- `npm run gate -- --change frontend-provider-model-badges --require-complete --require-evidence`：PASS（14/14，未完成 0；无 FAIL；WARN 为既有条目 + 本 change「任务已完成未归档」）。
- `bash scripts/gate_check.sh frontend-provider-model-badges`：通过（gate + contract:check + gate:full + mock smoke 8/8，157.0s）；脚本不覆盖真实后端与视觉，二者已单独记录于上。
- 用户已批准提交与归档（2026-12-09）：提交本收尾后归档打 tag，不 squash/amend。
