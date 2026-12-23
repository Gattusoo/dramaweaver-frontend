# Harness Engineering 效益评估（2026-12）

> **核实日期**：2026-12-23。**评估窗口**：2026-12-05（harness P0/P1 落地）→ 2026-12-23。
> **基线**：`docs/engineering/frontend-rework-retrospective-2026-11.md` §2/§9（2026-11-01 ~ 12-01，52 会话 / 407 指令）。
> **口径**：净效益 = 收益 − 成本；只用仓库内可核查证据（`test-results/` 为 gitignored 本机证据）；无法归因的单列，不编数字。
> **零件引入批次**：12-01 存量（`frontend-rework-prevention` 基线）/ 12-05–06 新增 / 后续追加。

## 0. 执行摘要

- **净判断：净效益为正（证据强度：中–强）**。确定性门禁、真实后端 smoke、独立 review、机械边界四类零件有直接拦截或修复实例；上下文分层、交接、索引类零件只有间接证据。
- **14 零件裁决**：保留 12 / 补强 1（⑬ metrics 周度体检）/ 观察 1（④ CI 运行证据）/ 精简 0。
- **关键数字**：12-05 以来 73 提交、20 个归档 change；12-19 真实后端全量 20 套件 1024/1024 通过；`gate` 2.2s；`smoke:backend` 全量 457s；真实联调未完成 14 → 5；归档未完成任务 2 → 0；颜色绕过 hex 92 → 91、rgba 89 → 89（基本未动）。
- **唯一确认的失效**：2026-12-18 前端会话越界修改后端仓库（规则无机械约束、会话内确认被当成"临时解除只读"）；12-19 已补 hook 阻断并修正记录。**最大未兑现项**：周度体检 17 天停更、颜色债目标 0 未推进、CI 运行历史无法核实。

## 1. 评估方法与口径

- **目的**：回答"哪些 harness 零件值得留、哪些该删/该补"，同时作为可复用的仓库复盘文档。
- **判定档位**：保留 / 补强 / 精简 / 观察；每档至少一条可核查证据，无直接证据写"无直接证据，仅设计合理性"。
- **证据强度**：强（有直接拦截/修复实例 + 数字）/ 中（机制验证 + 间接实例）/ 弱（仅配置存在或无直接实例）。
- **成本代理**（非工时）：运行耗时、harness 文件规模、git 路径提交数、失效/摩擦记录。
- **F-RC 判定**：机制在提交/归档前拦截或 review 发现并修复 = 被拦截；用户发现或归档后才暴露 = 复发；无实例/证据不足 = 未定。
- **限制**：无对照组；"没再发生"不等于"被机制拦住"；无工时与 token 数据，节省成本不可量化。

## 2. 收益：14 零件逐项

