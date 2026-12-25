# frontend/asset-voice-mgmt Specification

## Purpose
定义前端公共素材库与声线管理（`/assets?tab=public|voices`）。

## Requirements

### Requirement: AssetLibrary 管理

系统 SHALL 以 `/assets?tab=public` 承载公共素材库，按 asset_type 分 Tab（BGM/转场/片头/片尾/背景图），支持 CRUD 操作；BGM 类型 SHALL 提供试听（AudioWaveform 组件）。编辑/删除 SHALL 仅对条目 owner 展示，公共条目对其他人只读。旧 `/asset-library` SHALL 重定向到 `/assets?tab=public`。

#### Scenario: 管理 BGM 素材

- **WHEN** owner 在 `/assets?tab=public` 选择 BGM Tab
- **THEN** 展示所有 BGM 记录，自己的条目支持编辑/删除，每条可试听

#### Scenario: 他人公共条目只读

- **WHEN** 普通用户查看他人拥有的公共素材
- **THEN** 不显示编辑/删除操作

#### Scenario: 旧素材库路由

- **WHEN** 用户访问 `/asset-library`
- **THEN** 重定向到 `/assets?tab=public`

### Requirement: VoiceProfile 管理

系统 SHALL 以 `/assets?tab=voices` 承载声线目录，展示声线列表（名称/性别/供应商/voice_id）与试听（preview_url）。声线写操作 SHALL 仅平台管理员可用：普通用户界面只读，SHALL NOT 显示新增/编辑/删除按钮，SHALL NOT 发起写请求；平台管理员可新增/编辑/删除。旧 `/voice-profiles` SHALL 重定向到 `/assets?tab=voices`。

#### Scenario: 创建声线配置

- **WHEN** admin 创建 VoiceProfile name="成熟男声-霸总"、gender=MALE、选择 provider 和 voice_id
- **THEN** 调用 POST /api/voice-profiles/ 创建，支持试听 preview_url

#### Scenario: 普通用户只读查看声线

- **WHEN** 非平台管理员打开 `/assets?tab=voices`
- **THEN** 可查看与试听声线目录
- **AND** 不显示新增、编辑、删除按钮

#### Scenario: 旧声线路由

- **WHEN** 用户访问 `/voice-profiles`
- **THEN** 重定向到 `/assets?tab=voices`
