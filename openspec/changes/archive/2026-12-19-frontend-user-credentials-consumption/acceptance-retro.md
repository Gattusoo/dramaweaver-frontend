# 回溯验收附录：2026-12-19-frontend-user-credentials-consumption

> 性质：**事后回溯验收（2026-12-26 补）**。不修改归档 `tasks.md` 与 `evidence.md`（历史快照）；本文件为原 `tasks.md` 补写统一的事后验收标准，并记录当前 HEAD 的复验结果。
> 验收对象版本：commit `f17181c`（tag `frontend-user-credentials-consumption-archived`，feat commit `9c87db3`，`skip_specs: true`）。复验在 2026-12-25/26 的 HEAD `d99291d` 上执行（`/settings/credentials`、`/ai-providers` 路由已由 phase1 迁移，见 §4）。
> 状态口径：`历史` = 仅归档时记录、本次未重跑；`复跑✓` = 2026-12-25/26 重跑通过；`复跑✗` = 重跑失败；`未验证` = 证据缺失。**「复跑✓」只证明当前 HEAD 仍满足标准，不追认归档时未留证的验证。**

## 1. 总览

- 任务：23/23（`[x]`）。归档时 `tasks.md` 以「（证据：…）」内联记录，未写 `验收：` 行。
- 本次实际重跑：`credentials_smoke`（mock，21.0s）、`credentials_backend_smoke`（真实后端 63/63）、`smoke:all` 24 套件、`smoke:backend` 23 套件、`gate:full`、`contract:check`、全量视觉 `--full` 62/62 + 基线 diff、`openspec validate --all` 38/0。
- 本次未重跑：review 原文复核、真实模型供应商、归档时「浏览器回归创建凭证→verify→自定义供应商→配方选用→降级链显示我的渠道」整链手工复演（由 mock/真实后端套件覆盖）。

## 2. 逐条回溯验收标准与复验