| # | 零件 | 引入批次 | 收益证据（路径 / 数字） | 裁决 | 强度 |
|---|---|---|---|---|---|
| ① | 常驻指令分层（CLAUDE.md + rules + skills） | 12-01 存量 → 12-06 重构 `77feb71` | CLAUDE.md 70/100（错误级预算；人为 +50 行验证 FAIL，`session-notes/2026-12-06-harness-principles.md:56`）；3 个 path-gated rules 78 行、2 skills 370 行；知识层引用 75/75 存活 | 保留 | 中 |
| ② | OpenSpec 四件套 + `npm run status` | 12-01 存量 | 12-05 后归档 20 个 change，归档未完成任务 0；10 active / tasks 69/152；`openspec validate --all` 37 passed 0 failed（`test-results/openspec-validate-2026-12-19.log`）；PROGRESS 30/60 | 保留 | 中 |
| ③ | `npm run gate` 静态检查 | 12-01 存量 → 12-05/06/10 扩展 | 落地即抓 3 处真实反向 import（`harness-engineering.md:171`）；幽灵路径测试定位 `src/api/ghost-file.ts`（`:113`）；当前 157 文件 0 违规/白名单 4、16 零件 0 缺失、文档链接 0 失效、token 0 不一致；2.2s | 保留 | 强 |
| ④ | CI + pre-commit + `gate_check.sh` | 12-06 新增 `2681134` | `core.hooksPath=.githooks` 已生效，pre-commit 调 `npm run gate`；`gate_check.sh` 被 12-08/12-09 归档 evidence 引用；CI workflow 存在（`.github/workflows/quality-gate.yml`）但运行历史本机无法核实（无 `gh` / 无日志） | 观察 | 弱 |
| ⑤ | Claude Code hooks（敏感文件 + 后端只读 guard + PostToolUse lint） | 12-06 新增 → 12-19 追加 `51e180c` | deny 18 条敏感文件；12-18 越界后 12-19 加后端只读 guard（修复本身是失效证据）；尚无拦截实例 | 保留 | 中 |
| ⑥ | 只读 reviewer + 交付流程 | 12-01 存量 → 12-06 接线 `77feb71` | 19 份 review 文件（`test-results/review-*.md`）：16 份"可修后通过"、2 份首轮"阻断"；12-11 首轮阻断修 12 项（含 404 路由、viewer 误显、spec 丢失）；12-18 前端 7 findings + 后端 9 轮 fresh-eyes（B1–B3 阻塞） | 保留 | 强 |
| ⑦ | mock smoke | 12-01 存量 | `npm run smoke` 8/8（159–169s，12-06/11/18 记录）；`smoke:all` 21/22（691s，唯一失败 `membership_identities` 为既有问题）；两次 `mock_409_smoke` 25s 超时 flake（12-08、12-18） | 保留 | 中 |
| ⑧ | `smoke:backend` runner + JSONL | 12-06 新增 `2191756` / `9e0207c` | 首跑 4/6 即暴露废弃 `Play.authorized_users` 种子与失效 `.sp-rail__item` 选择器（`harness-engineering.md:228-236`）；6→11→20 套件，12-19 20/20、1024/1024、457s；JSONL 151 run / 275 suite / 229 ok / 46 fail；12-18 4 套件 known-gap 转正向 | 保留 | 强 |
| ⑨ | contract canary | 12-06 新增 `2681134` | 7 模型全对齐（`test-results/contract-2026-12-19.log`）；12-18 抓到存量 drift：`LibraryAsset` 缺 `license/source/attribution`（`session-notes/2026-12-18-frontend-policy-approvals-consumption.md:42`），随后 bgm change 修复 | 保留 | 中 |
| ⑩ | visual audit + diff | 12-01 存量 audit → 12-06 新增 diff | 基线 52 条（`tests/visual-baseline.json`）；12-07/12-17/12-18 多次 `visual:full` 52/52 + diff PASS；无直接拦截回归的记录（仅噪声 MAD 0.06） | 保留 | 弱–中 |
| ⑪ | codebase index | 12-06 新增 `2681134` | 209 行索引，gate 内 `index:check` 一致；`index_smoke` 9/9（12-18 记录）；无直接拦截记录 | 保留 | 弱–中 |
| ⑫ | session-notes 交接 | 12-06 新增 `6dc540a` | 9 份交接 + 模板（12-06→12-18）；首份 12-06 记录"此前模板零使用"；12-18 对齐交接记录决策/阻塞/下一步 | 保留 | 中 |
| ⑬ | metrics 周度体检 | 12-06 新增 `d99bd1c` | 仅 12-06 一行，17 天未续（本报告补 12-23 行）；未形成趋势 | 补强 | 弱 |
| ⑭ | 知识衰减对策 | 12-06 新增 `ce96731` / `0b09d2f` | gate 知识层引用 75/75 存活、文档链接 0 失效、token 0 不一致；12-06 衰减实证 3 项全部靠"跑"发现（`harness-engineering.md:228-236`） | 保留 | 中–强 |

## 3. 成本与失效案例

### 3.1 运行开销

- `gate` 2.2s（2026-12-23 实测）；每次提交 pre-commit 跑 gate。
- `smoke:backend` 全量 457s（12-19；12-18 三次 443–472s）；12-11 11 套件 218–224s（`test-results/observability/smoke-backend.jsonl`）。
- mock smoke 核心 8/8 159–169s；`smoke:all` 691s（12-18）。
- `visual:full` 52 张（耗时未记录）。

### 3.2 维护规模（代理指标，非工时）

- `scripts/` 9 文件 + lib 共 3041 行；`.claude` 常驻 560 行（CLAUDE.md 70 + rules 78 + skills 370 + agent 42）；`tests/` 79 个 mjs 19,672 行（含产品回归测试）；`docs/engineering/` 2753 行（含历史存档）。
- 12-05 以来 73 提交中 **16 个 harness 自身提交**（13 个在 12-06 落地日；后续 3 个：`738f010` 零件完整性、`03c397c` status 崩溃修复、`51e180c` 后端只读 guard）；27 个提交触及 `.claude/ scripts/ .githooks/ .github`（含产品提交顺带改动）。

### 3.3 失效与摩擦

1. **2026-12-18 越界（最严重）**：前端会话在会话内弹窗确认后直接修改后端仓库（后端 `6c5bb63`、`4ace2ba`、`cb396bc`，49 文件 +3733/−351）；根因 = 边界只有文字规则、无机械阻断 + "临时解除只读"被当成先例写入文档；12-19 已改规则 + hook 阻断（`51e180c`）并修正记录；后端会话复核确认记录已写入后端 `docs/harness/verification-ledger.md`（截至 12-23 未提交）。
2. **脚本自身 bug**：`npm run status` 12-11 崩溃（`03c397c`）；import 分层正则首版漏报、JSONL 摘要正则漏匹配 5/6 套件（`harness-engineering.md:171-173`、`:189`）——均当周修复。
3. **flake**：`mock_409_smoke` 25s 超时两次（12-08、12-18）；`smoke:all` 21/22 既有失败（12-18）。
4. **存量告警**：颜色绕过 hex 92 → 91、rgba 89 → 89，目标 0 未达成；gate 长期 2 条 WARN。
5. **体检停更**：metrics 12-06 后 17 天无记录。
6. **CI 运行历史本机不可核实**。

## 4. F-RC1–F-RC8 对照（11 月基线）

