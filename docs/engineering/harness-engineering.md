# Harness Engineering 参考与项目落地建议

> 定位：研究参考 + 迭代路线，不自动加载。日常任务只需要 CLAUDE.md / `.claude/rules/` / skills；评估 harness 改造时再读本文件。
> 调研日期：2026-12-05。

## 0. 执行摘要

本项目已经不是“缺规则”，而是“规则大多有了，但部分还靠自觉”。当前最有价值的投入不是再写一份长文档，而是三件事：

1. **把门禁接入 CI / pre-commit**：让 `gate` / `index:check` 不依赖模型记忆。
2. **补确定性反馈**：rgba 色值、文档链接、mock 与 serializer 字段对照、视觉 diff。
3. **补长任务与评审闭环**：session-notes 交接、只读 reviewer subagent、每周指标快照。

## 1. 什么是 harness engineering

Harness engineering 指围绕模型设计“能稳定产出正确结果”的工作环境：指令分层、工具接口、任务状态、反馈回路（测试 / lint / 截图）、权限与边界、人工确认点。核心不是写更多提示词，而是让 agent 在可验证、可回滚、可逐步展开的工程系统里工作。

OpenAI 的表述是 **“Humans steer. Agents execute.”**：人负责方向与验收，agent 负责实现；仓库本身必须包含 agent 可用的上下文，且“给 agent 一张地图，不是一本 1000 页说明书”。

## 2. 外部参考与可借鉴点

