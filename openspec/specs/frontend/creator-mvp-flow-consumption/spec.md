# frontend/creator-mvp-flow-consumption Specification

## Purpose
让个人创作者在前端完成 `script → cast → storyboard → assets → compose` 五步创作：建剧时选择五步流程，按步骤查看状态、阻塞与成本，显式运行，处理失败与过期，并在剧本、角色、分镜、素材、合成之间复用既有编辑能力。服务端状态是唯一事实源，前端不伪造运行结果。

## Requirements

### Requirement: 五步建剧入口与流程入口

系统 SHALL 在新建短剧时提供「创作方式」选择；选择五步向导时，创建请求 SHALL 携带只写字段 `creator_flow=true`，并 SHALL 在创建成功后进入该短剧的创作流程视图。旧自动流程 SHALL 保持可用，未选择五步向导时 SHALL NOT 发送 `creator_flow` 或 SHALL 发送 `false`。

#### Scenario: 五步建剧

- **WHEN** 用户在新建设置中选择五步向导并提交
- **THEN** 创建请求包含 `creator_flow=true`，创建成功后进入创作流程视图
- **AND** 流程视图显示后端默认的单集、`auto_advance=false` 与五步步骤条

#### Scenario: 旧自动流程不受影响

- **WHEN** 用户选择旧自动流程并创建短剧
- **THEN** 创建请求不携带 `creator_flow=true`，既有自动流水线入口与行为保持不变

### Requirement: 五步投影与轮询

系统 SHALL 以 `GET /api/plays/{id}/flow/?episode=` 为流程状态唯一来源，展示五个步骤及其 `status / stale / ready / blockers / warnings / next_action / artifacts / estimate`。系统 SHALL 在存在运行中步骤时轮询，并在没有运行中步骤时停止轮询。切换短剧或分集时，系统 SHALL 取消旧请求并清空旧流程状态，旧响应 SHALL NOT 写入新视图。

#### Scenario: 运行中轮询到完成

- **WHEN** 用户运行某一步骤且响应为 `202`
- **THEN** 系统展示已派发任务并轮询 flow，直到该步骤进入 `done` 或 `failed`
- **AND** 不把 `202` 或 `PENDING` 显示为已完成

#### Scenario: 切换分集不串状态

- **WHEN** 用户在 flow 请求未返回时切换分集或短剧
- **THEN** 旧请求结果被丢弃，新视图只显示新分集的步骤状态

#### Scenario: 旧自动流程只读提示

- **WHEN** flow 响应 `auto_advance=true`
- **THEN** 系统展示「自动推进模式，流程状态仅供参考」提示，并默认禁用逐步运行按钮

### Requirement: 剧本生成、导入与编辑

系统 SHALL 支持创意路径生成大纲与剧本、粘贴已有剧本导入、以及结构化剧本编辑。保存草稿 SHALL 携带当前 `expected_version`；系统 SHALL 处理 `409 version_conflict`、`409 scene_removal_conflict`、`409 active_task` 与 `400 invalid_script`，且 SHALL NOT 在冲突时静默覆盖服务端版本或用户输入。

#### Scenario: 导入已有剧本

- **WHEN** 用户在剧本步骤粘贴已有剧本并提交
- **THEN** 系统调用 `POST /api/plays/{id}/flow/script/import/`，成功后展示返回的 `draft`、场数与版本
- **AND** 刷新 flow，角色步骤按后端投影变为可运行或显示 `no_characters`

#### Scenario: 版本冲突

- **WHEN** 用户保存草稿时后端返回 `409 reason=version_conflict`
- **THEN** 系统提示剧本已被其他窗口修改，重新读取当前草稿与版本
- **AND** 不把本地输入直接覆盖到新版本，等待用户确认后重新保存

#### Scenario: 删除场景确认

