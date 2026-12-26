---
name: frontend-delivery-quality-gate
description: Use before starting, finishing, or archiving any shortplayweb change — especially UI redesigns, real-backend consumption, permission/payment/member changes, or global visual changes. Enforces research-and-options-first, contract verification, real-backend evidence, visual screenshots, same-class scan, and the archive gate.
allowed-tools: Bash, Read, Grep, Glob, Edit, Write
license: MIT
---

# Frontend Delivery Quality Gate

本 skill 用于 shortplayweb 前端的**开始实现 / 标记完成 / 归档**三个时刻，是行为规则（R1–R10）与门禁流程的权威来源（`CLAUDE.md` 只做地图与指针）。专门防止 2026-10/11 复盘中的重复成本：设计方向反复、mock 全绿但真实后端坏、全局改动只改一页、虚假完成、进度空转。

**不适用**：纯只读问答、不产生代码改动的调研。调研结束后若进入实现，再回来走本 skill。

---

## 0. 先判断任务类型

### 0a. 需求澄清 gate（写 change 之前，硬门禁）

模糊需求只能靠猜，猜错返工比先问多花几倍时间。**需求没问清楚之前：不建 change、不写代码、不写 spec。**

1. **先复述底层需求**，判断用户的问题定义是否正确：这是症状、根因、手段还是目标？不要默认用户的问题定义就是正确的；存在更值得解决的问题时直接指出，给"做 / 不做 / 推迟"选项。
2. **需求模糊时先追问**（用 AskUserQuestion 逐项确认）。任何任务类型（UI / 契约 / 流程 / 产品结构）都过这道 gate。六个维度：
   - **对象**：操作/查询的目标是什么？（"加个搜索"→ 搜什么？剧本/资产/会话/全局？）
   - **范围**：全量还是结构化查询？哪些页面/模块受影响？
   - **结果形态**：要不要分页、高亮、排序、空态？展示成什么？
   - **约束**：性能、权限（谁能搜到谁的内容）、计费、兼容。
   - **边界情况**：无结果、超时、并发、权限不足时的行为。
   - **完成判据**：用户拿什么判断"这就是我要的"？
3. **澄清结果必须写进 change**（proposal 的 What/Why 或 design 的需求定义），供 spec-review 与后续会话核对。
4. 用户拒绝回答只想快速原型时：在 change 里记录"需求未澄清，范围仅限 X"，不得当作已澄清。

### 0b. 判断任务类型

按文件类型的细则在 `.claude/rules/`（`frontend-contracts` / `frontend-ui` / `frontend-lifecycle` / `frontend-code-style`），读写匹配文件时自动加载，不需要手动读。先读：

0. **会话交接**（若存在）：`ls docs/engineering/session-notes/`，与本次任务相关的 change 有交接文件就**先读**——里面是上个会话的决策、被否决的选项、blocked 原因和下一步，避免重新探索和重新讨论已定事项。随后跑 `npm run gate` 记下开工基线（区分"本来就有的告警"和"本会话引入的问题"——没有基线，收尾时无法证明是你弄坏的）。
1. `CLAUDE.md`（项目地图：技术栈 / 架构约定 / 验证命令 / 规则指针）
2. `docs/engineering/codebase-index.md`；需要精确入口时用 `node scripts/index_codebase.mjs --route/--file/--endpoint`
3. 对应 `openspec/changes/<change>/proposal.md`、`design.md`、`specs/**/spec.md`、`tasks.md`
4. 涉及 API 时，读后端 `models` → `serializers` → `views` → `urls` → tests
5. 涉及 UI 时，读 `docs/engineering/rework-lessons.md` 的 F-RC1/F-RC4/F-RC5；需要原始证据再查完整复盘

然后标记任务类型（可多选）：

- **UI / 设计**：页面结构、视觉、交互、配色、布局。
- **契约 / 数据**：API 封装、类型、mock、信封、错误码、权限。
- **全局视觉**：令牌、全站换肤、全站壳层（顶栏/侧栏）。
- **生命周期**：路由参数、effect、请求重试、状态清理。
- **流程 / 归档**：任务勾选、进度、change 完成。

不同类型走不同 gate；UI 与契约同时存在时，两个 gate 都要过。

**WIP=1（任务边界）**：同一时间只推进一个功能点，当前功能点端到端验证通过（走完对应 gate）后才开始下一个。实现 A 时发现“顺手可以做的 B”——记进对应 change 的 tasks 或新开条目，**不在当前任务里捎带实现**；“既然都改到这了”是范围蔓延的自我合理化，不是理由。

