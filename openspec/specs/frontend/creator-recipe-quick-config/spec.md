# frontend/creator-recipe-quick-config Specification

## Purpose
TBD - created by archiving change frontend-creator-recipe-quick-config. Update Purpose after archive.

## Requirements

### Requirement: 建剧自动准备默认配方

五步创作流程（`creator_flow=true`）新建短剧且用户未显式选择配方时，系统 SHALL 自动准备当前用户的个人「默认配方」并把其 id 写入建剧请求的 `agent_config_id`。系统 MUST NOT 修改模板配方或他人配方；无可用 LLM 或自动准备失败时 MUST NOT 阻断建剧，只需提示用户可在流程内配置模型。

- 复用条件：`is_template=false`、名称等于「默认配方」、`created_by` 等于当前用户（mock 与真实后端同口径）。
- 补齐策略：只补默认配方为空的 LLM/IMAGE/TTS 槽位，不覆盖已有模型。
- 模型候选：平台供应商需 `is_active`、模型 `is_active` 且供应商有平台 Key；custom 供应商需属主为当前用户且有启用凭证（与后端 `is_model_usable_for_user` 同口径）。
- 自动推进（`creator_flow=false`）不触发自动准备。

#### Scenario: 首次建剧自动创建并绑定

- **WHEN** 用户没有「默认配方」，平台存在启用的 LLM/IMAGE/TTS 模型，用户以五步向导新建短剧且未选配方
- **THEN** 系统创建个人「默认配方」（绑定这三类模型）并在建剧 payload 中提交其 `agent_config_id`，新剧进入流程后不再因 `no_llm_model` 阻塞

#### Scenario: 已有默认配方只补空缺

- **WHEN** 用户的「默认配方」已有 LLM，缺少 IMAGE
- **THEN** 系统保留已选 LLM，只补 IMAGE（如可用），并复用同一配方绑定新剧；重复建剧不会创建重复的「默认配方」

#### Scenario: 无可用模型不阻断建剧

- **WHEN** 没有任何可用 LLM 模型
- **THEN** 系统不创建空配方，短剧仍创建成功，并提示用户进入流程后可一键配置模型

#### Scenario: 显式选择配方优先

- **WHEN** 用户在项目设置中显式选择了某个配方
- **THEN** 系统直接使用该配方，不执行自动准备与补空缺

### Requirement: 流程内一键配置模型

当创作流程出现模型缺失的阻塞项（`no_llm_model` / `no_image_model`）或模型类提醒（`no_tts_model`；TTS 可选，后端只进 warnings），以及图像模型不可用的 `reference_not_supported` 提醒时，系统 SHALL 提供「配置模型」入口，允许用户就地选择 LLM/IMAGE/TTS 并保存到个人「默认配方」，同时把本剧绑定到该配方。保存 MUST 保留配方中降级链、Prompt 模板、行为默认等其它字段；MUST NOT 修改模板配方或他人配方。

- LLM 必选；IMAGE/TTS 可选（TTS 缺失仍只是 warning，不阻塞出片）。
- 仅短剧属主（后端 manage 层；`PATCH /plays/{id}/` 属 `manage_actions`）可保存绑定；editor 可运行流程但入口禁用并提示「仅短剧属主可绑定配方」，viewer 与自动推进模式同样禁用。
- 预填/候选以短剧属主（`play.created_by`）为可用性判定用户（与后端 flow 的 `owner` 口径一致，入口本身仅属主可达；属主非当前用户的「编辑他人短剧」场景当前 UI 不可达，此实现作为纵深防御保留）；凭证列表未加载成功时等待凭证状态明确后再预填，不得以空集口径把源 custom 模型顶替成平台模型。
- 预填优先级：个人默认配方 → 本剧当前配方 → 自动挑选可用模型。
- 预填与保存按字段就绪：供应商/配方/绑定配方/凭证任一未明确时保存禁用；预填只补用户未手选的字段；保存只提交用户已手选或已预填的模型字段，未就绪字段保留服务端原值，MUST NOT 以 null 清空共享默认配方中已有的模型。
- 当前配方不是个人默认配方时，界面 MUST 提示保存后本剧改用默认配方、原配方不被修改。
- 无任何可用模型时 MUST 展示引导（管理员去 AI 供应商，普通用户去凭证配置）并禁用保存；配方/供应商/凭证列表加载失败 MUST 可见并提供重试，不得按「无默认配方」静默继续。
- 保存失败不得关闭弹窗或乐观更新。

#### Scenario: 阻塞项一键绑定

- **WHEN** 某剧无配方（或配方缺 LLM）导致脚本步骤 `no_llm_model`，用户点击「配置模型」并选择 LLM/IMAGE/TTS 后保存
- **THEN** 系统更新/创建个人「默认配方」，PATCH 本剧 `agent_config_id`，刷新后页头配方显示「默认配方」

#### Scenario: 模板配方只读切换

- **WHEN** 本剧当前绑定的是系统模板配方且用户保存快捷配置
- **THEN** 系统把本剧切换到个人「默认配方」，模板配方内容保持不变，界面在保存前提示该切换

#### Scenario: 无模型禁用保存

- **WHEN** 供应商列表没有可用的启用模型
- **THEN** 弹窗展示「没有可用模型」引导与跳转按钮，保存按钮禁用

#### Scenario: 只读成员不可配置

- **WHEN** 当前用户对短剧只有查看权限
- **THEN** 「配置模型」入口禁用，不发起配方或短剧写请求

#### Scenario: 编辑者不可绑定配方

- **WHEN** 当前用户是短剧的 editor 成员（可运行流程，但 `PATCH /plays/{id}/` 属后端 manage 层，仅 owner 可用）
- **THEN** 「配置模型 / 选择配方」入口禁用并提示仅属主可绑定配方，不发起配方或短剧写请求；「管理配方」仍可跳转管理自己的配方

#### Scenario: 凭证未就绪不预填

- **WHEN** 默认配方的源 LLM 是当前用户自有的 custom 模型，且凭证列表仍在加载或加载失败
- **THEN** 凭证加载中不执行预填；加载失败时展示加载失败提示并禁用保存；加载成功后源 custom 模型保持选中，不被平台模型顶替（保存后配方 LLM 仍为该 custom 模型）

#### Scenario: 配方列表加载失败

- **WHEN** 打开弹窗时供应商或配方列表请求失败
- **THEN** 弹窗展示加载失败提示与重试按钮并禁用保存，不得把失败当作「没有默认配方」而自动写入

#### Scenario: 加载窗口内手选不误清模型

- **WHEN** 弹窗打开后配方列表仍在加载，用户先手选了 LLM，且个人默认配方已有 IMAGE/TTS
- **THEN** 保存按钮在预填就绪（供应商/配方/凭证均明确）前保持禁用；就绪后保存，默认配方 LLM 为用户所选，IMAGE/TTS 保持原值，不被提交为 null
