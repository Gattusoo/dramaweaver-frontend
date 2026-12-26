# 回溯验收附录：2026-12-11-frontend-studio-home-card-redesign

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为该 **已上线后被取代下线（superseded）** change 补写事后验收口径与当前复验结果。
> 验收对象版本：feat commit 见 `git log --grep` 与归档记录（**无归档 tag**，见 §4）；归档目录 `openspec/changes/archive/2026-12-11-frontend-studio-home-card-redesign/`（`--skip-specs`）。复验在 2026-12-25/26 的 HEAD `d99291d` 上执行。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失；`下线` = 对象已下线。**superseded 口径：目标页面 `/studio` 列表页已被 `frontend-assistant-entry-consolidation` 删除，原实现对象不存在；本 change 按「当时有证据 + 当前对象已删除、无残留引用」判定，不做原功能复跑。**
> **结论：superseded（已上线后被取代下线）**——`/studio` 列表页与 `StudioIndexPage.tsx` 已删除（feat `d970420`），`sp-studio-home__*` 样式段同时移除；本 change 的 spec delta 未合并入主 spec（`--skip-specs`）。

## 1. 总览

- 任务：13/13（`[x]`）——归档时是已实施通过的功能改版（视觉审计、gate、smoke 均通过）。
- 当前状态：实现对象已由 `frontend-assistant-entry-consolidation`（2026-12-11）删除；本 change 于同日归档为 superseded，不合并 spec delta。
- 本次复验：`grep -rn "StudioIndexPage\|sp-studio-home" src` 0 命中；`npm run gate` PASS（archived 43 / 未完成任务 0、索引一致）；`npm run gate:full` PASS；`npx openspec validate --all` 38 passed / 0 failed。
- 不适用：原功能复跑（mock / 视觉针对 `/studio` 列表页的断言）；当前 `/plays` 等列表页由后续 change 接管。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（superseded 口径） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | 当时：`ProjectCard` 3:4 封面链接、无封面题材渐变 + 水印/题材徽章、主点击直达 `/studio/:playId`；现：对象已随列表页删除 | 视觉截图（2026-12-01 桌面/移动）；代码已删 `d970420` | `grep StudioIndexPage src` 0 命中；`gate:full` PASS（索引一致） | 下线 |
| 1.2 | 当时：卡下细进度条 + hover 快捷操作（详情/控制台）；现：对象已删除 | 视觉截图；代码已删 | 同上 | 下线 |
| 1.3 | 当时：待拍板态左上角标 + 细 ring，移除整卡紫描边；现：对象已删除 | 视觉截图；代码已删 | 同上 | 下线 |
| 1.4 | 当时：网格 `minmax(180px,1fr)`、移动 2 列、hover 去 `translateY`；现：对象已删除 | 视觉截图；代码已删 | 同上（`grep sp-studio-home src` 0 命中） | 下线 |
| 2.1 | 当时：占位由亮紫大字改题材深色渐变/muted 平色 + 题材徽章；现：对象已删除 | 视觉截图；代码已删 | 同上 | 下线 |
| 2.2 | 当时：整卡紫描边改左上角标 + 细 ring，主操作去审核/次操作和助手讨论保持不变；现：对象已删除 | 视觉截图；代码已删 | 同上 | 下线 |
| 3.1 | 当时：封面块真实封面或题材深色渐变 + 低透明水印（移除亮紫渐变大字）；现：对象已删除 | 视觉截图；代码已删 | 同上 | 下线 |
| 3.2 | 当时：hero 背景移除 `radial-gradient(primary 12%)` 改 `--sp-color-card`；现：对象已删除 | 视觉截图；代码已删 | 同上 | 下线 |
| 4.1 | 当时：视觉审计桌面 + 移动对比 `18/18` 无亮紫渐变大字残留；现：路由已无 `/studio` 列表页 | 历史 `test-results/visual/desktop__studio.png`、`mobile__studio.png`（2026-12-01）；evidence 注明「截图不代表现状」 | 不适用（页面已删除）；当前全量视觉 `--full` 62/62 + 基线 diff PASS | 下线（当前视觉由 62/62 覆盖） |
| 4.2 | `npm run gate -- --change ... --require-complete` 通过 | 2026-12-11 exit 0 | 已归档 change 不再跑该门禁 | 历史 |
| 4.3 | `npm run gate:full` 通过（tsc / lint / build / openspec validate） | 2026-12-11 通过 | 本次 `npm run gate:full` PASS | 复跑✓（当前代码） |
| 4.4 | `npm run smoke` 通过（卡片跳转/状态展示不回归） | 2026-12-11 PASS 8/8（158.6s） | 本次 `smoke:all` 24 套件全通过（`correctness_smoke` 含 `/plays` 卡片断言，22.3s） | 复跑✓（当前代码） |
| 4.5 | 同类扫描：`/plays`、`/` 未被本改动影响（`CoverGlyph` 本体未动） | 同类扫描记录 | 当前 `/plays` 卡片由 `WorkCard` 承接，`correctness_smoke` 的 owner/viewer 断言 PASS（`retro-smoke-all.log`） | 复跑✓（当前代码） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `grep -rn "StudioIndexPage\|sp-studio-home" src` | 0 命中 | 终端输出 |
| `npm run gate` | PASS（archived 43 / 未完成任务 0） | `test-results/retro-gate-2026-12-26.log` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run smoke:all` | 24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + `visual:diff` PASS | `test-results/retro-ia-visual-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **缺少归档 tag（流程偏差）**：`git tag -l "frontend-studio-home-card-redesign-archived"` 无输出（与 `assistant-entry-consolidation` 等 5 个同批缺失）；归档目录在，不补打 tag。
2. **归档方式 `--skip-specs` 的原因**：本 change 的 spec delta（「创作助手首页」ADDED）目标页面已删除，合并会把不存在的页面写入主 spec 并与 `frontend-assistant-entry-consolidation`「/studio 列表页 SHALL NOT 存在」冲突；归档 evidence 已记录。
3. **历史 review 阻断项已处理**：首轮 code-reviewer 阻断（正常归档会把已删除页面写进主 spec）+ major（缺 superseded 标注）+ minor（18/18 视觉无 manifest、路由名笔误）均在归档前修复并复审通过；review 原文为本地忽略证据未复核。
4. **本 change 无 `.openspec.yaml`**：归档目录中未见该文件（与同批其他 change 不同），本次只读核对，不补写。
