# 前端 OpenSpec 进度（2026-12-11 快照）

> 本文件只保留当前快照与阅读入口，不是状态源，也不参与 `openspec validate`。
> 权威状态：`npm run status`（由 `openspec list --json` + 各 `tasks.md` 生成）。
> 完整历史明细（归档记录、逐 change 记录、阻塞与证据）：`docs/engineering/progress-history-2026-12-04.md`。

## 当前快照

| 指标 | 数值 |
| --- | --- |
| 主 specs（capability） | **25** |
| 已归档变更 | **22**（未完成任务 0） |
| 活跃变更 | **19**；tasks 138/290，open 152 |
| 真实联调未完成项 | **17** |
| 原始色值 | 150 次（token 定义 58 / 绕过 92 / 18 文件 / 68 色） |
| token 不一致 | 0 |
| `openspec validate --all` | 通过 / 0 failed（仅既有 WARNING） |

## 需要人工关注

- **complete 未归档（0）**：无。2026-12-11 已归档 `frontend-assistant-entry-consolidation`、`frontend-backend-error-localization`、`frontend-studio-home-card-redesign`（后者 superseded，`--skip-specs`）、`frontend-backend-smoke-debt`（纯测试债，`--skip-specs`）。
- **归档例外**：`2026-11-01-frontend-public-landing` 的 5.2/5.3 已按例外记录处理（公开区当前下线，恢复时验收），见该归档 `tasks.md`。
- **真实联调债**：17 项，分布见 `npm run status` 的逐 change 列表；不要用 mock 结果代替。

## 下一步

1. 运行 `npm run status` 获取逐 change 的当前状态与未完成项。
2. 按 `openspec/changes/<name>/tasks.md` 逐条核对证据，不要手工维护第二份进度。
3. 完成/归档前执行 `bash scripts/gate_check.sh <change>`；真实后端与视觉证据按 `.claude/skills/frontend-delivery-quality-gate/SKILL.md` 的 R4/R5 另跑。
