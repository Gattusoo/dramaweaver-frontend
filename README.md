# shortplayweb

AI 短剧创作前端：React 19 + TypeScript + Vite，antd 组件，OpenSpec 驱动规划。

## 事实源与边界

- 规划：`openspec/changes/**`；状态：`npm run status`，不要手工维护第二份进度。
- 代码定位：`docs/engineering/codebase-index.md`；精确查询用 `node scripts/index_codebase.mjs --route/--file/--endpoint`。
- 上下文分层与 harness 迭代：`docs/engineering/harness-engineering.md`（按需，不自动加载）。
- 后端：`D:\pythonproject\ShortPlayGenerating`，**只读**；真实契约以 models / serializers / views / urls / tests 为准。
- mock 不是契约；mock 全绿不等于真实后端可用。
- 交付 / 完成 / 归档的行为规则与门禁流程：`.claude/skills/frontend-delivery-quality-gate/SKILL.md`；按文件类型细则在 `.claude/rules/`。

## 常用命令

```bash
npm install
npm run dev             # 开发服务器；mock/真实后端由 VITE_USE_MOCK、VITE_PROXY_TARGET 控制
npm run status          # 生成进度与静态状态
npm run gate            # 静态门禁（含索引新鲜度）
npm run gate:full       # tsc + lint + build + 索引回归 + OpenSpec validate
npm run smoke           # 核心 mock 冒烟
npm run smoke:all       # 全部 mock 套件
npm run visual          # 桌面/移动视觉审计（默认路由）
npm run visual:full     # 扩展路由视觉审计（写 test-results/visual-full）
npm run visual:diff     # 与 tests/visual-baseline.json 比对（SHA + 灰度签名）；-- --update 接受新基线
npm run contract:check  # 只读对比后端 serializer 字段与前端类型（后端仓库不可用时 SKIP）
npm run index           # 结构改动后重建代码索引
npm run hooks:install   # 启用 .githooks（pre-commit 敏感文件 + gate；commit-msg 提交信息校验）
```

CI：`.github/workflows/quality-gate.yml` 在 push/PR 跑 `gate` + `index:check`，PR 与 nightly 跑 `gate:full`。

## 验证口径

回复和 tasks 只使用三态：**mock 验证 / 真实后端验证 / 未验证**。涉及 consumption、权限、计费、成员、凭证或信封的改动，必须在隔离 Django + 临时 sqlite + 真实 HTTP 下验收；UI 改动必须附桌面 1440×900 与移动 390×844 截图。详细流程见 `.claude/skills/frontend-delivery-quality-gate/SKILL.md`；常驻项目地图见 `CLAUDE.md`。