| 任务 | 事后验收标准（含已有验收行收敛） | 归档时证据 | 2026-12-25/26 复验（三态） | 状态 |
|---|---|---|---|---|
| 1.1 | `AIProvider` 增加 `visibility: 'platform' | 'custom'`、`created_by: number | null`、`has_key: boolean`；`api_key_encrypted` 改可选/仅写；读取侧不再依赖该字段 | 类型改动、tsc | `gate:full` PASS（tsc）；`contract:check` PASS（AIProvider 19/19）；`credentials_smoke` PASS（21.0s） | 复跑✓ |
| 1.2 | 新增 `UserProviderCredential` 类型（id/provider/provider_name/label/key_last4/is_active/last_verified_at/created_at）与写 payload（provider/label/api_key/is_active） | 类型改动 | `credentials_smoke` PASS；`credentials_backend_smoke` 63/63 PASS | 复跑✓ |
| 1.3 | 新增 `src/api/credentials.ts`：list/create/update/remove/verify → `/user-credentials/` 与 `/user-credentials/{id}/verify/`；沿用统一信封与 401 拦截 | API 模块 | `credentials_backend_smoke` 63/63 PASS（`retro-smoke-backend-all.log`） | 复跑✓ |
| 1.4 | `aiProviderApi` 支持 visibility/created_by 字段；普通用户创建时强制 `visibility: 'custom'`，管理员平台行才允许平台 Key | `ProviderFormModal` 默认 custom、可见性对非管理员禁用；平台 Key 仅 platform 行提交 | `credentials_smoke` PASS；`credentials_backend_smoke` 63/63（权限矩阵） | 复跑✓ |
| 2.1 | 新增 `/settings/credentials`：凭证列表展示供应商、label、末 4 位、启停状态、上次校验时间；空态引导；设置页有「我的凭证」入口 | 新页面 + mock 断言 | 路由现为 `/settings?tab=providers&sub=credentials`（见 §4）；`credentials_smoke` PASS；`ia_shell_smoke` 本次 PASS 含 `redirect-settings-credentials` | 复跑✓ |
| 2.2 | 新增/编辑表单：选择供应商目录、label、api_key（password 输入、只写）、is_active；保存成功后刷新列表且不保留明文 | mock/真实后端断言 body 与 input value 不含明文 | `credentials_smoke` PASS；`credentials_backend_smoke` 63/63（密文不含明文） | 复跑✓ |
| 2.3 | verify 动作：成功显示「校验通过 + 时间」，失败按后端分类文案展示；失败不删除凭证，不自动重试 | mock/真实后端断言 | `credentials_smoke` PASS；`credentials_backend_smoke` 63/63（verify 200→ok / 失败分类） | 复跑✓ |
| 2.4 | 删除/停用确认；停用后提示引用它的自定义模型将不可用（降级链会跳过），不在前端伪造成功 | 删除用 `modal.confirm`；停用确认框文案 | `credentials_smoke` PASS（21.0s，含删除 toast）；`credentials_backend_smoke` 63/63 | 复跑✓ |
| 3.1 | 供应商页按 `visibility` 分流：管理员可见平台目录并编辑；普通用户平台目录只读，只能管理自己的 custom 行；普通用户视图不请求管理员端点 | mock/真实后端均捕获 `requests=0` | `credentials_smoke` PASS；`credentials_backend_smoke` 63/63；`ia_shell_backend_smoke` 本次 30/30（`ui-user-no-admin-status-request` 等） | 复跑✓ |
| 3.2 | 新增自定义供应商表单：name/provider_type/adapter_type/base_url（仅公网 HTTPS）、priority 等；不提供 API Key 字段（Key 走凭证页） | 表单改动 + 断言 | `credentials_smoke` PASS；`credentials_backend_smoke` 63/63（custom 仅 HTTPS 公网可建） | 复跑✓ |
| 3.3 | 后端校验错误（custom 非 HTTPS、platform 行越权、base_url 不安全）原样展示，不在前端绕过 | 前端 HTTPS 规则与后端 400 字段错误双保险；`getErrorMessage` | `credentials_smoke` PASS（含 `getFieldErrors` 相关断言）；`credentials_backend_smoke` 63/63 | 复跑✓ |
| 3.4 | 普通用户访问管理员供应商端点得到 403 时展示无权限；AI 供应商导航对普通用户可见 | `MainLayout` 入口不在 `adminOnly`；统一错误处理 | `credentials_smoke` PASS；`ia_shell_smoke` 本次 PASS（普通用户导航断言，见 phase1 附录）；`ia_shell_backend_smoke` 30/30（`api-user-admin-endpoints-403`） | 复跑✓ |
| 4.1 | 降级链节点显示 `source`：`platform` = 平台模型，`credential` = 我的渠道；无凭证的自定义节点不显示为可用 | `FailoverSourceTag` 由 `visibility` 推导 source；`useCredentialedProviderIds` | `credentials_smoke` PASS（`agent-config-failover-source-credential` 等）；`credentials_backend_smoke` 63/63 | 复跑✓ |
| 4.2 | 与 `frontend-billing-wallet-consumption` 共用 source/`price_points` 映射，避免两套文案；`price_points` 未提供时显示「服务费率未提供」，不猜 0 | 共用 `FailoverSourceTag` | `credentials_smoke` PASS；`billing_smoke` 本次 PASS（14.5s） | 复跑✓ |
| 4.3 | 服务费事件只作为后端计费依据，前端不自行扣费或展示未确认的扣款 | 前端无扣费逻辑；价格未知时不展示金额 | 只读核对（归档时）；`billing_smoke` / `credentials_backend_smoke` 本次 PASS | 历史（只读核对✓：套件无扣费） |
| 5.1 | mock 补 `/user-credentials/` CRUD + verify；AIProvider 列表带 `visibility/created_by/has_key`，按当前用户过滤 custom 行 | `src/mock/routes.ts` 改动 | `credentials_smoke` PASS（21.0s） | 复跑✓ |
| 5.2 | mock 覆盖：他人凭证不可见、末 4 位回显、verify 成功/401、自定义非 HTTPS 拒绝、普通用户改平台行 403 | `tests/credentials_smoke.mjs` 34/34 | `credentials_smoke` 本次 PASS（21.0s，断言数随后续 change 增长） | 复跑✓ |
| 5.3 | 浏览器回归：创建凭证 → verify → 自定义供应商 → 配方选用 → 降级链显示「我的渠道」；`npm run build` / `npm run lint` 通过 | mock `agent-config-failover-source-credential`；真实后端配方模型来源 = 可见供应商 | `credentials_smoke` PASS；`credentials_backend_smoke` 63/63；`gate:full` PASS（build/lint） | 复跑✓ |
| 6.1 | 真实后端：普通用户 CRUD 自己的凭证，读取只见 `key_last4`；管理员也看不到明文；他人凭证 404 | 列表/详情/编辑/删除/verify；管理员与第三人读/删他人凭证 404 | `credentials_backend_smoke` 本次 PASS **63/63**（`retro-smoke-backend-all.log`） | 复跑✓ |
| 6.2 | 真实后端：custom 供应商仅 HTTPS 公网可建，平台行普通用户只读；配方引用他人私有供应商被拒 | 真实后端断言 | `credentials_backend_smoke` 63/63 PASS | 复跑✓ |
| 6.3 | 真实后端：属主凭证解析与 `source=credential` 标注生效；无凭证节点被跳过；服务费按后端事件落流水（与计费变更联调） | 归档 evidence：6.3 已完成（2026-12-18），`POST /__smoke__/gateway-call` 真实 `AIGateway` + fake adapter；同一 custom 凭证两次调用 FEE 各 -5、独立 32 位 event_id ref、队列清空；platform 无 FEE | `credentials_backend_smoke` 63/63 PASS（含 2 条 service_fee 生产链路断言） | 复跑✓ |
| 6.4 | 把验收结果回写本变更与 `PROGRESS.md`；后端 4.4 的「前端消费清单已落」可在本变更目录存在后确认 | §6、`PROGRESS.md` 快照与 `docs/engineering/progress-history-2026-12-04.md` | 文档文本未逐字复核；归档目录 `evidence.md` 存在 | 历史 |
| 7.1 | 完成后更新 `openspec/PROGRESS.md`；`skip_specs` 在实现稳定后按需提升为主 spec | PROGRESS 更新；`skip_specs: true` | 只读核对 `skip_specs: true`（未提升主 spec）；当前 PROGRESS 为 2026-12-25 快照（后续 change 更新） | 历史（只读核对✓） |

