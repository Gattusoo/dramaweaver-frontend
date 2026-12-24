import { DiffOutlined } from '@ant-design/icons'
import { Button, Empty, Space } from 'antd'
import { useState } from 'react'
import { AssetCompareModal } from '@/components/asset/AssetCompareModal'
import { AssetQualityBadge } from '@/components/asset/AssetQualityPanel'
import { AudioWaveform } from '@/components/asset/AudioWaveform'
import { ImageViewer } from '@/components/asset/ImageViewer'
import type { AssetQuality } from '@/types/assetOptimization'
import type { Asset, Episode } from '@/types/models'

const qualityOf = (asset?: Asset): AssetQuality | undefined =>
  asset && typeof asset.metadata.quality === 'object' && asset.metadata.quality != null
    ? (asset.metadata.quality as AssetQuality)
    : undefined

/** 素材审核：按镜头展示该集的图片与配音 */
export function ReviewAssetsGrid({ assets, episode }: { assets: Asset[]; episode?: Episode | undefined }) {
  const [compareId, setCompareId] = useState<number>()
  const shots = episode?.scenes.flatMap((sc) => sc.shots.map((sh) => ({ sc, sh }))) ?? []
  if (shots.length === 0) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="该集还没有分镜" style={{ marginBottom: 16 }} />
  return (
    <>
      <ul
        aria-label={`EP${episode?.episode_number} 素材`}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12, margin: '0 0 16px', padding: 0, listStyle: 'none', maxHeight: 420, overflow: 'auto' }}
      >
        {shots.map(({ sc, sh }) => {
          const img = assets.find((a) => a.shot === sh.id && a.asset_type === 'IMAGE')
          const audio = assets.find((a) => a.shot === sh.id && a.asset_type === 'AUDIO')
          const name = `SC${sc.scene_number}·SH${sh.shot_number}`
          return (
            <li key={sh.id} style={{ border: '1px solid var(--sp-color-border)', borderRadius: 8, padding: 8 }}>
              <ImageViewer src={img?.artifact_url || undefined} alt={`${name} 画面`} />
              <div style={{ fontSize: 12, fontWeight: 600, margin: '6px 0 2px' }} className="sp-num">
                {name}
              </div>
              <Space size={4} wrap style={{ marginBottom: 4 }}>
                <AssetQualityBadge quality={qualityOf(img)} />
                {img && (
                  <Button type="link" size="small" icon={<DiffOutlined />} style={{ paddingInline: 0 }} onClick={() => setCompareId(img.id)}>
                    版本对比
                  </Button>
                )}
              </Space>
              {sh.dialogue ? (
                <AudioWaveform src={audio?.artifact_url || undefined} duration={audio?.metadata.duration_seconds ?? sh.duration_estimate} label={`${name} 配音`} bars={16} />
              ) : (
                <span className="sp-muted" style={{ fontSize: 12 }}>
                  无对白
                </span>
              )}
              {audio && (
                <Button type="link" size="small" icon={<DiffOutlined />} style={{ paddingInline: 0 }} onClick={() => setCompareId(audio.id)}>
                  音频版本
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      <AssetCompareModal open={compareId != null} assetId={compareId} onClose={() => setCompareId(undefined)} />
    </>
  )
}
