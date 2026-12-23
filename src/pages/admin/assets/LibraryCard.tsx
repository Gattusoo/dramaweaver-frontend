import {
  CopyOutlined, CustomerServiceOutlined, DeleteOutlined, EditOutlined, FileOutlined, FlagOutlined, GlobalOutlined,
  LockOutlined, MoreOutlined, PictureOutlined, PlaySquareOutlined, SwapOutlined,
} from '@ant-design/icons'
import { Button, Dropdown } from 'antd'
import { useMemo } from 'react'
import type { AssetType, LibraryAsset } from '@/types/models'
import { isAudioAssetType, isImageAssetType, isPublicBgm, missingBgmLicenseFields } from '@/utils/library'
import { formatDuration, LIBRARY_TYPE_LABEL } from '@/utils/labels'

/** 素材类型的视觉语义：图标 + 分类色（深底对比度均 ≥ 4.5:1）+ 用途说明。
 *  键用后端完整 AssetType：后端 AssetLibrarySerializer 接受全部类型，
 *  不在表内的类型回落 FALLBACK_META，避免渲染期 undefined 导致整页白屏。 */
export const TYPE_META: Partial<Record<AssetType, { icon: React.ReactNode; color: string; desc: string }>> = {
  BGM: { icon: <CustomerServiceOutlined />, color: '#e2b769', desc: '配乐与音效' },
  SFX: { icon: <CustomerServiceOutlined />, color: '#e2b769', desc: '音效' },
  TRANSITION: { icon: <SwapOutlined />, color: '#e2b769', desc: '镜头之间的转场' },
  INTRO: { icon: <PlaySquareOutlined />, color: '#FBBF24', desc: '每集开头' },
  OUTRO: { icon: <FlagOutlined />, color: '#14b8a6', desc: '每集结尾' },
  BG_IMAGE: { icon: <PictureOutlined />, color: '#4ADE80', desc: '场景背景图' },
  IMAGE: { icon: <PictureOutlined />, color: '#4ADE80', desc: '图片素材' },
}
const FALLBACK_META = { icon: <FileOutlined />, color: '#9aa4b2', desc: '素材文件' } as const
export const typeMetaOf = (t: string) => TYPE_META[t as AssetType] ?? FALLBACK_META
export const typeLabelOf = (t: string) => LIBRARY_TYPE_LABEL[t as keyof typeof LIBRARY_TYPE_LABEL] ?? t

/** 可见性标记：全局可用 / 仅自己（网格卡与列表视图共用） */
export function VisibilityTag({ isPublic }: { isPublic: boolean }) {
  return (
    <span className={`sp-lib-vis${isPublic ? ' is-public' : ''}`}>
      <span aria-hidden="true">{isPublic ? <GlobalOutlined /> : <LockOutlined />}</span>
      {isPublic ? '全局' : '仅自己'}
    </span>
  )
}

/** BGM 授权标记：公开 BGM 缺项显示「缺授权」，否则显示协议或「未填写」占位（不伪造授权信息） */
export function LicenseTag({ asset }: { asset: LibraryAsset }) {
  const license = asset.license?.trim()
  if (isPublicBgm(asset.asset_type, asset.is_public) && missingBgmLicenseFields(asset.asset_type, asset.is_public, asset).length) {
    return <span className="sp-lib-lic is-warn">缺授权</span>
  }
  const text = license || '未填写'
  return <span className="sp-lib-lic" title={text}>{text}</span>
}

/** 由名称生成稳定的装饰波形柱高 */
function bars(key: string, n: number) {
  let seed = 11
  // 仅作装饰性稳定种子（非展示切分），按 code point 累加保持原视觉结果
  for (const c of key) seed += c.charCodeAt(0)
  return Array.from({ length: n }, () => {
    seed = (seed * 9301 + 49297) % 233280
    return 20 + (seed / 233280) * 80
  })
}

