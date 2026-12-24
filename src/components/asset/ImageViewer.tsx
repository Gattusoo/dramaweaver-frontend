import { PictureOutlined } from '@ant-design/icons'
import { Image } from 'antd'

export interface ImageViewerProps {
  src?: string | undefined
  alt: string
  /** 宽高比，默认竖屏 9:16 */
  aspectRatio?: string
}

/** 图片缩略图 + 点击放大（antd Image 预览，支持 Esc 关闭） */
export function ImageViewer({ src, alt, aspectRatio = '9 / 16' }: ImageViewerProps) {
  if (!src) {
    return (
      <div className="sp-image-placeholder" style={{ width: '100%', aspectRatio }} role="img" aria-label={`${alt}（暂无图片）`}>
        <PictureOutlined aria-hidden="true" />
      </div>
    )
  }
  return (
    <Image
      src={src}
      alt={alt}
      width="100%"
      style={{ aspectRatio, objectFit: 'cover', borderRadius: 8 }}
      loading="lazy"
      preview={{ mask: '点击放大' }}
    />
  )
}

export default ImageViewer
