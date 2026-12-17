# Tasks

> 后端 `2026-11-16-backend-user-credentials` 已完成。密钥只写不读：前端任何状态、日志、mock 都不得保存或回显明文 `api_key`。
>
> 验收记录（2026-11-25）：mock 回归 34/34；隔离 Django 真实后端 51/51（`tests/credentials_backend_smoke.mjs`，含 3 项后端缺口复现）；billing 回归 31/31；`tsc -b`、`npm run lint`（0 error）、`npm run build` 通过。后端缺口已另行立项 `ShortPlayGenerating/openspec/changes/2026-11-25-backend-user-credentials-consumption-gaps`。

## 1. 类型与 API

- [x] 1.1 `AIProvider` 增加 `visibility: 'platform' | 'custom'`、`created_by: number | null`、`has_key: boolean`；`api_key_encrypted` 改为可选/仅写；读取侧不再依赖该字段。
- [x] 1.2 新增 `UserProviderCredential` 类型（id/provider/provider_name/label/key_last4/is_active/last_verified_at/created_at）与写 payload（provider/label/api_key/is_active）。
- [x] 1.3 新增 `src/api/credentials.ts`：list/create/update/remove/verify → `/user-credentials/` 与 `/user-credentials/{id}/verify/`；沿用统一信封与 401 拦截。
- [x] 1.4 `aiProviderApi` 支持 visibility/created_by 字段；普通用户创建时强制 `visibility: 'custom'`，管理员平台行才允许平台 Key。
  - 证据：`ProviderFormModal` 默认 custom、可见性对非管理员禁用；平台 Key 仅 platform 行提交；custom 行显示「由我的凭证管理（只写不读）」。

## 2. 我的凭证页

- [x] 2.1 新增 `/settings/credentials`：凭证列表展示供应商、label、末 4 位、启停状态、上次校验时间；空态引导接入；设置页有「我的凭证」入口。
- [x] 2.2 新增/编辑表单：选择供应商目录、label、api_key（password 输入、只写）、is_active；保存成功后刷新列表且不保留明文。
  - 证据：关闭/保存后 `resetFields`；mock/真实后端均断言 body 与 input value 不含明文。
- [x] 2.3 verify 动作：成功显示“校验通过 + 时间”，失败按后端“鉴权失败”等分类文案展示；失败不删除凭证，不自动重试。
- [x] 2.4 删除/停用确认；停用后提示引用它的自定义模型将不可用（降级链会跳过），不在前端伪造成功。
  - 证据：删除用 `modal.confirm`；停用前确认框明确「引用该供应商的模型将不可用（降级链会跳过）」。

## 3. 自定义供应商向导

- [x] 3.1 供应商页按 `visibility` 分流：管理员可见平台目录并编辑；普通用户平台目录只读，只能管理自己的 `created_by=自己` 的 custom 行。普通用户视图不请求管理员端点 `/ai-gateway/status/`；状态/降级记录只在管理员视图请求。
  - 证据：mock/真实后端均捕获 `requests=0`；管理员视图存在状态请求。
- [x] 3.2 新增自定义供应商表单：name/provider_type/adapter_type/base_url（仅公网 HTTPS）、priority 等；不提供 API Key 字段（Key 走凭证页）。
- [x] 3.3 后端校验错误（custom 非 HTTPS、platform 行越权、base_url 不安全）原样展示，不在前端绕过。
  - 证据：前端 HTTPS 规则与后端 400 字段错误双保险；`getErrorMessage` 优先展示字段文案。
- [x] 3.4 普通用户访问管理员供应商端点得到 403 时展示无权限；AI 供应商导航对普通用户可见。
  - 证据：`MainLayout` 的 AI 供应商入口不在 `adminOnly`；非管理员不主动调用管理员端点；直接 403 由统一错误提示展示后端 detail。真实后端 PATCH platform 行当前返回 **400**（serializer 先于对象权限），前端同样展示可读拒绝文案；已反馈后端。

## 4. 降级链来源

- [x] 4.1 降级链节点显示 `source`：`platform` = 平台模型，`credential` = 我的渠道；无凭证的自定义节点不应显示为可用。
  - 证据：`FailoverSourceTag` 由 `visibility` 推导 source；新增 `useCredentialedProviderIds`，custom 且无启用凭证时显示「未配置凭证 · 不可用」（供应商卡、配方降级链），模型下拉禁选该供应商的模型。真实后端 UI 验证：新建 custom 无凭证→不可用，添加凭证后→我的渠道。
- [x] 4.2 与 `frontend-billing-wallet-consumption` 共用 source/price_points 映射，避免两套文案。
  - 证据：共用 `FailoverSourceTag`；`price_points` 未由消费端点提供时显示「服务费率未提供」，不猜 0。
- [x] 4.3 服务费事件只作为后端计费依据，前端不自行扣费或展示未确认的扣款。
  - 证据：前端无扣费逻辑；价格未知时不展示具体金额。

