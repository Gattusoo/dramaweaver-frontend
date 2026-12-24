# Design: 色值令牌收口

## Goals / Non-Goals

- **Goals**：把 17 文件 91 处原始 hex 与 12 文件 89 处原始 rgba 全部改为 token 引用（值为原值），gate 色值绕过归零并用 `--strict-colors` 机械防回归；视觉零变化。
- **Non-Goals**：不改配色方向/核心令牌值/布局/交互；不恢复公开区；不处理 3 位 `#fff`/`#000`（gate 不统计）。

## Decisions

### D1: 令牌分层

- **核心/全局语义令牌**：新增到 `src/index.css :root`（`--sp-color-*`），值保持与替换前逐字节一致：
  - 主色前景与文字：`on-primary`（#16171a）、`fg-soft`（#c7c7d2）、`primary-border`（琥珀 0.55）、`primary-a08`。
  - 白色/黑色半透明阶梯：`--sp-color-white-a06/a07/a08/a09/a10/a12/a14/a20/a25/a50/a65/a72/a78/a85/a88/a90/a92/a95`、`--sp-color-black-a15/a20/a25/a30/a40/a42/a45/a50/a60/a70/a72/a85/a88`（只保留基线实际使用档位）。
  - 状态 tint/文字：success/danger/warning/info 的 text 与 tint（diff 标色、harness 状态、live 脉冲、provider 边框）。
  - 环境/占位/遗留中性色：`modal-mask`、`overlay-panel`、`cover-duration-bg`、`logo-cutout`、`flow-arrow`、`empty-icon`、`media-placeholder-a/b/fg`、`wave-track`、`drag-handle`、`border-strong`。
- **JS 侧调色板**：新增到 `src/theme/tokens.ts`（gate 将其 `key: '#hex'` 行视为 token 定义，其他 TS 文件不得残留 hex）：
  - `libraryTypeColor`（intro/outro/image/fallback）、`platformColor`（5 平台 + pending）、`characterMarkerColors`（6 角色色）、`genreGradientColors`（8 题材 × 两端 + fallback）；均对应基线实际使用色，不留无消费方预留项。
  - 组件只引用导出属性，不复制字面量。
- **公开区令牌**：`public.css` 在 `.sp-pub` 作用域集中定义 `--lp-*`（`lp-ink`、`lp-nav-dark-bg`、`lp-shadow-poster(-hover)`、`lp-overlay-navy-a94/a55/a20`、`lp-rank-gold-light/gold/gold-ink/gold-fade`）；通用白/黑 alpha 复用全局 `--sp-color-white/black-*`；既有 `.sp-pub.is-dark` 的 `--lp-bg` 等定义保持不变（token 同步检查依赖）。公开区入口当前不可达，视觉审计不覆盖，但样式值与替换前完全一致。

### D2: 替换规则

1. CSS 中每个原始色值替换为**同值 token** 的 `var(...)`；`color-mix`/`linear-gradient`/`box-shadow` 内同样直接用 `var(...)`（保留原透明/混色语义）。
2. TSX 中：
   - SVG `fill` 与内联样式用 CSS 变量字符串（如 `fill="var(--sp-color-white-a85)"`、`color: 'var(--sp-color-on-primary)'`）。
   - 需要传给 antd `Tag color` / 自定义属性 `--sp-type` / widget color 的值来自 `tokens.ts` 导出常量（纯字符串，保持 antd 自定义色行为不变）。
3. 局部 token 定义（`assets.css` 的 `--sp-voice-*`）拆成独立行，使 gate 识别为 token 定义行；不新增无语义一次性颜色到全局。
4. 不改变任何字面量的 RGBA/HEX 数值；不合并「看起来接近」的颜色（如 0.06/0.07/0.08、0.9/0.92/0.95 各自独立 token）。
5. 不用 `var(--x, #fallback)` 规避 gate 计数（既有 fallback 保持不动）；新令牌不自带原色 fallback。

### D3: 门禁升级

- 清零后 `package.json`：`gate` → `node scripts/quality_gate.mjs --strict-colors`，`gate:full` → `node scripts/quality_gate.mjs --runtime --strict-colors`；`gate_check.sh` / CI 自动继承。
- `scripts/quality_gate.mjs` 的 `checkRawColors`：绕过计数为 0 时输出 note（“全部为 token 定义，绕过 0 次”），不再长期保留 2 条颜色 warning；绕过 > 0 时保持原语义（`--strict-colors` 报 error，否则 warning + Top 清单）。
- `.claude/rules/frontend-ui.md` 记录：色值绕过统计为 0 且 gate 以 `--strict-colors` 阻断新增；新色先落 `index.css --sp-*` / `tokens.ts`，再在组件引用；公开区 `--lp-*` 仍待恢复时同步。
- CI workflow 仅更新注释（不再把色值描述为「不阻断」的存量 warning）。

### D4: 验证边界

- 静态：`node scripts/quality_gate.mjs --strict-colors`、`npm run gate`、`npm run gate:full`、`npm run lint`、`npm run contract:check`、`npm run index` / `index:check`。
- 运行时/视觉：核心 `npm run smoke` 8/8；视觉审计 52/52 + `npm run visual:diff --subset`（颜色值未变时差异应仅剩既有渲染噪声，不更新基线）。
- 真实后端：本 change 仅样式/令牌与门禁脚本，无端点/字段/权限/错误码/信封变化，真实后端 N/A。

### D5: 文档与负向断言

- 活知识扫描：frontend-ui 的 token 同步三处约定继续有效；新增「色值绕过目标 0 + strict-colors 阻断」；public.css「入口不可达，恢复时再同步」保持。无需要改日期的外部行为断言。
