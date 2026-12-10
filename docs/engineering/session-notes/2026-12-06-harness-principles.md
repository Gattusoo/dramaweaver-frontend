# 会话交接：harness principles（harness engineering 十原则落地）

**日期**：2026-12-06
**Change**：无单一 change（跨仓库文档/基建/测试基建批次，已分 8 个 commit；smoke 断言债立项为 `frontend-backend-smoke-debt`）
**目标**：把 harness engineering 十条原则逐条落地为本仓库的机制（约束而非叮嘱），并把个人 memory 事实源全部固化进仓库。

> 本文件是该机制的第一个使用者——此前的会话从未写过交接（模板 12-05 建立后零使用）。下个会话接手 smoke-debt 或归档工作时**先读本文件**。

## 已完成（全部已提交，工作区干净）

- **CLAUDE.md 重构为地图**（69/100 行，gate 错误级预算检查）：技术栈/架构约定/验证命令/规则指针/边界；R1–R10 迁至 delivery-quality-gate skill 为唯一权威。commit `77feb71`；后续按"指令分层"建议重组（指针带适用条件、十条硬约束移文件尾，lost-in-the-middle 对策）。
- **边界节十条原则**：①仓库唯一事实源 ②约束而非微操+干活/检查分离 ③需求模糊先问清（skill §0a 六维度 gate）④地图不给说明书 ⑤隐性约定当场固化 ⑥环境缺口提前可见 ⑦完成由验证命令判定+context anxiety（skill §6）⑧跨会话状态在仓库不在会话记忆 ⑨知识地图四原则对照（path-gated rules 否决模块 README；`checkKnowledgePaths` 引用存活检查，commit `0b09d2f`）⑩知识衰减（skill §4.1 时效扫描；负向断言最高危；核实日期惯例）。
- **review 分离**：skill §5.0 独立 review；`.claude/agents/code-reviewer.md`（已存在，本轮接线进 gate）；Gate 报告加 `review:` 行。
- **`npm run smoke:backend`**（`scripts/smoke_backend_runner.mjs`）：自动起停隔离 Django+非 mock Vite，串行 6 套件，端口避让 8000/5199。真实后端验证：membership 45/45、creator_flow 51/51、assistant 12/12、harness 25/25 通过。commit `2191756`。
- **修复真实断裂**：`tests/smoke_backend.py` 种子用废弃 `Play.authorized_users` → `PlayMember`（后端 2026-11-16 成员体系重构）；后端 Django 5.2 需 `DEPLOYMENT_MODE=shared`（runner 已内置）。
- **环境加固**（commit `d2158a5`）：engines `>=24 <25` + `.nvmrc`、`tests/lib/edge.mjs`（27 套件去硬编码 Edge 路径）、删 `tests/node_modules` 孤儿目录。
- **memory 固化清空**：10 条 memory 全删——ui-direction/rollout→`docs/engineering/decisions/`，即梦 IA/联调踩坑→`docs/engineering/reference/`，API 行为约定→`.claude/rules/frontend-contracts.md`，setSearchParams→`.claude/rules/frontend-lifecycle.md`；MEMORY.md 只存 user/feedback 原则声明。
- **上会话 P0/P1 未提交产物补提交**（commit `2681134`）：CI/hooks/gate 扩展/索引/契约 canary/视觉 diff/确定性 mock/IA 三个 change。

## 关键决策

