# Proposal: 用户凭证与自定义供应商前端消费

## Why

后端 `2026-11-16-backend-user-credentials` 已完成（✓ Complete）：`AIProvider` 拆成平台目录 + 平台 Key（`visibility=platform`）与用户自定义目录（`visibility=custom`，强制公网 HTTPS、不带平台 Key），新增 `UserProviderCredential`（密钥只写、读回 `key_last4`，`verify/` 校验），降级链节点可标注 `source`，自带凭证调用产生 `service_fee` 事件。

前端 `AIProvider` 类型仍只有 `api_key_encrypted`，没有 `visibility` / `created_by` / `has_key`；没有“我的凭证”页面；AI 供应商页也没有平台/自定义分流。普通用户无法接入自己的 Key，管理员页面对普通用户也不可用。

## What Changes

- **凭证管理**：新增“我的凭证”页：列表（provider/label/key_last4/is_active/last_verified_at）、创建/编辑（api_key 只写、不回显）、verify、启停、删除；密钥错误按后端分类文案展示。
- **自定义供应商**：新增/改造供应商向导，支持 `visibility=custom` 的用户自建行（公网 HTTPS、无平台 Key）；平台行仅管理员可创建/修改，普通用户只读平台目录。
- **AIProvider 类型与表单**：补 `visibility`、`created_by`、`has_key`、nullable `api_key_encrypted`；管理员表单写平台 Key，普通用户表单写自定义目录，二者不混用。
- **降级链来源标注**：消费 `source ∈ {platform, credential}`（与 `frontend-billing-wallet-consumption` 共用），展示“平台模型 / 我的渠道”；不把没有凭证的自定义节点显示为可用。
- **mock 与验证**：补 `/user-credentials/` CRUD + verify、provider visibility 字段与权限 mock；真实后端验证普通用户只看到自己的凭证、末 4 位回显、自定义行 HTTPS 限制与 403。

## Non-goals

- 不做 SSRF/出站校验的后端实现，不做密钥加密/解密。
- 不做 OAuth、第三方登录或凭证共享；凭证始终为个人私有。
- 不做本地 Ollama/ComfyUI 适配器新增（平台管理员仍可配置内网平台行）。
- 不复制后端凭据逻辑；前端不缓存明文 Key。

## Capabilities

### New Capabilities

- `frontend/user-credentials-consumption`：个人凭证管理、自定义供应商接入、降级链来源标注。

## Impact

- **前端**：`src/types/models.ts`、新增 `src/api/credentials.ts`、新增“我的凭证”页、`src/pages/console/ai-providers/*`、`src/components/form/FailoverChain.tsx`、`src/mock/*`、路由与导航。
- **后端参考**：`ShortPlayGenerating/openspec/changes/2026-11-16-backend-user-credentials`（已完成、未归档）；端点见 `docs/API.md` 与 `application/urls.py`（`/api/user-credentials/`）。
- **依赖**：`frontend-play-membership-consumption`（属主解析）、`frontend-billing-wallet-consumption`（source/price_points 展示）。
