# Tasks

> 后端 `2026-11-16-backend-play-membership` 已完成 22/23（7.4 就是本变更的落地确认）。本变更先修兼容性破坏，再补成员生命周期 UI。
>
> 2026-11-25 实施完成：**22/22**。1.x–4.x 有 mock 浏览器冒烟；5.x 已用隔离 Django（真实后端代码 + 临时 sqlite）完成真实后端验收，证据 `tests/smoke_membership.py` + `tests/membership_backend_smoke.mjs` 40/40。验收中新发现并已处置的 3 个前端缺陷与 1 个后端缺陷见 5.4。

## 1. 身份与权限（兼容性破坏，优先）

- [x] 1.1 `User` 类型改为 `is_platform_admin: boolean`，移除/停用 `UserRole` 全局角色读取；登录/注册响应与 mock 用户同步。
  - `src/types/models.ts`：`User {id, username, email, is_platform_admin?, first_name?, last_name?}`；mock `me` / register 同步返回该标记。
- [x] 1.2 `src/utils/permissions.ts` 重写：`canViewPlay`（active 成员）、`canWritePlay`（owner/editor）、`canManagePlay`（owner）；平台管理员不再天然拥有业务写权限。
  - 判定唯一来源为 `Play.members`；函数签名保持不变，6 处消费方无需改动。
- [x] 1.3 全量替换 `user.role === 'admin'` 判断：`MainLayout` 管理菜单、`PublicationPage/Editor`、`ChannelPage`、`SettingsPage` 角色展示等改用 `is_platform_admin`；清理 `USER_ROLE_LABEL` 或改为平台管理员/普通用户二元文案。
  - `USER_ROLE_LABEL` → `MEMBER_ROLE_LABEL`（属主/编辑/只读）；发布页残留的「管理员或制片人」文案改为「属主（owner 成员）/ 平台管理员不参与剧内权限」。
- [x] 1.4 搜索并清除 `authorized_users` 依赖；`Play` 类型增加 `members[]`，移除 `authorized_users`。`frozen_reason` 目前只在管理员审核快照与 `4003` 错误体中返回，`PlaySerializer` 尚未回显——先以 `4003` / 审核快照展示冻结原因，待后端补字段后再加 `Play.frozen_reason`。mock/seed/路由同步。
- [x] 1.5 静态检查：`grep -rn "authorized_users\|user.role\|UserRole" src` 无业务残留（保留必要的历史注释需说明）。
  - 2026-11-25 复跑：`src` 下三者均零命中。

## 2. 成员与邀请

- [x] 2.1 `src/api/plays.ts` 新增：`members(id)`、`invite(id, {user_ids, role})`、`removeMembers(id, {user_ids})`、`myInvitations()`、`acceptInvitation(id)`、`transferOwnership(id, {to_user})`；删除 `authorize/revoke`。
  - **实施中发现真实缺陷**：后端 `members` / `my_invitations` 动作返回 `Response({"data": [...]})`，外层 dvadmin 信封再取 `data` 后仍是 `{data: [...]}`；API 层原先按数组类型直返，真实后端下成员页 `(members ?? []).filter is not a function`、邀请卡片 `length` 恒 undefined 永不显示。已加 `unwrapDataList` 兼容两种形态（`apps/creation/views/play.py:156,269` 只读核对）。
- [x] 2.2 重写 `PlayAccessPage`：成员表（用户名/角色/加入时间）、邀请表单（角色仅 editor/viewer）、移除确认（owner 不可移除，提示走转让）、错误展示（429 成员/每日上限、409 已处理/过期、403 非 owner）。
- [x] 2.3 邀请接受入口：我的待接受邀请列表（play/邀请人/角色/过期标记）+ 接受动作；接受后刷新可访问作品列表与状态。
  - `MyInvitationsCard` 挂在作品列表顶部；owner 角色邀请按钮显示「接受转让」。
- [x] 2.4 转让流程：owner 从 active editor 中选择对象发起转让；界面明确“对方接受后才生效”；接受复用邀请入口；不得在发起时直接改本地 owner。
- [x] 2.5 邀请按用户 ID 输入时说明后端暂无用户搜索端点；若后端后续提供寻人接口再升级为选择器（不在前端猜测接口）。

## 3. 管理员审核与冻结

- [x] 3.1 新增管理员审核工作台：按 play id 加载 `GET /admin/plays/{id}/review/` 只读快照，展示结构/资产索引；每次打开提示会写审计日志；不得用业务详情接口代替。后端 `docs/API.md` 误写为 POST，实际实现是 GET，以源码 GET 为准，待后端修正文档。
- [x] 3.2 冻结/解冻：`POST /admin/plays/{id}/freeze/`、`unfreeze/`，reason 必填；成功后刷新 play 状态并展示 `frozen_reason`。
- [x] 3.3 **后端阻塞登记**：后端没有管理员“列出全部剧”的端点（普通 `/plays/` 对非成员平台管理员为空）。前端先提供显式 play id 输入；在后端 openspec 立项补列表端点后再做列表/搜索。不得把空列表当无数据。
- [x] 3.4 冻结提示：生成/重做/预览/发布/助手发送等入口识别 403 + 业务码 `4003`，展示后端返回的冻结原因，并禁用重复提交。
  - `src/api/client.ts` 403 分支识别 `4003` / `reason='play_frozen'` 并导出 `isFrozenError`；mock 对 start/redo/publish 统一拦截。

