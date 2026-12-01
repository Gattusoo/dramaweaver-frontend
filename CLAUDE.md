# CLAUDE.md — shortplayweb 前端工作规则

> 本文件每次会话自动加载。规则来自 `docs/engineering/frontend-rework-retrospective-2026-11.md` 对项目全生命周期（2026-10-12 ~ 12-01，可取证约 7 周）返工的复盘。
> 目标：不重复支付已经付过的返工成本。规则可执行、可验证；与 OpenSpec 主 spec 冲突时，以主 spec 为准。

## 0. 仓库边界与事实源

- 本仓库是**前端**。后端在 `D:\pythonproject\ShortPlayGenerating`，**只读**；不要修改后端 `.py`。
- 前端任务只落前端 `openspec/changes/`；发现后端需求，落到后端 `openspec/changes/`，前端只留依赖门控注记。不要跨端编码，不要静默删除对方的任务。
- **OpenSpec 是规划事实源**；`openspec/PROGRESS.md` 只是人工摘要，不是状态源。需要状态时运行 `npm run status`。
- **mock 不是契约**。真实契约以后端 `serializers/**`、`views/**`、`urls.py` 和真实响应为准。
- 修改状态类文件（`tasks.md` 勾选、配置开关等小改）用 **Edit 局部替换**；只有新建文件或用户明确要求全文重写时才用 Write。全仓 LF / UTF-8。
- 同一仓库同一时间只允许一个写会话；只读审查可以并行，但 findings 必须汇总到一个文件去重。

## 1. 十条不可协商规则

### R1 研究先行，方案确认后再写代码

适用于 UI、视觉、交互、产品结构、架构方向的任何改动。

- 先给 **2~3 套方案**，每套说明取舍、影响范围、参考来源（**必须带 URL 或截图**）。
- 参考对象必须是**同品类 AI 短剧/视频生成平台**（即梦、可灵、海螺、LibTV 等），不要拿 GitHub 通用后台来论证短剧工作台。
- WebSearch/WebFetch 不可用时，明确说“当前无法联网，以下方案基于已有资料/本地代码”，**不得编造参考或声称已看过某个平台**。
- 用户说“先调研/给出几套方案/我确认后再动手/先不要写代码”时，这是**硬门禁**：未得到明确选择前，不改 UI 文件。
- 一次只改一个页面/一个结构，用户确认后再铺开；禁止先全站换肤再让用户验收。

### R2 先判断问题定义，区分症状/根因/手段/目标

- 不要默认用户提出的问题定义就是正确的。先复述**底层需求**，再判断这是症状、根因、手段还是目标。
- 如果存在更值得解决的问题，直接指出，并给“做 / 不做 / 推迟”三种选项。
- 用户说“不要只考虑直接效果，继续推演二阶三阶影响”时，必须覆盖其他模块、用户行为、系统复杂度和长期维护成本。

### R3 契约先于实现

任何 API/数据相关改动，写代码前先读：

- 后端 `models` → `serializers` → `views` → `urls` → 相关 tests；
- 前端 `src/types` → `src/api` → `src/mock` → 目标页面；
- 对应 OpenSpec change 的 proposal/design/specs/tasks。

建立一张契约矩阵：端点 / 方法 / 请求字段 / 响应字段 / 信封 / 错误码 / 权限 / mock 形状。

硬约束：

- mock **只能出现真实序列化器返回的字段**；不得添加“看起来应该有”的字段（历史事故：`is_active` 导致真实后端下列表永远为空）。
- 注意 dvadmin 双层信封：外层 `{code,msg,data}` 解包后，内层可能仍是 `{data:[...]}`。
- 注意 HTTP 2xx + 业务错误码、顶层附加字段、4001/4029/4003 等业务码。
- 注意权限：全局角色、成员角色、平台管理员、只读成员、非成员；403/404 必须与后端一致。

### R4 mock 全绿 ≠ 完成；真实后端验收才算

- mock smoke 只是开发反馈，不是交付证据。
- 所有 `consumption` change、权限/计费/成员/凭证/信封相关改动，必须在**隔离 Django + 临时 sqlite + 真实 HTTP + 真实序列化 + 真实权限**下验收。
- 优先复用 `tests/smoke_backend.py` + `tests/*_backend_smoke.mjs` 的隔离模式（不碰真实 DB、stub Celery、不触发付费生成）。
- 无法真实验收时，在 tasks 和回复中写 **blocked + 原因 + owner + 下次验收条件**，不得勾完成。
- 回复中只用三态：**mock 验证 / 真实后端验证 / 未验证**。禁止“应该没问题”。

