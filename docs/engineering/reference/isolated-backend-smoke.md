# 隔离真实后端联调手册（踩坑固化）

> 来源：2026-11-11 ~ 11-25 多轮真实联调验证沉淀（原个人 memory，2026-12-06 按「隐性约定必须落仓库」原则固化）。
> 用途：跑 `tests/smoke_backend.py` + `tests/*_backend_smoke.mjs` 前必读，避免重复踩已付过学费的坑。

## 启动隔离后端

`<backend-python> -I tests/smoke_backend.py <backend-root> [port]`：

- **必须 `-I`（隔离模式）**——防止 tests 目录里可能的同名模块劫持 import。
- 一次性 Django：临时 sqlite（**不碰真实 db.sqlite3**）、LocMemCache、`AI_GATEWAY_STORE=memory`、`CELERY_BROKER_URL=memory://`，monkeypatch `dispatcher.send_task` 返回假 id → 只验证「提交」，Celery 消息不真发、不调外部供应商。
- MEDIA_ROOT 指向 `tests/fixtures`（演示 mp4/svg/hls），自建字节回放 app 供前端渲染演示媒体。
- settings 用环境变量覆盖（DEBUG/SECRET_KEY/DATABASE_*/ALLOWED_HOSTS）。

## 端口与代理

- **隔离后端必须起在 8000**（vite `server.proxy` 硬编码 `localhost:8000`），否则前端 /api 全部连不上。**不要碰用户自己常驻的 8000/5199**——历史验收惯例用 8011~8015 起隔离后端 + `VITE_PROXY_TARGET` 指过去 + Vite 5187~5190，用完即停。
- `/media` 也走代理，真实模式才需要。

## Windows 控制台编码

- 本机 `curl` 命令行发**中文 JSON** 会因控制台代码页被转成 GBK → 后端 400「JSON parse error」。改用 `printf` 写纯 ASCII 文件 + `--data-binary @file`。
- ESM import 不读 NODE_PATH：playwright-core 必须能从 `tests/` 下解析（`tests/node_modules`）。

## 浏览器断言（Edge headless）

- playwright-core 驱动本机 Edge（`executablePath` 指 `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`，无需下载浏览器）。
- 登录：`/api/auth/login/` 拿 access → 写 localStorage `shortplay-auth`。
- **antd 给两字中文按钮自动插空格**（「应用」渲染成「应 用」）：`getByRole('button', {name:'应用', exact:true})` 匹配不到，用 `locator('button:visible', {hasText:/^应\s*用$/})`。
- **虚拟滚动下拉**：适配器下拉 33 项只渲染前 9，必须搜索框 `fill(keyword)` 筛选后再点。
- 选项显示 `display_name`（中文「可灵 V1」）而非 `model_name`，断言别写 `kling`。
- 幂等按钮：重复跑时「导入所选」会 disabled，脚本先 `isEnabled()` 判断。

## mock 与真实后端是两套代码路径

- mock 的 409 是裸 `{detail, status?/content?/revision?}`，不经 `CustomJSONRenderer`，`normalizeEnvelopeError` 返回 null 原样放行；mock 的预算 409 **不带 `reason`**，专门验证 `/费用|预算/` 正则兜底仍生效。
- **mock 适配器只挂在应用 axios 实例上**：页面内裸 `fetch('/api/...')` 会打到 vite 代理返回 502——外部写入必须 `await import('/src/api/client.ts')` 用应用的 `http`。
- mock 在 axios 内合成响应，**不产生真实网络请求**，`page.on('response')` 抓不到 409，要在页面内 try/catch 读 `e.response.data`。
- mock 状态在浏览器内存，**整页刷新即重置**；超预算这类需累积状态的场景必须在同一 SPA 会话里逐轮发送（会话 max_cost=0.05，每轮 +0.0042，第 12 轮触发）。

## 信封与后端行为陷阱

- 分页信封是 `{code,msg,page,limit,total,data:[...]}`（data 直接是数组），不是 DRF 的 `{results}`——前端 `unwrapSuccess` 会重组成 `{results}`，但脚本裸读时注意路径。
- `django.views.static.serve` 在 wsgiref 下会炸，故 smoke_backend 自己读字节回 WSGI 响应。
- 幂等：字幕轨 `(episode,language)` 唯一，脚本用时间戳生成唯一 language；同集并发预览任务被后端 busy-guard 拒（首跑 202，重跑 400/409），两者都算「提交链路已验证」。

## 演示媒体

放 `tests/fixtures`（`.gitignore` 忽略），**别放 `public/`**——`.ts` HLS 分片会被 oxlint 误当 TS 源码扫描报 UTF-8 错。
