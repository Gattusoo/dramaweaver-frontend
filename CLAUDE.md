# CLAUDE.md — shortplayweb 前端项目地图

> 每次会话自动加载的**地图，不是手册**（harness 分层见 `docs/engineering/harness-engineering.md`，按需阅读）。
> 本文件只放：技术栈、架构约定、验证命令、规则指针、边界。
> **行为规则（R1–R10）与门禁流程已迁至 `.claude/skills/frontend-delivery-quality-gate/SKILL.md`**；按文件类型生效的细则在 `.claude/rules/`（路径命中自动加载）。

## 1. 技术栈

- React 19 + TypeScript（strict）+ Vite 8；构建 `tsc -b && vite build`；lint 用 oxlint。
- antd 6 + `@ant-design/icons`；React Router 7；zustand；axios；dayjs。
- 测试/工具脚本：Node + playwright-core（视觉审计）、pngjs（截图 diff）。
- 路径别名 `@` → `src`（`vite.config.ts`）。
- 全仓 LF / UTF-8。

## 2. 架构约定

- **前端仓库**；后端在 `D:\pythonproject\ShortPlayGenerating`，**只读**：前端会话禁止修改后端代码/配置/文档（只允许写后端 `openspec/changes/` 交接文档，由后端会话实施），不得以会话内确认“临时解除只读”；`scripts/claude_hooks.mjs guard` 机械阻断。前端只留依赖门控注记。
- **OpenSpec 是规划事实源**（`openspec/changes/**` 四件套）；`openspec/PROGRESS.md` 是快照入口，不是状态源。
- **mock 不是契约**。真实契约以后端 `models` → `serializers` → `views` → `urls` → tests 为准；前端顺序 `src/types` → `src/api` → `src/mock` → 页面。细则：`.claude/rules/frontend-contracts.md`。
- dvadmin 双层信封：外层 `{code,msg,data}` 解包后内层可能仍是 `{data:[...]}`；HTTP 2xx + 业务错误码（4001/4029/4003 等）按错误处理。
- 权限模型：owner / editor / viewer / 非成员 / 平台管理员；可选端点 403 静默降级。
- 视觉令牌三处同步：`src/index.css --sp-*`、`src/theme/tokens.ts`、`src/components/auth/auth.css --sk-*`；`public.css --lp-*` 入口不可达，恢复公开页时再同步。细则：`.claude/rules/frontend-ui.md`。
- 生命周期同类扫描（路由参数 / effect / `useRequest(manual)` / 空态 / 表单 payload）：`.claude/rules/frontend-lifecycle.md`。
- 代码定位：查 `docs/engineering/codebase-index.md`，或 `node scripts/index_codebase.mjs --route/--file/--endpoint`；结构改动后 `npm run index`。

## 3. 验证命令

```bash
npm run dev             # Vite 开发服务器；mock/真实后端由 VITE_USE_MOCK、VITE_PROXY_TARGET 控制
npm run status          # 进度与静态状态（OpenSpec 为源）
npm run gate            # 静态门禁（含索引新鲜度、颜色统计、文档链接）
npm run gate -- --change <change> --require-complete
npm run gate:full       # tsc -b + lint + build + 索引回归 + openspec validate --all
npm run smoke           # 核心 mock 冒烟；smoke:all 全量 mock；smoke:backend 全部真实后端套件（自动起停隔离 Django）
                        # 真实后端运行历史（上次全量结果/趋势）在 test-results/observability/smoke-backend.jsonl——下会话先查再决定要不要重跑
npm run visual          # tests/visual_audit.mjs：桌面 1440×900 + 移动 390×844 截图 + manifest
npm run visual:diff     # 截图回归 diff（基线 tests/visual-baseline.json；-- --update 接受新基线）
npm run contract:check  # 静态 serializer↔类型对照；不替代真实后端 smoke
npm run index / npm run index:check     # 结构改动后重建 / 交付前检查索引
bash scripts/gate_check.sh <change>     # 归档前组合门禁
```

- CI：`.github/workflows/quality-gate.yml`（push/PR 跑 gate + index:check；PR/nightly 跑 gate:full）；`.githooks/`（pre-commit 敏感文件 + gate；commit-msg 校验提交信息），`npm run hooks:install` 启用。
- 环境要求（Node 版本、hooks、浏览器路径、隔离后端端口）：`docs/engineering/reference/env-setup.md`。
- 真实后端验收（consumption / 权限 / 计费 / 成员 / 凭证 / 信封必做）：`npm run smoke:backend`（自动起停隔离 Django + 非 mock Vite，串行跑 `tests/*_backend_smoke.mjs`）；隔离原则：临时 sqlite、不碰真实 DB、stub Celery、不触发付费生成。
- 验证口径三态：**mock 验证 / 真实后端验证 / 未验证**；禁止“应该没问题”。

## 4. 规则与流程指针（按需读取）

