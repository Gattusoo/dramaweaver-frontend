# 会话交接：frontend-creator-recipe-quick-config

**日期**：2026-12-08
**Change**：`openspec/changes/frontend-creator-recipe-quick-config/`
**目标**：消除「新建五步流程短剧 → no_llm_model 阻塞 → 三页找模型配置」的路径，建剧即用默认配方、阻塞项一键配置。

## 已完成

- `src/api/agentConfigDefaults.ts`（新增）：配方写侧默认值、读→写转换、默认模型挑选（平台有 Key 优先 / custom 属主 + 启用凭证）、`ensureDefaultRecipeForNewPlay`、`saveDefaultRecipeModels`。
- `src/pages/create/CreateHomePage.tsx`：五步向导未选配方时自动准备「默认配方」并写入 `agent_config_id`；无模型/失败不阻断建剧。
- `src/components/creator-flow/QuickModelConfigModal.tsx`（新增）：LLM/IMAGE/TTS 选择 → 写默认配方 → 绑定本剧；无模型引导、切换配方提示。
- `CreatorFlowPanel`：模型类 blocker 新增主操作「配置模型」（`writeLocked` 禁用），保留「选择配方 / 管理配方」。
- `PlayDetailPage`：持有弹窗状态；保存后 `refresh(true)` + `flowRefreshToken++`。
- `AgentConfigEditorPage`：复用共享默认值/转换，删除本地副本。
- 测试：`tests/creator_flow_smoke.mjs` 新增默认配方 API/UI 断言、无模型边界、建剧自动绑定、快捷配置绑定、项目设置配方列表加载；新增 `tests/model_quick_config_backend_smoke.mjs` + `tests/smoke_model_quick_config.py`（含 viewer 邀请→接受→PATCH 403、editor 入口禁用、PATCH 保留降级链/Prompt 哨兵）并注册进 `scripts/smoke_backend_runner.mjs`。
- 独立 review（code-reviewer）两轮共 14 条 findings 已处理，见 `test-results/review-frontend-creator-recipe-quick-config.md`：
  - 第一轮：属主口径（`play.created_by`）过滤候选 + 绑定仅 owner（`canManage`）；ModelSelector 传 `usableModels`；TTS/`reference_not_supported` warning 也有「配置模型」；供应商/配方加载失败可见可重试；测试补模板切换提示、无模型建剧兜底、可用性分支、配方下拉、失败重试、editor 禁用、默认配方唯一性、failover 保留、400 原因；mock `created_by` 取认证用户（刷新后不重复建默认配方）。
  - 第二轮：`useCredentialedProviderIdsState` 暴露 `ids/loading/error/refresh`，预填等凭证状态明确后再执行（修复「凭证 loading 时空集预填 + 只执行一次 → 平台模型顶替 custom 源模型」竞态）；凭证失败纳入 `loadFailed` + 重试刷新凭证；`CreatorFlowPanel` 的「选择配方 / 去设置」与 `PlaySettingsDrawer` 保存同按 `canManage` 禁用（editor 不出现必 403 的入口）；路由切换关闭弹窗/抽屉；mock 真实写 `authUser()` 的 `created_by` 与 owner 成员；真实后端补 custom-only 属主（凭证延迟 1.2s）验证源模型保持与保存不覆盖。
- 第三轮 review fixes：
  - mock 当前用户单一来源：`billing.ts` 新增 `sessionUser()`（持久认证态优先、`setUser` 显式覆盖），routes/creatorFlow/credentials/learning/tools/billing 统一；mock 补 manage 层 403（PATCH/DELETE/start/publish/invite/remove/transfer）与 edit 层 403（approve/reject/redo），修掉「user2 刷新后建的剧在 mock 无法编辑」。
  - manage 动作 UI 同类扫描：启动/发布/删除/新增一集按 `canManage`（详情页 + 控制台），控制台审核/重做/去审核按 `canWrite`；分层事实固化到 `.claude/rules/frontend-contracts.md`。
  - 抽屉清空配方显式传 `null`（后端 allow_null 已核实），修「提示已保存但未解绑」。
  - 凭证 pending：不再误报「没有可用模型」、保存禁用；用户手选后预填不覆盖。
  - 保存中禁止取消/遮罩/Esc 关闭；editor warning 分支补属主提示。
