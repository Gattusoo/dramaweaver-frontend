# frontend/asset-voice-mgmt Specification

## Purpose
定义前端公共素材库与声线管理。

## Requirements

### Requirement: AssetLibrary 管理

系统 SHALL 实现 AssetLibrary 管理页（/asset-library），按 asset_type 分 Tab（BGM/转场/片头/片尾/背景图），支持 CRUD 操作。BGM 类型 SHALL 提供试听（AudioWaveform 组件）。

#### Scenario: 管理 BGM 素材

- **WHEN** admin 在 /asset-library 页面选择 BGM Tab
- **THEN** 展示所有 BGM 记录，支持新增/编辑/删除，每条可试听

### Requirement: VoiceProfile 管理

系统 SHALL 实现 VoiceProfile 管理页（/voice-profiles），展示声线列表（名称/性别/供应商/voice_id），支持 CRUD 操作和试听（preview_url）。

#### Scenario: 创建声线配置

- **WHEN** admin 创建 VoiceProfile name="成熟男声-霸总"、gender=MALE、选择 provider 和 voice_id
- **THEN** 调用 POST /api/voice-profiles/ 创建，支持试听 preview_url
