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

## 本地工作台 / 恢复流（2026-12-18 核实）

- **seeder 必须显式设置 `CREATION_TASK_BACKEND`**：runner 只传 `DEPLOYMENT_MODE`；父进程环境若残留
  `CREATION_TASK_BACKEND=local`，shared seeder 的健康报告会返回 `task_backend=local`（已实际踩中）。
  local/shared seeder 分别显式写 `local` / `celery`。
- 独立 worker 用子进程：`subprocess.run([sys.executable, <backend>/manage.py, 'run_local_worker', '--once'],
  cwd=<backend>, env=os.environ.copy(), encoding='utf-8', errors='replace')`；回收标志是 stdout
  「死租约回收: 重领 0, 待恢复 N」。
- 确认恢复后：原 **TaskRecord** 置 FAILED、新建 PENDING 关联任务（新记录
  `input_summary.recovery_of=原 id`）；旧 **LocalTaskExecution** 的 `claim_status` 仍是
  RECOVERY_REQUIRED → health `queue.recovery_required`（执行级）不归零。用户口径必须用
  `queue.recovery_records`（TaskRecord 级），否则告警永不消失。前端必须对「已被 recovery_of 指向」
  的原 FAILED 行隐藏「重试」，否则会绕开恢复知情确认再建一条付费执行——但这只是入口层：
  `apps/creation/views/operations.py::retry_failed` 只校验 `status=FAILED`，不查 recovery_of，
  直接调 API 仍返回 200（2026-12-17 隔离后端实测），是后端缺口；smoke 用
  `known-gap-recovered-original-retry-api` 钉现状，后端修好后改为 400 断言。
- shared assistant 轮次也可能被 `run_journal._mark_recovery` 置 RECOVERY_REQUIRED，但没有本地执行行；
  `issue-recovery-token` 必 400「该任务无本地执行记录」。前端在 shared 下不得展示 local 恢复入口。
- 恢复权限：非成员/跨剧被 PlayScoped 归属过滤成 404；只读成员 403；令牌不绑定签发者，剧内写成员可确认。
- local worker 子进程的 `MEDIA_ROOT` 不受父进程 `settings.MEDIA_ROOT` 影响（settings 硬编码
  `BASE_DIR/media`）：用临时 settings 包装模块 + `DJANGO_SETTINGS_MODULE`/`PYTHONPATH` 覆盖，防未来
  种子资产或 assistant 路径写进后端仓库 `media/`。包装模块里还要显式覆盖 `CACHES=locmem`（避免继承
  redis 配置），并写一个 sentinel 文件证明 worker 真加载了临时 settings；控制端点回传
  `media_root_ok`，suite 断言它，否则包装模块静默未生效时测试仍是绿的。
- 导入（2026-12-18 核实）：`import-confirm` 恢复 Play/结构并通过共享 helper `ensure_owner_member` 创建 active
  owner `PlayMember`（与 `PlayViewSet.perform_create` 共用）→ 导入者 `GET /plays/{id}/` 200、详情页显示 `草稿`，
  非成员 404；套件 `import-owner-member-access` / `import-detail-ui-no-404` 钉住。其余恢复结果（资产 READY/摘要一致）
  仍查 seeder DB 快照验证。
- 自定义 action 错误走 `CustomJSONRenderer`：HTTP 400/409 + `{code:4000/4090,msg,data:null}`
  （不是裸 `{detail}`）；断言同时兼容 `msg`/`detail`，HTTP 状态仍要单独校验。
- antd 恢复按钮：`getByRole('button', {name:'恢复'})` 会先命中「查看待恢复任务」；应在
  `.ant-table-row` 内取第一个 button，或使用带空格容错的名称匹配。

## 后端决策 / 默认开关漂移（D-xxx，2026-12-26 核实）

- **规则**：后端 `docs/harness/decision-log.md` 新的 D-xxx 决策（尤其是默认开关 / 默认值 / fail-closed 行为变化）落地后，必须回扫前端 `tests/smoke_*.py` seeder 的显式 env 覆盖与 `tests/*_backend_smoke.mjs` / `tests/smoke_*.py` 断言，确认隔离后端仍能走到被测分支；回归方式是重跑对应 `npm run smoke:backend -- --test <suite>`。
- **实例（D-037，后端 `803e933`，2026-12-20）**：最小助手 harness 把 `memory_save` 改为 `ENABLE_MEMORY_SYSTEM` 门控且默认 false，`ToolExecutor` 审批前 fail-closed；`tests/smoke_approvals.py` 的 seeder 环境仍写 `"ENABLE_MEMORY_SYSTEM": "false"`，导致「审批→恢复→写记忆」链无法产生待审批，2026-12-25 全量 `smoke:backend` 首跑 `approval_backend_smoke` 失败。修复：seeder 显式 `"ENABLE_MEMORY_SYSTEM": "true"` 并加注释说明 D-037 依据，单跑 79/79 通过。
- 同类默认开关（D-037 范围）：`ENABLE_MULTI_AGENT`、`ENABLE_MULTI_PROPOSAL`、`ENABLE_CHANGE_SETS`、`ENABLE_STORY_ASSET_TOOLS`、`ENABLE_AGENT_REVIEW`、`ENABLE_INSPIRATION_LIBRARY`——涉及对应套件时先确认 seeder 是否显式设置。默认开关清单与影响面见 `backend-frontend-alignment.md` §1.1。

## 演示媒体

放 `tests/fixtures`（`.gitignore` 忽略），**别放 `public/`**——`.ts` HLS 分片会被 oxlint 误当 TS 源码扫描报 UTF-8 错。
