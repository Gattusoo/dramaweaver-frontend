# 前端 OpenSpec 进度（2026-12-18 快照）

> 本文件只保留当前快照与阅读入口，不是状态源，也不参与 `openspec validate`。
> 权威状态：`npm run status`（由 `openspec list --json` + 各 `tasks.md` 生成）。
> 完整历史明细（归档记录、逐 change 记录、阻塞与证据）：`docs/engineering/progress-history-2026-12-04.md`。

## 当前快照

| 指标 | 数值 |
| --- | --- |
| 主 specs（capability） | **27** |
| 已归档变更 | **30**（未完成任务 0） |
| 活跃变更 | **13**；tasks 115/204，open 89 |
| 真实联调未完成项 | **11** |
| 原始色值 | 149 次（token 定义 58 / 绕过 91 / 17 文件 / 67 色） |
| 原始 rgba | 98 次（token 定义 9 / 绕过 89 / 12 文件） |
| token 不一致 | 0 |
| `openspec validate --all` | 通过 / 0 failed（仅既有 WARNING） |

## 需要人工关注

- **complete 未归档（0）**：无。2026-12-18 已归档 `frontend-asset-library-bgm-license-consumption`（14/14 tasks，mock 38/38 + 隔离真实后端 33/33 + 视觉，`skip_specs: true`）与 follow-up `frontend-asset-library-mock-preview-followup`（9/9 tasks，mock 41/41 + 隔离真实后端 34/34 + 视觉，`skip_specs: true`）；同日按 D-036 清理过时规划：`frontend-canvas-runtime-consumption` 与 `frontend-observability-replay-consumption` 标 superseded 归档（`--skip-specs`，原任务 `[-]` 不适用，见各自 `evidence.md`）；p1-p2 / harness 过时预算注记与 IA phase2/3 引用已同步。2026-12-11 已归档 `frontend-assistant-entry-consolidation`、`frontend-backend-error-localization`、`frontend-studio-home-card-redesign`（superseded，`--skip-specs`）、`frontend-backend-smoke-debt`（纯测试债，`--skip-specs`）。
- **归档例外**：`2026-11-01-frontend-public-landing` 的 5.2/5.3 已按例外记录处理（公开区当前下线，恢复时验收），见该归档 `tasks.md`；2026-12-18 两个 D-036 superseded 归档的例外原因/owner/截止日期见该归档 `evidence.md`。
- **真实联调债**：11 项，分布见 `npm run status` 的逐 change 列表；不要用 mock 结果代替。

## 下一步

1. 运行 `npm run status` 获取逐 change 的当前状态与未完成项。
2. 按 `openspec/changes/<name>/tasks.md` 逐条核对证据，不要手工维护第二份进度。
3. 完成/归档前执行 `bash scripts/gate_check.sh <change>`；真实后端与视觉证据按 `.claude/skills/frontend-delivery-quality-gate/SKILL.md` 的 R4/R5 另跑。