---

## 1. UI / 设计 gate：先方案，后代码

**硬门禁：未得到用户明确选择前，不要编辑 UI 文件。**

1. **复述底层问题**（已由 §0a 需求澄清 gate 覆盖：复述底层需求 + 追问六维度 + 完成判据；UI 任务在进入方案前确认已过 0a）

2. **调研同品类参考**  
   必须联网检索/抓取同品类 AI 短剧/视频生成平台（即梦、可灵、海螺、LibTV 等），记录：
   - 参考 URL
   - 截图或关键结构描述
   - 可借鉴的具体点（信息层级、卡片、参数控件、登录、空态）
   
   不要拿 GitHub 通用后台论证短剧工作台。Web 不可用时，明确说“无法联网”，改用本地已有截图/代码，并标注不确定性；**禁止编造参考**。

3. **给 2~3 套方案**  
   每套包含：
   - 一句话方向
   - 结构示意（可用 ASCII 或图片）
   - 影响页面/文件
   - 取舍与风险
   - 推荐项（明确说推荐哪套、为什么）

4. **等待用户选择**  
   用户说“方案 A / 2 / 就按这个来”才进入实现。用户说“先改一版看看”也算授权，但仍要先说明改哪一页、改什么结构。

5. **一次只改一个页面/结构**  
   改完立即截图，等确认后再铺开。不要一次全站换肤。

6. **视觉验收**  
   ```bash
   node tests/visual_audit.mjs http://127.0.0.1:5199 test-results/visual-<change>
   ```
   产出桌面 1440×900 + 移动 390×844 全路由截图和 `manifest.json`；把路径写进 tasks/回复。
   需要判断“是否真的改了”时，跑 `npm run visual:diff` 与 `tests/visual-baseline.json` 对比；截图在自定义目录时加 `-- --current test-results/visual-<change> --subset`。确认变化后用 `-- --update` 接受基线。

---

## 2. 契约 / 数据 gate：先矩阵，后实现

### 2.1 契约矩阵（必须写出来）

| 项 | 内容 |
|---|---|
| 端点 | 方法 + 路径 |
| 请求 | 字段名 / 类型 / 必填 / 额外 payload |
| 响应 | 信封形状 / 真实字段 / 分页 |
| 错误 | HTTP 状态 + 业务码 + reason / 文案 |
| 权限 | owner / editor / viewer / 非成员 / 平台管理员 |
| mock | 与序列化器逐字段对照 |
| 真实后端 smoke | 测试文件 + 结果 |

### 2.2 必查历史坑

- **双层信封**：外层 `{code,msg,data}` 解包后，内层可能还是 `{data:[...]}`。列表动作尤其注意。
- **2xx 业务错误**：HTTP 200 + `code != 2000` 也要走错误规整。
- **mock 多余字段**：mock 只能出现真实 serializer 字段；`is_active` 事故不要再犯。
- **antd 表单丢字段**：`onFinish` 只返回已注册 `Form.Item`；额外字段用独立 state 并入 payload。
- **权限 403**：可选端点（如 `voice-profiles`）必须支持静默降级，不能让全局拦截器弹 toast。
- **手动请求**：`useRequest(..., {manual:true})` 在 id/prop 变化时必须清数据并重发；重复提交要显式 `refresh()`。
- **错误码**：4001/4029/4003 等业务码不得降级成通用错误。

### 2.3 实现顺序

1. 先改 `src/types` / `src/api`（契约层）。
2. 再改 `src/mock`（只返真实字段；权限/错误与后端同构）。
3. 再改页面/组件。
4. 补 mock smoke。
5. 跑 `npm run contract:check`（静态 serializer↔类型对照；后端仓库不可用时 SKIP，**不替代**下一步）。
6. 补真实后端 smoke（`tests/smoke_*.py` + `tests/*_backend_smoke.mjs`）。
6. 标记完成前，真实后端 smoke 必须通过；否则标 blocked。

### 2.4 真实后端验收最低要求

- 隔离 Django + 临时 sqlite + 真实 HTTP + 真实序列化 + 真实权限。
- 不碰用户真实 DB；stub Celery；不触发付费生成。
- 记录：测试文件、命令、通过数、失败项、契约差异。
- 没有真实后端环境时：写清 blocked 原因、需要的开关/服务、owner、下次验收条件。

---

