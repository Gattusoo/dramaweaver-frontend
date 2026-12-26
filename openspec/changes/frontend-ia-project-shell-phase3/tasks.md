# Tasks: Phase 3 — 右侧 Agent 面板

> 验收口径（2026-12-25 补）：每条顶层任务至少一条可判定的 `验收：`（命令/断言/截图/真实后端记录）；三态口径为 mock 验证 / 真实后端验证 / 未验证；blocked 写明原因 + owner + 下次验收条件；`[x]` 必须有仓库内证据。
> 状态：规划阶段；实现按任务组小步 commit；未完成前不归档。
> 依赖：`frontend-ia-project-shell-phase2`（规划已完成，实现未完成：4/19）；`frontend-assistant-entry-consolidation`（已完成）；`frontend-policy-approvals-consumption`（右侧 Agent 审批，2026-12-18 已归档）。原 `frontend-observability-replay-consumption` 已 superseded（2026-12-18 归档，D-036 后置）；如需运行摘要另立消费 `/runs/{run_id}` 的 change。

## 1. 规划与契约

- [x] 1.1 读取路由、布局、四个项目工作面与设置/管理页，形成页面清单与现状诊断
  - 验收：页面清单与现状诊断写入母变更 proposal/design，并引用 `StudioWorkspace`、`StudioCanvas`、`HarnessDrawer`、`MemoryPanel`、`SelectionQuote`、`StudioNavigator` 核对结果。
  - 证据：母变更 `frontend-ia-project-shell` proposal/design；核对 `StudioWorkspace`、`StudioCanvas`、`HarnessDrawer`、`MemoryPanel`、`SelectionQuote`、`StudioNavigator`
- [x] 1.2 核实同品类参考并记录 URL/截图，标注未覆盖边界
  - 验收：同品类参考记录 URL/截图（母变更 design D1：即梦官方手册 + 可灵公开 app 截图），并标注未覆盖边界。
  - 证据：母变更 design D1；即梦官方手册 + 可灵公开 app 截图
- [x] 1.3 定义右侧 Agent 面板、script 阶段、会话深链与权限边界
  - 验收：右侧 Agent 面板、script 阶段、会话深链与权限边界写入本 change design P3-D1 ~ P3-D7 与母变更 D5、D9、D10、D11、D12。
  - 证据：本 change design P3-D1 ~ P3-D7；母变更 D5、D9、D10、D11、D12
- [x] 1.4 四件套通过 `openspec validate --all`
  - 验收：`openspec validate frontend-ia-project-shell-phase3 --strict` 与 `openspec validate --all` 通过（当前以最新 validate 日志为准）。
  - 证据：`openspec validate frontend-ia-project-shell-phase3 --strict` 通过；`openspec validate --all` → `Totals: 44 passed, 0 failed (44 items)`

## 2. Phase 3：右侧 Agent 面板与槽位

- [ ] 2.1 壳层右侧 Agent 面板：复用会话/消息/提案/提问组件；`assistant=1&session=` 深链；移动抽屉/标签页
  - 会话由壳层级 provider 单例持有，面板与 `script` 阶段共用；避免两个 `useAssistantSession` 重复长轮询
  - 面板首次打开才挂载，折叠只隐藏不卸载；playId 变化重置
  - 保留 `HarnessDrawer` 运行诊断、会话费用/预算、取消计划入口；`script` 阶段保留 MemoryPanel、影响范围、划选引用与结构树
  - 面板与脚本阶段可用后再启用 `/studio/:playId` 重定向，保留 session/episode/mention
  - 验收：会话恢复；只读成员可看不可应用；应用后刷新壳层；运行诊断/费用/记忆/影响范围/划选/取消计划不丢
- [ ] 2.2 `script` 阶段与提案 diff 联动：点击提案定位资产/版本；`?episode=` 聚焦大纲/某集；不复制第二套 diff 状态
  - 保留 StudioCanvas 的 content/proposals/impact/memory 四个能力；MemoryPanel 切走再切回不卸载
  - 验收：提案应用/过期/重新生成路径不回归；记忆/影响范围/划选引用仍可用
- [ ] 2.3 预留变更集/运行摘要槽位（审批已由 `frontend-policy-approvals-consumption` 交付，按需挂载；变更集后端开关默认关闭；运行摘要原规划 change 已 superseded，如需展示另立 change）；未实现前隐藏假按钮
  - 验收：无假数据；对应 change 可挂载
- [ ] 2.4 预留 `canvas` 阶段；与 `frontend-creative-workbench-expansion` 对齐（原 `frontend-canvas-runtime-consumption` 已 superseded，2026-12-18）
  - 验收：未实现时阶段不渲染；实现后无需新增一级入口
- [ ] 2.5 Phase 3 测试与视觉
  - 验收：assistant session/权限 smoke；桌面 + 移动面板截图
  - 验收：`/studio/:playId` 重定向后 session/episode/mention 保留；旧工作台 smoke 已迁移
  - 验收：单实例长轮询断言（面板 + script 同时打开只一套请求）
  - 验收：script 阶段桌面 + 移动截图，与面板同屏/分栏验收

## 3. 验证与收口

- [ ] 3.1 Phase 3 旧路由重定向 smoke：逐条断言最终 path/query 与目标页面可渲染
  - 验收：`/studio/:playId` 重定向断言；无 404
  - 验收：现有 `tests/*smoke.mjs` 中引用 `/studio` 的断言已迁移；`npm run smoke` 与相关真实后端套件保持通过
- [ ] 3.2 权限矩阵 smoke：owner/editor/viewer/非成员/平台管理员；Agent 面板只读；可选端点静默降级
  - 验收：隔离真实后端验证 403/404；mock 不得代替
- [ ] 3.3 全路由视觉审计：桌面 1440×900 + 移动 390×844；manifest 与截图路径入 tasks
  - 验收：`node tests/visual_audit.mjs` 通过；新增路由全部列入；旧路由/重定向路由不再按旧页面截图
  - 验收：`/plays/:id?stage=script`、Agent 面板展开/折叠、移动抽屉均有截图
- [ ] 3.4 全量门禁：`npm run gate -- --change frontend-ia-project-shell-phase3 --require-complete`、`npm run gate:full`、`npm run smoke`
  - 验收：tsc / lint / build / openspec validate / smoke 全通过
- [ ] 3.5 归档前同步主 spec（play-assistant、app-infrastructure）
  - 验收：主 spec 与实现一致；旧描述逐条修正
  - 验收：本 change 的 delta 只新增 `project-shell`；受影响 capability 的旧 requirement 不会被 ADDED 自动覆盖。归档前必须逐条 MODIFIED/REMOVE，或 `openspec archive --skip-specs` 后手工同步，并记录证据
  - 验收：`/studio`→壳层、Agent 面板、script 阶段已在主 spec 对齐
- [ ] 3.6 清理旧路由或保留永久重定向；确认没有并发写者与跨 change 冲突
  - 验收：重定向回归通过；commit/tag 按 change 归档；PROGRESS 摘要更新
