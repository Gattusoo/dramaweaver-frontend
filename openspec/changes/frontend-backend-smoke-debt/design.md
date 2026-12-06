# Design

## 修 1：billing 4029 预检顺序（测试顺序缺陷）

`billing_backend_smoke.mjs` 当前顺序（节选）：

```
管理员清零余额            → 余额 0
POST /plays/4/start/      → 期望 402/4029（每日额度）
```

实际后端预检顺序：余额先于额度。清零余额后 start 永远被 4001 拦截，4029 分支不可达。

修正顺序：

```
管理员清零余额            → 余额 0（验证 4001 分支，保留现有断言）
adjust 充值 5 分          → 余额 5（满足余额预检，让额度预检可触达）
POST /plays/4/start/      → 期望 402/4029（额度 1s 已通过 /__smoke__/quota 下调）
```

额度下调与恢复沿用套件现有的 `/__smoke__/quota` 端点，不新增后端设施。

## 修 2：UI 选择器对齐

billing 套件 `.sp-rail__item[aria-haspopup="menu"]` → 对齐 membership 套件已通过的 `nav.sp-rail button[aria-haspopup="menu"]`。断言意图（管理员菜单含「钱包管理」）不变；若两者 DOM 仍在演进，以当前 `MainLayout.tsx` 实际渲染为准（读源码确认，不猜）。

## 修 3：assistant_models null 语义（先核后端契约）

判据链：

1. 读后端 `agent-config` 相关 serializer/view（`apps/creation/agent/**` 或对应路径）的 `assistant_models` 字段处理：null 是清档、忽略、还是回退默认档。
2. 三种结果三种动作：
   - 后端语义 = null 清档 → **后端 bug**（GET 回读非 null 与 PATCH 语义自相矛盾）→ 落后端 change，前端断言保持现状并加注释指向后端 change，标 blocked。
   - 后端语义 = null 忽略/回退默认 → 前端断言改为断实际语义；同时检查前端 AgentConfig 设置页（`src/pages/dashboard/agent/**`）的清档交互是否把 null 当清档用（若是，UI 行为也要对齐）。
   - 语义模糊（无测试、无文档）→ 以后端代码实际行为为准定契约，两边同时对齐，断言引用 serializer 路径作证据。

## 回归

- 修完跑 `npm run smoke:backend -- --test billing_backend_smoke -- --test credentials_backend_smoke`（runner 支持多 `--test`），再全量 6 套件。
- 修 3 触及 UI 时补桌面+移动截图（delivery gate §1.6）。
