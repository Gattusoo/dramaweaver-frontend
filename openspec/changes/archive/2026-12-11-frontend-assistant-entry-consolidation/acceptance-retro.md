# 回溯验收附录：2026-12-11-frontend-assistant-entry-consolidation

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：feat commit `d970420`（**无归档 tag**，见 §4）；归档目录 `openspec/changes/archive/2026-12-11-frontend-assistant-entry-consolidation/`（spec delta `frontend`）。复验在 2026-12-25/26 的 HEAD `d99291d`（含后续 change 改动；`/studio/:playId` 旧工作台仍保留，见 §4）上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：11/11（`[x]`）。归档时 `tasks.md` 以 `- 证据：` 行记录为主，未写 `验收：` 行。
- 本次实际重跑：`correctness_smoke`（mock，22.3s，含 `plays-owner-review-link`、`plays-viewer-no-review-link`、`/studio/999` 回退断言）、`smoke:all` 24 套件、`gate:full`、`contract:check`、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：hover 交互专项截图（`desktop__plays.png` 的 hover 态）、review 原文复核、旧 change 归档时 superseded 标注文本复核。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 删除 `StudioIndexPage.tsx`；路由表移除 `studio` 列表路由（保留 `studio/:playId`）；grep 无 `StudioIndexPage` 残留 | 文件已删、`src/router/index.tsx` 仅余 `studio/:playId` | 只读核对当前 `src/router/index.tsx:94` 仅余 `studio/:playId`（保留工作台）；`gate:full` 索引回归 PASS（路由解析） | 复跑✓ |
| 1.2 | `MainLayout.tsx` 移除「助手」一级导航项；bleed 判定 `/^\/studio\/\d+/` 仍只匹配工作台 | RAIL 无 `/studio` 项；截图侧栏无「助手」 | `ia_shell_smoke` 本次 PASS（31.2s，包含一级导航分层断言，见 phase1 附录）；视觉 62/62 基线一致 | 复跑✓ |
| 1.3 | `studio.css` 移除 `sp-studio-home__*` 与预览样式，保留工作台 `sp-studio__*`/`sp-canvas__*` 段 | sed 删除 home 主段与预览样式；grep 无 `sp-studio-home` 残留 | 只读核对未重跑（`grep sp-studio-home` 未执行）；视觉 62/62 通过 | 历史（文本）/复跑✓（视觉） |
| 2.1 | `PlayListPage` 排序 paused 优先（保留 sort 键组内次序），删除 preview 开关与全部 Preview* 组件 | `PlayListPage.tsx` 排序表达式、Preview 组件删除 | `correctness_smoke` 本次 PASS（22.3s，含 `plays-owner-review-link` 检查 `.sp-work.is-paused` 卡片）；`/plays` 视觉基线一致 | 复跑✓ |
| 2.2 | `WorkCard` 新增可选 `reviewTo?: string`；paused 且传入时 hover 操作区插入「去审核」Link | `WorkCardProps.reviewTo`、hover 操作渲染 | `correctness_smoke.mjs:211-213` `plays-owner-review-link` 断言 owner hover 出现 1 个「去审核」链接；本次 `correctness_smoke` PASS | 复跑✓ |
| 2.3 | `/plays` 对 paused 剧传 `reviewTo=/console/:id?action=review`；`/create` 等其它页面不传（R10 同类扫描） | `PlayListPage` 传 `reviewTo`；`/create` 未改动 | `correctness_smoke` PASS（`plays-viewer-no-review-link` 等）；`provider_management_smoke` 等其他页面套件 PASS；`/plays` 路由经 phase1 `?view=` 扩展后仍传 `reviewTo`（`correctness_smoke` 通过） | 复跑✓ |
| 3.1 | 删除 `scripts/preview_shots.mjs`、`scripts/preview_proxy.mjs`；停掉预览 dev server | 两文件已删 | 只读核对 `ls scripts/preview_*` 无文件；归档记录保留 | 复跑✓（只读核对） |
| 3.2 | 视觉审计通过、`/plays` 待拍板置顶截图 + hover「去审核」交互回归；触屏无 hover 走详情页；路由清单移除 `/studio`；`correctness_smoke.mjs` 新增 owner hover「去审核」、viewer 不显示、`/studio/999` 回退 `/plays` 三条断言 | `visual_audit` 16/16（2026-12-02）、`desktop__plays.png`、`correctness_smoke.mjs` 三条断言 | `correctness_smoke` 本次 PASS（22.3s），其中 `plays-owner-review-link`（mjs:211）、`plays-viewer-no-review-link`（mjs:265）、`/studio/999` 回退（mjs:226）均在当前测试文件中；全量视觉 62/62 + diff PASS | 复跑✓ |
| 3.3 | `npm run gate:full` 通过；`npm run smoke` 通过 | gate:full WARN 仅历史遗留；smoke PASS 6/6 | 2026-12-25/26 `gate:full` PASS；`smoke:all` 24 套件全通过（含补跑） | 复跑✓ |
| 3.4 | 旧 change `frontend-studio-home-card-redesign` 标注 superseded（归档时）；本 change tasks 逐条带证据勾选 | design D4 注明 superseded；PROGRESS 标注 | 归档目录中 `2026-12-11-frontend-studio-home-card-redesign` 存在（旧 change）；本 change `tasks.md` 11/11 均有证据行 | 历史（只读核对✓） |
| 3.5 | review 修复（2026-12-11）：`/studio/999` 404 回退改 `/plays`；`/plays` 仅对有写权限的暂停作品传 `reviewTo`（viewer 不显示）；spec delta 保留既有 409 / 成本预览场景；两条新增 requirement 迁至 play-management delta | `StudioPage.tsx:26`、`PlayListPage.tsx` 权限门控、`correctness_smoke.mjs` 回归、gate 通过 | `correctness_smoke` 本次 PASS：`plays-viewer-no-review-link`（viewer 暂停卡 > 0 且去审核链接 0）在 mjs:265；`/studio/999` 回退在 mjs:226；spec delta 文本未逐字复核 | 复跑✓ |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke:all` | `correctness_smoke` PASS（22.3s）；24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + `visual:diff` PASS | `test-results/retro-ia-visual-full.log`、`retro-ia-visual-diff.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **缺少归档 tag（流程偏差）**：`git tag -l "frontend-assistant-entry-consolidation-archived"` 无输出（与 `backend-error-localization`、`studio-home-card-redesign`、`canvas-runtime-consumption`、`observability-replay-consumption` 同批缺失）。归档目录与 feat commit `d970420` 均在，但回滚锚点不完整，不补打 tag（不改历史）。
2. **路由现状**：当前 `src/router/index.tsx:94` 仍保留 `studio/:playId` 旧工作台路由，且 `/studio/999`（不存在 id）回退 `/plays` 的断言在 `correctness_smoke.mjs:226` 本次 PASS；phase1 新增的 `/console`→`/plays?view=queue` 重定向（`src/router/index.tsx:92`）与本 change 无关，未影响 `reviewTo=/console/:id?action=review` 目标（`:93` `console/:playId` 仍在）。
3. **hover 交互证据**：归档时 hover 证据为源码复核 + 历史截图（2026-12-02 视觉 16/16）；本次未重拍 hover 截图，由 `correctness_smoke` 的 owner/viewer 断言覆盖。
4. **`/console/:id?action=review` 目标路径**：phase1 将 `/console` 列表重定向至 `/plays?view=queue`，`/console/:id` 仍在路由表（工作台/生成控制台）；`reviewTo` 的 `?action=review` 参数保留，`correctness_smoke` PASS。
