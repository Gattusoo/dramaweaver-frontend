# Tasks: 学习、评估与剧本版本前端消费

> 验收口径（2026-12-25 补）：每条顶层任务至少一条可判定的 `验收：`（命令/断言/截图/真实后端记录）；三态口径为 mock 验证 / 真实后端验证 / 未验证；blocked 写明原因 + owner + 下次验收条件；`[x]` 必须有仓库内证据。

## 1. 类型与 API

- [x] 1.1 `src/types`：新增 `SkillLibraryEntry`（id/name/scope/play/skill_type/description/trigger_conditions/execution_steps/success_count/failure_count/confidence/samples/source_turn/is_active/created_at/updated_at）、`StrategyExperiment`（id/name/description/variants/status/created_by/created_at/updated_at）；验收：`npx tsc -b` 通过
- [x] 1.2 `src/api` 新增 `skillLibraryApi`：list（?play=&active=）/create/update/remove/archive（POST `/assistant/skill-library/{id}/archive/`）；`experimentApi`：list/create/report（GET `/{id}/report/`）/outcome（POST `/{id}/outcome/`）；验收：`npx tsc -b` 通过
- [x] 1.3 `src/api` 新增 `evaluationApi`（GET `/assistant/evaluation/?play=&period=`，注意实际路径经 router 无 `/api/assistant/evaluation/` 与 API.md 旧文的差异——以 urls.py 为准）与 `scriptVersionApi`（list/create GET+POST `/scripts/${playId}/versions/`、branch POST `/{id}/branch/`、diff GET `/{id}/diff/?against=`、merge POST `/scripts/${playId}/versions/merge/`）；验收：`npx tsc -b` 通过

## 2. 技能库页

- [x] 2.1 列表：play 过滤 + GLOBAL（play 为空的行显式包含——普通用户可见被注入 prompt 的全局技能）+ active 筛选；置信度（百分比）与成功/失败计数列；触发条件 tag 展示；验收：mock 过滤与排序
- [x] 2.2 新建/编辑表单：trigger_conditions/execution_steps 动态数组（各 ≤8 条，后端截断校验对齐）；置信度/计数只读不提供编辑；GLOBAL 作用域的写权限仅管理员（按钮态按 is_platform_admin）；验收：mock 双身份
- [x] 2.3 归档动作：确认后 POST archive → is_active=false；列表可切「含已归档」视图；验收：mock 归档/恢复浏览

## 3. 实验页

- [x] 3.1 实验列表 + 新建（variants JSON 编辑器，结构校验）；验收：mock CRUD
- [x] 3.2 报告渲染：`report` 普通型（变体成功率/样本数表格）；cost_comparison 型（variants 带 cost_record_ids 时）渲染两组费用均值对比（后端自动分流，前端按返回形状渲染）；验收：mock 两种报告
- [x] 3.3 outcome 记录：表单提交 variant 结果（POST `/{id}/outcome/`）；验收：mock 提交后报告数据变化

## 4. 评估指标页

- [x] 4.1 指标聚合表：metrics `{name: {avg, count}}` 表格（均值保留 4 位小数对齐后端）；period 选择 7d/30d/90d（后端 clamp 1-3650）；play 过滤下拉；验收：mock 过滤联动
- [x] 4.2 趋势图：trend 按指标名分组的按日均值线图（复用既有图表组件）；空数据指标显示零计数空态不报错；验收：mock 空态与有数据双路径

## 5. 剧本版本管理

- [x] 5.1 版本入口 + 列表：EpisodeEditor 新增「版本」抽屉/页签——按 branch 分组的版本列表（episode 过滤 ?episode=）；只读成员可见列表，写权限才显示操作按钮；验收：mock 分组渲染
- [x] 5.2 快照与分支：创建快照（{episode?, branch_name, summary?}）；从历史版本建分支（POST branch）；验收：mock 建分支后列表出现新组
- [x] 5.3 版本对比：选择两个版本 GET diff（?against=）→ 字段级 diff 渲染（复用 TextDiff 或结构化渲染）；验收：mock 对比
- [ ] 5.4 合并向导（部分：409 冲突路径缺失，手工 resolutions 兜底）：三分支合并表单（base/ours/theirs/branch_name）；冲突时逐集 resolutions 选择 UI；POST merge 成功后跳转新分支；400/409 分流提示；验收：mock 无冲突直通与冲突 resolutions 双路径
  - blocked（2026-12-25 复核）：原因——后端 merge 409 只返回 `{detail: "存在 N 处未解决冲突"}`，不返回冲突路径/数量明细，无法驱动逐冲突选择 UI（现以 `resolutions` JSON 兜底）；owner：后端；下次验收条件：后端 409 返回冲突路径/明细后补逐冲突 UI，复跑 `learning_smoke`（mock）与 `learning_backend_smoke`（真实后端）并更新 `evidence.md`。

## 5 备注

- 5.4 冲突向导：merge 409 时后端只返回 `{detail: "存在 N 处未解决冲突"}`，不返回冲突路径/数量明细，无法驱动逐冲突选择 UI。已实现 `resolutions` JSON 显式输入作为兜底，并在 409 文案中说明后端限制；逐冲突 UI 待后端在 409 响应中返回冲突路径后再补。
- 证据：`tests/learning_smoke.mjs`（mock，Playwright/Edge）17/17 passed（2026-11-25）：技能库列表/过滤/新建/归档恢复、两种实验报告与 outcome、评估指标/趋势/周期、版本分组/快照/对比/分支/合并。
- 6.3 已完成（2026-12-17）：`npm run smoke:backend -- --test learning_backend_smoke` → **52/52 passed**（隔离 Django + 临时 sqlite + 临时 MEDIA_ROOT + stub Celery，日志 `test-results/smoke-learning-backend.log`）；契约差异与风险见 `evidence.md`。剩余未完成项仅 5.4（409 冲突明细缺口，待后端响应带冲突路径）。

## 6. Mock 与收尾

- [x] 6.1 `src/mock`：skill-library（GLOBAL 可见性/archive）、experiments（两种 report 形状）、evaluation（含空态）、script versions（branch/diff/merge 冲突）路由；验收：mock 全流程演示
- [x] 6.2 静态门：`npx tsc -b` / `npm run lint` / `npm run build` 全通过；`openspec validate` 通过
  - 验收：`npx tsc -b`、`npm run lint`（0 error，既有 warning 逐条说明）、`npm run build`、`npx openspec validate --all` 全部通过。
- [x] 6.3 真实后端联调：技能库/实验/评估 REST 无开关直接联调；剧本版本全操作（快照/分支/diff/合并）走通剧内三层权限（owner/editor/viewer/非成员 404）；记录契约差异——证据：`tests/smoke_learning.py` + `tests/learning_backend_smoke.mjs` **52/52 passed**（2026-12-17，`npm run smoke:backend -- --test learning_backend_smoke`，日志 `test-results/smoke-learning-backend.log`）；契约差异见 `evidence.md`
  - 验收：`npm run smoke:backend -- --test learning_backend_smoke` 全绿并落日志（2026-12-17 52/52）；mock `learning_smoke` 17/17；三态与契约差异写入 `evidence.md`。