- **WHEN** 保存草稿返回 `409 reason=scene_removal_conflict`
- **THEN** 系统展示 `blockers[].refs.scenes` 中的场号并说明将删除关联镜头 / 素材
- **AND** 用户确认后以 `confirm_remove=true` 重新提交；取消时保留原稿

#### Scenario: 非法草稿

- **WHEN** `GET flow/script/draft/` 返回 `invalid=true` 或保存返回 `400 reason=invalid_script`
- **THEN** 系统逐条展示 blockers，不把非法 draft 保存到服务端

### Requirement: 角色与声线

系统 SHALL 展示角色、声线与定妆图状态。当流程返回 `no_characters` 时，系统 SHALL 提供手动新增 / 编辑角色入口；当返回 `no_voice` 时，系统 SHALL 展示缺失声线的角色并跳过对应配音，但 SHALL NOT 因此阻塞 cast/assets/compose。声线目录 SHALL 以只读方式消费；系统 SHALL NOT 为 `gender_hint=UNKNOWN` 的角色自动猜测声线。

#### Scenario: 导入剧本无角色

- **WHEN** 剧本导入后 cast 返回 `no_characters`
- **THEN** 系统展示手动补角色入口，新增角色成功后允许重新运行 cast
- **AND** 不把该状态显示为不可恢复错误

#### Scenario: 无声线只告警

- **WHEN** cast 或 assets 返回 `no_voice` warning
- **THEN** 系统逐角色展示缺失声线，并跳过对应配音，但不把步骤标为 blocked 或失败
- **AND** 用户从只读声线目录选择并保存后，重新运行对应步骤

#### Scenario: 定妆图失败只告警

- **WHEN** cast 返回 `reference_not_supported` warning
- **THEN** 系统展示定妆图不可用 / 可重试提示，但不把 cast 标记为失败

### Requirement: 分镜与单镜重做

系统 SHALL 展示分镜步骤的场景数、镜头数与 warnings，并提供跳转到既有分集编辑器的入口。单镜重做 SHALL 复用既有 `redo` / `batch-generate` / `retry-failed` 能力，SHALL NOT 通过 `flow/{step}/run/` 重跑整个分镜步骤。

#### Scenario: 对白未绑定

- **WHEN** 分镜返回 `unassigned_dialogue` 或 `missing_dialogue_beats`
- **THEN** 系统展示可点击的镜头 / 场景引用，跳转到分集编辑器对应位置
- **AND** 用户绑定角色后只重做受影响镜头，不重跑整步

#### Scenario: 单镜重做

- **WHEN** 用户在分镜或素材面板对单个镜头选择重做
- **THEN** 系统调用既有单镜重做入口，并刷新 flow 与素材状态
- **AND** 不调用 flow 的整步运行接口

### Requirement: 素材与成本估算

系统 SHALL 展示素材步骤的图片、配音、字幕、BGM 就绪状态与缺失镜头引用，并在运行前展示 `estimate`。当 `cost_min/cost_max` 为 `null` 时，系统 SHALL 显示「暂无定价」，SHALL NOT 显示为 0。BGM 缺失或失败 SHALL 只作为 warning，不阻塞素材或合成。TTS 关闭时，系统 SHALL 显示 `tts_enabled=false`，不派发 TTS，`estimate.tts_seconds` SHALL 为 0，并允许静音合成；`missing_audio` SHALL 只作为 warning。

#### Scenario: 缺失素材阻塞合成

- **WHEN** compose 返回 `missing_image` / `missing_subtitle` / `no_shots` blocker
- **THEN** 系统按类型列出缺失镜头或分集引用，并引导先运行素材步骤
- **AND** 不把 compose 显示为已派发

#### Scenario: 缺失配音静音合成

- **WHEN** compose 返回 `missing_audio` warning
- **THEN** 系统展示“部分对白镜头无配音，将静音合成”，并允许运行 compose
- **AND** 不把 `missing_audio` 显示为 `compose_incomplete`

#### Scenario: TTS 关闭

