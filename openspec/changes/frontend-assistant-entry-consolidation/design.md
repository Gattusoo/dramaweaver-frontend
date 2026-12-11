# Design: 收敛创作助手入口——删除 /studio 列表页，待拍板并入作品页

## 决策

### D1 删列表页留工作台

/studio 列表页（StudioIndexPage）删除；/studio/:playId 三栏工作台（StudioPage/StudioWorkspace 等）保留。主导航移除「助手」一级项后，进入工作台的合法路径：

- 作品页 WorkCard hover「助手」（已有）
- /plays/:id 详情页、/console/:playId 审核检查点的「创作助手」入口（已有，spec 已覆盖）
- 直接 URL `/studio/:playId`（书签/分享）

风险：/studio 是 MainLayout 的 bleed 判定（`/^\/studio\/\d+/`），删列表页不影响该正则（仍匹配工作台）。/studio 无 playId 的访问将落到 404 页（router 已兜底）。

### D2 待拍板形态：网格置顶（preview=3 定稿）

不新增横幅/区块，待拍板卡用现有 WorkCard `is-paused` 态（琥珀描边 + 「待处理」角标）排到网格最前。组内次序沿用当前 sort 键（updated/created/title），只是 paused 优先于非 paused：

```ts
sorted.sort((a, b) => Number(isPausedStatus(b.status)) - Number(isPausedStatus(a.status)) || <原 sort 比较>)
```

视觉依据：WorkCard 已具备 paused 高亮（work.css `.sp-work.is-paused .sp-work__cover-link`），无需新样式。

### D3 「去审核」主操作：WorkCard 可选 prop，不污染共用组件

WorkCard 新增 `reviewTo?: string`；仅当传入且 `isPausedStatus(play.status)` 时，hover 操作区在「打开」「助手」前插入「去审核」Link（`{reviewTo}`）。/plays 对 paused 剧传 `/console/${p.id}?action=review`；其它页面不传 prop，行为与 DOM 不变（当前 WorkCard 仅被 /plays 使用；/create 最近作品用 WorkMediaItem，不涉及）。viewer 等无写权限成员不传 `reviewTo`，不显示「去审核」（审核弹窗对只读成员不可写）。

理由：WorkCard 被 /plays、/create 共用；直接在组件内写死「去审核」会把该入口带到不该出现的页面（R10 同类扫描）。可选 prop 让入口由页面语义决定。

### D4 旧 change 处置

`frontend-studio-home-card-redesign`（13/13 已完成、未归档）随页面删除失去对象：归档时在 PROGRESS 标注 superseded by `frontend-assistant-entry-consolidation`，不合并其 spec delta（目标页面已不存在）。

## 数据 / 契约

无 API 变化。/plays 仍消费 `playsApi.list()`；`isPausedStatus`/`REVIEW_POINT_OF`/`SHORT_REVIEW_LABEL`（「去审{stage}」文案）沿用现有映射。

## 回滚

单 change 单 commit；路由/导航/页面删除与 WorkCard prop 均为可 revert 的独立编辑。

## 预览清理清单

- PlayListPage：preview 开关、PreviewBanner/CompactBanner/Rail/ShadcnAlert/ShadcnBadge/Dropdown 六组件、preview 排序分支
- studio.css：末尾 `sp-preview-*`、`sp-sh-*` 预览样式两段
- scripts/preview_shots.mjs、scripts/preview_proxy.mjs 删除
