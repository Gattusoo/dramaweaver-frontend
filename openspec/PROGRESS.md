# 前端 OpenSpec 进度（2026-12-05 快照）

> 本文件只保留当前快照与阅读入口，不是状态源，也不参与 `openspec validate`。
> 权威状态：`npm run status`（由 `openspec list --json` + 各 `tasks.md` 生成）。
> 完整历史明细（归档记录、逐 change 记录、阻塞与证据）：`docs/engineering/progress-history-2026-12-04.md`。

## 当前快照

| 指标 | 数值 |
| --- | --- |
| 主 specs（capability） | **20** |
| 已归档变更 | **13**（仍有未完成任务 2：public-landing） |
| 活跃变更 | **24**；tasks 251/404，open 153 |
| 真实联调未完成项 | **18** |
| 原始色值 | 150 次（token 定义 58 / 绕过 92 / 18 文件 / 68 色） |
| token 不一致 | 0 |
| `openspec validate --all` | 通过 / 0 failed（仅既有 WARNING） |

## 需要人工关注

- **complete 未归档（4）**：`frontend-assistant-entry-consolidation`、`frontend-backend-error-localization`、`frontend-creator-mvp-flow-consumption`、`frontend-studio-home-card-redesign`。归档前按 R7 抽查证据。
- **归档但有未完成任务**：`2026-11-01-frontend-public-landing`（2 项）。补例外记录或修正 spec 后再处理。
- **真实联调债**：18 项，分布见 `npm run status` 的逐 change 列表；不要用 mock 结果代替。

## 下一步

1. 运行 `npm run status` 获取逐 change 的当前状态与未完成项。
2. 按 `openspec/changes/<name>/tasks.md` 逐条核对证据，不要手工维护第二份进度。
3. 完成/归档前执行 `bash scripts/gate_check.sh <change>`；真实后端与视觉证据按 `.claude/skills/frontend-delivery-quality-gate/SKILL.md` 的 R4/R5 另跑。
