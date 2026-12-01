# Spec Delta

## Purpose

定义前端审核与重做——审核检查点界面、通过/驳回/修改、重做控制。

## ADDED Requirements

### Requirement: 审核检查点界面

系统 SHALL 在 Play 处于暂停状态（PAUSED_AT_*）时自动弹出审核界面。审核界面使用 AssetPreview 展示待审核产出，提供通过、驳回、修改后通过三个操作。

#### Scenario: 审核大纲

- **WHEN** Play 状态为 PAUSED_AT_OUTLINE
- **THEN** 控制台自动弹出审核界面，AssetPreview 渲染大纲内容，显示通过/驳回/修改按钮

#### Scenario: 审核通过

- **WHEN** 用户点击"通过"并填写审核意见
- **THEN** 调用 POST /api/plays/{id}/approve/（review_point=OUTLINE），流水线恢复

### Requirement: 重做控制

系统 SHALL 提供重做弹窗，包含粒度选择（镜头/场景/集 Radio）、目标选择（根据粒度显示对应下拉）、级联失效预览（展示将失效的 Asset 列表）、确认重做按钮。

#### Scenario: 重做单集

- **WHEN** 用户选择粒度=集，目标=Episode 3
- **THEN** 预览展示 EP3 下将失效的 Asset，确认后调用 POST /api/plays/{id}/redo/
