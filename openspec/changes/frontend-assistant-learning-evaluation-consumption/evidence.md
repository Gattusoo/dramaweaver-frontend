# Gate 报告：frontend-assistant-learning-evaluation-consumption

**范围**：关闭任务 6.3 真实后端联调——技能库 / 策略实验 / 评估指标 REST 无开关直接联调；剧本版本全操作（快照 / 分支 / diff / 三方合并）走通剧内三层权限（owner / editor / viewer / 非成员 404）。本 change 无产品代码改动：联调确认既有 `src/api` / 页面消费的字段、信封、权限与真实后端一致；新增隔离 seeder 与真实后端套件，并把 seeder 的 `MEDIA_ROOT` 临时化（与 `d7a2ecb` 的 assistant / harness 同类修复）。
**验证状态**：真实后端通过（隔离 Django + 临时 sqlite + 临时 MEDIA_ROOT + stub Celery，52/52）；mock 通过（`learning_smoke` 17/17）；静态门禁与 `gate:full` 通过。
**review**：第 1 轮「可修后通过」（2 important + 4 nit）→ 第 2 轮定向复验「通过」（无 findings）；记录见 `test-results/review-frontend-assistant-learning-evaluation-consumption.md`。

**变更文件**：
- 测试：`tests/smoke_learning.py`（新建；5 用户 owner/editor/viewer/stranger/admin、2 部剧、5 个 ScriptVersion 分支、3 条技能、3 个实验、8 条 `EvaluationMetric`，`GET /__smoke__/db` 状态端点）、`tests/learning_backend_smoke.mjs`（新建；52 项断言，含 4 个真实数据 UI 断言）
- 测试编排：`scripts/smoke_backend_runner.mjs`（SUITES 登记 `learning_backend_smoke`，seeder `smoke_learning.py`，`needsFrontend: true`）
- 文档：`tasks.md`（6.3 勾选与证据行）、本文件

**契约（真实后端观察，2026-12-17）**：
- 技能库 `GET /api/assistant/skill-library/`：非管理员可见「GLOBAL 技能 + 本人可访问短剧的 PLAY 技能」，非成员剧技能不可见（列表与 retrieve 均 404）；平台管理员全量。字段 `confidence` 为 0–1 小数（夹具 0.8333）、`samples` 整数；`scope=GLOBAL` 时 `play=null`。写权限：owner/editor 成员可创建/更新 PLAY 技能；viewer 403；GLOBAL 写入仅平台管理员（剧 owner 403）；同名 400。归档 `POST /{id}/archive/` 返回 200 + `is_active:false`，`PATCH is_active:true` 恢复。
- 策略实验：非管理员列表按 `created_by` 收敛（只看到自己创建的，不按剧成员可见性），平台管理员全量；`GET /{id}/` 他人实验 404。创建返回 201 + `status:"RUNNING"`；单变体 400。报告两种形状：普通型 `best_variant` + 每变体 `success_rate`；成本对比型（`variants[].cost_record_ids`）返回 `cost_samples_sufficient`、`cost_conclusion.{cheaper_variant,avg_diff}`、每变体 `cost_samples` / `cost_avg`（夹具 A 2 条均值 0.2、B 1 条均值 0.15、diff 0.05）。`POST /{id}/outcome/` 返回更新后的 variants；未知 `variant_key` 400。
- 评估 `GET /api/assistant/evaluation/?play=&period=`：viewer/editor 可读（200）；非成员 404；**平台管理员不是成员时同样 404（不绕过成员表）**；管理员不带 `play` 时返回空 metrics（不是全量）。响应 `period_days` 回显（7d→7、30d→30）；`metrics = {name: {avg, count}}`（均值按后端精度）；`trend = {name: [{day, avg}]}`。
- 剧本版本 `GET /api/scripts/{play}/versions/?episode=`：返回 `{versions, branches}`；viewer 可读；非成员 404。创建快照 201：`content.text` 取自最新 `EPISODE_SCRIPT` 资产文本（夹具资产文本带 main/alt 均无的唯一标记，断言该标记，排除复制上一版本），`content.scenes` 取当前 `Scene` 描述；viewer 403、非成员 404。分支 `POST /{id}/branch/` 201、新分支 `version=1`；editor 可写、viewer 403。diff `GET /{id}/diff/?against=` 返回 `{from, to, text_changes:[{kind,line}], scene_changes:{scene:{field:{from,to}}}}`；viewer 可读、非成员 404。合并 `POST /versions/merge/`：无 resolutions 且有冲突时 409，响应仅 `{detail:"存在 N 处未解决冲突"}`（无冲突路径明细，5.4「部分完成」的依据）；带 `resolutions` 201，`parent=ours`、`branch_name` 透传；viewer 403。
- 与前端既有实现的差异记录：实验可见性按创建者（非剧成员）、评估端点平台管理员不绕过成员表、技能库 GLOBAL 写入仅管理员、快照内容来自资产与场景而非上一版本——现有 `src/api` / 页面消费均与之一致，本 change 未改产品代码；merge 409 无冲突明细使逐冲突选择 UI 无法实现（5.4 备注已记录）。

