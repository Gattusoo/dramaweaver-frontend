# Proposal: 创作流程默认配方与一键模型配置

## Why

用户走五步创作流程时，剧本步骤被 `no_llm_model` 阻塞；原 CTA「去控制台配置」指向只有任务表/健康卡的控制台，找不到模型配置。正确路径是「智能体配方绑定 LLM/图像/TTS → 本剧设置选择配方 → 必要时配置凭证」三处页面，理解成本高、路径长。

2026-12-08 已确认的简化方向（用户批准方案 1 + 2）：

1. **建剧即用**：新建五步流程短剧且未显式选择配方时，自动建/复用当前用户的「默认配方」（填可用 LLM/图像/TTS），并让新剧绑定它，消除「建完即阻塞」。
2. **阻塞即配**：流程阻塞项提供「配置模型」弹窗，就地选 LLM/图像/TTS，写回个人默认配方并绑定本剧；原「选择配方 / 管理配方」保留为进阶入口。

目标：模型配置从三个页面收敛到一个弹窗；不改变后端协议与权限模型。

## What Changes

- **新建短剧自动准备默认配方**（仅 `creator_flow=true` 且未选配方）：
  - 复用当前用户名下「默认配方」（非模板）；只补空缺模型，不覆盖已选。
  - 不存在时用可见供应商的可用模型创建；平台模型优先，custom 供应商需属主且已启用凭证。
  - 无可用 LLM / 请求失败时不阻断建剧：继续创建并提示「进入流程后可一键配置模型」。
- **流程内一键配置模型**：
  - 模型缺失阻塞项（`no_llm_model` / `no_image_model`）与模型类提醒（`no_tts_model`、`reference_not_supported`）新增「配置模型」主操作，打开弹窗。
  - 仅短剧属主可保存绑定（后端 `PATCH /plays/{id}/` 属 manage 层）；editor/viewer 入口禁用并提示。
  - 弹窗预填优先级：个人默认配方 → 本剧当前配方 → 自动挑选可用模型；候选按短剧属主口径过滤（入口仅属主可达；凭证未就绪时等待明确状态后再预填）。
  - 保存：写回个人默认配方（保留降级链 / Prompt / 行为默认等其它字段），并 PATCH 本剧 `agent_config_id`；成功刷新短剧与 flow。
  - 模板/他人配方只读：弹窗提示将切换到默认配方，原配方不被修改。
- **共享配方写侧口径**：新增 `src/api/agentConfigDefaults.ts`（默认值、读→写转换、默认模型选择、默认配方建/改），`AgentConfigEditorPage` 改为复用同一份默认值与转换，避免两份漂移。
- `CreatorFlowPanel` 模型类阻塞项 CTA：`配置模型`（主）+ `选择配方` + `管理配方`；凭证阻塞仍走「配置凭证」。

## Non-goals

- 不新增/修改后端端点、序列化器或权限；不改 `AgentConfig` 契约。
- 不改「自动推进」旧流程的配方行为（仅五步向导启用自动默认）。
- 不在弹窗内管理供应商、导入模型或创建凭证（缺失时给出跳转入口）。
- 不重做配方列表/编辑器 IA；不自动改写模板配方或他人配方。
- 不改变 TTS 可选的既有语义（`no_tts_model` 仍是 warning，不是 blocker）。

## 影响范围

- 新增：`src/api/agentConfigDefaults.ts`、`src/components/creator-flow/QuickModelConfigModal.tsx`。
- 修改：`src/pages/create/CreateHomePage.tsx`、`src/pages/admin/plays/PlayDetailPage.tsx`、`src/components/creator-flow/CreatorFlowPanel.tsx`、`src/pages/console/agent-configs/AgentConfigEditorPage.tsx`（仅复用默认值/转换）、`src/api/resources.ts`（配方局部更新）、`src/mock/routes.ts`（POST 写入 `created_by`，与后端 `perform_create` 对齐）。
- 测试：`tests/creator_flow_smoke.mjs`；真实后端验收补 `tests/model_quick_config_backend_smoke.mjs` + `tests/smoke_model_quick_config.py`（隔离 Django，非管理员建配方 + 绑定本剧 + viewer 403）。
- 文档：change 四件套、`docs/engineering/session-notes/`、代码索引（结构新增后 `npm run index`）。

## 验证

- mock：`node scripts/smoke_mock.mjs --test creator_flow_smoke.mjs`（默认配方创建/复用、无模型边界、快捷配置绑定本剧）。
- 真实后端：`npm run smoke:backend -- --test model_quick_config_backend_smoke.mjs`（非管理员可用平台模型建配方并绑定；权限与错误码；隔离临时 sqlite，不触发付费生成）。
- 视觉：`node tests/visual_audit.mjs` 桌面 1440×900 + 移动 390×844；配置弹窗截图。
- 门禁：`npm run gate -- --change frontend-creator-recipe-quick-config --require-complete`、`npm run gate:full`。
