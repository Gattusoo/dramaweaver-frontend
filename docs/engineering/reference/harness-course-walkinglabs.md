# 外部参考：learn-harness-engineering（walkinglabs）

> 收录日期：2026-12-10。用途：外部课程索引，**不是事实源**——本仓库 harness 以 `harness-engineering.md` 对照表与本文件记录的采纳/否决为准。

- 仓库：https://github.com/walkinglabs/learn-harness-engineering （MIT，16 语言）
- 核心模型：五子系统（Instructions / State / Verification / Scope / Session Lifecycle）+ "The MODEL decides what code to write. The HARNESS governs when, where, and how."
- 内容：14 讲（L01 能力缺口 → L12 清洁状态 → L13 loop engineering → L14 graph engineering）+ 8 个渐进项目 + 前沿 harness 拆解（Pi / Claude Code / Codex / DeepSeek）

## 与本仓库的关系（2026-12-10 对照结论）

- **L01–L12 全部有等价或更强实现**（见 `harness-engineering.md` 各轮对照表）；教程的 40+ 检查项约 85% 已覆盖，多数为机制（gate/runner）而非散文。
- **已采纳**：`audit-harness.sh` 的“harness 自身完整性”思路 → 本地化为 `quality_gate.mjs` `checkHarnessIntegrity()`（16 零件存在性检查，缺失即 FAIL）。
- **已否决**（各有记录）：feature_list.json（第 16 轮）、质量文档 ABCD（第 20 轮）、OpenTelemetry（第 19 轮）、高吞吐合并（第 20 轮）、graph engineering（单 agent 单仓库，适用判据不满足）、harness-creator 全量脚手架（本仓库已成熟期，复用频率低于维护成本）。
- **L13 loop engineering**：maker-checker 已有（skill §5.0）；ratchet 模式已成文进 `session-notes/TEMPLATE.md`；goal/timer 循环模板未采纳（OpenSpec 四件套已是更强形态）。