- 用户报障修复：点「选择配方」后抽屉配方下拉「暂无数据」——`PlaySettingsDrawer` 的 `useRequest` 是 manual + 静态 deps `[]`，抽屉打开后不会重新拉取；deps 改 `[section, token]` 并加 mock/真实后端回归（`ui-settings-recipe-options-loaded`）。
- 第二轮 UI：`PlayDetailPage` 设置入口与 `edit-production` 菜单项 `disabled={!canManage}`；`QuickModelConfigModal` 接收 `playOwnerId`（纵深防御，入口仅 owner 可达）；删除不可达的「编辑他人短剧」Alert 分支，spec/design 同步改写为「入口仅属主可达 + 属主口径作纵深防御」。
- 第四轮 review fixes（详见 `test-results/review-frontend-creator-recipe-quick-config.md` R4）：viewer 审核/重做彻底 gating——控制台自动弹窗仅 `canWritePlay`、`open={open && canWrite}` 双保险、详情页审阅/重做禁用、`ReviewModal`/`RedoModal` 增加 `canWrite` 提交防御；`CharacterList` 增加 `canWrite`（隐藏添加/编辑/删除）；mock 冻结/计费 wrapper 改为 permission-first（非属主先 403，与真实后端一致），补 editor start/publish 403 断言。
- 第五轮 review fixes（R5）：`QuickModelConfigModal` 改为按字段 `touched/filled` 预填 + `prefillReady` 才允许保存 + `saveDefaultRecipeModels` 只 PATCH 已知字段，修复「加载窗口内手选 LLM → 保存清空共享默认配方 IMAGE/TTS」；`PlayDetailPage` 切剧时重置重做/结果类弹窗；mock 计费闸移到 handler 参数/状态校验之后（permission → validation → billing）；补三条 mock 回归（保存保留 IMAGE/TTS、viewer redo 403、切剧关弹窗）。
- 第六轮 review（结论：通过）残留修复：`PlayDetailPage` 用 `playIdRef` 拦截切剧后晚到的 save/export/clearCache 响应（不在新剧上弹旧结果），补 `ui-play-switch-drops-late-async-results`；mock 注释改为如实标注 redo/publish 计费/冻结为同步近似（真实后端为 dispatch/异步 FAILED），不再声称完全同序。
- 第七轮 review（结论：通过）残留修复（R7-1 同类扫描）：`PlayDetailPage` 抽出 `isCurrentPlay`，`start/publish/addEpisode/remove` 的 await 后（含 catch）统一守卫 message/navigate/refresh，`finally` 只清当前剧的 busy，`playId` effect 重置 busy；save stub 增加 `__spSaveDone` 完成标志防恒真，补 `ui-play-switch-drops-late-clear-cache` 与 `ui-play-switch-drops-late-start-navigation`；mock 注释精确到「redo 冻结在 dispatch_task、publish 冻结在视图层」。
- 第八轮 review（结论：不通过（可修后通过））阻断项修复：`isCurrentPlay` 稳定函数下传 `PlaySettingsDrawer` / `QuickModelConfigModal` / `RedoModal` / `CharacterList`，各自 await 后守卫 message/onSaved/onClose/navigate（含 catch），旧 finally 用 token 防清掉新请求 loading；`PlayDetailPage` 增加 `actionSeqRef`（begin/endAction），同一剧内重叠动作只由最新 token 清 busy；`exportProject` 明确下载是保留副作用、只守卫结果弹窗；`CharacterList` 换剧关闭旧角色编辑弹窗；补 `ui-play-switch-drops-late-settings-navigation`。
- 第九轮 review（结论：不通过（可修后通过））阻断项修复：`PlayDetailPage` 增加 `aliveRef` 并在 `[playId]` effect cleanup 置 false，`isCurrentPlay` 同时要求 alive（离页后旧回调不再导航）；`CreatorFlowPanel` 增加 `isCurrentPlay`，守卫 `runStep` / `openEditor` / `reloadDraft` 的晚到 toast/setState；补 `ui-unmount-drops-late-settings-navigation`（延迟 update + pushState `/plays` 卸载详情页，断言 URL 仍为 `/plays`）。同剧 A→B→A 旧结果回调保留为已记录 nit（无跨剧泄漏，仅可能重复提示）。
- 第十轮 review（结论：通过）：两条 nit 记录为可接受残留——`aliveRef` passive cleanup 的微任务窗口、`ScriptDraftModal` 保存/导入成功回调未接 `isCurrentPlay`（无导航、父级卸载 setState 被忽略）；不再改动代码，进入 tasks/evidence 收口。

## 关键决策

- 自动准备/快捷配置都只写**当前用户自己的「默认配方」**；模板/他人配方只读，快捷配置保存后本剧切换到默认配方，原配方不改（避免 403 与静默改写）。
- 自动准备只补空缺模型，不覆盖用户已调的 IMAGE/TTS。
- 无可用 LLM 时不创建空配方、不阻断建剧；流程内一键配置兜底。已有默认配方但缺 LLM 时仍绑定它并提示可一键配置。
- 平台行 `has_key === false` 不参与自动挑选（serializer 不拦平台 Key，运行期必失败）；custom 需属主 + `(user, provider, is_active)` 凭证，与 `apps/ai_gateway/credentials.py:55-74` 同口径。
- 快捷配置的 LLM 必选；IMAGE/TTS 可选（TTS 缺失仍只是 warning）。VIDEO 不在快捷配置范围。
- 已有默认配方的补空缺/保存用 `PATCH /agent-configs/{id}/` 只提交 `*_model_id`：未提交的降级链/Prompt/行为默认由服务端保留，避免整包 PUT 重放陈旧降级链被 400；仅创建时 POST 全量默认值。
- 建剧页「项目设置 → 智能体配方」的列表请求依赖 `[projectOpen, token]`（manual 动态），展开时才拉取，保证显式选择配方可用。

