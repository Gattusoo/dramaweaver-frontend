# frontend/review-redo Specification

## Purpose
定义前端审核与重做——审核检查点界面、通过/驳回/修改、重做控制。

## Requirements

### Requirement: 审核检查点界面

系统 SHALL 在 Play 处于暂停状态（PAUSED_AT_*）时自动弹出审核界面。审核界面使用 AssetPreview 展示待审核产出，提供通过、驳回、修改后通过三个操作。

自动弹出 SHALL 在每次进入某个暂停状态时最多发生一次，不因轮询重复弹出。审核界面打开期间，若 Play 状态被外部推进（例如另一位成员已通过审核，当前已不在任何 PAUSED_AT_* 状态），界面 SHALL 明确说明当前没有待审核检查点，且 SHALL NOT 提供任何默认的确认/取消操作或其它可提交的写操作。

#### Scenario: 审核大纲

- **WHEN** Play 状态为 PAUSED_AT_OUTLINE
- **THEN** 控制台自动弹出审核界面，AssetPreview 渲染大纲内容，显示通过/驳回/修改按钮

#### Scenario: 审核通过

- **WHEN** 用户点击"通过"并填写审核意见
- **THEN** 调用 POST /api/plays/{id}/approve/（review_point=OUTLINE），流水线恢复

#### Scenario: 状态被外部推进

- **WHEN** 审核界面打开期间，Play 状态经轮询更新为不再暂停（例如 SCRIPTING）
- **THEN** 界面显示"当前没有待审核的检查点"
- **AND** 界面底部不出现任何确认/取消类默认操作，仅可关闭
- **AND** 用户无法通过该界面提交审核写操作

### Requirement: 重做控制

系统 SHALL 提供重做弹窗，包含粒度选择（镜头/场景/集 Radio）、目标选择（根据粒度显示对应下拉）、级联失效预览（展示将失效的 Asset 列表）、确认重做按钮。

#### Scenario: 重做单集

- **WHEN** 用户选择粒度=集，目标=Episode 3
- **THEN** 预览展示 EP3 下将失效的 Asset，确认后调用 POST /api/plays/{id}/redo/