- **R1–R10 迁移到 skill 而非保留在 CLAUDE.md**：地图 <100 行 vs 完整规则不可兼得；skill 按任务门控加载。后续规则改动只改 skill，不要把手册内容塞回 CLAUDE.md（gate 100 行预算会 FAIL）。
- **CLAUDE.md 超预算用 addProblem（错误级）而非 warning**：常驻上下文每行都进每个会话的注意力预算，膨胀即错误。
- **不建项目级 grilling skill**（用户选项 1，否决选项 2）：§0a 需求澄清 gate 已覆盖写 change 前的强制澄清；用户级 `~/.claude/skills/grilling`（mattpocock/skills 装的）承担深度访谈。注意 `grill-me` 是薄入口、`grilling` 是实现，成对存在。
- **一次性 probe 测试脚本不批量改 Edge 路径**（`chip_*`/`detail_*`/`create_v3-v5`/`ref_sites*` 等历史产物）：只改活跃套件（27 个 `*_smoke`/`*_backend_smoke`），probe 下次用到再按 `tests/lib/edge.mjs` 新模式写。
- **visual_audit.mjs 不改**：它本来就是 env→Edge→Chrome 多候选回退，是正确模式的范本。
- **机器特定配置一律 env 可覆盖**：`EDGE_PATH`/`BACKEND_ROOT`/`BACKEND_PYTHON`/`VITE_PROXY_TARGET`；禁止再硬编码。
- **smoke-debt 修 3（credentials null 清档）必须先读后端 agent-config serializer 定契约归属**，三分支（后端 bug→落后端 change / 前端断言改 / 两边对齐）见该 change design.md；不要直接改断言猜语义。
- **上会话遗留业务改动已判定有归属并提交**：`src/mock/**` deterministic 接线、`src/types` service_fee_per_call、`.env.development`（真实后端开关）——不是无主改动。
- **超预算检查报错级别差异是有意的**：PROGRESS.md >60 行 = warning（快照可裁），CLAUDE.md >100 行 = FAIL（常驻注意力）。
- **知识地图四原则已等价实现三（12-06 对照审计后记录）**：知识靠近代码 = path-gated rules（**否决模块 README**：第二事实源 + 不会自动加载）；入口 = CLAUDE.md <100 行；最小但完备 = 预算 + 引用存活检查；和代码一起更新 = 索引/链接/引用三检查。对照表在 harness doc，将来不要重复建设。
- **`checkKnowledgePaths` 只抓高置信腐烂**：带仓库前缀的路径才判（裸文件名如 `design.md` 是通配泛指，不判）；含 `|`（或速记）、`*`、`{}`、`<>` 跳过；warning 级。第一版激进解析产生 10 个误报后收窄——误报成本高于漏报。
- **知识衰减对策（原则 10）核心结论：三项衰减实证全部靠"跑"发现、零项靠"读"发现**——能变成测试的断言优先变成测试；必须写文的带核实日期（contracts 规则 API 行为节为范例）；change 使断言过时必须同 change 更新（skill §4.1），负向断言（"没有 X"）单列最高危。
- **否定选项 3（断言级自动检查器）**：每条断言配机械验证是过度工程，负向断言无法静态验证；正解是断言尽量变测试——smoke 套件已是这个形态。
- **lost-in-the-middle 的本地解法（指令分层轮）**：主解法是分层加载（rules 按路径、skills 按任务门控——常驻文件只有 69 行，位置焦虑被稀释）；辅助解法是 CLAUDE.md 结构调整（验证命令前置 §3、十条硬约束移文件尾 §5、指针节 §4 逐条带"什么时候必读"适用条件）。后三条小纪律（单写者/commit/Edit 局部替换）合并为第十条"写会话与提交纪律"，不新增条目。
- **指令条目三问（harness doc P2-7 扩入）**：审计指令时逐条问来源/适用条件/**过期条件**（什么情况可以删）——像管理代码依赖一样管理指令；与原则 10 时效框架同源。
- **否决外部 PROGRESS.md 全量状态快照形态（上下文连续性轮）**：OpenSpec tasks 是唯一任务账本（R9）；"测试状态 42/43"这类易腐数字写进散文正是原则 10 的静默腐烂——数字以命令输出为准。DECISIONS.md/git 检查点/上下班流程三个工具本仓库均有更强等价物（decisions/ 目录、R8、§0b+§6），唯二真缺口已补：**上班跑 gate 记开工基线**（§0b 第 0 步，区分既有告警与会话引入）+ **60% 窗口量化触发线**（§6）。
- **初始化阶段（第 14 轮）对照结论：本仓库已全过**（五项产出均有等价物与实测：engines/nvmrc、smoke 8/8、§3 三问、24 change validate 45/45、工作区干净）。唯一动作 = harness doc §5.2 新仓库引导 checklist（五条验收 + 热启动提示，标注"本仓库已过此阶段"）——供将来开新仓库用，不构成本仓库待办。
- **任务边界（第 15 轮）四方法对照**：WIP=1 半缺口已补（skill §0b 加规则：一个功能点端到端验证通过才开下一个，"顺手 B"记 tasks 不捎带实现）；完成证据已更强（§5.2 证据要求 + gate `--require-complete` 卡完成时）；**否决 JSON 功能清单**（第二事实源反模式，OpenSpec tasks 是唯一账本）；**否决 VCR 指标**（blocked 三态等价实现——启动时算 VCR 要预知未来，只能在完成时看真实状态，新增指标无增量信息）。对照表在 harness doc"任务边界 WIP=1 四方法对照"。
- **功能清单与状态门控（第 16 轮）**：与第 15 轮否决的"范围表面外部化"形似实异——本轮的增量是**判定权条款**（agent 不得自己宣判"通过"，`[x]` 是验证命令执行结果的誊写不是判断，skill §5.2 增补）。接线补环：`--require-evidence`（gate 早已实现但**从未被任何入口调用**的死机制，本轮接入 skill §5.1 + gate_check.sh）+ 证据落盘 `openspec/changes/<change>/evidence.md`（§5.4 报告格式，不再只进聊天——只进聊天违反原则 1 会话结束即失忆）。**否决 `docs/features.md`**（smoke 断言已是事实上的行为清单，tests 跟代码变是义务、清单文件跟代码变是愿望）；**否决持久化 `state: passing` 字段**（原则 10：代码变了状态没更新 = 静默腐烂零信号；等价物是跑时现算状态 + 完成时查证据 + 归档时机械重跑）。对照表在 harness doc"功能清单与状态门控对照"。
- **防止提前宣告完成（第 17 轮）四方法对照**：终止判定已外部化（gate --require-complete/--require-evidence 全机器判）；可操作错误反馈与运行时信号已达标（runner/smoke 行号证据在 harness doc 对照表）；唯一真缺口是**三层递进纪律未成文**——机制全在（gate→smoke→smoke:backend/visual）但"gate 是纯静态检查，gate 通过 ≠ 完成"没写，新 agent 有拿 gate 当终点的真实风险。本轮 skill §5.1 成文三层终止校验（上层未过不进下层，第 3 层未跑不许标完成）。顺带证伪：runner 注释"清理临时目录"实为 Python 侧 `TemporaryDirectory` 上下文管理器行为，机制正确、命名归属在种子脚本。**否决 Stop hook 强制校验**（机制已达标再加强属过度工程）。
- **架构边界（第 18 轮）**：18 轮里首次**发现真 bug 的一轮**——CLAUDE.md §2 写了分层顺序（types→api→mock→页面）但从未机械检查；写 dry-run 检查器实跑 152 文件，抓到 3 处真实反向依赖（原则"agent 会复制仓库已有模式"的实证）。落地 `checkImportLayering` 进 gate（错误级）：五层方向只许向下，存量 3 处白名单注记（4 条：creatorFlow re-export 有注释例外、dev 预览页 mock 种子、WorkCard×2 反向 import 页面层——正位方向记白名单 reason，修复即删，gate 对失效白名单发 warning）。**发现并修复一个自身 bug**：第一版正则 `^import\s['"]` 期望模块名紧跟 import 关键字——真实语法模块名在 `from` 后；FAIL 路径首次验证时静默不触发，靠注入假违规单测正则定位（教训：新机械检查必须验证"能报"而不只验证"不误报"）。审查反馈提升通道确认为"findings → smoke/gate 断言"，无需新流程文件。否决外部六层架构照搬（本仓库五层已够）。
- **可观测性（第 19 轮）**：运行时信号采集本就自动化（runner 生命周期/PASS/FAIL/日志留存），唯一真缺口是**落盘**——PASS/FAIL 只进 stdout，会话结束信号丢失。本轮 `recordTrace` 把套件结果与 run 汇总 append 进 `test-results/observability/smoke-backend.jsonl`（JSONL 时间序列，只追加；gitignore——观测数据不进版本库），runner 退出时提示"下次会话可直接查，不必重跑"。冲刺合同已更强（OpenSpec 四件套 + Non-goals 21/24 + §0a 六维度）；**否决 ABCD 评分表**（三态+计数比字母等级信息量大，评分是数字的降维投影）；**否决 OpenTelemetry**（分布式排障工具，单仓库等价物=gate --json+git+session-note+JSONL）。**又抓到自身 bug**：摘要正则首版只匹配 membership 的 `checks passed` 格式，5/6 套件的 `passed` 格式漏匹配——修正双格式兼容，教训升级：采集器必须对全量真实数据验证，单套件验证 ≠ 全量验证。
- **会话出口（第 20 轮）**：与第 14 轮入口初始化对称——§0b 开工基线早已有，出口散落规则收拢为 skill **§6a 六项清单**（验证三层/对照基线 gate/commit/session-note/临时文件/调试残留；引用现有命令零新造；§6 重组为 6a+6b）。**P2-8 兑现**：`docs/engineering/metrics/README.md` 落地（8 体检项全来自 gate/status 现有输出，首条基线已记 2026-12-06；异常当场不修先立项）。**定期简化 harness 判据澄清**：Anthropic 移除的是补偿模型能力的组件，本仓库 gate 检查的是不变量——不随模型演进过时，退出条件已含 P2-7 三问。**否决质量文档**（gate 实时输出已是零腐烂模块健康信号；打分=第 19 轮否决的模块版）；**否决高吞吐合并**（单写会话+单审查者+无 PR 流，前提不成立）。功能清单维持第 16 轮否决。实查 src：console.log/debugger/TODO 均为 0。
- **外部课程对照（2026-12-10，walkinglabs/learn-harness-engineering）**：L01–L12 全部有等价或更强实现（audit 40+ 检查项约 85% 已覆盖）。落地 `checkHarnessIntegrity()` 进 gate（16 零件存在性检查，删除任一即 FAIL——三态验证过）；ratchet 模式成文进 session-notes TEMPLATE（"验证不通过 = revert 到上一绿点，禁止带病前进"）；课程索引进 `docs/engineering/reference/harness-course-walkinglabs.md`。否决：L14 graph（单 agent 无编排需求）、harness-creator 全量脚手架（成熟期仓库复用频率低于维护成本）、goal/timer 循环模板（OpenSpec 四件套更强）。

## 验证记录

| 类型 | 命令/文件 | 结果 | 备注 |
|---|---|---|---|
| 真实后端 | `npm run smoke:backend`（全量） | 4/6 通过 | membership 45/45、creator_flow 51/51、assistant 12/12、harness 25/25；billing 46/48、credentials 56/57 失败→已立项 smoke-debt |
| 真实后端 | `npm run smoke:backend -- --test membership_backend_smoke` | 45/45 | runner 单套件模式验证 |
| mock smoke | `npm run smoke` | 8/8（158.7s） | Edge 抽离后全量回归 |
| gate | `npm run gate` | WARN 仅历史遗留 | CLAUDE.md 70/100、索引一致、链接 0 失效、import 分层 152/0/白名单 4 |
| openspec | `npx openspec validate --all` | 45/45 | smoke-debt `skip_specs: true`（纯测试债不伪造 delta） |
| 预算检查 | 人为加 50 行后跑 gate | 正确 FAIL，还原后通过 | CLAUDE.md 预算机制验证 |
| import 分层 gate | 注入 `@/mock/billing` 假违规 | 正确 FAIL 带三要素消息 | 检查器"能报"验证；clean 152/0 |
| 信号落盘 | membership + harness 两套件端到端 | passed/total 正确捕获 | 双摘要格式（checks passed / passed）均验证 |
| push | `origin/main` | `d99bd1c` 与本地一致 | 2026-12-06 用户手动推送成功（会话内直连 GitHub 网络不通，fetch 复核 SHA 一致） |

## 下一步

1. **接手 `frontend-backend-smoke-debt`**（先读其 proposal/design/tasks）：修 1 billing 4029 测试顺序、修 2 UI 选择器对齐（先读 `src/layouts/MainLayout.tsx` 实际 DOM）、修 3 先读后端 `agent-config` serializer 的 `assistant_models` null 处理再定归属。
2. **3 个已完成未归档 change**（gate 每次都提示）：`frontend-assistant-entry-consolidation`、`frontend-backend-error-localization`、`frontend-studio-home-card-redesign`——按 skill §5.3 归档门禁抽查证据后归档。
3. **smoke-debt 修完跑全量**：目标 `npm run smoke:backend` 6/6。

## 阻塞

- smoke-debt 修 3 依赖后端仓库只读审查（agent-config serializer）；判属后端 bug 时需要落后端 `openspec/changes/`，由后端实现。owner：前端仓库会话；下次验收条件：`npm run smoke:backend` 6/6。

## 不要做

- **不要把 R1–R10 内容加回 CLAUDE.md**（超 100 行 gate FAIL；规则只在 skill 维护）。
- **不要重建项目级 grilling skill**（已决策否决）；不要改 `~/.claude/skills/grill-me`+`grilling`（用户个人配置，成对）。
- **不要批量"顺手改"一次性 probe 测试脚本**（`chip_*`/`detail_*` 等）——它们是历史产物，改了没有验证价值。
- **不要给 billing 4029 问题去改后端预检顺序**——余额先于额度拦截是合理实现，缺陷在测试顺序（清零余额后没充值就期望 4029）。
- **不要删 `tests/lib/edge.mjs` 或把 Edge 路径写回各套件**；新脚本一律 import EDGE_PATH。
- **不要在 `tests/` 下单独 npm i**（根 devDependencies 已覆盖；`tests/node_modules` 孤儿已删）。
- **不要把个人 memory 当事实源写项目事实**——固化为仓库文件，memory 只留 user/feedback。