**测试**：
- 真实后端：`npm run smoke:backend -- --test learning_backend_smoke` → **52/52 passed**（2026-12-17；日志 `test-results/smoke-learning-backend.log`）。按日志分组：技能库 13 项（可见范围/字段/写权限/重名/归档恢复/非成员 404）、实验 10 项（列表范围/创建校验/两种报告/outcome）、评估 8 项（均值计数/趋势精确日期与均值/周期/三级权限/管理员非成员 404）、剧本版本 15 项（列表 id 与分支集/快照/分支/diff/合并冲突与 resolutions/权限矩阵）、UI 真实数据消费 4 项（技能库 GLOBAL+本剧技能与 83.3%、实验仅本人、评估 90.00% 均值、版本抽屉分支分组含 API 新建分支）、seed 与 `no-page-errors` 2 项。
- mock：`node scripts/smoke_mock.mjs --test learning_smoke.mjs --verbose` → **17/17 passed**（2026-12-17；日志 `test-results/smoke-learning-mock.log`）。
- 契约静态对照：`npm run contract:check` → **PASS**（7 个模型字段一致，后端只读）。
- 门禁：`npm run gate -- --change frontend-assistant-learning-evaluation-consumption --require-evidence` → **exit 0**；任务 17/18（未完成仅 5.4），WARN 仅存量原始色值（日志 `test-results/gate-learning.log`）。
- `npm run gate:full` → **exit 0**（2026-12-17；tsc / lint / build / 代码索引回归 / `openspec validate --all` 全通过，日志 `test-results/gate-full-learning.log`）。

**同类扫描**（`MEDIA_ROOT` 隔离）：
- 会写会话树 JSONL 的 seeder 必须临时化 `MEDIA_ROOT`（隔离库主键固定为 1，JSONL 路径按 `play/session` 复用，跨运行累积会被后端 `get_tree_structure(max_depth=10)` 截断）。
- 全量检查 `tests/smoke_*.py`：创建 `AssistantSession` 的有 assistant / harness / learning / error_envelope / membership；assistant / harness 已在 `d7a2ecb` 修复，本 change 修复 learning。error_envelope 的 UI 会调用 `/assistant/sessions/{id}/messages/`，但预算夹具使后端在 `_save` 前以 409 `budget_exceeded` 拒绝，不写 JSONL；若该夹具改为可发送，`smoke_error_envelope.py` 必须同步临时化 MEDIA_ROOT。membership 仅在夹具中建会话行，不调用助手回合端点。其余 seeder 不涉及。
- 新 seeder 同时隔离 sqlite、locmem cache、stub Celery（`CELERY_TASK_ALWAYS_EAGER=0`），不触发付费生成。

**未完成 / 风险**：
- 5.4 仍为部分完成：后端 merge 409 只返回 `{detail}`，不返回冲突路径/数量明细，逐冲突 resolutions 选择 UI 无法驱动；当前实现为 `resolutions` JSON 显式输入兜底（409 文案说明后端限制）。待后端在 409 响应中返回冲突路径后补 UI。
- 剧本版本 UI 在真实后端只断言了「版本抽屉打开 + 分支分组 + API 新建分支可见」；快照/分支/diff/合并的 UI 交互路径由 mock 套件覆盖（真实后端对应 REST 已全量断言，两者共用页面消费逻辑）。
- 未验证：无。

**下一步**：独立 review 通过后提交本 change（message 含 change 名）；5.4 依赖后端 409 明细，保持 change open，归档待 5.4 关闭。
