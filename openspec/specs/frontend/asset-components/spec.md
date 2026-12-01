# frontend/asset-components Specification

## Purpose
定义素材预览组件——AssetPreview（按 asset_type 自动渲染）、ImageViewer、AudioWaveform。

## Requirements

### Requirement: AssetPreview 自动分发渲染

系统 SHALL 实现 AssetPreview 组件，接受 asset_type 和 artifact_url 参数，根据 asset_type 自动选择渲染方式：IMAGE 渲染 img 并支持点击放大，AUDIO 渲染 audio controls，VIDEO 渲染 video controls，OUTLINE/EPISODE_SCRIPT/STORYBOARD 渲染文本预览。

#### Scenario: 预览图片素材

- **WHEN** AssetPreview asset_type=IMAGE, artifact_url="https://..."
- **THEN** 渲染 img 标签，点击后打开 ImageViewer 放大

#### Scenario: 预览视频素材

- **WHEN** AssetPreview asset_type=VIDEO, artifact_url="https://..."
- **THEN** 渲染 video 标签带 controls

### Requirement: AudioWaveform 音频展示

系统 SHALL 实现 AudioWaveform 组件，展示音频时长和播放控制。

#### Scenario: 展示对白音频

- **WHEN** Shot 的 AUDIO Asset duration=2.1s
- **THEN** AudioWaveform 渲染时长"2.1s"和播放按钮
