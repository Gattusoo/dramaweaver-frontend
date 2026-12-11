# Gate 报告：frontend-studio-home-card-redesign

**范围**：/studio 首页项目卡去 AI 感改版（3:4 竖卡、题材渐变占位、待拍板角标 + 细 ring、hero 背景）。
**验证状态**：superseded——目标页面 `/studio` 列表页已由 `frontend-assistant-entry-consolidation` 删除，实现对象不存在；历史实现与截图仅作记录。
**review**：首轮独立 code-reviewer：阻断（blocker：正常归档会把已删除页面的「创作助手首页」写进主 spec；major：change 文档/PROGRESS 缺 superseded 标注；minor：18/18 视觉证据无 manifest、`/works`/`/rank` 路由名不存在）。修复后复审：**通过**（2026-12-11）；findings 与修复见 `test-results/review-complete-changes-2026-12-11.md`
**变更文件**：历史：`src/pages/studio/StudioIndexPage.tsx`、`src/pages/studio/studio.css`（`sp-studio-home__*`）。当前两者已随列表页删除（`d970420`）；proposal/design/tasks 已加 superseded 标注。
**契约**：N/A（无 API 变化）。
**测试**：
- `npm run gate -- --change frontend-studio-home-card-redesign --require-complete --require-evidence`（2026-12-11）：exit 0，无 errors；WARN 仅既有全局告警（complete 未归档 / 原始色值，归档后前者消失）
- `npm run gate:full`（2026-12-11）：tsc / lint / build / 索引回归 / openspec validate 全通过；仅既有 WARN
- mock smoke（2026-12-11）：PASS 8/8（158.6s）
- 真实后端：N/A
- 视觉：历史 `test-results/visual/desktop__studio.png`、`mobile__studio.png`（2026-12-01）；当前路由已无 /studio 列表页，截图不代表现状。
**归档方式**：`--skip-specs`。本 change 的 spec delta 是「创作助手首页」ADDED 要求，目标页面已删除；合并会把已不存在的页面写入主 spec，并与 `frontend-assistant-entry-consolidation` 的「/studio 列表页 SHALL NOT 存在」冲突。
**未完成 / 风险**：主 spec 不合并本 delta（预期）；superseded 记录见 `2be9781` 与 entry-consolidation design D4。
**下一步**：`openspec archive frontend-studio-home-card-redesign --skip-specs`。