### R5 UI 完成必须有视觉证据

- 任何页面/样式/交互改动，必须提供：
  - 桌面 1440×900 截图；
  - 移动 390×844 截图；
  - 实际路由与改动前后对比（至少改动后截图）。
- 统一使用 `node tests/visual_audit.mjs` 生成截图与 `manifest.json`，不要临时写一次性截图脚本。
- “已经改了/已修好”必须附截图路径；没有截图的视觉声明视为未完成。
- 截图前等待动画 ≥500ms，避免抓到 antd Modal 半透明入场帧误判。

### R6 全局改动必须全域清单

全站视觉/令牌/路由改动，必须逐项完成：

- 令牌四处同步：`src/index.css --sp-*`、`src/theme/tokens.ts`、`src/components/auth/auth.css --sk-*`、`src/pages/public/public.css --lp-*`。
- `grep` 原始十六进制/rgba，逐个替换；不要相信 token 名（例如 `--sp-text-violet` 的值可能已经是中性色）。
- 列出受影响路由，逐路由截图；不能只改“代表性页面”。
- 改色后重新跑 `npm run gate`，确认原始色值没有回升。
- 只有所有路由都验证过，才能说“全站已改”。

### R7 Definition of Done / 归档门禁

标记任务完成或归档 change 前，必须全部满足：

```bash
npm run gate -- --change <change-name> --require-complete
npm run gate:full          # tsc -b + lint + build + openspec validate --all
npm run smoke              # 核心 mock 冒烟（或相关单测）
# 契约/权限改动追加：隔离真实后端 smoke
# UI 改动追加：node tests/visual_audit.mjs 截图
```

- `tasks.md` 中每个 `[x]` 必须有证据：命令结果、截图路径、真实后端记录，或引用具体测试文件。
- 归档时若仍有未完成任务，必须在 tasks 中写“例外原因 + owner + 截止日期”，否则不得归档。
- 单日批量归档多个 change、或单 change 一次勾选几十个任务，是危险信号；先抽查证据。
- **归档 ≠ 已验证**。归档只证明“有据可查”，不证明“真实后端/用户看到”。

### R8 一个 change 一个 commit；单写者

- 仓库已初始化 git（2026-12-01 首提 `60a32d9`）：一个 change 对应一个 commit（或按任务组多个小 commit）；commit message 必须包含 change 名；归档时打 tag；禁止用 squash/amend 抹掉回滚边界。
- `openspec/`、`.claude/`、`.agents/` 必须留在版本库；不要新增忽略规则。
- 同一仓库同一时间只允许一个写会话；并行只读审查可以，但 findings 写到一个文件去重。
- 单会话出现 300+ 次编辑时，必须拆分 change/提交边界，并确认没有并发写者。

### R9 进度由脚本生成，任务勾选带证据

- 需要进度时运行 `npm run status`，不要手工“扫会话”。
- 不要手工维护第二份进度文档；`PROGRESS.md` 只做摘要，数字以 `openspec list --json` 和 tasks 为准。
- 更新任务状态用 Edit，逐条勾选；每条 `[x]` 附证据（测试命令/截图/真实后端）。
- 进度扫描会话必须产出至少一个具体动作：更新证据、修正任务、关闭 change，或明确“无变化”；禁止 0 编辑空转。

### R10 修一个，扫一类；flaky 即缺陷

修复缺陷后必须回答“同类的下一个在哪里”，至少扫描：

- **身份/effect/retry**：路由参数变化是否重挂载、effect 依赖是否遗漏、`useRequest(manual:true)` 是否在 id 变化时刷新、重试是否真正重跑。
- **权限 403**：只读成员、非成员、平台管理员、普通用户；全局拦截器是否会误弹 toast。
- **信封/错误码**：2xx 业务错误、内层 `{data:[]}`、mock 裸 `{detail}`、4001/4029/4003。
- **mock 字段**：是否与序列化器一致；是否有多余字段。
- **硬编码颜色**：是否绕过 token；三套 token 是否同步。
- **表单 payload**：antd `onFinish` 只返回已注册字段；额外字段是否用独立 state 并入 payload。

