# frontend/novel-adaptation Specification Delta

## ADDED Requirements

### Requirement: 改编发起与进度

改编页 SHALL 提供章节范围选择（单章/多章/整卷）与改编发起：发起后 SHALL 展示进度（分块粒度）与事件流状态，进度拉取 SHALL 复用既有任务状态轮询模式。失败块 SHALL 展示断点续跑提示与重试入口。

#### Scenario: 断点续跑提示

- **WHEN** 改编在第 4 块失败
- **THEN** 进度视图标明失败块并提供续跑按钮，已完成块状态保留展示

### Requirement: 改编提案审阅

改编产出 SHALL 以提案卡片呈现（场次/对白/动作指示 diff）：审阅交互 SHALL 复用既有提案卡片（应用/丢弃）；目标剧集已有内容时 SHALL 弹出覆盖确认（二次确认）后才继续。

#### Scenario: 覆盖确认

- **WHEN** 改编目标剧集已有内容且提案将覆盖
- **THEN** 先弹出覆盖影响说明的确认框，确认后才发起

### Requirement: 设定库联动展示

改编过程中被注入设定库的章节，SHALL 在进度视图标明「已携带人物设定」并在提案卡上链接到对应设定资产详情。

#### Scenario: 设定注入标注

- **WHEN** 改编提案涉及已绑定角色的对白
- **THEN** 提案卡上可点开该人物设定资产，对白与设定一致性可人工核对