## 4. Mock 与自动验证

- [x] 4.1 mock 用户改为 `is_platform_admin`；seed play 带 `members`/`frozen_reason`；补 members/invitations/transfer/freeze/review 路由；删除 authorize/revoke 与 `authorized_users`。
  - seed play 带 `members`；`frozen_reason` 与后端一致不在 Play 回显，mock 用模块级冻结登记表，仅在审核快照与 4003 错误体中出现。
- [x] 4.2 mock 覆盖：邀请后未接受无权限、接受后生效、移除后不中断在途任务、过期邀请 409、成员上限 429、冻结后 4003。
  - `tests/membership_smoke.mjs` **19/19 passed**（2026-11-25，mock + Playwright/Edge）：owner 行、邀请未知用户 400、邀请待接受成员表不变、接受后加入、移除 owner 400、移除成员、转让非 editor 400、转让发起不改 owner、成员上限 20 → 429、过期邀请接受 409、冻结 start 403/4003、toast 含「冻结」、解冻恢复、审核快照含 `frozen_reason`、旧 authorize 404、无页面异常。「移除后不中断在途任务」属后端任务表语义，mock 无任务改派可断言，转由 5.1 真实后端验收。
- [x] 4.3 浏览器回归：owner/editor/viewer/非成员/平台管理员五种身份下的菜单、作品列表、成员页与发布入口；`npm run build` / `npm run lint` 通过。
  - `tests/membership_identities.mjs` **45/45 passed**（2026-11-25）：五身份权限矩阵、管理菜单「管理员审核」可见性、审核门、成员页邀请/转让卡片、发布入口只读/禁用、分集产出写门、作品列表。mock 单用户不模拟服务端「非成员列表为空」，该服务端过滤由 5.3 覆盖（前端不做客户端过滤）。
  - `npx tsc -b --force` exit 0；`npm run lint` exit 0（38 条既有 warning）；`npm run build` ✓ built。

## 5. 真实后端验收

- [x] 5.1 真实后端：owner 邀请 editor/viewer → 对方接受 → 权限矩阵符合预期；移除后对方会话只读、提案作废。
  - 2026-11-25 隔离 Django 验收：view=active 成员、edit=owner/editor、manage=owner；非成员与平台管理员业务访问 404、管理员列表为空；移除后成员行 `removed`、待处理提案 `STALE`、读写均拒绝、审计 `member_remove`。**额外发现**：被移除成员重新受邀接受时后端 500（唯一约束冲突），已立项 `ShortPlayGenerating/openspec/changes/2026-11-25-backend-play-member-reaccept-unique`（后端实现，前端不改后端代码）。
  - 2026-11-25 后端修复后复测：移除→再邀请→接受 **200**（不再 500）；成员行单行就地激活、role 以最新邀请为准（editor→viewer）；editor 两次接受各写独立审计（target 不同）；成员列表仍单行。
- [x] 5.2 真实后端：转让发起 → 对方接受 → owner/成员行与审计正确；发起阶段不改 owner。
  - 验收：发起后 `created_by` 不变 + `ownership_transfer_request` 审计；接受后 `created_by` 变更、成员行 owner/editor 互换、`ownership_transfer` 审计含 from/to；旧 owner 降为 editor 仍可写。
- [x] 5.3 真实后端：平台管理员业务列表为空但审核/冻结端点可用；审核写 AuditLog，冻结后生成/发布返回 4003 且前端提示正确。
  - 验收：管理员 `/plays/` 为空、业务详情 404；审核/冻结/解冻端点可用且写 `play_review` / `play_freeze` / `play_unfreeze` 审计；冻结后 start/publish 返回 403 + 业务码 4003 + `reason=play_frozen`；前端「启动生成」toast 展示冻结原因。
  - 验收中修复前端缺陷：① `AdminReviewPage` 的 `useRequest(manual: true)` 在 playId 变化时不发请求，「加载审核快照」无反应——改为 effect 触发 + 同 ID 显式 refresh；② 普通用户打开作品详情时，声线接口（仅平台管理员）403 触发全局「无权限」toast——`voiceProfileApi.list` 支持 `optionalEndpoint` 并在 `CharacterList` 静默降级。
- [x] 5.4 把真实后端验收结果回写本变更与 `PROGRESS.md`；后端 7.4 的“前端消费清单已落”可在本变更目录存在后标记。
  - 已回写；新增证据 `tests/smoke_membership.py`（隔离取数/调试端点）与 `tests/membership_backend_smoke.mjs`（**45/45**，2026-11-25 含重新加入生命周期复测）。`vite.config.ts` 增加 `VITE_PROXY_TARGET` 以支持隔离后端联调。

## 6. 进度同步

- [x] 6.1 完成后更新 `openspec/PROGRESS.md`；`skip_specs` 在实现稳定后按需提升为主 spec。
  - 2026-11-25 已更新 PROGRESS §0/§2.9/§3.7/§4/§5。`skip_specs` 暂保留：成员制实现已稳定，但后端 reaccept 修复未归档前不提升，避免主 spec 记录一个仍会 500 的生命周期场景。