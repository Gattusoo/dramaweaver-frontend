# Proposal: 剧内成员体系前端消费

## Why

后端 `2026-11-16-backend-play-membership` 已完成 22/23（仅剩 7.4 等前端消费清单）：全局四级角色（admin/producer/editor/viewer）退役，改为 `is_platform_admin` + 剧内 `PlayMember`（owner/editor/viewer）；`authorized_users` 与 `authorize/revoke` 已删除，新增邀请接受制、移除、转让、管理员审核/冻结与 `AuditLog`。

前端仍在用旧模型：`User.role`、`permissions.ts` 的全局角色判断、`Play.authorized_users`、`PlayAccessPage` 的 `authorize/revoke` 调用，以及按 `role === 'admin'` 控制的管理菜单与发布权限。接真实后端后会出现**权限误判、作品授权页 404、管理员菜单不可见**，属于兼容性破坏，必须先修。

## What Changes

- **身份层**：`User` 增加 `is_platform_admin`，退役 `role` 使用；`USER_ROLE_LABEL`、设置页、管理菜单、发布/渠道等判断改用平台管理员标记。后端登录/注册响应已返回 `is_platform_admin`，不再返回旧 `role`。
- **剧内权限**：`canViewPlay` = 是 active 成员；`canWritePlay` = owner/editor；`canManagePlay` = owner。平台管理员**不**因全局标记获得业务写权限；跨剧只读审核走专用端点。
- **类型**：`Play` 增加 `members[]`（user/username/role）与 `frozen_reason`，移除 `authorized_users`；新增 `PlayInvitation` 类型。
- **作品成员页**：重写 `PlayAccessPage` 为成员管理：成员列表（角色标签）、邀请（user_ids + editor/viewer）、移除（owner 不可移除）、我的待接受邀请与接受、发起转让（owner → active editor）与接受后生效。邀请接口只接受用户 ID，后端暂无用户搜索端点——界面需接受 ID 输入或等待后端补寻人接口。
- **管理员审核/冻结**：只读审核快照 `GET /api/admin/plays/{id}/review/`（每次写审计）、`freeze/unfreeze`（reason 必填）。**阻塞**：后端没有“管理员可列出的全部剧”端点，前端无法独自发现 play id；先支持显式 ID 输入，或等后端补列表端点，不得用普通业务列表冒充（admin 的业务列表为空）。
- **冻结提示**：捕获 `4003`，在 PlayDetail/控制台/生成与发布入口展示冻结原因；冻结后不发起新任务。
- **Mock 与验证**：mock 用户改 `is_platform_admin`，补 members/invitations/transfer/freeze 路由，删除 authorize/revoke mock；真实后端验证 owner/editor/viewer/非成员/平台管理员五种身份与 429/409/4003。

## Non-goals

- 不做工作空间/团队版分账，不恢复全局四级角色。
- 不改后端权限实现或迁移；管理员发现剧的列表端点若缺失，只在后端 openspec 提出，不在前端绕过。
- 不做成员通知/站内信（后端本期只有事件与审计）。
- 不把 `AuditLog` 做成完整审计后台（本期只要管理员审核/冻结动作符合契约；审计浏览另立）。

## Capabilities

### New Capabilities

- `frontend/play-membership-consumption`：平台管理员标记、剧内成员/邀请/转让、管理员审核与冻结提示。

## Impact

- **前端**：`src/types/models.ts`、`src/types/api.ts`、`src/utils/permissions.ts`、`src/utils/labels.ts`、`src/layouts/MainLayout.tsx`、`src/pages/admin/plays/PlayAccessPage.tsx`、`src/pages/settings/SettingsPage.tsx`、`src/pages/distribution/*`、`src/pages/console/*`、`src/api/plays.ts`、`src/mock/*`。
- **后端参考**：`ShortPlayGenerating/openspec/changes/2026-11-16-backend-play-membership`（已完成 22/23）；端点见后端 `docs/API.md` “剧内成员”节。
- **与其他前端变更的关系**：`billing-wallet-consumption` 的属主计费与 `user-credentials-consumption` 的属主凭证都依赖本变更的成员身份语义，应同批联调。
