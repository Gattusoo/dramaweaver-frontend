# Gate 报告：frontend-assistant-entry-consolidation

**范围**：删除 /studio 列表页与「助手」一级导航入口；待拍板在 /plays 置顶；WorkCard 可选「去审核」快捷操作（`reviewTo`）。
**验证状态**：mock 通过 / 真实后端 N/A（无 API 变化）/ 视觉通过（历史截图 + 2026-12-11 源码复核）
**review**：首轮独立 code-reviewer：阻断（4 major：`/studio` 404 回退、MODIFIED spec 场景回退、viewer 可见「去审核」、hover 证据不足；2 minor：`/create` 表述、capability 归属）。修复后复审：**通过**（2026-12-11）；findings 与修复见 `test-results/review-complete-changes-2026-12-11.md`
**变更文件**：`src/router/index.tsx`、`src/layouts/MainLayout.tsx`、`src/pages/admin/plays/PlayListPage.tsx`、`src/components/work/WorkCard.tsx`、`src/pages/studio/StudioPage.tsx`、`src/pages/studio/StudioWorkspace.tsx`、`src/pages/studio/studio.css`、`tests/correctness_smoke.mjs`；删除 `src/pages/studio/StudioIndexPage.tsx`、`src/pages/studio/lastVisited.ts`、`scripts/preview_shots.mjs`、`scripts/preview_proxy.mjs`；spec delta：`specs/frontend/play-assistant/spec.md`、`specs/frontend/play-management/spec.md`
**契约**：N/A（无 API 变化；仍消费 `playsApi.list()`）
**测试**：
- `npm run gate -- --change frontend-assistant-entry-consolidation --require-complete --require-evidence`（2026-12-11）：exit 0，无 errors；WARN 仅既有全局告警（complete 未归档 / 原始色值，归档后前者消失）
- `npm run gate:full`（2026-12-11）：tsc / lint / build / 索引回归 / openspec validate 全通过；仅既有 WARN
- mock smoke（2026-12-11）：PASS 8/8（158.6s）；定向回归 `node scripts/smoke_mock.mjs --test correctness_smoke.mjs` PASS 20/20（20.5s，含 owner hover「去审核」、viewer 真实成员不显示、`/studio/999` 回退 `/plays`）。「能报」验证：临时把 `canWritePlay` 改为 `canViewPlay` 后 `plays-viewer-no-review-link` 正确 FAIL（19/20），还原后 PASS。
- 真实后端：N/A（本 change 无请求/契约改动）
- 视觉：`test-results/visual/desktop__plays.png`、`test-results/visual/mobile__plays.png`（2026-12-09 审计）；历史 `node tests/visual_audit.mjs` PASS 16/16（2026-12-02，路由清单已移除 /studio）。触屏 `@media (hover: none)` 隐藏操作区，移动端经详情页审核入口（既有行为）。
**同类扫描**：/create 不传 `reviewTo`（实际使用 WorkMediaItem，不涉及 WorkCard）；`/plays` 仅对 `canWritePlay` 的暂停作品传 `reviewTo`；`/works`、`/rank` 路由不存在（历史文档笔误，已改为 `/plays`）；`CoverGlyph` 本体未改；无 playId 的 `/studio` 落 404 后按钮回 `/plays`。一次性 probe 脚本（`tests/page_audit.mjs` 等）保留历史 `/studio` 路径，按 2026-12-06 决策不改。
**未完成 / 风险**：无。
**下一步**：归档（normal，合并 play-assistant delta）。
