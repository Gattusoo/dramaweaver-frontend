# Design

## Overview

在供应商管理页新增「获取模型」能力：拉取某供应商支持的模型列表（LLM 实时拉 / 其余用内置清单），勾选批量导入为 AIModel。复用现有 antd Modal + Table + useRequest 模式，不引入新依赖。

## 数据流

    ProviderCard / ProviderFormModal
        │ 点击「获取模型」（需 provider.id）
        ▼
    ModelDiscoveryModal
        │ GET /ai-gateway/providers/{id}/models/
        ▼
    { source: 'live'|'static', models: [...], existing: [...] }
        │ Table 展示 + rowSelection（默认选中未导入项）
        │ 已在 existing 的模型置灰标「已导入」
        ▼
    勾选 → POST /ai-gateway/providers/{id}/models/import/ { model_names }
        ▼
    { imported: [...], skipped: [...] } → message 反馈 + 刷新 provider.models

## ModelDiscoveryModal 布局

    +------------------------------------------+
    | 获取模型 - 可灵            [实时拉取/内置清单] |
    +------------------------------------------+
    | [x] kling-v1    可灵 V1     VIDEO         |
    | [x] kling-v2    可灵 V2     VIDEO         |
    | [ ] kling-v1-master  （已导入，置灰）       |
    +------------------------------------------+
    |                       [取消] [导入所选(2)] |
    +------------------------------------------+

- 来源 Tag：`source === 'live'` → 绿色「实时拉取」；`'static'` → 灰色「内置清单」。
- 已导入项（model_name ∈ existing）checkbox 禁用 + 行置灰 + 「已导入」标记。
- 导入按钮文案带所选数量；全部已导入时按钮禁用。

## 表单提示（ProviderFormModal）

按当前 `adapter_type` 动态计算 `extra` 文案，仅在命中特殊适配器时覆盖默认提示：

| adapter_type | 字段 | 提示 |
|---|---|---|
| kling | api_key | 填 `access_key:secret_key`（冒号分隔），用于签 JWT |
| hailuo / minimax_tts | base_url | 需带 `?GroupId=xxx`，如 `https://api.minimax.chat?GroupId=123` |
| custom_openai / custom_openai_image / custom_openai_tts | base_url | 任意 OpenAI 兼容端点，填 base_url + api_key 即可 |

实现：一个 `fieldExtra(adapterType, field)` 纯函数返回提示文案，`Form.Item` 的 `extra` 引用它。不改变任何表单字段结构。

## 边界与注意

- `provider.id` 不存在（新增未保存）时「获取模型」按钮禁用——拉取/导入都依赖已落库的 provider。
- 导入接口幂等：重复导入同一 model_name 后端返回 `skipped`，前端据实提示，不报错。
- `existing` 用于置灰，导入成功后本地把导入的 model_name 并入 existing，避免重开弹窗才更新。
- LLM 供应商 `source` 可能为 `static`（后端实时拉取失败回退），UI 如实显示来源即可，不区分报错。
