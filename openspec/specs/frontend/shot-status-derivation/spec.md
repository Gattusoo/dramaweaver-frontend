# frontend/shot-status-derivation Specification

## Purpose

真实后端不维护 `Shot.status`；本能力让分集编辑器、编辑抽屉与生产树按素材资产派生分镜展示状态，配音需求对齐后端 `tts_enabled` 与角色声线。

## Requirements

### Requirement: 分镜展示状态由资产派生

系统 SHALL 在分集编辑器的分镜卡与编辑抽屉中使用派生状态展示镜头进程：显式 `REDO` 优先；否则图片资产存在且（不需要配音或配音资产存在）为「就绪」，其余为「等待中」。配音需求 MUST 对齐后端语义：剧 `gen_params.tts_enabled` 未关闭、对白非空、对白角色绑定的 `voice_profile.voice_id` 非空，三者同时满足才算「需要配音」。展示状态 MUST NOT 直接使用后端 `Shot.status`（该字段只读且当前流水线不维护）。

#### Scenario: 图片就绪且无台词

- **WHEN** 镜头 `current_image_asset` 非空、`dialogue` 为空
- **THEN** 徽章显示「就绪」

#### Scenario: 图片与配音就绪

- **WHEN** 镜头需要配音，且 `current_image_asset`、`current_audio_asset` 均非空
- **THEN** 徽章显示「就绪」

#### Scenario: 需要配音但配音缺失

- **WHEN** 剧开启配音，镜头有对白且对白角色有有效声线，仅有 `current_image_asset`，`current_audio_asset` 为空
- **THEN** 徽章显示「等待中」

#### Scenario: 不需要配音的对白镜头

- **WHEN** 镜头有对白且图片就绪，但剧关闭配音（`tts_enabled=false`）、未绑定对白角色、或角色没有有效声线
- **THEN** 徽章显示「就绪」，不因缺少配音而等待

#### Scenario: 图片缺失

- **WHEN** 镜头 `current_image_asset` 为空（无论是否需要配音）
- **THEN** 徽章显示「等待中」

#### Scenario: 显式重做态

- **WHEN** 镜头 `status === 'REDO'`
- **THEN** 徽章显示「重做中」，不按资产派生覆盖

#### Scenario: 后端状态恒为等待中但资产已就绪

- **WHEN** 真实后端返回 `shot.status === 'PENDING'` 且图片/配音资产已就绪
- **THEN** 分镜卡显示「就绪」，且不改写后端字段
