# Spec Delta

## ADDED Requirements

### Requirement: 创作助手首页

系统 SHALL 在 /studio 提供创作助手首页，与 /works 分工：作品页负责浏览与新建，本页只负责「现在做什么」。页面 SHALL 包含：继续创作大卡（最近进入的短剧，按状态给下一步：审核 / 看进度 / 继续创作）、待你拍板区（审核暂停的短剧，给「去审」与「和助手讨论」两个动作）、全部项目网格（搜索 + 状态筛选 + 排序）。

卡片视觉 SHALL 与作品卡（WorkCard）同一语言：有封面时使用真实封面 + 底部渐变信息条；无封面时回退题材深色渐变（genreGradient）+ 低透明度题材首字水印，或 muted 平色 + 题材徽章，**SHALL NOT** 使用亮紫 primary→accent 渐变叠加高透明度（≥0.4）大字占位。待拍板卡 SHALL 以左上角标 + 细 ring 标识，SHALL NOT 使用整卡 primary 描边。项目网格 SHALL 为 3:4 竖卡网格；hover SHALL NOT 做整卡上浮位移，仅以边框变深与快捷操作淡入反馈。

项目卡主点击 SHALL 直达 /studio/:playId（继续创作）；待拍板卡主操作 SHALL 直达 /console/:playId?action=review（去审核）。

#### Scenario: 无封面项目卡不显示亮紫大字占位

- **WHEN** 一部短剧没有合法封面图（thumbnail_url 为空或非法）
- **THEN** 项目卡占位为题材深色渐变 + 低透明度题材首字水印，或 muted 平色 + 题材徽章
- **AND** 不渲染亮紫 primary→accent 渐变或透明度 ≥0.4 的居中大字

#### Scenario: 待拍板卡的视觉标识

- **WHEN** 一部短剧处于审核暂停状态（isPausedStatus）
- **THEN** 其卡片以左上角标 + 细 ring 标识为待拍板
- **AND** 不使用整卡 primary 颜色描边

#### Scenario: 项目卡主操作直达工作台

- **WHEN** 用户点击全部项目网格中某部短剧的卡片主体
- **THEN** 导航到 /studio/:playId（创作工作台），而非 /plays/:id 详情页

#### Scenario: 待拍板卡主操作直达审核

- **WHEN** 用户点击待你拍板区某张卡的主操作
- **THEN** 导航到 /console/:playId?action=review（审核检查点）