## 3. 全局视觉 gate：全域清单

全站换色/换壳时，逐项打勾：

- [ ] `src/index.css` 的 `--sp-*` 已更新
- [ ] `src/theme/tokens.ts` 的 `colors` 已同步
- [ ] `src/components/auth/auth.css` 的 `--sk-*` 已同步
- [ ] `src/pages/public/public.css` 的 `--lp-*` 已同步（如仍使用）
- [ ] `grep -rnE "#[0-9a-fA-F]{6}" src --include="*.ts" --include="*.tsx" --include="*.css"` 无新增/遗漏
- [ ] 所有受影响路由已列入清单
- [ ] `node tests/visual_audit.mjs` 覆盖全部路由 + 桌面/移动
- [ ] `npm run visual:diff` 的差异与预期一致，并已更新基线
- [ ] `npm run gate` 的 hex/rgba 统计没有回升
- [ ] 已检查 token 名与值是否名不副实（如 `--sp-text-violet` 已是中性色）

**只有全部路由都截图验证，才能说“全站已改”。**

---

## 4. 生命周期 / 同类扫描 gate

修完一个缺陷，必须扫描同类：

- [ ] 路由参数变化：是否用 `key` 重挂载，或 effect 依赖已包含 id。
- [ ] effect 依赖：重试/刷新是否真正改变依赖或 attempt 计数。
- [ ] `useRequest(manual:true)`：id/prop 变化是否触发。
- [ ] 空状态：footer/按钮/默认 UI 是否在空值下退化为 antd 默认行为。
- [ ] 权限 403：是否被全局拦截器放大成 toast。
- [ ] 信封：2xx 业务错误、内层 `{data:[]}`、mock 裸 `{detail}`。
- [ ] mock 字段：与 serializer 是否逐字段一致。
- [ ] 硬编码颜色：是否绕过 token。
- [ ] 表单 payload：额外字段是否被丢弃。

每类至少补一条类级回归测试。禁止只修被报的那一条路径。

### 4.1 知识时效扫描（本 change 使哪些文档断言过时）

活知识（CLAUDE.md / `README.md` / `.claude/rules|skills|agents`）里的行为断言会**静默腐烂**：文件还在、断言已假，agent 按错地图自信地走。本 change 改了下面任何一项，就必须 grep 活知识里被推翻的断言并在**同一 change 内**同步更新：

- [ ] 端点 / 方法 / 字段 / 信封 / 错误码变了 → grep `PAGE_SIZE`、旧字段名、旧端点路径。
- [ ] 权限模型 / 角色语义变了 → grep `owner / editor / viewer` 相关断言。
- [ ] 路由 / 页面结构变了 → grep 旧路由与页面名。
- [ ] 令牌 / 样式架构变了 → grep `--sp-*`、`--sk-*`、被改文件名。
- [ ] **负向断言最高危**（“没有暂停端点”“列表无 filter backend”“不要 X”）：grep “没有 / 不存在 / 不要 / 无”，确认每条是否被本 change 推翻——后端加了 X 的那天，“没有 X”就变成毒药，且没有任何运行时信号。
- [ ] 能变成测试的断言优先变成测试（smoke 断言比文档活得久）；必须留在文档的，按 `.claude/rules/frontend-contracts.md` 的核实日期惯例标注。

过时文档比没有文档更危险；宁可删，不可烂。

---

## 5. 完成 / 归档 gate

### 5.0 独立 review（实现者自查不算数）

标记任务完成**之前**，先把改动交给只读 reviewer（`.claude/agents/code-reviewer.md`，或 `/code-review`）独立审查。实现者会自信地夸赞自己的工作——自查与自评不构成验收证据。

- review 覆盖：契约漂移、权限/信封、生命周期回归、虚假完成、同类遗漏。
- findings 写到一个文件去重（`test-results/review-<change-name>.md` 或会话内单点文件），不要散在聊天里。
- 有阻断级 finding：先修复 + 补类级回归，再重新 review 该项；修完不自动视为通过。
- reviewer 判断为「通过」才继续 5.1；并行只读 review 可以，findings 必须汇总。

### 5.1 命令

```bash
npm run gate -- --change <change-name> --require-complete --require-evidence
npm run gate:full              # 含代码索引回归 + openspec validate
npm run smoke                  # 核心 mock 冒烟
npm run contract:check         # 静态契约对照（不能替代真实后端）
# UI：node tests/visual_audit.mjs ... + npm run visual:diff
# 契约：隔离真实后端 smoke
# --require-evidence：机械检查 evidence.md 存在（证据落盘，见 5.2）
# --require-complete（活跃 change）：除 open=0 外，还机械检查每条顶层任务块含 `验收：` 或 `验证：`（缩进子行计入；归档历史不追溯）
```

