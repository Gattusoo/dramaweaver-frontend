# Gate 报告：frontend-cost-optimization-consumption

**范围**：消费后端已交付的 `AgentConfig.assistant_models` 三档助手模型配置与月度成本优化报告端点——AgentConfig 编辑器创作助手卡内新增多级模型区；费用分析页 `/dashboard/cost` 内新增「成本优化」页签（月份报告/缓存/批量节省/模型分布）；补齐类型、API、mock 同构、mock/真实后端/视觉/索引回归。

**验证状态**：mock 通过 / 真实后端通过 / 视觉通过 / 未验证：无

**review**：独立只读 code-reviewer（subagent `ac7ebf59976ce9f1b`）首轮判定「可修后通过」（5 个重要 findings + 4 个 nit）→ 全部修复后复核「通过（无新阻断项）」；复核指出的残余 nit（过滤停用供应商/模型后既有已选值显示为空）也已修复并补 mock + 真实后端 UI 回归。findings 文件：`test-results/review-frontend-cost-optimization-consumption.md`。

**变更文件**：
- 类型/API：`src/types/models.ts`、`src/types/api.ts`、`src/api/resources.ts`、`src/api/agentConfigDefaults.ts`
- UI/工具：`src/pages/console/agent-configs/AgentConfigEditorPage.tsx`、`src/pages/console/agent-configs/ModelSections.tsx`、`src/pages/dashboard/cost/CostDashboardPage.tsx`、`src/pages/dashboard/cost/CostOptimizationTab.tsx`、`src/pages/dashboard/cost/cost.css`、`src/components/form/ModelSelector.tsx`、`src/components/form/FailoverChain.tsx`、`src/utils/month.ts`
- mock：`src/mock/adapter.ts`、`src/mock/routes.ts`、`src/mock/seed.ts`
- 测试/脚本：`tests/cost_optimization_smoke.mjs`、`tests/smoke_cost_optimization.py`、`tests/cost_optimization_backend_smoke.mjs`、`tests/index_smoke.mjs`、`scripts/smoke_mock.mjs`、`scripts/smoke_backend_runner.mjs`、`tests/visual-baseline.json`
- 文档/证据/索引：`docs/engineering/codebase-index.json`、`docs/engineering/session-notes/2026-12-17-frontend-cost-optimization-consumption.md`、`openspec/changes/frontend-cost-optimization-consumption/{proposal.md,tasks.md,evidence.md}`

**契约**：
- **报告端点**：`GET /api/analytics/cost-optimization/report/?month=YYYY-MM`（缺省当月）。权限 `IsAdminOnly`：匿名 401、非管理员 403（`{code:4030,msg:"仅平台管理员可执行此操作。",data:null}`）、管理员 200。响应：`{month,total_calls,total_cost,avg_cost_per_call,cache:{entries,hit_count,hit_rate},models:[{model,call_count,total_cost}] sorted -total_cost,batch:{batch_count,shot_count,estimated_saved_calls,estimated_saved_cost}}`。错误/差异：非法/越界 `month` 静默回退当月（非 400）；后端按 `month[:4]`/`month[5:7]` 切片 int 解析（`2020-2`→`2020-02`，mock 同口径）；`cache.entries = SmartCache.objects.count()` 为全局总条目数（空月仍非零，UI 口径注记）；`hit_rate = round(hit_count/(hit_count+total_calls),4)`；`batch` 仅统计当月 `AssistantProposal.kind=EPISODE_SCRIPT` 且 `payload.batch_info.batch=true`，`saved_calls=max(0,shot_count-batch_count)`、`saved_cost=round(saved_calls*avg,6)`；后端 `TIME_ZONE=UTC` 按 UTC 自然月分桶，前端 `src/utils/month.ts` 默认月与近 12 个月边界统一 UTC。
- **AgentConfig `assistant_models`**：`AgentConfigSerializer.validate_assistant_models`（后端 `apps/creation/serializers/agent.py:97`）：`{small|medium|large: AIModel pk 或 null}`；未知档位 400；须为 LLM；`small` 允许无工具 LLM（摘要/压缩），`medium/large` 须 `capabilities.supports_tools=true`；模型与所属供应商须启用且当前用户可用（platform 人人可用；custom 须属主有启用凭证）；PATCH 按档合并（null 删档、显式 `{}` 清空全部、未提交档位保留），PUT 整体替换并原样保存 null 键；`clone` 复制三档。前端 `normalizeAssistantModels` 写侧只提交正整数档位（不提交 null；空对象=清空三档回退助手主模型），读侧剔除 null；候选模型过滤停用模型/停用供应商模型，并为已选停用值保留 disabled 回显项。
- **mock 同构**：报告 mock 与真实字段逐字段一致（权限 403/月份切片/entries 全局/批量估算）；`assistant_models` 校验读运行时 `db.providers`（导入/启用停用实时生效）；模型删除引用检查覆盖 `assistant_models.*` 数字 pk；UI 不发送 null 的差异已记录（mock 原始 PUT/POST 保留 null 回显、PATCH 仅校验 incoming 后直接落库，对齐后端序列化器）。