## 验证记录

| 类型 | 命令/文件 | 结果 | 备注 |
|---|---|---|---|
| tsc | `npx tsc -b --force` | 通过 exit 0 | 2026-12-08（R9 修复后重跑） |
| mock smoke | `node scripts/smoke_mock.mjs --test creator_flow_smoke.mjs --verbose` | 通过 113/113（153.1s） | 含 `ui-quick-config-manual-pick-save-preserves-other-models`（配方列表延迟 2s + 手选 GPT-4o：before `{llm:1,image:5,tts:4}` → after `{llm:2,image:5,tts:4}`）、`mock-viewer-redo-403-before-billing`（余额 0 仍 403）、`ui-play-switch-closes-page-modals`、`ui-play-switch-drops-late-async-results`、`ui-play-switch-drops-late-clear-cache`、`ui-play-switch-drops-late-start-navigation`、`ui-play-switch-drops-late-settings-navigation`、`ui-unmount-drops-late-settings-navigation`（离页后旧保存不导航） |
| 核心回归 | `npm run smoke` | 通过 8/8（164.4s） | R9 后全量（含 membership/credentials/billing/mock_409）验证权限收紧、钱包置 0、计费闸顺序调整与切剧/离页守卫无回归 |
| 真实后端 | `npm run smoke:backend -- --test model_quick_config_backend_smoke.mjs` | 通过 19/19（0.4min） | 隔离 Django + 临时 sqlite/stub Celery；viewer 暂停剧/角色只读、custom-only 凭证竞态、清空配方、editor gating 全保持；记录 `test-results/observability/smoke-backend.jsonl` |
| 契约 | `npm run contract:check` | 通过 | 7 个模型字段全对齐 |
| 视觉 | `node tests/visual_audit.mjs --routes "plays/3?tab=flow" --mock-scenario '{"missingModels":["llm"]}' --click "text=配置模型" --out test-results/visual-creator-quick-config` | 通过 2/2（2026-12-08 第六轮修复后重截） | desktop 1440×900 + mobile 390×844 + manifest；弹窗两种视口完整 |
| 视觉回归 | `node tests/visual_audit.mjs --routes "plays/1,console/4" --out test-results/visual-round6` + `node tests/visual_diff.mjs --current test-results/visual-round6 --subset` | 通过（4/4 与基线一致） | 详情页/控制台无视觉漂移；consoleErrors 仅既有 antd Drawer deprecation |
| 门禁 | `npm run gate:full` | 通过（WARN，仅既有告警） | R9 后复跑：tsc/lint/build/index 回归/openspec validate 全绿；索引一致性通过 |
| 索引 | `npm run index` + `npm run index:check` | 通过 | 200 源码 / 39 路由 / 170 端点 |
| 独立 review | `test-results/review-frontend-creator-recipe-quick-config.md` | R1×10 / R2×3 / R3×7 / R4×3 / R5×5 / R6×3 / R7×3 / R8×4 / R9×4 / R10×3；第十轮结论通过 | 两条 R10 nit 记录为可接受残留；可进入 tasks/evidence |
| 归档 gate | `npm run gate -- --change frontend-creator-recipe-quick-config --require-complete --require-evidence` | 通过（16/16，未完成 0） | 无 FAIL；WARN 仅既有 4 条与「已完成未归档」；evidence.md 已落盘 |

## 观察

- 2026-12-08 首次 `npm run smoke`：`tests/mock_409_smoke.mjs` 在首段等待「在工作区审阅」25s 超时；该套件单独运行通过（72.3s），二次全量 8/8 通过（72.5s）。该套件与本次改动文件无交集，属既有偶发超时；未跳过、未改断言，留作后续观察项（若再现需查 mock 助手轮次时序）。
- antd 6.6.8 Select 无 `.ant-select-selector`（改为 `.ant-select-content`），视觉审计点击统一用 `.ant-select`；`tests/creator_flow_smoke.mjs` 已修正。
- 视觉 manifest 的 consoleErrors 为既有 antd Drawer `width` deprecation warning（应用壳移动端抽屉），非本次改动。

## 下一步

- 已完成：用户批准后按 change 分开提交 `587b1a3`（`feat(creator-recipe-quick-config)`），归档 `fb87631`（`openspec/changes/archive/2026-12-08-frontend-creator-recipe-quick-config`），tag `frontend-creator-recipe-quick-config-archived`；未 push（用户未要求）。
- 会话结束状态：工作区 clean；无遗留；不要 squash/amend。

## 阻塞

- 无（验证已全部执行）。
- `src/pages/admin/plays/PlayDetailPage.tsx` 工作区为 CRLF（index 为 LF，`.gitattributes` 会在提交时归一）；提交前确认归一即可。

## 不要做

- 不要改成编辑「当前绑定配方」：模板/他人配方会 403，自定义命名配方会被静默改写。
- 不要在自动推进（creator_flow=false）路径加默认配方——旧流程语义不在本 change 范围。
- 不要在快捷配置里管理 VIDEO / 供应商 / 凭证（只给跳转入口）。
- 不要在没有用户批准前 commit/archive。
