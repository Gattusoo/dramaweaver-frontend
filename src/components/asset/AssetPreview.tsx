import { FileTextOutlined, VideoCameraOutlined } from '@ant-design/icons'
import type { AssetType } from '@/types/models'
import { AudioWaveform } from './AudioWaveform'
import { ImageViewer } from './ImageViewer'

export interface AssetPreviewProps {
  asset_type: AssetType
  artifact_url?: string | undefined
  /** 文本类素材（大纲/剧本/分镜）直接传内容 */
  content?: string | undefined
  duration?: number | undefined
  title?: string
}

const TEXT_TYPES: AssetType[] = ['OUTLINE', 'EPISODE_SCRIPT', 'STORYBOARD']

/** 根据 asset_type 自动分发渲染：图片/音频/视频/文本 */
export function AssetPreview({ asset_type, artifact_url, content, duration, title = '素材' }: AssetPreviewProps) {
  if (asset_type === 'IMAGE') {
    return <ImageViewer src={artifact_url} alt={title} />
  }
  if (asset_type === 'AUDIO') {
    return <AudioWaveform src={artifact_url} duration={duration} label={title} />
  }
  if (asset_type === 'VIDEO') {
    return artifact_url ? (
      <video className="sp-video" src={artifact_url} controls preload="metadata" aria-label={title} />
    ) : (
      <div className="sp-image-placeholder" style={{ aspectRatio: '9 / 16' }} role="img" aria-label={`${title}（暂无视频）`}>
        <VideoCameraOutlined aria-hidden="true" />
      </div>
    )
  }
  if (TEXT_TYPES.includes(asset_type)) {
    return (
      <div className="sp-text-preview">
        <div className="sp-text-preview__head">
          <FileTextOutlined aria-hidden="true" /> {title}
        </div>
        <pre>{content || '（暂无内容）'}</pre>
      </div>
    )
  }
  return null
}

export default AssetPreview