**三层终止校验（递进，上层未过不进下层；完成 = 三层都过，不是"代码写完了"）**：

1. **静态**：gate / tsc / lint / build——成本最低信息量最小，字没错才往下看；
2. **运行时**：mock smoke / contract:check——代码能跑、契约对得上；gate 是纯静态检查，**gate 通过 ≠ 完成**；
3. **系统级**：`smoke:backend`（真实后端端到端）/ `visual`（真实浏览器截图）——能跑还要跑对，防止过早宣告的最后一道防线。

第 1 层没过不许进第 2 层，第 2 层没过不许进第 3 层；第 3 层未跑（或 blocked）不许标完成。失败信息按 runner 惯例给可操作反馈（exit code + 原始日志 + 修复指引），不要只说"错了"。

### 5.2 证据要求

每个 `[x]` 必须有至少一种证据：

- 命令 + 退出码/通过数；
- 测试文件路径 + 结果；
- 截图路径 + manifest；
- 真实后端验收记录（端点、权限、业务码）；
- 如果无法验证：`blocked` + 原因 + owner + 下次验收条件。

**证据必须落盘**（`openspec/changes/<change>/evidence.md`，内容即 §5.4 Gate 报告格式），只写在聊天里 = 会话结束即失忆。`gate --require-evidence` 在完成时刻机械检查该文件。agent 不得自己宣判"通过"——**判定权在验证命令的执行结果**，`[x]` 只是结果的誊写，不是 agent 的判断。

### 5.3 归档规则

- 0 未完成任务才可归档；例外必须写原因、owner、截止日期。
- 单日批量归档多个 change 是危险信号；先抽查每个 change 的证据。
- 归档时按 change 是否含 spec delta 处理：有 delta 才让 OpenSpec 合并主 spec；纯消费 / 工具 / 文档 change 可用 `--skip-specs`，不要为了归档伪造 spec 变更。若实现已经删除（如公开区），先修正 spec 再归档相关变更。
- 归档不等于已验证；真实后端未验收的 change 保持 open 或标 blocked。
- **归档必须打 tag**：先提交归档 commit（含 `openspec/changes/archive/<日期>-<change>/`），再执行 `git tag <change-name>-archived <归档 commit>`（`change-name` 不含日期前缀，例：`frontend-ia-project-shell-phase1-archived`；轻量 tag）。`npm run gate` 机械检查 HEAD 已提交的每个归档 change：缺 tag = FAIL；tag 指向的 commit 不是该归档目录 `tasks.md` 的首次提交（归档 commit）= FAIL；浅克隆（拿不到 tag，CI 用 `fetch-depth: 0` 规避）跳过并提示。提交归档 commit 时的 pre-commit 只检查 HEAD 已有归档，不会死锁；提交后立即打 tag 并确认下一次 `npm run gate` 通过。**轻量 tag 普通 `git push` 不会带上**，须显式 `git push origin <change-name>-archived`。2026-12-26 前的 18 个存量缺口（第一代 13 个见 `docs/engineering/archive-acceptance-audit-2026-11.md` §4 第 5 条，2026-12 批次 5 个见 `-2026-12.md` §4.4）由 `scripts/quality_gate.mjs` 的 `LEGACY_ARCHIVE_TAG_MISSING` 白名单豁免（已补打或目录消失时 gate 告警提示移出白名单），不追溯补打；没有 tag 的归档视为未完成归档。

### 5.4 Gate 报告格式

回复用户时按这个格式：

```markdown
## Gate 报告：<change-name>

**范围**：<一句话>
**验证状态**：mock 通过 / 真实后端通过 / 未验证（原因）
**review**：reviewer 判断（通过 / 可修后通过 / 阻断）+ findings 文件路径
**变更文件**：<列表>
**契约**：<端点 + 真实字段 + 权限 + 错误码；或 N/A>
**测试**：
- `npm run gate`：<结果>
- `npm run gate:full`：<结果>
- mock smoke：<文件 / 通过数>
- 真实后端：<文件 / 通过数 / 环境>
- 视觉：<截图目录 / manifest>
**同类扫描**：<扫描了什么 + 结果>
**未完成 / 风险**：<blocked 项 + owner + 下次条件>
**下一步**：<一句话>
```