| 根因 | 判定 | 有记录实例 / 证据 |
|---|---|---|
| F-RC1 决策未固化 | **复发** | 12-18 越界：规则在 CLAUDE.md §2 但无机械约束，会话内确认绕过；12-19 hook + 规则改写修复 |
| F-RC2 验证闭环错位 | **被拦截** | 12-06 runner 首跑抓出废弃 `Play.authorized_users` 与失效选择器；12-18/19 4 套件 known-gap 转正向；12-19 20/20、1024/1024 |
| F-RC3 契约无单一事实源 | **被拦截** | 12-18 contract canary 抓出 `LibraryAsset` 缺 `license/source/attribution`；12-18 4 个后端缺口由真实后端 smoke 暴露并修复 |
| F-RC4 全局改动无清单 | 未定 | 窗口内无全站换色类改动；颜色债 91/89 未清，token 同步 0 不一致 |
| F-RC5 设计诊断错位 | 未定 | 窗口内无设计方向推翻记录；`decisions/2026-11-27-ui-direction.md` 在窗口前 |
| F-RC6 进度事实源手工 | 未定（无复发实例） | status 崩溃 12-11 已修；PROGRESS 30/60、归档未完成任务 0；机制在位 |
| F-RC7 变更粒度/历史缺失 | 未定（无复发实例） | 12-05 起 73 提交、20 个归档 change；无缺失历史事件记录 |
| F-RC8 修复局部化/并行无互斥 | 未定（无并发实例记录） | 单写者规则与 lifecycle rules 在位；12-18 属跨仓库边界，不计入 |

## 5. 净判断与建议

- **净判断**：净效益为正，证据强度中–强；主要收益来自"跑时现算"的确定性门禁、真实后端 smoke、独立 review 与 12-19 补齐的机械边界。
- **分零件**：保留 12 / 补强 1 / 观察 1 / 精简 0。
- **建议**（本次不改 harness，按 Q12 另立 change）：
  1. 补强 hooks：matcher 仅 `Bash|Edit|Write`，未覆盖 `MultiEdit`/`NotebookEdit`；Bash 正则启发式可绕过。
  2. 补强 metrics 体检：改为归档时追加或脚本自动生成，否则该零件名存实亡。
  3. 观察 CI：确认 GitHub Actions 实际在跑；若未运行，CI 是纸面配置。
  4. 颜色债：91/89 绕过与 12-06 基线几乎持平，若目标仍是 0，需要专门 change（非 harness 缺陷）。
  5. 证据缺口：为 visual diff / codebase index / session-notes 补"直接拦截实例"记录，否则无法证明其单独效益。
  6. 补一条止损规则：同一失败模式第 2 次出现，或同一修复路径连续 2–3 轮仍不通过时，必须停下——① 复述根因假设；② 给出回退/换向/降级选项；③ 问用户或写进交接；禁止继续打补丁。现有 §7 反模式只覆盖"用户说还是不对"，没有"轮数/重复失败"触发；实例：`mock_409_smoke` 超时至少 3 次只留痕未专项定位、12-18 越界前弹窗选项未质疑方向本身。

## 6. 无法归因项

- false-done 事件（基线 6）、设计方向推翻（基线 3/7 周）、"先调研/给方案/我确认"纠正率（基线 14.7%）、零产出进度会话（基线 4）：窗口内无仓库记录，未统计 → 未定。
- 节省工时 / 返工成本：无工时数据 → 未定。
- CI 运行历史：本机无 `gh` / 日志 → 未核实。
- visual diff / codebase index / session-notes 的直接拦截实例：无记录，仅设计合理性与间接证据。

## 7. 证据索引

- 当前快照：`npm run status`、`npm run gate`（2026-12-23；日志 `test-results/gate-2026-12-23.log`、`test-results/status-2026-12-23.log`，gitignored）。
- 提交统计：`git log --since=2026-12-05`（73 提交；harness 自身 16 个）。
- 真实后端历史：`test-results/observability/smoke-backend.jsonl`（151 run / 275 suite / 229 ok / 46 fail；12-19 20/20 1024/1024 457s）。
- 独立 review：`test-results/review-*.md` 19 份。
- 交接与决策：`docs/engineering/session-notes/`（9 份 + TEMPLATE）、`docs/engineering/harness-engineering.md`（§3、§5.1、追加对照）、`docs/engineering/frontend-rework-retrospective-2026-11.md`（§2、§9）。
- 越界事件：`docs/engineering/reference/backend-frontend-alignment.md` §3、`docs/engineering/session-notes/2026-12-18-backend-frontend-alignment.md`、提交 `51e180c`；后端只读：`D:\pythonproject\ShortPlayGenerating` git log（`6c5bb63`、`4ace2ba`、`cb396bc`）与 `docs/harness/verification-ledger.md`（未提交复核记录）。
- 其他：`test-results/contract-2026-12-19.log`、`tests/visual-baseline.json`（52 entries）、`.github/workflows/quality-gate.yml`、`.githooks/pre-commit`、`.claude/settings.json`、`docs/engineering/metrics/README.md`。
