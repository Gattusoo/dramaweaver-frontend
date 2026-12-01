# frontend/director-stage Specification Delta

## ADDED Requirements

### Requirement: 2D 布景平面编辑

导演台页 SHALL 提供 2D 布景平面编辑（SVG）：网格画布 + 机位点（含扇形朝向指示，可拖动/调朝向）+ 角色摆位（可拖动）+ 运镜路径（polyline 编辑）。编辑结果 SHALL 自动保存。

#### Scenario: 机位调整保存

- **WHEN** 拖动机位点并调整朝向后停顿
- **THEN** 变更自动保存，重新进入页面位置与朝向保持

### Requirement: 镜头绑定面板

导演台 SHALL 提供镜头绑定：将机位绑定到既有镜头、查看绑定列表；绑定的镜头卡片 SHALL 展示机位视角描述（供人工核对构图意图）。

#### Scenario: 绑定与解绑

- **WHEN** 将机位绑定到镜头后再解绑
- **THEN** 绑定关系即时更新，镜头卡片视角描述随之出现/消失

### Requirement: 构图检查标注视图

导演台 SHALL 提供抽帧构图检查视图：预览图/生成图 + 标注点叠加（问题标记与备注），标注 SHALL 保存到该镜头导演台数据并可发起重生成。

#### Scenario: 标注后重生成

- **WHEN** 在构图检查视图标记问题并点击重生成
- **THEN** 发起该镜头重生成（走既有派发闸与状态提示），标注保留供对比
