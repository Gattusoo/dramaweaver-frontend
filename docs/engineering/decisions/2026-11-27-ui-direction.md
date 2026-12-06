# 前端视觉方向定稿（2026-11-27）

> 来源：用户拍板（2026-11-27），推翻 2026-11-12 Stakent 暗紫、2026-11-02 青蓝。
> 本文件是**已定决策的存档**，不是实时 token 值——当前值以 `src/index.css --sp-*`、`src/theme/tokens.ts`、`src/components/auth/auth.css --sk-*` 为准；`.claude/rules/frontend-ui.md` 有执行细则。

**当前有效**：中性石墨 + 暖琥珀（影像工作室/剪辑台质感），全站 token 层。

## 定稿要点

- **去 AI 味的根因是装饰层，不是色相**：删 `.sp-shell::before` 四团紫罗兰极光；删 `.sp-shell::after` feTurbulence 颗粒噪点；`--sp-gradient-brand` 改实色 `#d9a441`（变量名保留）；`.sp-t-grad` 渐变发光文字改实色加粗；卡片内纵向渐变+投影改平色+1px 描边；按钮紫色发光改 `none`；圆角统一 6–8px，create 页按钮/胶囊从 999px 收回 8px。
- **定稿配色（2026-11-27 时点值，现以 token 为准）**：bg `#121316` / card `#17181c` / elevated `#1d1f24` / muted `#1b1c20` / border `#26282e`（全中性，不带蓝紫）；fg `#e6e7ea` / muted-fg `#8e9199`；主色琥珀 `#d9a441` / hover `#e2b769`；success `#4caf82` / warning `#d9a441` / error `#e07a6e`。
- **文字色收敛**：`--sp-text-cyan/pink/blue/violet` 全部改指 `#e6e7ea`，不再彩色正文；只 mint=success、amber=warning 保留真语义，层级靠字号字重。
- **骨架不变**：即梦式窄图标侧栏 + 顶栏；手机端底部标签栏。

## 2026-11-27 页面改造（去模板感）

用户反馈"页面太单调"，根因是每页同一套 PageHeader + 等宽卡片 + 网格。按信息层级重排：

- `/studio`：选剧列表升级为"带封面缩略图的工作入口卡"（88×118 封面 + 标题 + 状态徽标 + 题材/集数/更新时间 + 两行简介 + CTA），按"需要你拍板的 / 全部短剧"分组。
- `/wallet`：余额改为"账本主卡"——大号数字 + 冻结额度可视条（琥珀）+ 充值说明；去掉双卡平铺。
- `/settings`：四张平铺卡改为"左侧 280px 账号身份卡 + 右侧配置区"主从布局。
- `/publications`：空态升级为带"新增单集发布"CTA 的完整空态。
- `/create`：模板卡 12→14px 圆角、输入 dock 14px、Toggle 轨道 10px、提交按钮 36px、通知改 Alert 结构、空态 border-dashed、focus 3px 半透 ring。

## shadcn/ui 结构对齐（保留琥珀主色）

只学组件结构、间距、focus ring，不学 shadcn dark 主按钮白色，不引入 Tailwind/Radix。关键值：`--radius: 0.625rem = 10px`；Button `h-9 px-4 rounded-md text-sm font-medium shadow-xs`；Card `rounded-xl border bg-card py-6 shadow-sm`、子项 `px-6 gap-6`；Tabs List `bg-muted p-[3px] rounded-lg`、Trigger active `bg-background shadow-sm`；Input/Textarea `rounded-md border-input bg-transparent px-3 py-2 shadow-xs`、focus `ring-[3px] ring-ring/50`；Badge `rounded-full px-2 py-0.5 text-xs`；空态 `border-dashed`。

## 登录卡（2026-11-27）

默认手机号验证码登录（首次验证自动注册），账号密码仅登录不注册；前端接 `/api/auth/sms/send/` + `/api/auth/sms/login/`（mock 固定验证码 123456）。`AuthMode.scan` 保留兼容但 UI 已是手机号表单，二维码已删。

## 已废弃，不要执行

- **2026-11-02 全站青蓝 / 去紫**：已被 11-12 推翻、再被 11-27 定稿替代；旧 `#06b6d4`、海洋蓝 `#0C2233`、语义彩色正文全部作废。
- **2026-11-12 Stakent 暗紫**：`#0A0A0F` + `#7C5CFF` 主题已被 11-27 石墨+琥珀替代；不要再把紫色作为主色。
- **2026-11-26 顶栏面包屑方案**：同日被即梦/LibTV 纯图标轨方案推翻，不再使用。

**Why**：用户最终选择石墨+琥珀；旧方向保留只会让新会话误读并重犯已推翻的设计。
**How to apply**：新页面默认深色石墨底、琥珀主色、平色+细描边、6–8px 圆角；改色按三处活跃 token 同步 + grep 硬编码。相关：`docs/engineering/decisions/2026-11-03-rollout-content-forward.md`、`.claude/rules/frontend-ui.md`。