- 每类至少补一条类级回归测试。
- 偶发失败按缺陷处理：复跑定位、修根因、补回归；禁止“重跑就过”或 skip。

## 2. 常用命令

```bash
# 状态（替代手工“扫进度”）
npm run status

# 静态门禁（状态 + 归档未完成 + 原始色值 + token 同步）
npm run gate

# 归档前：指定 change + 要求任务全部完成
npm run gate -- --change frontend-xxx --require-complete

# 全量静态门禁：tsc + lint + build + openspec validate
npm run gate:full

# mock 冒烟：自动起 Vite + 跑核心套件
npm run smoke
npm run smoke:all

# 视觉审计：桌面 + 移动 + 全路由截图 + manifest
node tests/visual_audit.mjs
npm run visual            # 9 个核心路由（默认）
npm run visual:full       # 27 个路由（详情/管理页）
# 或指定地址/输出目录
node tests/visual_audit.mjs http://127.0.0.1:5199 test-results/visual

# 手动质量命令
npx tsc -b --force
npm run lint
npm run build
openspec validate --all
```

## 3. 高频接缝（历史返工点）

| 接缝 | 位置 | 必须检查 |
|---|---|---|
| 响应信封 | `src/api/client.ts` | 2xx 业务错误、内层 `{data:[]}`、顶层附加字段、mock 裸 `{detail}` |
| 创作参数 | `CreateHomePage.tsx`、`play-gen-params` | 模型 `capabilities.gen_params` 驱动，不是静态数组；`is_active` 不存在；antd 表单额外字段用 state |
| 助手会话 | `useAssistantSession.ts`、`StudioWorkspace.tsx` | 切换会话/play 时清理；cursor 续接；409 分流；事件流终止 |
| 控制台 | `GenerationConsolePage.tsx` | `:playId` 变化用 `key` 重挂载，状态不跨剧泄漏 |
| 审核弹窗 | `ReviewModal.tsx` | `reviewPoint` 为空时 footer 必须 `null`，不能落 antd 默认按钮 |
| 手动请求 | `useRequest(manual:true)` | id/prop 变化时是否清数据并重发；重复提交是否 `refresh()` |
| 权限 UI | `permissions.ts`、`gate.ts`、全局拦截器 | owner/editor/viewer/非成员/平台管理员；可选端点静默降级 |
| 令牌 | `index.css`、`tokens.ts`、`auth.css`、`public.css` | 四处同步；硬编码 hex/rgba；token 名可能名不副实 |
| mock | `src/mock/routes.ts`、`seed.ts` | 只返真实序列化器字段；权限/信封/错误码与后端同构 |

## 4. 交付前 30 秒自检

- [ ] 需求已被复述为底层问题；UI/架构方案已确认（或用户明确说“直接做”）。
- [ ] 已读对应 change 四件套 + 后端契约（涉及 API 时）。
- [ ] mock 字段与真实序列化器一致；没有自创字段。
- [ ] UI 改动有桌面 + 移动截图；全局改动覆盖全部路由。
- [ ] 真实后端 smoke 已跑（涉及 consumption/权限/计费/成员/凭证/信封），或明确 blocked。
- [ ] `npm run gate -- --change <name> --require-complete` 通过。
- [ ] `npm run gate:full` 通过（tsc / lint / build / openspec validate）。
- [ ] 已做同类扫描；新增类级回归。
- [ ] tasks 勾选带证据；归档没有未完成例外。
- [ ] 变更粒度可回滚；没有并发写者。
- [ ] 回复使用“mock 验证 / 真实后端验证 / 未验证”三态。

## 5. 相关文档

- `docs/engineering/frontend-rework-retrospective-2026-11.md` — 复盘数据、8 个根因、指标基线
- `.claude/skills/frontend-delivery-quality-gate/SKILL.md` — 实现/完成/归档前的逐项 gate
- `openspec/PROGRESS.md` — 人工摘要（非状态源）
- `openspec/specs/frontend/**` — 主 spec
- 后端平行复盘：`D:\pythonproject\ShortPlayGenerating\docs\engineering\rework-retrospective-2026-11.md`