- **交付 / 完成 / 归档门禁**（R1–R10 行为规则、契约矩阵、视觉 gate、同类扫描、Gate 报告格式）——开始实现 / 标记完成 / 归档前必读：`.claude/skills/frontend-delivery-quality-gate/SKILL.md`
- 契约 / 类型 / mock 细则——改 `src/api|types|mock` 时自动加载：`.claude/rules/frontend-contracts.md`
- 视觉 / 令牌细则（含已定视觉方向、同品类参考）——改页面/组件/样式时自动加载：`.claude/rules/frontend-ui.md`
- 生命周期细则（路由参数 / effect / `useRequest(manual)` / setSearchParams 闭包）——改 hooks/页面/路由时自动加载：`.claude/rules/frontend-lifecycle.md`
- 代码风格 / 类型 / React / 提交规范——改 `src/**/*.ts(x)` 时自动加载：`.claude/rules/frontend-code-style.md`
- 复盘根因——写新方案/规则前先读，防重蹈 8 大根因：`docs/engineering/rework-lessons.md`；完整证据（按章节检索）：`docs/engineering/frontend-rework-retrospective-2026-11.md`
- Harness engineering 路线与落地对照——评估 harness 改造 / 防重复建设时读：`docs/engineering/harness-engineering.md`
- 跨会话交接——长任务跨会话 / 上下文接近上限时用；新会话先查同目录相关交接：`docs/engineering/session-notes/TEMPLATE.md`
- 后端平行复盘——涉及后端协作模式时读：`D:\pythonproject\ShortPlayGenerating\docs\engineering\rework-retrospective-2026-11.md`

## 5. 边界（十条硬约束）

- **仓库是唯一事实来源**：agent 看不到的东西对它来说就不存在。所有必要上下文（已定决策、视觉方向、IA 参考、契约要点、交接记录）必须落在仓库内结构化文件中；个人 memory 只放用户偏好/反馈，不做事实源，发现 memory 里有仓库未固化的必要上下文时优先固化进仓库。
- **约束而非微操**：能被 `gate`/hook/CI/deny 机械检查的就用机制强制，不要在指令里逐条叮嘱；机制只检查产出不变量（契约字段、证据存在、门禁通过），不微管实现方式。**干活的人和检查的人分开**：实现者自查不算数——标记完成前由只读 reviewer（`.claude/agents/code-reviewer.md`）独立审查，findings 落文件去重后再进归档门禁；agent 对自己工作的自评不构成验收证据。
- **需求模糊先问清，不要猜**：agent 看不到你脑子里的上下文，没说明白的它只能猜；猜错返工比先问多花几倍时间。模糊需求（"加个搜索/优化一下/改进体验"）必须先按 delivery-quality-gate skill 的需求澄清 gate 追问确认（对象 / 范围 / 结果形态 / 约束 / 权限 / 边界情况），**明确前不建 change 不写代码**；不要默认用户的问题定义就是正确的，先复述底层需求再判断是症状、根因、手段还是目标。
- **给地图，不给说明书**：本文件是目录页不是百科全书，目标 <100 行（gate 检查）；放不下的内容拆到 `docs/engineering/`（决策存档 `decisions/`、外部参考 `reference/`）、`.claude/rules/`（按路径门控）或 skills（按任务门控），agent 按需读取。新增规则前先查现有规则与文档，不在常驻文件里复制第二份事实。
- **隐性约定必须落仓库**：只存在于人脑/聊天/个人 memory 里的约定，agent 不是不想遵守，是真没见过。用户口头纠正或传授的约定（"我们组都这样做/这个端点别用/这台机器上 X 会坏"）= **当场固化**进 `.claude/rules/`、`docs/engineering/` 或对应 spec，会话结束前在回复里报告固化位置；新会话遇到相关任务先查这里有没有已固化的隐性约定。
- **环境缺口提前可见**：环境问题（依赖缺失、版本不对、机器特定路径）不该在运行时靠报错发现。约定：Node 版本用 `engines` + `.nvmrc` 锁定；机器特定配置（浏览器路径、代理目标）一律环境变量可覆盖，禁止硬编码；环境清单与安装步骤见 `docs/engineering/reference/env-setup.md`，新机器/新会话先对它，不要现场修环境。
- **完成必须由验证命令判定，不由自评判定**：“自己看了看觉得没问题”不是完成。每类改动都有对应验证命令（见 §3）：mock 套件 `npm run smoke`、真实后端 `npm run smoke:backend`、视觉 `npm run visual`、契约 `npm run contract:check`、门禁 `npm run gate`——跑不了要写 blocked，不许默默跳过。**上下文快满时禁止“匆忙收尾跳过验证”**（context anxiety）：验证跳过必须显式声明“未验证 + 原因”，并写会话交接（见 delivery-quality-gate skill §6），让下个会话可续。
- **跨会话状态在仓库，不在会话记忆**：会话结束即失忆——决策、被否决的选项、blocked 原因、下一步，没写进仓库下个会话就要重新探索或重新踩坑。长任务（跨 2 次会话以上、或接近上下文上限）用 `docs/engineering/session-notes/` 交接；任务状态以 OpenSpec tasks 为准。新会话开始先查有没有相关交接文件再动手（delivery-quality-gate skill §0b 第 0 步）。
- **知识会衰减，过时文档比没有文档更危险**：能变成测试的断言不要只写文档（smoke 断言腐烂会尖叫，文档断言腐烂无声）；必须写文的行为断言带核实日期与依据（惯例见 `.claude/rules/frontend-contracts.md`）；change 使文档断言过时时，必须在同一 change 内更新活知识（扫描清单见 delivery-quality-gate skill §4.1，负向断言“没有 X”最高危）。
- **写会话与提交纪律**：同一仓库同一时间只允许一个写会话；只读审查可并行，findings 汇总去重。一个 change 一个 commit（或按任务组小 commit），message 含 change 名；归档打 tag；禁止 squash/amend 抹掉回滚边界；`openspec/`、`.claude/`、`.agents/` 必须留在版本库。修改状态类文件用 Edit 局部替换，只有新建或用户明确要求时才 Write 全文；回复只用三态验证口径，每个 `[x]` 必须有证据（命令结果 / 截图路径 / 真实后端记录）。
