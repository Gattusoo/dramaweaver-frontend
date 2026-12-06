# 前端返工教训（可执行摘要）

> 来源：`frontend-rework-retrospective-2026-11.md`（2026-12-01，基于 52 个前端会话 / 407 条人工指令）。
> 用法：按任务类型只读对应一节；需要数据与原始证据时再查完整报告，不要每次通读 615 行。

## 0. 一页结论

返工不是因为“bug 多”，而是三条闭环同时不可靠：

1. **决策闭环**：设计方向、参考平台、验收标准只存在于会话里，新会话重新解释；同一类“先调研/给方案/我确认”指令在 9 个日期重复 60 次。
2. **验证闭环**：`tsc` / `lint` / `build` / mock smoke 全绿，不等于用户看到或真实后端能跑；至少 3 次契约偏差被 mock 掩盖。
3. **契约闭环**：后端 model → serializer → view → URL → 前端 type/api/mock 每层都有白名单，任何一层漏接就静默失效。

最贵的重复成本不是写代码，而是：**设计方向反复、同一决策反复解释、mock 完成后才碰真后端、用手工扫进度代替状态机。**

## 1. 八个根因 → 规则 → 现场检查

| 根因 | 机制 | 对应规则 / 工具 | 先查哪里 |
|---|---|---|---|
| F-RC1 决策未固化 | 约束只在会话/记忆里，没进常驻规则，也没有方案确认门禁 | R1/R2 + `frontend-delivery-quality-gate` skill | 任务开始时 |
| F-RC2 验证闭环错位 | 完成标准 = build/mock 绿；真实后端与视觉验证排最后 | R4/R5 + 真实后端 smoke + `visual_audit.mjs` | 标完成前 |
| F-RC3 契约无单一事实源 | serializer/view/type/mock 各自维护，手写 mock 天然漂移 | R3 + `.claude/rules/frontend-contracts.md` | 写 API 代码前 |
| F-RC4 全局改动无清单 | 只改 token 一处或代表页，硬编码与其它路由漏改 | R6 + `.claude/rules/frontend-ui.md` + `npm run gate` | 全站改色/换壳前 |
| F-RC5 设计诊断错位 | “AI 感/单调”被当成颜色/组件问题，真正根因是内容密度、装饰层、信息层级 | R1/R2 + 同品类参考 + 一页一确认 | 接到视觉反馈时 |
| F-RC6 进度事实源手工 | `PROGRESS.md`、tasks、会话记忆多处抄写，进度扫描零产出 | R9 + `npm run status` | 需要进度时 |
| F-RC7 变更粒度/历史缺失 | 无 git、单会话数百次编辑、多 change 混在一起，无法回滚/归因 | R8 + 一 change 一 commit | 开始写代码前 |
| F-RC8 修复局部化/并行无互斥 | 只修当前实例，同类在相邻 hook/端点复现；并发写互相覆盖 | R10 + `.claude/rules/frontend-lifecycle.md` | 修完缺陷后 |

## 2. 按任务类型的最小阅读路径

- **UI / 视觉 / 交互**：本文件 §0 + F-RC1/F-RC5；`.claude/rules/frontend-ui.md`；R1/R5。
- **API / 数据 / mock**：F-RC2/F-RC3；`.claude/rules/frontend-contracts.md`；R3/R4。
- **全局换色 / 令牌**：F-RC4；`.claude/rules/frontend-ui.md`；R6。
- **hooks / 路由 / 请求生命周期**：F-RC8；`.claude/rules/frontend-lifecycle.md`；R10。
- **任务完成 / 归档 / 进度**：F-RC6/F-RC7；R7/R8/R9；`bash scripts/gate_check.sh <change>`。

## 3. 最容易复发的十个坑

1. mock 自创真实序列化器没有的字段（历史事故：`is_active` 导致真实后端列表永远为空）。
2. dvadmin 外层 `{code,msg,data}` 解包后，忘记内层可能仍是 `{data:[...]}`。
3. HTTP 2xx + `code != 2000` 被当成成功；4001/4029/4003 被降级成通用错误。
4. `useRequest(manual:true)` 在 id/prop 变化时没有清数据并重发。
5. 控制台 `:playId` 变化缺少 `key` 重挂载，状态跨剧泄漏。
6. `ReviewModal` 的 `reviewPoint` 为空时 footer 落回 antd 默认按钮。
7. 可选端点 403 被全局拦截器放大成 toast。
8. 硬编码 hex/rgba 绕过 token；只改 `index.css` 就宣布全站换肤完成。
9. antd `onFinish` 只返回已注册字段，额外 payload 被静默丢弃。
10. 没有截图 / 没有真实后端记录就宣布“已修好”，或用 mock 全绿代替验收。

## 4. 证据索引（完整报告章节）

| 主题 | 完整报告位置 |
|---|---|
| 量化总览（会话、指令、任务、热点文件） | §2 |
| 时间线与返工波次 | §3 |
| 返工 / 回滚 / 重复修改分类 | §4 |
| 八个根因全文与证据 | §5（F-RC1 ~ F-RC8） |
| 已落地预防体系 | §7 |
| 度量基线与 30 天计划 | §8 / §9 |
| 原始会话与用户原话 | §10 |

完整报告：`docs/engineering/frontend-rework-retrospective-2026-11.md`。只查需要的章节，不要整篇加载。
