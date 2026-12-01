---
name: frontend-delivery-quality-gate
description: Use before starting, finishing, or archiving any shortplayweb change — especially UI redesigns, real-backend consumption, permission/payment/member changes, or global visual changes. Enforces research-and-options-first, contract verification, real-backend evidence, visual screenshots, same-class scan, and the archive gate.
allowed-tools: Bash, Read, Grep, Glob, Edit, Write
license: MIT
---

# Frontend Delivery Quality Gate

本 skill 用于 shortplayweb 前端的**开始实现 / 标记完成 / 归档**三个时刻。它把 `CLAUDE.md` 的 10 条规则变成可执行步骤，专门防止 2026-10/11 复盘中的重复成本：设计方向反复、mock 全绿但真实后端坏、全局改动只改一页、虚假完成、进度空转。

**不适用**：纯只读问答、不产生代码改动的调研。调研结束后若进入实现，再回来走本 skill。

---

## 0. 先判断任务类型

先读：

1. `CLAUDE.md`（根目录）
2. 对应 `openspec/changes/<change>/proposal.md`、`design.md`、`specs/**/spec.md`、`tasks.md`
3. 涉及 API 时，读后端 `models` → `serializers` → `views` → `urls` → tests
4. 涉及 UI 时，读 `docs/engineering/frontend-rework-retrospective-2026-11.md` 的 F-RC1/F-RC4/F-RC5

然后标记任务类型（可多选）：

- **UI / 设计**：页面结构、视觉、交互、配色、布局。
- **契约 / 数据**：API 封装、类型、mock、信封、错误码、权限。
- **全局视觉**：令牌、全站换肤、全站壳层（顶栏/侧栏）。
- **生命周期**：路由参数、effect、请求重试、状态清理。
- **流程 / 归档**：任务勾选、进度、change 完成。

不同类型走不同 gate；UI 与契约同时存在时，两个 gate 都要过。

---

## 1. UI / 设计 gate：先方案，后代码

**硬门禁：未得到用户明确选择前，不要编辑 UI 文件。**

1. **复述底层问题**  
   用 2~3 句话写清：用户说的现象是什么、底层需求是什么、可能是症状还是根因。若用户的问题定义可能有误，直接指出，并给“做 / 不做 / 推迟”三种选项。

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
5. 补真实后端 smoke（`tests/smoke_*.py` + `tests/*_backend_smoke.mjs`）。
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
- [ ] `npm run gate` 的原始色值统计没有回升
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

---

## 5. 完成 / 归档 gate

### 5.1 命令

```bash
npm run gate -- --change <change-name> --require-complete
npm run gate:full
npm run smoke                 # 核心 mock 冒烟
# UI：node tests/visual_audit.mjs ...
# 契约：隔离真实后端 smoke
```

### 5.2 证据要求

每个 `[x]` 必须有至少一种证据：

- 命令 + 退出码/通过数；
- 测试文件路径 + 结果；
- 截图路径 + manifest；
- 真实后端验收记录（端点、权限、业务码）；
- 如果无法验证：`blocked` + 原因 + owner + 下次验收条件。

### 5.3 归档规则

- 0 未完成任务才可归档；例外必须写原因、owner、截止日期。
- 单日批量归档多个 change 是危险信号；先抽查每个 change 的证据。
- 归档后同步主 spec；如果实现已经删除（如公开区），先修正 spec 再归档相关变更。
- 归档不等于已验证；真实后端未验收的 change 保持 open 或标 blocked。

### 5.4 Gate 报告格式

回复用户时按这个格式：

```markdown
## Gate 报告：<change-name>

**范围**：<一句话>
**验证状态**：mock 通过 / 真实后端通过 / 未验证（原因）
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

## 6. 反模式（出现即停）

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

---

## 7. 快速检查清单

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
- [ ] `npm run gate -- --change ... --require-complete`
- [ ] `npm run gate:full`
- [ ] tasks 勾选带证据
- [ ] Gate 报告已输出