/** 卡片封面：背景图显示缩略图；音频显示装饰波形；视频类显示类型图标 */
export function LibraryCover({ asset, size = 'card' }: { asset: LibraryAsset; size?: 'card' | 'large' }) {
  const meta = typeMetaOf(asset.asset_type)
  const heights = useMemo(() => bars(asset.name, size === 'large' ? 48 : 28), [asset.name, size])
  const img = asset.thumbnail_url || (isImageAssetType(asset.asset_type) ? asset.file_url : '')
  const dur = formatDuration(asset.metadata.duration)
  const isAudio = isAudioAssetType(asset.asset_type)
  return (
    <div className={`sp-lib-cover sp-lib-cover--${size}`} style={{ '--sp-type': meta.color } as React.CSSProperties}>
      {img ? (
        <img src={img} alt="" loading="lazy" />
      ) : isAudio ? (
        <div className="sp-lib-cover__wave" aria-hidden="true">
          {heights.map((h, i) => (
            <span key={i} style={{ height: `${h}%` }} />
          ))}
        </div>
      ) : (
        <span className="sp-lib-cover__icon" aria-hidden="true">
          {meta.icon}
        </span>
      )}
      <span className="sp-lib-cover__type">
        <span aria-hidden="true">{meta.icon}</span>
        {typeLabelOf(asset.asset_type)}
      </span>
      {dur && <span className="sp-lib-cover__dur sp-num">{dur}</span>}
    </div>
  )
}

export interface LibraryCardProps {
  asset: LibraryAsset
  /** 仅属主可编辑/删除；他人公开条目只读 */
  editable: boolean
  onOpen: (a: LibraryAsset) => void
  onEdit: (a: LibraryAsset) => void
  onDelete: (a: LibraryAsset) => void
  onCopy: (a: LibraryAsset) => void
  onTag: (tag: string) => void
}

/** 网格卡片：整卡可点开详情；操作菜单常驻显示（不依赖 hover，触屏可用） */
export function LibraryCard({ asset, editable, onOpen, onEdit, onDelete, onCopy, onTag }: LibraryCardProps) {
  const tags = asset.metadata.tags ?? []
  const menuItems = [
    ...(editable ? [{ key: 'edit', icon: <EditOutlined />, label: '编辑', onClick: () => onEdit(asset) }] : []),
    { key: 'copy', icon: <CopyOutlined />, label: '复制文件地址', disabled: !asset.file_url, onClick: () => onCopy(asset) },
    ...(editable
      ? [
          { type: 'divider' as const },
          { key: 'delete', icon: <DeleteOutlined />, label: '删除', danger: true, onClick: () => onDelete(asset) },
        ]
      : []),
  ]
  return (
    <article className="sp-lib-card">
      <button type="button" className="sp-lib-card__hit" aria-label={`查看素材 ${asset.name}`} onClick={() => onOpen(asset)}>
        <LibraryCover asset={asset} />
      </button>
      <div className="sp-lib-card__body">
        <div className="sp-lib-card__row">
          <button type="button" className="sp-lib-card__name" onClick={() => onOpen(asset)}>
            {asset.name}
          </button>
          <Dropdown trigger={['click']} menu={{ items: menuItems }}>
            <Button size="small" type="text" icon={<MoreOutlined />} aria-label={`${asset.name} 的更多操作`} />
          </Dropdown>
        </div>
        <div className="sp-lib-card__meta">
          <VisibilityTag isPublic={asset.is_public} />
          {asset.asset_type === 'BGM' && <LicenseTag asset={asset} />}
          {!editable && <span className="sp-muted sp-lib-card__readonly">只读</span>}
          {tags.slice(0, 3).map((t) => (
            <button key={t} type="button" className="sp-lib-tag" aria-label={`按标签 ${t} 筛选`} onClick={() => onTag(t)}>
              #{t}
            </button>
          ))}
          {tags.length > 3 && <span className="sp-muted">+{tags.length - 3}</span>}
        </div>
      </div>
    </article>
  )
}
