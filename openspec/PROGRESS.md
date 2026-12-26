# 前端 OpenSpec 进度（2026-12-25 快照）

> 本文件只保留当前快照与阅读入口，不是状态源，也不参与 `openspec validate`。
> 权威状态：`npm run status`（由 `openspec list --json` + 各 `tasks.md` 生成）。
> 完整历史明细（归档记录、逐 change 记录、阻塞与证据）：`docs/engineering/progress-history-2026-12-04.md`。

## 当前快照

| 指标 | 数值 |
| --- | --- |
| 主 specs（capability） | **28** |
| 已归档变更 | **43**（未完成任务 0） |
| 活跃变更 | **10**；tasks 65/148，open 83 |
| 真实联调未完成项 | **7** |
| 原始色值 | 115 次（token 定义 115 / 绕过 0 / 0 文件 / 67 色） |
| 原始 rgba | 63 次（token 定义 63 / 绕过 0 / 0 文件） |
| token 不一致 | 0 |
| `openspec validate --all` | 通过（2026-12-25：38 passed / 0 failed，38 items，仅既有 overview WARNING；日志 `test-results/openspec-validate-2026-12-25-audit.log`） |

## 需要人工关注

- **2026-12-25 规划拆分（仅文档/OpenSpec，未写业务代码）**：原 `frontend-assistant-feedback-inspiration-consumption` 收窄为协作/审查反馈（0/9，blocked 于 D-037 默认 `ENABLE_MULTI_AGENT`/`ENABLE_AGENT_REVIEW` false），新建 `frontend-inspiration-library-consumption`（0/15，可开工，`/api/inspirations/` REST 不受开关限制）；后端 `openspec/changes/` 写入两个交接 change（`2026-12-25-backend-retry-failed-recovery-guard`、`2026-12-25-backend-script-merge-conflict-details`，仅规划文档，未改后端代码）；对齐台账 `docs/engineering/reference/backend-frontend-alignment.md` 更新到后端 75 归档 / 5 active / HEAD `28e3f6c`。
- **complete 未归档**：无（0）。2026-12-25 归档 `frontend-ia-project-shell-phase1`（16/16，一级导航分层 + 设置/管理/素材 hub + 作品队列 + 21 条旧路由重定向 + 兼容桥接，主 spec 新增 `project-shell`（未用 `skip_specs`），mock 核心 9/9 + 真实后端 IA 30/30 + 视觉 62/62 + 普通用户 12/12）。2026-12-24 归档 `frontend-brand-asset-color-cleanup`（12/12，`theme-color` 改 `#121316` + favicon 重写为平色胶片板 + 删除无引用 `icons.svg` + gate 新增静态品牌资产检查与 8 组负向回归，`skip_specs: true`，mock 核心 8/8 + 视觉 52/52，无契约/源码改动）。2026-12-24 归档 `frontend-color-token-cleanup`（13/13，清零 hex 91 + rgba 89 共 180 处原始色值绕过并新增同值令牌，`gate`/`gate:full` 启用 `--strict-colors`，`skip_specs: true`，mock 核心 8/8 + 视觉 52/52，无契约改动）。2026-12-24 归档 `frontend-no-unchecked-indexed-access-strict`（13/13，开启 `noUncheckedIndexedAccess` 并清零 235 处存量 / 27 源码文件 + app/node 双 tsconfig，mock 核心 8/8 + 定向 14/14 + 视觉 52/52，无契约改动）。2026-12-24 归档 `frontend-exact-optional-property-strict`（13/13，开启 `exactOptionalPropertyTypes` 并清零 106 处存量 / 55 源码文件 + app/node 双 tsconfig，第三方 props 调用点归一化并修复 `StatCard` Skeleton `loading` 存在性回归，`skip_specs: true`，mock 核心 8/8 + 定向 7/7 + 视觉 52/52，无契约改动）。2026-12-24 归档 `frontend-only-export-components-strict`（13/13，49 条 `only-export-components` 存量清零 + 规则升 error，路由仅导出 `AppRouter`、入口拆 `FeedbackBridge`、协议/素材元数据/发布同步/模型标签辅助拆独立模块，`skip_specs: true`，mock 核心 8/8 + 定向 3/3 与 2/2 + 视觉 52/52，无契约改动）。2026-12-24 归档 `frontend-no-explicit-any-strict`（15/15，`src/mock/` 40 处 `no-explicit-any` 收口 + 规则升 error，`skip_specs: true`，mock 核心 8/8 + 定向 4/4 + 全量 21/22 既有失败 `membership_identities`，无契约/视觉改动）。2026-12-23 归档 `frontend-code-standards-baseline`（16/16，工具链/规则/文档基线，`skip_specs: true`，mock 8/8，无契约/视觉改动）；同日后归档 `frontend-no-misused-promises-strict`（15/15，移除 no-misused-promises JSX 豁免、95 处包装、新增 AsyncPopconfirm 与 gate 断言，`skip_specs: true`，mock 核心 8/8 + 扩展 4/4，无契约/视觉改动）。同日归档 `frontend-type-aware-strict`（14/14，5 条 type-aware 规则升级 error、39 处存量清零 + review 同类修复，`skip_specs: true`，mock 核心 8/8 + 扩展 7/7，无契约/视觉改动）。2026-12-19 后端 4 个阻塞缺口归档后，前端已完成独立 review + 最终真实后端复跑并归档 3 个 change：`frontend-assistant-realtime-trust-consumption`（14/14，真实后端 49/49）、`frontend-assistant-tool-registry-consumption`（15/15，真实后端 90/90）、`frontend-user-credentials-consumption`（23/23，真实后端 63/63）；`frontend-local-workbench-consumption` 保持 active（16/17，4.3b 已闭环、真实后端 37/37；6.3 仍 blocked 于 retry-failed 后端缺口）。此前 2026-12-18 已归档 `frontend-asset-library-bgm-license-consumption`（14/14，mock 38/38 + 隔离真实后端 33/33 + 视觉，`skip_specs: true`）与 follow-up `frontend-asset-library-mock-preview-followup`（9/9，mock 41/41 + 隔离真实后端 34/34 + 视觉，`skip_specs: true`）；同日按 D-036 清理过时规划：`frontend-canvas-runtime-consumption` 与 `frontend-observability-replay-consumption` 标 superseded 归档（`--skip-specs`，原任务 `[-]` 不适用）。2026-12-11 已归档 `frontend-assistant-entry-consolidation`、`frontend-backend-error-localization`、`frontend-studio-home-card-redesign`（superseded，`--skip-specs`）、`frontend-backend-smoke-debt`（纯测试债，`--skip-specs`）。
- **归档例外**：`2026-11-01-frontend-public-landing` 的 5.2/5.3 已按例外记录处理（公开区当前下线，恢复时验收），见该归档 `tasks.md`；2026-12-18 两个 D-036 superseded 归档的例外原因/owner/截止日期见该归档 `evidence.md`。
- **第一代归档验收回溯（2026-12-25）**：新增 `docs/engineering/archive-acceptance-audit-2026-11.md`（A 档 8 个 + public-landing + C 档 5 个历史债登记，不改归档 `tasks.md`）；A 档 mock 复跑 8/8 通过。`tests/creator_flow_smoke.mjs` 首跑失败于 line 1128 旧路由断言 `/agent-configs`（phase1 迁移遗漏，现跳 `/settings?tab=assistant&sub=agent-configs`），已修复断言并登记进 `scripts/smoke_mock.mjs` 的 `ALL_MOCK_TESTS`，复跑通过（153.6s，日志 `test-results/archive-audit-mock-creator-rerun.log`）。真实后端侧新登记 `envelope_smoke`、`gen_params_backend_smoke` 进 `scripts/smoke_backend_runner.mjs` 的 `SUITES`（21 → 23 项，`args` 第三参支持 seeder seed JSON；`smoke_error_envelope.py` 补 owner `PlayMember`，`gen_params_backend_smoke.mjs` 同步当前创作页），复跑通过（9/9、12/12，日志 `test-results/archive-audit-backend-registered.log`）。
- **真实联调债**：7 项，分布见 `npm run status` 的逐 change 列表（新增 `frontend-inspiration-library-consumption` 3.2、`frontend-creative-workbench-expansion` 3.3；`frontend-local-workbench-consumption` 6.3 与 `frontend-assistant-feedback-inspiration-consumption` 4.3 仍 blocked）；不要用 mock 结果代替。
- **活跃 change 验收标准补齐（2026-12-25，仅改 tasks.md 验收行/验收口径，未动勾选）**：`frontend-phone-sms-auth` 6/6、`frontend-assistant-harness-consumption` 19/19、`frontend-assistant-learning-evaluation-consumption` 18/18（`验证：` 统一为 `验收：`）、`frontend-assistant-p1-p2-consumption` 3/3、`frontend-local-workbench-consumption` 17/17、`frontend-ia-project-shell-phase2` 19/19、`frontend-ia-project-shell-phase3` 15/15、`frontend-inspiration-library-consumption` 15/15、`frontend-assistant-feedback-inspiration-consumption` 9/9、`frontend-creative-workbench-expansion` 27/27（原 26 条补验收行 + 新增 3.3 真实后端联调验收任务，契约基准为后端已归档 `2026-11-23-backend-novel-film-workbench`）；blocked 任务补原因 + owner + 下次验收条件。C 档 4 个 change（phase2 / phase3 / inspiration-library / feedback-inspiration）补 `evidence.md` 骨架（明确「未验证 / 待实现或 blocked」，非通过结论）与 tasks 顶部验收口径。`scripts/quality_gate.mjs` 的 `--change <name> --require-complete` 新增机械检查：活跃 change 每条顶层任务块须含 `验收：` 或 `验证：`（归档历史不追溯）；`npx openspec validate --all` 38 passed / 0 failed（日志 `test-results/openspec-validate-2026-12-25-active-acceptance.log`）。

## 下一步

1. 运行 `npm run status` 获取逐 change 的当前状态与未完成项。
2. 按 `openspec/changes/<name>/tasks.md` 逐条核对证据，不要手工维护第二份进度。
3. 完成/归档前执行 `bash scripts/gate_check.sh <change>`；真实后端与视觉证据按 `.claude/skills/frontend-delivery-quality-gate/SKILL.md` 的 R4/R5 另跑。
