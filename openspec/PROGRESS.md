# 前端 OpenSpec 进度（2026-12-25 快照）

> 本文件只保留当前快照与阅读入口，不是状态源，也不参与 `openspec validate`。
> 权威状态：`npm run status`（由 `openspec list --json` + 各 `tasks.md` 生成）。
> 完整历史明细（归档记录、逐 change 记录、阻塞与证据）：`docs/engineering/progress-history-2026-12-04.md`。

## 当前快照

| 指标 | 数值 |
| --- | --- |
| 主 specs（capability） | **28** |
| 已归档变更 | **43**（未完成任务 0） |
| 活跃变更 | **9**；tasks 65/136，open 71 |
| 真实联调未完成项 | **5** |
| 原始色值 | 115 次（token 定义 115 / 绕过 0 / 0 文件 / 67 色） |
| 原始 rgba | 63 次（token 定义 63 / 绕过 0 / 0 文件） |
| token 不一致 | 0 |
| `openspec validate --all` | 通过 / 0 failed（仅既有 WARNING） |

## 需要人工关注

- **complete 未归档**：无（0）。2026-12-25 归档 `frontend-ia-project-shell-phase1`（16/16，一级导航分层 + 设置/管理/素材 hub + 作品队列 + 21 条旧路由重定向 + 兼容桥接，主 spec 新增 `project-shell`（未用 `skip_specs`），mock 核心 9/9 + 真实后端 IA 30/30 + 视觉 62/62 + 普通用户 12/12）。2026-12-24 归档 `frontend-brand-asset-color-cleanup`（12/12，`theme-color` 改 `#121316` + favicon 重写为平色胶片板 + 删除无引用 `icons.svg` + gate 新增静态品牌资产检查与 8 组负向回归，`skip_specs: true`，mock 核心 8/8 + 视觉 52/52，无契约/源码改动）。2026-12-24 归档 `frontend-color-token-cleanup`（13/13，清零 hex 91 + rgba 89 共 180 处原始色值绕过并新增同值令牌，`gate`/`gate:full` 启用 `--strict-colors`，`skip_specs: true`，mock 核心 8/8 + 视觉 52/52，无契约改动）。2026-12-24 归档 `frontend-no-unchecked-indexed-access-strict`（13/13，开启 `noUncheckedIndexedAccess` 并清零 235 处存量 / 27 源码文件 + app/node 双 tsconfig，mock 核心 8/8 + 定向 14/14 + 视觉 52/52，无契约改动）。2026-12-24 归档 `frontend-exact-optional-property-strict`（13/13，开启 `exactOptionalPropertyTypes` 并清零 106 处存量 / 55 源码文件 + app/node 双 tsconfig，第三方 props 调用点归一化并修复 `StatCard` Skeleton `loading` 存在性回归，`skip_specs: true`，mock 核心 8/8 + 定向 7/7 + 视觉 52/52，无契约改动）。2026-12-24 归档 `frontend-only-export-components-strict`（13/13，49 条 `only-export-components` 存量清零 + 规则升 error，路由仅导出 `AppRouter`、入口拆 `FeedbackBridge`、协议/素材元数据/发布同步/模型标签辅助拆独立模块，`skip_specs: true`，mock 核心 8/8 + 定向 3/3 与 2/2 + 视觉 52/52，无契约改动）。2026-12-24 归档 `frontend-no-explicit-any-strict`（15/15，`src/mock/` 40 处 `no-explicit-any` 收口 + 规则升 error，`skip_specs: true`，mock 核心 8/8 + 定向 4/4 + 全量 21/22 既有失败 `membership_identities`，无契约/视觉改动）。2026-12-23 归档 `frontend-code-standards-baseline`（16/16，工具链/规则/文档基线，`skip_specs: true`，mock 8/8，无契约/视觉改动）；同日后归档 `frontend-no-misused-promises-strict`（15/15，移除 no-misused-promises JSX 豁免、95 处包装、新增 AsyncPopconfirm 与 gate 断言，`skip_specs: true`，mock 核心 8/8 + 扩展 4/4，无契约/视觉改动）。同日归档 `frontend-type-aware-strict`（14/14，5 条 type-aware 规则升级 error、39 处存量清零 + review 同类修复，`skip_specs: true`，mock 核心 8/8 + 扩展 7/7，无契约/视觉改动）。2026-12-19 后端 4 个阻塞缺口归档后，前端已完成独立 review + 最终真实后端复跑并归档 3 个 change：`frontend-assistant-realtime-trust-consumption`（14/14，真实后端 49/49）、`frontend-assistant-tool-registry-consumption`（15/15，真实后端 90/90）、`frontend-user-credentials-consumption`（23/23，真实后端 63/63）；`frontend-local-workbench-consumption` 保持 active（16/17，4.3b 已闭环、真实后端 37/37；6.3 仍 blocked 于 retry-failed 后端缺口）。此前 2026-12-18 已归档 `frontend-asset-library-bgm-license-consumption`（14/14，mock 38/38 + 隔离真实后端 33/33 + 视觉，`skip_specs: true`）与 follow-up `frontend-asset-library-mock-preview-followup`（9/9，mock 41/41 + 隔离真实后端 34/34 + 视觉，`skip_specs: true`）；同日按 D-036 清理过时规划：`frontend-canvas-runtime-consumption` 与 `frontend-observability-replay-consumption` 标 superseded 归档（`--skip-specs`，原任务 `[-]` 不适用）。2026-12-11 已归档 `frontend-assistant-entry-consolidation`、`frontend-backend-error-localization`、`frontend-studio-home-card-redesign`（superseded，`--skip-specs`）、`frontend-backend-smoke-debt`（纯测试债，`--skip-specs`）。
- **归档例外**：`2026-11-01-frontend-public-landing` 的 5.2/5.3 已按例外记录处理（公开区当前下线，恢复时验收），见该归档 `tasks.md`；2026-12-18 两个 D-036 superseded 归档的例外原因/owner/截止日期见该归档 `evidence.md`。
- **真实联调债**：5 项，分布见 `npm run status` 的逐 change 列表（`frontend-local-workbench-consumption` 6.3 仍 blocked）；不要用 mock 结果代替。

## 下一步

1. 运行 `npm run status` 获取逐 change 的当前状态与未完成项。
2. 按 `openspec/changes/<name>/tasks.md` 逐条核对证据，不要手工维护第二份进度。
3. 完成/归档前执行 `bash scripts/gate_check.sh <change>`；真实后端与视觉证据按 `.claude/skills/frontend-delivery-quality-gate/SKILL.md` 的 R4/R5 另跑。
