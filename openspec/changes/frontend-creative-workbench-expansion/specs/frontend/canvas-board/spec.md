# frontend/canvas-board Specification Delta

## ADDED Requirements

### Requirement: 节点式画布编辑

画布页 SHALL 提供节点式画布（React Flow）：四类节点卡片（分镜段落/角色定妆/资产引用/生图流）、父子连线展示、节点拖动保存坐标（节流 PATCH）、多画布切换与新建。

#### Scenario: 拖动持久化

- **WHEN** 拖动节点后停顿
- **THEN** 坐标自动保存，刷新页面后节点位置保持

### Requirement: 画布节点触发生成

生图流节点与分镜段落节点内 SHALL 可触发生成/预览：派发状态与错误 SHALL 按既有错误信封业务码统一提示（402 计费/403 权限或冻结 4003/409 在跑），冻结与计费拒绝 SHALL 明示原因不静默。

#### Scenario: 冻结拒绝提示

- **WHEN** 在冻结剧上触发节点生成
- **THEN** 提示冻结业务码与文案，无任务派发

#### Scenario: 在跑去重提示

- **WHEN** 同镜头已有进行中生成再次触发
- **THEN** 提示 409 在跑且提供跳转到任务控制台入口

### Requirement: 生图流版本序列侧栏

生图流节点 SHALL 有版本序列侧栏：各版本产物缩略图、当前版本标记、历史版本回看切换。

#### Scenario: 版本切换查看

- **WHEN** 在版本序列侧栏选择历史版本
- **THEN** 节点展示该版本产物且标记为查看历史（非当前版本）