**测试**：
- `npm run gate`：PASS/WARN —— 仅存量原始色值 WARN（hex 149 / rgba 98），无本变更引入 FAIL/WARN；`npm run gate -- --change frontend-cost-optimization-consumption --require-complete --require-evidence`：PASS（11/11 tasks complete，evidence 存在；仅「已完成未归档」与存量原始色值 WARN）。
- `npm run gate:full`：PASS（tsc -b --force、lint、build、index smoke 7/7、openspec validate --all；仅存量原始色值 WARN 149/98；3 条既有 overview warning）。
- mock smoke：
  - `npm run smoke` 核心 8/8 套件 PASS（161.8s）。
  - `npm run smoke:all -- --test cost_optimization_smoke.mjs` PASS（1/1 套件，36 checks，23.9s）。
  - 影响面回归：`provider_badges_smoke` 7/7、`provider_management_smoke` 61/61、`creator_flow_smoke` 113/113（4/4 套件 PASS；最终 ModelSelector 修复后重跑 `creator_flow_smoke` 1/1 PASS，152.9s）。
- 真实后端：`npm run smoke:backend -- --test cost_optimization_backend_smoke` **36/36 PASS**（隔离 Django :8011 + 临时 sqlite + stub Celery，不触发付费生成；记录见 `test-results/observability/smoke-backend.jsonl` `2026-12-17T14:44:32Z`）。
- 视觉：
  - 专项：`test-results/visual-frontend-cost-optimization-consumption-tabs/manifest.json` —— 4/4 PASS（desktop/mobile `/dashboard/cost` 点击「成本优化」页签 fullPage + `/agent-configs/2` 多级模型区 fullPage，0 pageErrors/consoleErrors）。
  - 全量：`test-results/visual-full/manifest.json` —— 52/52 PASS（6 条 consoleErrors 为既有 antd deprecation warning，分布于 `/plays`、`/plays/1`、`/settings/credentials`）。
  - `npm run visual:diff` PASS（52/52 与基线一致；基线已包含 `/dashboard/cost` 与 seed 新增 `GPT-4.1-mini` 导致的 `/ai-providers`、`/console/4` 变化）。

**同类扫描**：
- 模型选择器候选：`ModelSelector` 与 `FailoverChain` 可添加候选均过滤停用模型/停用供应商模型（对齐后端 `is_model_usable_for_user`；FailoverChain 保留未过滤 pool 显示已有值名称/来源标签）；mock small 排除 `Qwen-Max`，真实后端 small/medium/large 排除 `Smoke Provider Off`，停用供应商模型 PATCH 400；停用供应商后重开既有配方当前值仍回显（mock + 真实后端 UI 回归）。
- mock 运行时 vs 静态 seed：`normalizeAgentModels` 改读运行时 `db.providers`，模型导入/禁用/供应商停用回归；`bulk delete` 引用检查覆盖 `assistant_models.*` 数字 pk。
- 时区/月份解析：`src/utils/month.ts` 共享 UTC 月键，CostOptimizationTab 默认月与近 12 个月边界同源，月界 2026-12-01T00:30+08:00 回归；mock 月份切片解析对齐后端 `2020-2`/`0000-01` 对拍。
- 信封/权限/错误态：报告匿名 401、非管理员 403 页面错误态不伪装零数据（mock + 真实后端）；2xx/业务码沿用 `http` 客户端统一规整。
- 表单 payload/生命周期：`assistant_models` 经 Form.Item 注册，`toPayload`/`normalizeAssistantModels` 归一丢弃 null/空档；编辑器按 `key={id}` 重挂载（既有逻辑）；模拟重进与真实 reload 回显均验证。
- 知识时效扫描：grep `CLAUDE.md`/`.claude`/`docs` 后，仅带日期的历史快照（`progress-history-2026-12-04.md`、`frontend-rework-retrospective-2026-11.md`）保留旧 0/10 状态，非活断言；活知识无 `cost-optimization`/`assistant_models` 过时断言；proposal/tasks 已更新，代码索引重建并通过 `index_smoke` 7/7。
- 硬编码色值：新文件 `cost.css` 仅用 token；gate 原始色值统计无新增（149/98 持平）。

**未完成 / 风险**：无 blocked。备注：真实后端原始 PUT 携带 `assistant_models: {small:null}` 的 null 键回显已按序列化器语义在 mock 对齐，但 UI 不提交 null（写侧归一），真实后端 UI 流程仅验证全量 PUT 正整数档位/清空档位；`/dashboard/cost` 默认截图基线因页签/副标题变化更新，seed 新增 `GPT-4.1-mini` 使 `/ai-providers`、`/console/4` 基线同步变化，均经 `visual:diff` 确认。后端仓库只读未修改。

**下一步**：`npx openspec archive frontend-cost-optimization-consumption --yes --skip-specs` 归档（纯消费无 spec delta），commit message 含 change 名并打 tag `frontend-cost-optimization-consumption-archived`；后续按用户优先级继续其他待消费 change。