---

## 6. 会话出口与上下文焦虑

### 6a. 会话出口检查清单（与 §0b 开工基线对称；清洁状态是完成的必要条件）

结束会话前逐项核对——引用现有命令，不新造：

- [ ] **验证**：本会话改动走完三层终止校验（§5.1），或显式 blocked + 原因 + 下次验收条件
- [ ] **gate**：`npm run gate` 无**本会话引入的** FAIL/WARN（对照 §0b 开工基线）
- [ ] **提交**：改动已 commit（message 含 change 名）；工作区无未跟踪的本会话产物
- [ ] **交接**：长任务/有产出（commit/新 change/否决/阻塞）→ session-note 已更新（§6b）
- [ ] **临时文件**：本会话建的 dry-run 脚本、/tmp 探针、测试注入物已删（`git status` 干净 + test-results 无 _ 前缀残留）
- [ ] **调试残留**：src 无新增 console.log/debugger（oxlint no-debugger 已默认 warn；新增调试输出随任务删除）

六项全过才是"会话完成"；跑不了的项显式声明"未验证 + 原因"。清理操作幂等（重跑结果相同），失败可安全重试。

### 6b. 上下文焦虑（context anxiety）

Anthropic 观察到的现象：agent 感到上下文快满时会**匆忙结束工作——跳过验证、选简单方案而不是最优方案**。对策是把它变成显式规则，而不是指望自觉：

- **验证步骤不许因上下文压力省略**。跳过任何验证（gate / smoke / 截图 / review）时必须**显式声明“未验证 + 原因 + 下次验收条件”**，禁止静默降级；“没来得及跑”不算理由。
- **上下文接近上限时的固定动作**：立即写会话交接（`docs/engineering/session-notes/<change>.md`，模板 `TEMPLATE.md`：已完成/关键决策/验证记录/下一步/阻塞/不要做），**停在一个干净的边界**（任务做完或做一半但状态可描述），让下个会话从交接文件恢复——不要试图在剩余窗口里“赶快做完”。**量化触发线：任务所需的会话内上下文估计超过窗口 60% 就开始交接**——短任务（单会话内可完成）不需要重置；跨会话长任务必须靠交接文件维持连续性。
- **主动触发（不等焦虑）**：会话产生了结构化产出（commit / 新 change / 否定了某个方案 / 留下 blocked 项），且用户表示要结束、或任务告一段落时——**主动写一份交接再收尾**（或问用户要不要写），不把“下个会话会记得”当默认假设：会话结束即失忆，没写下的就丢了。跨 2 次以上会话的长任务，每次会话结束都应更新对应交接文件。
- **宁可少做不可假完**：剩余窗口不够完成下一个任务时，选择“不做 + 交接”，而不是“做一个简化版 + 标完成”。
- 单轮回复里出现“先把这版交了”“大概没问题”“回头再验”等措辞时，视为 context anxiety 触发信号，先停下来走上面的固定动作。

## 7. 反模式（出现即停）

- 用户还没选方案，就开始改 UI。
- 只改一个页面，就说“全站已改”。
- mock 全绿，就勾“完成”。
- 没有截图，就说“已修好/已优化”。
- 只修被报的一条，不扫同类。
- 把 `useRequest(manual:true)` 当普通请求用。
- 在 mock 里加真实序列化器没有的字段。
- 全局换色只改 `index.css`，不 grep 硬编码。
- 单会话 300+ 次编辑，不拆 change/commit。
- 用户说“还是不对/为什么说已经改了”，却继续加补丁而不重新定义问题。
- 上下文快满了，跳过验证“先把这版交了”（见 §6b）。

---

## 8. 快速检查清单

开始前：

- [ ] 任务类型已判定
- [ ] change 四件套已读
- [ ] 后端契约已读（涉及 API）
- [ ] UI 方案已确认（涉及 UI）
- [ ] 参考来源有 URL/截图

完成前：

- [ ] mock 字段与 serializer 一致
- [ ] mock smoke 通过
- [ ] 真实后端 smoke 通过（或 blocked 有记录）
- [ ] 视觉截图 + manifest
- [ ] 同类扫描
- [ ] `npm run gate -- --change ... --require-complete --require-evidence`
- [ ] `npm run gate:full`
- [ ] tasks 勾选带证据
- [ ] evidence.md 已落盘（§5.4 格式）
- [ ] Gate 报告已输出