## 3. 本次复跑命令与日志索引（2026-12-25 ~ 12-26）

| 命令 | 结果 | 日志 / 产物 |
|---|---|---|
| `npm run smoke:all` | `credentials_smoke` PASS（21.0s）；24 套件全通过（含补跑） | `test-results/retro-smoke-all*.log` |
| `npm run smoke:backend`（全量 23 套件） | `credentials_backend_smoke` 63/63 PASS（`approval_backend_smoke` 首跑失败、修 seeder 后单跑 79/79，见 §4） | `test-results/retro-smoke-backend-all.log`、`test-results/observability/smoke-backend.jsonl` |
| `npm run gate:full` | PASS | `test-results/retro-ia-gate-full.log` |
| `npm run contract:check` | PASS | `test-results/retro-ia-contract.log` |
| `node tests/visual_audit.mjs --full ...` | PASS 62/62 + `visual:diff` PASS | `test-results/retro-ia-visual-full.log` |
| `npx openspec validate --all` | 38 passed / 0 failed | 终端输出 |

## 4. 本次回溯发现（不追认、不掩盖）

1. **路由迁移**：`frontend-ia-project-shell-phase1` 后 `/settings/credentials` 重定向至 `/settings?tab=providers&sub=credentials`；`/ai-providers` 按角色重定向（普通用户 `/settings?tab=providers`、管理员 `/admin?tab=ai-providers`）。`credentials_smoke` 与 `ia_shell_smoke` 本次均 PASS，未回归。
2. **`source` / `price_points` 口径（D4）**：后端已明确消费端点不新增这两个字段，前端按 `visibility` 推导 source、`price_points` 缺失时显示「服务费率未提供」；若产品需要展示服务费率，先在后端立项。`custom=5` 只是隔离 smoke override，部署默认 0，前端不把 5 当契约。
3. **6.3 是后续收口**：归档 evidence 说明 6.3 原以「服务费事件落流水后端未接线」为阻塞，后端 `2026-12-18-backend-frontend-alignment-gaps` 解除后补 `POST /__smoke__/gateway-call`（真实 `AIGateway` + fake adapter，不触网/不触发付费）与 2 条 service_fee 生产链路断言；本次 63/63 PASS 也含这两条。
4. **mock 与后端校验差异**：本 change 期间 mock 曾漏 `LICENSE` 长度/SFX 枚举等（由后续 asset-library changes 补齐，与本 change 凭证范围无关）。
5. **真实模型供应商未验证**：全部为协议/接口级真实后端验证。