## 5. Mock 与自动验证

- [x] 5.1 mock 补 `/user-credentials/` CRUD + verify；AIProvider 列表带 visibility/created_by/has_key，按当前用户过滤 custom 行。
- [x] 5.2 mock 覆盖：他人凭证不可见、末 4 位回显、verify 成功/401、自定义非 HTTPS 拒绝、普通用户改平台行 403。
  - 证据：`tests/credentials_smoke.mjs` 34/34。
- [x] 5.3 浏览器回归：创建凭证 → verify → 自定义供应商 → 配方选用 → 降级链显示“我的渠道”；`npm run build` / `npm run lint` 通过。
  - 证据：mock `agent-config-failover-source-credential`；真实后端「配方模型来源 = 可见供应商」「配方降级链标注我的渠道」「选用 custom 模型并保存配方成功」。配方编辑器改为从 `/ai-providers/` 嵌套 models 派生（普通用户不再请求管理员专属 `/ai-models/`）。

## 6. 真实后端验收

- [x] 6.1 真实后端：普通用户 CRUD 自己的凭证，读取只见 `key_last4`；管理员也看不到明文；他人凭证 404。
  - 证据：列表/详情/编辑/删除/verify；管理员与第三人读/删他人凭证 404；密文不含明文；verify 200→ok、401→鉴权失败并回写 `last_verified_at`。
  - **偏差（后端缺口）**：重复 `(user, provider)` POST 返回 **500**（UNIQUE 未预校验），期望 400；已立项后端变更。
- [x] 6.2 真实后端：custom 供应商仅 HTTPS 公网可建，平台行普通用户只读；配方引用他人私有供应商被拒。
  - 2026-11-25 后端 `2026-11-25-backend-user-credentials-consumption-gaps` 实现后复测：custom 非 HTTPS 400；普通用户 POST platform 400；platform PATCH **403**（对象权限先于 serializer）；他人 custom 不可见（404）；配方引用他人私有模型 **400**（`llm_model_id` 字段错误）；为他人 custom 供应商建凭证 **400**（`provider` 字段错误）。
- [ ] 6.3 真实后端：属主凭证解析与 `source=credential` 标注生效；无凭证节点被跳过；服务费按后端事件落流水（与计费变更联调）。
  - 已完成（真实函数）：`annotate_chain_with_source` → platform / credential（`SERVICE_FEE_PER_CALL`）/ 无凭证及他人节点剔除；删除凭证后重新注解节点被剔除（2026-12-17 真实后端套件覆盖）。
  - 2026-11-25 复测：AIProvider 读回 `service_fee_per_call`（platform=null；custom=部署配置 `SERVICE_FEE_PER_CALL`，默认 0，隔离套件 override 5，只读披露）；重复凭证 400「已存在」。**仍缺**：消费端点未暴露 `source`/`price_points`（前端只能按 visibility 推导）；服务费事件落流水未做前端端到端验证。保持未勾选。
  - **blocked（2026-12-17 复核）**：原因——服务费事件落流水链路后端未接线：`apps/ai_gateway/gateway.py::_emit_service_fee` 把事件写入 `ai_gateway:service_fee_events`（当前写点在 421-429 行），但 `apps/billing/services/wallet.py::consume_service_fee_events()` 在全后端仓库无任何生产调用方（仅定义、`services/__init__.py` 导出与后端归档 tasks 提及，无测试）。owner：后端（billing/ai_gateway 接线）。退出条件拆分：**硬阻塞**——`consume_service_fee_events` 接入真实计费触发点后，用真实调用路径（fake adapter，不触发付费）断言服务费事件生成 FEE 流水（金额/引用与 `SERVICE_FEE_PER_CALL` 一致、事件幂等清理）；**source 展示**不阻塞——后端已明确消费端点不新增 `source`/`price_points`（`2026-11-25-backend-billing-error-contract-alignment` D4、`2026-11-25-backend-user-credentials-consumption-gaps`），前端继续按 visibility 推导，验收不得只用 `__smoke__/annotate` 钩子证明生产链路；若产品确需展示服务费率，先在后端立项。前端无扣费逻辑、不伪造 FEE 流水（符合 4.3）。详见 `evidence.md`。
- [x] 6.4 把验收结果回写本变更与 `PROGRESS.md`；后端 4.4 的“前端消费清单已落”可在本变更目录存在后确认。
  - 证据：本文件 §6 与 `PROGRESS.md` §2.11；后端缺口变更目录已创建并通过 `openspec validate --strict`。

## 7. 进度同步

- [x] 7.1 完成后更新 `openspec/PROGRESS.md`；`skip_specs` 在实现稳定后按需提升为主 spec。
  - 说明：本变更未新增 `skip_specs`；凭证消费稳定后再评估从 change 提升（当前主 spec 仍按后端 `ai-gateway/credentials` 为准）。
