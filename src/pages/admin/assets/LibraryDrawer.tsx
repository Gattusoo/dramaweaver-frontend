import { CopyOutlined, DeleteOutlined, EditOutlined } from '@ant-design/icons'
import { Alert, Button, Descriptions, Drawer, Space, Tag } from 'antd'
import { AudioWaveform } from '@/components/asset/AudioWaveform'
import { ImageViewer } from '@/components/asset/ImageViewer'
import type { LibraryAsset } from '@/types/models'
import { isAudioAssetType, isImageAssetType, isPublicBgm, missingBgmLicenseFields } from '@/utils/library'
import { formatDateTime, formatDuration } from '@/utils/labels'
import { LibraryCover } from './LibraryCard'
import { typeLabelOf, typeMetaOf } from './libraryMeta'

export interface LibraryDrawerProps {
  asset: LibraryAsset | null
  /** 仅属主可编辑/删除；他人公开条目只读 */
  editable: boolean
  onClose: () => void
  onEdit: (a: LibraryAsset) => void
  onDelete: (a: LibraryAsset) => void
  onCopy: (a: LibraryAsset) => void
}

const placeholder = <span className="sp-muted">未填写</span>
const textOrPlaceholder = (value: string | null | undefined, className?: string) => {
  const text = (value ?? '').trim()
  return text ? <span className={className}>{text}</span> : placeholder
}

/** 素材详情：大图预览 / 试听 / 视频播放 + 元数据 + 用途说明 */
export function LibraryDrawer({ asset, editable, onClose, onEdit, onDelete, onCopy }: LibraryDrawerProps) {
  const a = asset
  const preview = !a ? null : isImageAssetType(a.asset_type) && (a.file_url || a.thumbnail_url) ? (
    <ImageViewer src={a.file_url || a.thumbnail_url} alt={a.name} aspectRatio="16 / 9" />
  ) : isAudioAssetType(a.asset_type) ? (
    <div className="sp-lib-drawer__audio">
      <LibraryCover asset={a} size="large" />
      <AudioWaveform src={a.file_url || undefined} duration={a.metadata.duration} label={a.name} bars={40} />
    </div>
  ) : a.file_url ? (
    <video className="sp-lib-drawer__video" src={a.file_url} poster={a.thumbnail_url || undefined} controls preload="metadata" aria-label={`${a.name} 预览`} />
  ) : (
    <LibraryCover asset={a} size="large" />
  )

  const publicBgmMissing = a ? isPublicBgm(a.asset_type, a.is_public) && missingBgmLicenseFields(a.asset_type, a.is_public, a).length > 0 : false

  return (
    <Drawer
      open={!!a}
      onClose={onClose}
      size={480}
      title={a?.name}
      closable={{ 'aria-label': '关闭详情' }}
      extra={
        a &&
        (editable ? (
          <Space>
            <Button icon={<EditOutlined />} onClick={() => onEdit(a)}>
              编辑
            </Button>
            <Button danger icon={<DeleteOutlined />} aria-label="删除素材" onClick={() => onDelete(a)} />
          </Space>
        ) : (
          <span className="sp-muted sp-lib-drawer__readonly">只读（仅属主可编辑）</span>
        ))
      }
    >
      {a && (
        <div className="sp-lib-drawer">
          {preview}
          {!a.file_url && <p className="sp-muted sp-lib-drawer__hint">尚未配置文件地址，暂时无法预览。</p>}
          {publicBgmMissing && (
            <Alert
              type="warning"
              showIcon
              message="公开 BGM 缺少授权信息"
              description="需补全授权协议、来源与署名文案后，其他用户才能在列表中看到该素材。"
            />
          )}
          <Descriptions
            column={1}
            size="small"
            styles={{ label: { width: 96 } }}
            items={[
              { key: 'type', label: '类型', children: <Tag color={typeMetaOf(a.asset_type).color} variant="filled">{typeLabelOf(a.asset_type)}</Tag> },
              { key: 'use', label: '用途', children: typeMetaOf(a.asset_type).desc },
              ...(a.asset_type === 'BGM'
                ? [
                    {
                      key: 'licenseStatus',
                      label: '授权状态',
                      children: isPublicBgm(a.asset_type, a.is_public) ? (
                        publicBgmMissing ? (
                          <Tag color="warning">缺授权</Tag>
                        ) : (
                          <Tag color="success">已授权</Tag>
                        )
                      ) : (
                        <span className="sp-muted">私有（不要求授权）</span>
                      ),
                    },
                  ]
                : []),
              { key: 'license', label: '授权协议', children: textOrPlaceholder(a.license) },
              { key: 'source', label: '来源', children: textOrPlaceholder(a.source, 'sp-lib-drawer__text') },
              { key: 'attribution', label: '署名文案', children: textOrPlaceholder(a.attribution, 'sp-lib-drawer__text') },
              ...(a.metadata.duration != null ? [{ key: 'dur', label: '时长', children: <span className="sp-num">{formatDuration(a.metadata.duration)}</span> }] : []),
              { key: 'vis', label: '可见性', children: a.is_public ? '全局可用（所有短剧合成时可选）' : '仅自己可见' },
              {
                key: 'tags',
                label: '标签',
                children: a.metadata.tags?.length ? a.metadata.tags.map((t) => <Tag key={t}>{t}</Tag>) : <span className="sp-muted">未设置</span>,
              },
              { key: 'time', label: '创建时间', children: <span className="sp-num">{formatDateTime(a.created_at)}</span> },
              {
                key: 'url',
                label: '文件地址',
                children: a.file_url ? (
                  <span className="sp-lib-drawer__url">
                    <code className="sp-mono">{a.file_url}</code>
                    <Button size="small" type="text" icon={<CopyOutlined />} aria-label="复制文件地址" onClick={() => onCopy(a)} />
                  </span>
                ) : (
                  <span className="sp-muted">未配置</span>
                ),
              },
            ]}
          />
        </div>
      )}
    </Drawer>
  )
}