- **WHEN** flow 返回 `tts_enabled=false`
- **THEN** 系统展示配音已关闭状态，assets 不派发 TTS 任务且 `estimate.tts_seconds=0`
- **AND** compose 可静音合成，`missing_audio` 只作为 warning

#### Scenario: 无定价估算

- **WHEN** 步骤 `estimate.cost_min` 与 `cost_max` 均为 `null`
- **THEN** 系统显示「暂无定价」，不显示 `0` 或伪造金额

#### Scenario: BGM 缺失

- **WHEN** flow 返回 `no_bgm` warning
- **THEN** 系统展示「BGM 不可用，将跳过」，仍允许运行 assets / compose

### Requirement: 合成与成片

系统 SHALL 展示 compose 的前置检查结果，运行成功后提供成片预览与下载入口。当上游更新导致 `stale=true` 时，系统 SHALL 提示「产物可能过期」并提供重新合成入口，同时 SHALL NOT 删除或隐藏旧成片，直到新版本就绪。

#### Scenario: 合成素材不完整

- **WHEN** 运行 compose 返回 `400 reason=compose_incomplete`
- **THEN** 系统按 blockers 列出缺失图片 / 字幕 / 镜头
- **AND** 用户补齐后重新运行，不在缺失时伪造合成成功

#### Scenario: 上游更新后的过期成片

- **WHEN** 剧本或分镜更新后 compose 返回 `stale=true`
- **THEN** 系统展示过期提示与「重新合成」入口
- **AND** 旧成片仍可查看 / 下载，直到新成片 READY

### Requirement: 权限、错误与计费呈现

系统 SHALL 与后端权限保持一致：viewer 只读、非成员 / 移除用户 404、匿名 401、冻结 403/4003。系统 SHALL 读取统一错误信封顶层的 `reason` 与 `blockers` 并内联展示；系统 SHALL NOT 把权限错误降级为通用 toast、SHALL NOT 在 `active_task` 409 时重复派发、SHALL NOT 对计费拒绝自动重试。

#### Scenario: 只读成员

- **WHEN** viewer 打开创作流程
- **THEN** 系统展示只读步骤状态，隐藏或禁用 run / import / draft 保存
- **AND** 若直接请求返回 403，展示明确的无权提示而非静默

#### Scenario: 非成员或已移除

- **WHEN** 非成员或已被移除的用户访问该短剧流程
- **THEN** 系统按后端 404 展示不可见 / 不存在，不泄露短剧内容

#### Scenario: 运行中重复运行

- **WHEN** 运行步骤返回 `409 reason=active_task`
- **THEN** 系统展示当前步骤运行中并继续轮询
- **AND** 不创建第二次派发，不把状态显示为失败

#### Scenario: 冻结与计费拒绝

- **WHEN** 后端返回 `403 code=4003 reason=play_frozen`、`402 code=4001 reason=insufficient_points` 或 `402 code=4029 reason=daily_render_exhausted`
- **THEN** 系统分别展示冻结原因、所需积分 / 余额、当日渲染额度
- **AND** 禁用重复提交，不自动重试

### Requirement: Mock 与真实契约一致

系统 SHALL 保证 flow mock 只返回真实序列化器字段，并覆盖五步状态、失败重试、过期、阻塞、权限与计费错误。系统 SHALL 提供隔离真实后端 smoke，验证端点、信封、`reason/blockers`、权限与冻结行为；mock 通过 SHALL NOT 单独作为交付证据。

#### Scenario: mock 字段审计

- **WHEN** 实现 flow mock
- **THEN** mock 字段与后端 `flow` 响应、错误信封逐项对照，不新增「看起来应该有」的字段

#### Scenario: 真实后端 smoke

- **WHEN** 运行前端真实后端 smoke
- **THEN** 使用隔离 Django + 临时 sqlite + 真实 HTTP + 真实权限验证 flow 端点与错误分支
- **AND** 结果按「mock 验证 / 真实后端验证 / 未验证」三态记录
