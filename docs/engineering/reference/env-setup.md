# 环境配置与安装（env-setup）

> 2026-12-06 按「环境缺口提前可见」原则固化。目标：换机器/新会话 10 分钟内环境可用，不把上下文花在报错上。

## 前端（本仓库）

- **Node ≥24 <25**（`package.json` `engines` + `.nvmrc`；装错版本 `npm i` 当场报错，不会等到 build 时炸）。npm 随 Node。
- 安装：`npm install`（依赖以 `package-lock.json` 为准；registry 镜像随意，lock 已固定版本）。
- **测试工具链都在根 devDependencies**（playwright-core、pngjs）：`npm install` 后即可跑 `npm run smoke` / `npm run visual`。**不要在 `tests/` 下单独 `npm i`**——历史上有人这么做过，`tests/node_modules` 是 gitignored 孤儿目录，2026-12-06 已删，根 node_modules 已覆盖解析。
- **真实后端套件**：`npm run smoke:backend`（`scripts/smoke_backend_runner.mjs`）全自动起停隔离 Django + 非 mock Vite；可 `BACKEND_ROOT` / `BACKEND_PYTHON` 环境变量覆盖后端仓库与解释器（默认 `D:/pythonproject/ShortPlayGenerating` + 其 `.venv`）。注意：后端 Django 5.2 的 settings 校验要求 `DEPLOYMENT_MODE=shared`（runner 已内置）。
- **浏览器**：Edge headless。路径统一从 `tests/lib/edge.mjs` 取（`EDGE_PATH` 环境变量可覆盖；`visual_audit.mjs` 自带 env→Edge→Chrome 多候选回退）。新写脚本禁止再硬编码路径。
- **Lint / 类型基线**：`npm run lint` 使用 oxlint + type-aware（`oxlint-tsgolint` 随 `npm install` 安装，已写入 devDependencies）；`npx tsc -b --force` 开启 strict。规则见 `.claude/rules/frontend-code-style.md`。
- Git hooks（提交前跑 gate + 提交信息校验）：`npm run hooks:install`（`core.hooksPath` → `.githooks`，含 `pre-commit` 与 `commit-msg`；CI 见 `.github/workflows/quality-gate.yml`）。

## 后端（真实联调，跨仓库）

- 后端仓库：`D:\pythonproject\ShortPlayGenerating`（**只读**）。解释器与依赖：用后端自己的 venv（问用户哪个是活跃解释器，或查后端 `requirements*.txt` / `.venv` 目录——本前端仓库不复制后端依赖清单）。
- 起隔离后端：`<backend-python> -I tests/smoke_backend.py <backend-root> [port]`（临时 sqlite、stub Celery、不碰真实 DB）。
- **端口约定**：vite 代理默认 `localhost:8000`；用户常驻 8000/5199 **不要碰**，历史惯例隔离后端用 8011~8015 + `VITE_PROXY_TARGET` 指过去，验收后即停。
- 详细踩坑（curl 中文 GBK、antd 按钮断言、mock 双路径等）见 `docs/engineering/reference/isolated-backend-smoke.md`。

## 机器特定项一览（换环境只改 env 不改代码）

| 项 | 约定 | 覆盖方式 |
|---|---|---|
| Edge 路径 | Windows 默认安装路径 | `EDGE_PATH` 环境变量 |
| mock/真实后端切换 | mock 默认 | `VITE_USE_MOCK`、`VITE_PROXY_TARGET`（`.env.development`） |
| 隔离后端端口 | 8000（vite 代理默认） | `VITE_PROXY_TARGET` 或临时改 vite.config.ts |
| CI Linux runner | 无 Edge | `EDGE_PATH` 指向 chromium，或 visual 套件在 CI 跳过（现状：CI 只跑 gate/index:check，不跑浏览器套件） |