| 来源 | 关键实践 | 对本项目的意义 |
|---|---|---|
| [OpenAI — Harness engineering](https://openai.com/index/harness-engineering/) | 约 100 行 `AGENTS.md` 作索引；结构化 `docs/` 树；用 linter / 结构测试强制架构边界；每个 worktree 可启动隔离应用；agent 自审 + 修复 CI；后台 agent 做持续清理 | 与本项目 `CLAUDE.md` + `docs/engineering/` + codebase index 方向一致；CI / 文档新鲜度已补（2026-12-05），下一步补边界 lint |
| [Anthropic — Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents) | 用 `claude-progress.txt`、`init.sh`、JSON 功能清单（只改 status 字段）跨上下文交接；每次会话先跑 smoke；功能必须端到端验证后才标通过；结束时提交并留下干净状态 | 本项目的 `tasks.md` 已承担功能清单；缺的是长任务的会话交接文件与“开始前先跑 smoke”的固定动作 |
| [Anthropic — Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) | 上下文是稀缺注意力预算；最小高信号 token；渐进披露；外部化记忆；用 subagent 做并行探索并只返回摘要 | 支撑本次把 CLAUDE.md 拆成 rules / skills / docs 的结构；后续应避免把大段证据塞进常驻文件 |
| [Anthropic — Building effective agents](https://www.anthropic.com/engineering/building-effective-agents) | 优先最简单架构；workflow 与 agent 分清；工具定义与提示词同等重要；用真实执行结果做 ground truth；设置停止条件与人工检查点 | 本项目大部分流程适合 workflow + gate，而不是全自动 agent；真实后端 smoke 就是 ground truth |
| [Anthropic — Writing tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents) | 工具按任务命名而非端点命名；小而清晰；输入输出 schema 固定；错误要可行动；大输出要分页/截断并提示如何缩小请求；用真实任务评估 | 适用于 `npm run gate` / `status` / `index` 等脚本的输出设计与错误提示 |
| [12-Factor Agents](https://github.com/humanlayer/12-factor-agents) | 拥有自己的 prompt / context / control flow；工具是结构化输出；小而专注的 agent；错误压缩进上下文；stateless reducer 便于重放与恢复 | 本项目“一个 change 一个 commit”“单写者”“gate 脚本确定性控制流”与之一致 |
| [SWE-agent](https://github.com/SWE-agent/SWE-agent) | 强调 Agent–Computer Interface（ACI）；保持最小、可 hack 的 harness；mini-SWE-agent 用约 100 行 Python 达到相近基准，说明“最小循环”本身就是优势 | 提醒不要为 harness 加过多框架层；本项目优先用简单 npm 脚本 + 现有测试 |
| [Aider](https://github.com/Aider-AI/aider) | 全仓 repo map 帮助模型定位；每次修改后自动 lint/test；自动提交、diff 与回滚 | 与本项目 codebase index + gate + 一 change 一 commit 对应；可补“修改后自动验证”闭环 |
| [OpenHands](https://github.com/All-Hands-AI/OpenHands) | 控制面 / 执行面 / 自动化面分离；本地、单容器、多容器多级 sandbox；状态与工作区持久化；支持 ACP 兼容 agent | 长期可参考其隔离执行模型；当前项目用隔离 Django + mock Vite 已满足大部分需求 |
| [Claude Code — Best practices](https://code.claude.com/docs/en/best-practices) | `CLAUDE.md` 保持短小；路径规则放 `.claude/rules/`；团队流程放 skills；零例外规则用 hooks / deny；能脚本化的检查不要靠提示词 | 已落地：`.claude/rules/` + 更薄的 CLAUDE.md；Git hook / CI / hooks 已于 2026-12-05 接入 |
| [Claude Code — Memory](https://code.claude.com/docs/en/memory) | `CLAUDE.md` 目标 <200 行；imports 不降低上下文成本；`.claude/rules/` 按 `paths` 加载；定期审计过期/冲突指令 | 解释了为什么“拆文件”比“加 import”更有效 |
| [Claude Code — Skills](https://code.claude.com/docs/en/skills) | `SKILL.md` <500 行；支持 `reference.md` / examples 按需读取；frontmatter description 控制在 1536 字符内 | 现有 skill 241 行可接受；后续把大表格/长模板移到同目录 reference 文件 |
| [Claude Code — Hooks](https://code.claude.com/docs/en/hooks-guide) | `PreToolUse` 可阻断危险操作；`PostToolUse` 做格式化 / 快速检查；`Stop` 可在完成前跑验证；退出码 2 把理由反馈给模型 | 适合把“改完要 lint / 不能改 .env”从提示词变成确定性行为 |
| [Claude Code — Subagents](https://code.claude.com/docs/en/sub-agents) | 独立上下文；只读 reviewer 用 `Read, Grep, Glob` + `permissionMode: plan`；适合把测试日志 / 搜索噪音隔离 | 可直接新增 `.claude/agents/code-reviewer.md`，作为固定 review 步骤 |
| [Claude Code — GitHub Actions](https://code.claude.com/docs/en/github-actions) | 在 CI 中运行 `@claude` / review workflow；权限最小化、secrets 管理、`--max-turns` 控制成本 | 若仓库托管 GitHub，可作为自动 review / 修 CI 的落地点；本地可先用 git hook |
| [Claude Code — Security](https://code.claude.com/docs/en/security) | 权限模式、sandbox、prompt injection、凭据保护；不可信内容不要直接喂给 agent | 项目有真实后端凭据 / .env；建议 deny `.env`、沙箱执行、保持单写者 |

## 3. 本项目现状对照

| Harness 能力 | 现状 | 入口 / 证据 | 判断 |
|---|---|---|---|
| 常驻指令 | 精简后的 `CLAUDE.md`；细则在 `.claude/rules/` | `CLAUDE.md`、`.claude/rules/*.md` | 已对齐“地图而非手册” |
| 流程知识 | 交付 gate skill、spec review skill | `.claude/skills/**` | 已有，按需加载 |
| 仓库可读性 | 静态代码索引：路由 / API / 反向依赖 / 测试 | `docs/engineering/codebase-index.md`、`npm run index` | 领先于多数项目，保持新鲜度即可 |
| 任务状态 | OpenSpec `tasks.md` + `npm run status` | `openspec/changes/**`、`scripts/quality_gate.mjs --status` | 已替代手工进度；`PROGRESS.md` 已缩为快照 |
| 确定性反馈 | tsc / lint / build / mock smoke / visual audit / gate；已接 CI + pre-commit | `scripts/*`、`tests/*`、`.github/workflows/quality-gate.yml`、`.githooks/pre-commit` | 已从“靠自觉”变为强制 |
| 真实环境验证 | 隔离 Django + 临时 sqlite + 真实 HTTP；2026-12-06 起有统一 runner `npm run smoke:backend` | `tests/smoke_backend.py`、`tests/*_backend_smoke.mjs`、`scripts/smoke_backend_runner.mjs` | 已有；runner 已把“手工拼 3 个命令”变成一条命令 |
| 边界与架构 | 颜色/rgba、文档链接、PROGRESS 预算、serializer↔类型已机械检查；依赖方向仍靠规则 | `scripts/quality_gate.mjs`、`scripts/contract_canary.mjs` | 主要剩余缺口：依赖方向 / 文件大小 |
| 长任务交接 | `docs/engineering/session-notes/TEMPLATE.md` | `docs/engineering/session-notes/` | 跨会话 change 按模板记录决策与验证 |
| 评审闭环 | 只读 reviewer agent（2026-12-06 已接入 delivery gate §5.0） | `.claude/agents/code-reviewer.md`、`.claude/skills/spec-review-checklist`、`.claude/skills/frontend-delivery-quality-gate/SKILL.md` | 实现后先 review，再进 gate；实现者自查不算数 |
| 度量与趋势 | `status` 有当前数字，无历史趋势 | `npm run status` | 低优先级，但可记录周基线 |

### 3.1 实践适配度评估

| 实践 | 参考来源 | 本项目现状 | 落地成本 | 预期收益 | 建议 |
|---|---|---|---|---|---|
| 仓库地图 / 代码索引 | OpenAI、Aider | 已有 `codebase-index.md` + `index_smoke` | 低（维护） | 高 | 保持 `index:check` |
| 薄入口 + 路径规则 + skills | Anthropic、Claude Code | 已落地 `CLAUDE.md` / `.claude/rules/` / skills | 低 | 高 | 保持每次归档时审计 |
| 确定性 gate（build/lint/test/截图） | OpenAI、Anthropic | `gate` / `gate:full` / `smoke` / `visual` + CI / pre-commit | 中 | 高 | 已落地（2026-12-05） |
| 自动格式化 / 变更后检查 | Claude Code hooks、Aider | `PostToolUse` 对编辑文件跑 oxlint；PreToolUse 保护敏感文件 | 低–中 | 高 | 已落地（2026-12-05） |
| 长任务进度 / 交接文件 | Anthropic long-running | session-notes 模板 | 低 | 中 | 已落地，按需使用 |
| 契约 canary | OpenAI、Anthropic | `npm run contract:check` 覆盖 play / asset / model / assistant | 中 | 高 | 已落地；仍需真实后端 smoke |
| 视觉回归 diff | Anthropic、Aider | `npm run visual:diff` 对比 52 张截图（SHA + 灰度签名，容忍渲染噪声） | 中 | 高 | 已落地，基线 `tests/visual-baseline.json` |
| 只读 reviewer subagent | Claude Code subagents | `.claude/agents/code-reviewer.md` | 低 | 中 | 已落地 |
| 依赖方向 / 架构边界 lint | OpenAI harness engineering | 主要靠文档规则 | 中 | 高 | P2：先检查循环依赖与页面→API 边界 |
| sandbox / devcontainer | OpenHands、Claude Code security | 隔离 Django + mock Vite；无统一开发容器 | 中–高 | 中（安全收益高） | P3：按部署方式决定 |
| 度量趋势 | OpenAI、Anthropic | `status` 有当前值；无历史 | 低 | 中 | P2：每周归档一份快照 |

## 4. 建议路线（按投入产出排序）

> 状态：P0/P1 已于 2026-12-05 落地，P2/P3 待办。

### P0：把已有门禁变成不可绕过（已完成）

1. **接 CI / pre-commit**：`.github/workflows/quality-gate.yml` 在 push/PR 跑 `gate` + `index:check`，PR/nightly 跑 `gate:full`；`.githooks/pre-commit` + `.githooks/commit-msg` 用 `npm run hooks:install` 启用，提交前跑 `gate`（含索引新鲜度）并阻断敏感文件，commit-msg 校验 Conventional Commits 首行。
2. **扩展 `quality_gate.mjs` 的确定性检查**：
   - hex + rgba 颜色字面量都统计；`--strict-colors` 同样作用于 rgba。
   - 文档相对链接存在性（`docs/**`、`.claude/skills|rules|agents`、`CLAUDE.md`、`README.md`、`PROGRESS.md`）。
   - `PROGRESS.md` >60 行告警。
   - `CLAUDE.md` >100 行直接 FAIL（2026-12-06 增：「地图不给说明书」原则机制化——目录页超预算即错误级，防止常驻上下文膨胀）。

### P1：补两类高价值反馈（已完成）

3. **契约 canary**：`npm run contract:check` 只读解析后端 serializers，对照前端类型；覆盖 Play / Asset / LibraryAsset / TaskRecord / CreationModel / AIProvider / AssistantMessage。后端仓库不可用时 SKIP；**不替代**隔离真实后端 smoke。
4. **视觉回归基线**：`npm run visual:diff` 对比 `tests/visual-baseline.json`（SHA-256 + 32×32 灰度签名；亚像素噪声不失败）；`-- --update` 显式接受新基线，manifest 有失败/空白时拒绝更新。视觉审计自动启动确定性 mock（冻结时间、关闭随机推进/抖动），两次连续运行可复现。
5. **长任务会话交接模板**：`docs/engineering/session-notes/TEMPLATE.md`，只写上下文、决策、验证与阻塞，不复制 tasks 状态。

### P2：优化 agent 工作方式

6. **固定 review 步骤**（已于 2026-12-06 落地）：实现完成后先跑只读 review（`/code-review` 或 subagent），findings 写一个文件去重，再进 gate。避免“自己改自己审”的盲区。已写入 delivery-quality-gate skill §5.0 与 CLAUDE.md「边界」（“干活的人和检查的人分开”），reviewer 判断进入 Gate 报告。
7. **文档 / 索引 / 指令条目 gardening**：每周或每轮归档后跑一次 `npm run index:check` + `gate`（含文档链接、知识层引用存活）；结构变化必须 `npm run index`。**指令条目级审计**（2026-12-06 扩入）：审计 `.claude/rules|skills`、CLAUDE.md 时逐条问三个问题——①来源（为什么加这条）②适用条件（什么时候需要）③**过期条件（什么情况可以删）**；过时、冗余、矛盾的条目直接删，像管理代码依赖一样管理指令。知识衰减的"过期条件"与原则 10 时效框架（skill §4.1）同源：能变测试的变测试，必须写文的带核实日期，负向断言最高危。
8. **度量趋势**：在 `npm run status` 输出中保留每周快照（仅归档到 `docs/engineering/metrics/`），观察 rework / false-done / 真实联调债是否下降。

### 2026-12-06 追加（验证手段 + context anxiety）

9. **真实后端统一 runner**（已落地）：`npm run smoke:backend`（`scripts/smoke_backend_runner.mjs`）自动起停隔离 Django + 非 mock Vite、串行跑 6 套真实后端套件、端口避让 8000/5199、环境缺口前置报错（`BACKEND_ROOT`/`BACKEND_PYTHON` 可覆盖）。修 runner 过程中顺带修复两处真实断裂：`tests/smoke_backend.py` 种子还在用已废弃的 `Play.authorized_users`（改为 `PlayMember`），以及后端 Django 5.2 需要 `DEPLOYMENT_MODE=shared` 才允许非回环 ALLOWED_HOSTS。
10. **context anxiety 对策**（已落地）：delivery-quality-gate skill §6 —— 跳过验证必须显式声明“未验证 + 原因”，上下文接近上限的固定动作是写 session-note 交接并停在干净边界，禁止“匆忙收尾 + 简化方案 + 静默降级”。

### 2026-12-06 追加（知识地图四原则对照）

外部“怎么画好知识地图”四原则 vs 本仓库实现（记录此对照是为了防止将来重复建设）：

| 外部原则 | 本仓库等价实现 | 状态 |
|---|---|---|
| 1 知识靠近代码 | **path-gated rules**（`.claude/rules/` frontmatter `paths`）：触达 `src/api/**` 自动加载契约规则——比模块 README 更进一步，agent 不需要“记得去读”。**已明确否决模块 README 方案**：与 rules/codebase-index 形成第二事实源，违反本仓库“不维护第二份”维护原则，且 README 不会自动加载 | 已等价实现 |
| 2 标准化入口文件 | `CLAUDE.md`（<100 行，gate 错误级预算）：什么项目/怎么跑/怎么验证三问有答 | 已实现 |
| 3 最小但完备 | “最小”：100 行预算 + 维护原则（删掉不影响决策的条目不该存在）；“完备/不过期”：知识层引用路径存活检查（见原则 4 行） | 已实现 |
| 4 和代码一起更新 | 索引新鲜度 + 文档链接 + **知识层引用存活检查**（`checkKnowledgePaths`，gate warning）：规则引用的文件被删/改名后规则会静默腐烂——现在 gate 报 `file:line → 丢失路径`。只扫活知识层（CLAUDE.md/README/`.claude/{rules,skills,agents}`），不扫 `docs/engineering/**` 历史存档（引用当时状态合法）；裸文件名（`design.md`/`manifest.json` 等通配泛指）不判——误报成本高于漏报，只抓“明确仓库路径已不存在”的高置信腐烂 | 已落地 |

**实测记录**（2026-12-06）：现有知识层 69 个路径引用全部存活；投放幽灵路径 `src/api/ghost-file.ts` 被 `file:line` 精确定位告警，还原后归零。

**lost-in-the-middle 的本地解法（2026-12-06）**：外部经验"指令别放长文本中部"——本仓库的主解法是**分层加载**（rules 按路径、skills 按任务门控，agent 需要时才读，常驻文件只 70 行），位置焦虑因此被大幅稀释；辅助解法是 CLAUDE.md 的结构调整：高频的验证命令前置（§3），十条硬约束放文件尾（§5，纯移位零信息损失），指针节（§4）逐条带适用条件（"什么时候必读"）。

### 2026-12-06 追加（上下文连续性四工具对照）

外部"跨会话保持上下文连续"四工具 vs 本仓库等价物（防照搬记录）：

| 外部工具 | 本仓库等价物 | 结论 |
|---|---|---|
| PROGRESS.md 全量状态快照（测试数字/已完成/进行中） | **该形态已明确否决**（R9：OpenSpec tasks 是唯一任务账本；openspec/PROGRESS.md 只做快照入口，gate 60 行预算；"测试状态 42/43"这类易腐数字写散文 = 原则 10 论证过的静默腐烂，数字以命令输出为准） | 不照搬 |
| DECISIONS.md 决策日志 | `docs/engineering/decisions/`（按日期分文件）+ openspec design.md + session-notes"关键决策"（含被否决选项），git 天然版本化 | 已更强 |
| git 提交检查点 | R8 写会话与提交纪律（一个 change 一个 commit，message 含做什么为什么） | 已覆盖 |
| init.sh 上下班流程 | 上班：skill §0b 第 0 步（先读交接）+ **新增：跑 `npm run gate` 记开工基线**（区分"本来就有的告警"与"本会话引入的问题"）；下班：skill §6 主动写交接 | 已落地（本轮补基线） |
| 混合策略（60% 窗口阈值） | skill §6 量化触发线：任务所需上下文估计超窗口 60% 就开始交接；短任务单会话完成不需重置 | 已落地（本轮量化） |

### 2026-12-06 追加（任务边界 WIP=1 四方法对照）

外部"划清每次任务的边界"四方法 vs 本仓库等价物（防照搬记录）：

| 外部方法 | 本仓库等价物 | 结论 |
|---|---|---|
| 强制 WIP=1 | skill §0b WIP=1 规则（本轮补齐半缺口——此前只有 UI gate "一次只改一个页面"和 R10 单写会话覆盖单页面/单会话粒度，未覆盖"功能点"粒度）；"顺手做的 B 记进 tasks 不捎带实现" | 已落地（本轮补） |
| 显式完成证据（每任务给 curl/输出示例） | R4 + skill §5.2 证据要求（每个 `[x]` 须命令结果/截图路径/真实后端记录/blocked 三态）+ gate `--require-complete` 在完成时检查 | 已更强（机械检查而非示例） |
| 范围表面外部化（JSON 功能清单文件） | **该形态明确否决**：OpenSpec tasks 是唯一任务账本（R9），再加一份 JSON 功能清单 = 第二事实源反模式（原则 5 已论证过；harness doc §6 防重复建设） | 不照搬 |
| 监控验证完成率 VCR（<1.0 阻止新任务） | **该指标明确否决**：blocked 三态已等价实现（未验证任务不勾完成、显式声明原因，gate 在完成时拦截而非启动时——启动时算 VCR 需要预知未来，只能在完成时看真实状态）；新增指标无增量信息 | 不照搬 |

### 2026-12-06 追加（功能清单与状态门控对照）

外部"用功能清单约束 agent"四要素 vs 本仓库等价物（防照搬记录）：

| 外部要素 | 本仓库等价物 | 结论 |
|---|---|---|
| 最小功能清单三元组（behavior/verification/state） | **`docs/features.md` 明确否决**：42+ `tests/*.mjs` 每条断言已是事实上的行为清单（behavior=断言文本，verification=跑测试命令），再建一份 = 第二事实源反模式（原则 5 已论证）；行为清单必须跟着代码变，tests 跟着代码变是义务，`features.md` 跟着变是愿望 | 不照搬 |
| 持久化 `state: passing` 字段 | **持久化状态文件明确否决**（原则 10）：代码改了、状态没更新 → agent 按假状态自信地走，静默腐烂零运行时信号。等价物是**跑时产生状态**：smoke/gate 每次执行现算零腐烂 + 完成时 `--require-evidence` 查证据落盘 + 归档时 gate_check.sh 四步机械重跑 | 不照搬（形态） |
| harness 控制状态转移（agent 不能自己标 passing） | **本轮接线**：判定权在验证命令的执行结果，`[x]` 只是誊写不是判断——skill §5.2 增补 + `--require-evidence`（gate 已有该机制但**从未被任何入口调用**，本轮接入 skill §5.1 命令与 gate_check.sh）；证据落 `evidence.md`（§5.4 格式）不再只进聊天 | 已落地（本轮接线） |
| CLAUDE.md 写规则 | 已有 R4/R7（验证口径三态 + 每个证据）+ skill §5.2 证据要求；本轮补"证据必须落盘"与判定权条款 | 已覆盖 |
| 粒度校准（一次会话能完成） | 已有：smoke 按功能分套件文件（billing/credentials/membership/assistant...），tasks 按功能点分节 | 已覆盖 |

### 2026-12-06 追加（防止提前宣告完成四方法对照）

外部"防止 agent 提前宣告完成"四方法 vs 本仓库等价物（防照搬记录）：

| 外部方法 | 本仓库等价物 | 结论 |
|---|---|---|
| 外部化终止判定（harness 独立校验，不看 agent 置信度） | 已最强：`gate --require-complete --require-evidence` + gate_check.sh + smoke:backend 全机器判定；skill §5.2 判定权条款（第 16 轮）——"agent 不得自己宣判通过"已成文 | 已覆盖 |
| 三层终止校验（静态→运行→系统级） | 机制早已全部存在（gate/tsc/lint/build → mock smoke/contract:check → smoke:backend/visual），但**递进纪律未成文**——本轮在 skill §5.1 成文："gate 是纯静态检查，gate 通过 ≠ 完成"，上层未过不进下层，第 3 层未跑不许标完成 | 已落地（本轮成文） |
| 可操作错误反馈（"哪里错+怎么改"而非"错了"） | 已达标（无新动作）：runner:61-63 环境缺口指路"用 BACKEND_ROOT 覆盖"；runner:218-228 套件失败输出 exit code + 尾 40 行原始日志 + 启动失败 dump Django 尾 1500 行；runner:126 Django 就绪失败 dump 尾 3000 行；smoke_mock:172-173"缺少 playwright-core；修复：npm install"；各套件 FAIL 行自带响应快照（`FAIL <name> — {实际响应}`） | 已覆盖（带行号证据） |
| 捕获运行时信号（启动就绪/关键路径/副作用/资源清理） | 已达标（无新动作）：启动就绪 = runner 轮询 fetch 60s 超时报错带日志（:157-169）；关键路径/副作用 = 45/51/12/25 条 PASS 行实时核对实际响应；资源清理 = 种子脚本 `TemporaryDirectory` 上下文退出即删临时 sqlite（tests/smoke_membership.py:31，无需 rmSync）+ runner `stopTree` 按进程树杀（:91-96）+ finally 兜底（:229-233）——已验证无泄漏 | 已覆盖（带行号证据） |

**顺带证伪一个反模式**：runner 注释声称"清理临时目录"但代码无 rmSync——实际清理靠 Python 侧 `TemporaryDirectory` 上下文管理器，注释描述的是系统行为不是本文件代码；机制正确，命名归属在种子脚本。运行时信号四项全部达标，这轮唯一真缺口是层级纪律成文。

### 2026-12-06 追加（架构边界与端到端四方法对照）

外部"跑通完整流程才算真正验证"四方法 vs 本仓库等价物（防照搬记录）：

| 外部方法 | 本仓库等价物 | 结论 |
|---|---|---|
| 架构边界先行（分层领域架构 + 自定义 lint 机械执行依赖方向） | **本轮落地 import 分层 gate**（`checkImportLayering`）：五层方向 types←api←mock←页面/组件 只许向下；存量 3 处违规白名单注记（含理由与正位方向），新增违规 = gate FAIL。落地即抓到 3 处真违规——原则"agent 会复制仓库已有模式"在本仓库的实证：`WorkCard` 反向 import `@/pages/public/*`（组件层借页面层资源）、dev 预览页直连 mock 种子、types re-export api 类型 | 已落地（本轮） |
| e2e 是跨组件改动的完成前置 | 已有：skill §5.1 三层终止校验（第 17 轮成文）——第 3 层（smoke:backend/visual）未跑不许标完成；36 个 e2e 套件按功能域分文件 | 已覆盖 |
| 面向 agent 的三要素错误消息 | 已达标并在本轮复用：gate 违规消息 = `文件 import 'x'（why）WHY: … FIX: …`；白名单条目自带 reason，修复后可删（gate 对失效白名单发 warning——知识衰减的机械对策） | 已落地（本轮强化） |
| 审查反馈提升流程（新错误类型 → 自动检查） | 已有形态但未成文：同类扫描（skill §4）+ smoke-debt change（3 条断言债立项）就是"审查发现 → 回流"；本轮是实例——dry-run 检查器发现 3 处违规后即沉淀为 gate 检查。**通道已存在：review findings → smoke/gate 断言，按此路径走即可，不需要新流程文件** | 已覆盖 |

**白名单即技术债台账**：每条注明正位方向与所属 change，修复即删（gate 过期检测自动提醒）；白名单膨胀 = 架构债上升的可视化指标。

### 2026-12-06 追加（可观测性四方法对照）

外部"搭建可观测性"四方法 vs 本仓库等价物（防照搬记录）：

| 外部方法 | 本仓库等价物 | 结论 |
|---|---|---|
| harness 内置运行时信号采集 | **本轮补落盘尾巴**：runner 起停/就绪轮询/PASS/FAIL 行/日志留存本就自动（36 套件即 36 条关键路径执行记录，带响应快照）；新增 `recordTrace` 把套件结果（名/ok/pass 数/时长/端口）与 run 汇总 append 进 `test-results/observability/smoke-backend.jsonl`（JSONL 时间序列，只追加不删改；gitignore——观测数据不进版本库）。会话内输出 → 落盘 → 下会话可直接查 | 已落地（本轮补落盘） |
| 冲刺合同（范围/验证标准/排除项） | **形态已有且更强**：OpenSpec 四件套 = What Changes（范围）+ tasks 证据命令（验证标准）+ `## Non-goals`（排除项，CLI 模板原生字段，21/24 change 已用）+ skill §0a 需求澄清六维度（比"协商"更早一步——写 change 前先问清） | 已覆盖 |
| 评估评分标准（ABCD 表） | **明确否决**：gate 已是错误级 FAIL/WARN/PASS + 数字统计（如 `152 files / 0 violations / whitelist 4`）；三态 + 计数比字母等级信息量大，"评分 B"是 `tests 180/342` 的降维投影 | 不照搬 |
| OpenTelemetry trace 标准化 | **明确否决**：trace/span 是分布式多服务排障工具；单 agent 单仓库的等价物 = gate `--json`（结构化信号）+ git commit（天然检查点）+ session-note（跨会话 trace）+ 本轮 JSONL（套件级 span）。引入 Jaeger/Zipkin 是为外部形状引入整条基础设施 | 不照搬 |

**落地即抓到第二个检查器 bug**：摘要正则第一版 `/checks passed/`——6 套件里只有 membership 用 `N/M checks passed`，其余 5 个是 `N/M passed`，首版恰好匹配不上多数；修正为 `(\d+)\/(\d+)(?:\s+checks)?\s+passed` 双格式兼容。教训同第 18 轮：信号采集器必须对**真实全量数据**验证，单套件验证 ≠ 全量验证。

### 2026-12-06 追加（会话交接与清理六方法对照）

外部"每次会话结束前做好交接"六方法 vs 本仓库等价物（防照搬记录）：

| 外部方法 | 本仓库等价物 | 结论 |
|---|---|---|
| 清洁状态=完成必要条件（出口清单） | **本轮成文**：skill §6a 六项出口清单（验证三层/对照开工基线 gate/commit/session-note/临时文件/调试残留），与 §0b 开工基线对称闭环。组件早已全在（oxlint no-debugger、gate、git status），缺的只是清单形态；实查 src：console.log/debugger/TODO 均为 0 | 已落地（本轮成文） |
| 功能清单（调度/验证/交接三用） | **维持第 16 轮否决**：OpenSpec tasks 是唯一账本，调度=用户+§0b、验证=gate、交接=session-note；再造清单=第二事实源 | 不照搬 |
| 双模式清理 | 即时=每轮 commit 前 gate（19 轮实践）；定期=**本轮补 P2-8 缺口**：`docs/engineering/metrics/README.md` 落地（8 个体检项全部来自 gate/status 现有输出，零新增采集；只 append 不修订；异常当场不修先立项——与 WIP=1 一致） | 已落地（本轮补定期） |
| 质量文档（模块 ABCD 打分） | **否决**：模块级健康信号 gate/status 已实时输出（颜色债/白名单/联调债/未归档）——跑时现算零腐烂；打分文档 = 第 19 轮评分否决的模块版 + 原则 10 静默腐烂（"支付模块 A"写后代码变了分数不变，零运行时信号） | 不照搬 |
| 定期简化 harness（禁用组件跑基准） | **判据澄清后确认为已覆盖**：Anthropic 移除的是"补偿模型能力不足"的组件（任务拆分）；本仓库 gate 检查的是**不变量**（契约/证据/分层方向），不随模型能力演进过时。组件退出条件已含在 P2-7 三问（每条指令问"什么情况可删"）；真要裁撤时先跑 gate:full 基准对照 metrics/ 趋势 | 已覆盖（判据不同） |
| 高吞吐合并策略（快合快修） | **前提不适用**：本仓库单写会话（R10）、单审查者、直推 main 无 PR 流；"agent 3.5 PR/天超人类审查带宽"场景不存在，放宽合并检查与单写会话纪律直接冲突 | 不照搬（前提不成立） |

### 2026-12-10 追加（外部课程 learn-harness-engineering 对照）

仓库 `walkinglabs/learn-harness-engineering`（14 讲 + 8 项目 + `audit-harness.sh` + `harness-creator` skill）对照结论：

| 课程项 | 本仓库处理 | 结论 |
|---|---|---|
| L01–L12（五子系统/WIP=1/三层验证/可观测性/清洁状态） | 20 轮已落地等价或更强物（多为机制而非散文）；audit 40+ 检查项约 85% 已覆盖 | 已覆盖 |
| L13 loop engineering | maker-checker 已有（§5.0）；**ratchet 已成文**（session-notes TEMPLATE："验证不通过 = revert 到上一绿点，禁止带病前进"）；goal/timer 循环模板否决（OpenSpec 四件套更强） | 已落地（ratchet 本轮成文） |
| L14 graph engineering | **否决**：单 agent 单仓库无并行/分支/回退编排需求；图的"提前决策"由 OpenSpec 四件套承担 | 不照搬 |
| audit-harness.sh | **本轮本地化**：`checkHarnessIntegrity()` 进 gate（16 零件存在性检查，缺失 FAIL）——harness 自身零件（skill/rules/hooks/runner）被误删时跑 gate 即尖叫 | 已落地（本轮） |
| harness-creator skill | **否决全量形态**：组件全有但散落为 checklist（§5.2）+ TEMPLATE + 四件套；一键生成器价值低于维护成本 | 不照搬 |
| 课程本身 | `docs/engineering/reference/harness-course-walkinglabs.md` 索引（采纳/否决记录，非事实源） | 已收录 |








### 2026-12-06 追加（知识衰减）

**知识两种死法**：被删（路径腐烂，`checkKnowledgePaths` 覆盖——大声失败）和悄悄变错（语义腐烂：文件还在、断言已假——**静默**，agent 按错地图自信地走，比没有文档更危险）。

**本仓库衰减实证**（2026-12-06 `npm run smoke:backend` 建立时一次性暴露 3 项）：

| 过时条目 | 静默腐烂时长 | 发现方式 |
|---|---|---|
| `tests/smoke_backend.py` 种子用废弃 `Play.authorized_users`（后端 11-16 成员体系重构后失效） | ~20 天 | 靠跑（runner 第一次真跑即炸） |
| `billing_backend_smoke` 选择器 `.sp-rail__item`（MainLayout DOM 改版后失效） | 未知 | 靠跑（runner 全量） |
| 个人 memory 里 21–34 天前的行为断言 | 21–34 天 | 系统过期提醒 + 人工核对 |

**规律：全部靠“跑”发现，零项靠“读”发现**——可执行知识（smoke 断言/canary/索引）腐烂会尖叫，散文断言腐烂无声。

**对策**（已落地）：①能变成测试的断言优先变成测试（smoke 断言比文档活得久）；②必须写文的行为断言带核实日期与依据（`frontend-contracts.md` API 行为节为范例）；③delivery-quality-gate skill §4.1 知识时效扫描——change 使活知识断言过时必须在同 change 更新，负向断言（“没有 X”）单列最高危（后端加 X 那天它就成毒药，且无运行时信号）；④§5.1 度量表加知识时效指标。

## 5. 可直接落地的文件清单

| 文件 | 作用 | 参考来源 |
|---|---|---|
| `.github/workflows/quality-gate.yml` | CI 跑 `npm run gate` + `npm run index:check`；`gate:full` 放 PR / nightly | OpenAI harness engineering、Claude Code GitHub Actions |
| `.claude/settings.json` | 权限 deny `.env` 等敏感文件；`PostToolUse` 对 `Edit\|Write` 跑快速 lint；按需加 `Stop` 验证 hook | Claude Code hooks / security |
| `.claude/agents/code-reviewer.md` | 只读 reviewer：`tools: Read, Grep, Glob`，`permissionMode: plan`，输出分级 findings | Claude Code subagents |
| `scripts/quality_gate.mjs`（扩展） | 文档相对链接检查合并进 gate，未单独建 `check_docs_links.mjs` | OpenAI docs freshness |
| `scripts/contract_canary.mjs` | 只读解析后端 serializers，对照前端类型字段；覆盖 play / asset / model / assistant | Anthropic 契约闭环、OpenAI 结构测试 |
| `tests/visual_diff.mjs` | 对比 `visual_audit` manifest / 截图 SHA + 灰度签名，标记关键页面变化 | Aider / Anthropic 端到端验证 |
| `docs/engineering/session-notes/TEMPLATE.md` | 跨会话长任务：目标 / 决策 / 验证 / 下一步 / 阻塞 | Anthropic long-running harness |
| `docs/engineering/metrics/README.md` | 每周记录 rework / false-done / 真实联调债趋势 | OpenAI / Anthropic 度量实践 |

**最小 P0 组合**：CI(pre-commit) + `gate` 的 rgba/文档链接扩展 + 仓库索引新鲜度。这三项不需要改业务代码，先把“靠自觉”的部分变成 harness 强制。

> 除 `docs/engineering/metrics/README.md`（P2）外，上表文件已于 2026-12-05 落地。

### 5.1 建议的 harness 度量

| 指标 | 定义 | 采集方式 |
|---|---|---|
| gate 首次通过率 | 第一次 `gate` / `gate:full` 即通过的比例 | CI 日志或本地记录 |
| 索引新鲜度 | `index:check` 通过率 | `npm run index:check` |
| 真实联调债 | `status` 中真实联调未完成项数量 | `npm run status` |
| 虚假完成事件 | 用户明确说“没改/没修/为什么说已改”的次数 | 会话复盘 / 周报 |
| 视觉证据覆盖率 | UI 改动附带截图/manifest 的比例 | tasks / PR 记录 |
| 评审前发现率 | review 在 gate 前发现的缺陷数 | findings 文件 |
| 变更周期 | change 从开始到归档的中位时间 | OpenSpec / git |
| 知识时效 | 单位时间内暴露的过时知识条目数（衰减率）；gate freshness 家族失败数 | gate 输出（引用失效/索引过期/契约 canary）+ smoke 暴露的过时断言复盘 |

## 5.2 新仓库引导 checklist（初始化阶段模板）

> 来源：外部"让 agent 每次工作前先初始化"建议的本地化。**本仓库已于 2026-12-06 对照全过此阶段**（五项产出均有等价物与实测证据），本节仅供**将来开新仓库时**（如新前端项目/工具仓库）作引导清单，不构成本仓库的待办。

第一个会话只做初始化，不写业务代码。五个产出 + 验收清单：

- [ ] **可运行的环境**：依赖能装、项目能启动；Node/Python 版本用 `engines`/`.nvmrc` 锁定（装错当场报错，不等到运行时炸）
- [ ] **可验证的测试框架**：至少一个示例测试能通过——证明框架本身配好了，不是"以后再补测试"
- [ ] **启动就绪清单**：入口文件（CLAUDE.md）能只看仓库回答"怎么跑/怎么测"；环境约定单独成文档（参照本仓库 `docs/engineering/reference/env-setup.md` 形态）
- [ ] **任务分解**：有序任务列表 + 每个任务带验收标准（本仓库形态 = OpenSpec change 四件套 + `openspec validate`；新仓库至少要有带验收标准的任务文件）
- [ ] **Git 检查点**：初始化完成提交一个干净 checkpoint，后续工作从此开始

**热启动**：不要从空目录开始——用模板（create-vite/fastapi-template 等）预置目录结构、依赖配置、测试框架，只留项目特有的初始化；初始化的检查清单照上面五条验收。

**完成条件**：五条全过 = 初始化完成；缺任何一条，后续会话会把它当"环境问题"反复消耗上下文（见 §2 环境缺口提前可見、§3.1 表"自动格式化/检查"行）。

## 6. 不建议照搬

- **“0 行手写代码、agent 自动合并”**：OpenAI 的案例依赖深厚的测试、隔离环境和长期投资；本项目还在补真实联调债，贸然放权会放大错误。
- **再造一套功能清单**：OpenSpec `tasks.md` 已经是任务账本，额外 JSON feature list 会变成第二事实源。
- **把所有规范塞进一个 AGENTS.md**：常驻上下文越长，遵守率越差；继续维持“CLAUDE.md 地图 + rules 按路径 + skills 按任务 + docs 按需”。
- **为每个页面写单独规则文件**：规则应按文件类型/领域分组（API、UI、lifecycle），不是按页面复制；否则维护成本高于收益。
