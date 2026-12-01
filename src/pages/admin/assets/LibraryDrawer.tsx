import { CopyOutlined, DeleteOutlined, EditOutlined } from '@ant-design/icons'
import { Button, Descriptions, Drawer, Space, Tag } from 'antd'
import { AudioWaveform } from '@/components/asset/AudioWaveform'
import { ImageViewer } from '@/components/asset/ImageViewer'
import type { LibraryAsset } from '@/types/models'
import { formatDateTime, formatDuration } from '@/utils/labels'
import { LibraryCover, typeLabelOf, typeMetaOf } from './LibraryCard'

export interface LibraryDrawerProps {
  asset: LibraryAsset | null
  onClose: () => void
  onEdit: (a: LibraryAsset) => void
  onDelete: (a: LibraryAsset) => void
  onCopy: (a: LibraryAsset) => void
}

/** 素材详情：大图预览 / 试听 / 视频播放 + 元数据 + 用途说明 */
export function LibraryDrawer({ asset, onClose, onEdit, onDelete, onCopy }: LibraryDrawerProps) {
  const a = asset
  const preview = !a ? null : a.asset_type === 'BG_IMAGE' && (a.file_url || a.thumbnail_url) ? (
    <ImageViewer src={a.file_url || a.thumbnail_url} alt={a.name} aspectRatio="16 / 9" />
  ) : a.asset_type === 'BGM' ? (
    <div className="sp-lib-drawer__audio">
      <LibraryCover asset={a} size="large" />
      <AudioWaveform src={a.file_url || undefined} duration={a.metadata.duration} label={a.name} bars={40} />
    </div>
  ) : a.file_url && a.asset_type !== 'BG_IMAGE' ? (
    <video className="sp-lib-drawer__video" src={a.file_url} poster={a.thumbnail_url || undefined} controls preload="metadata" aria-label={`${a.name} 预览`} />
  ) : (
    <LibraryCover asset={a} size="large" />
  )

  return (
    <Drawer
      open={!!a}
      onClose={onClose}
      size={480}
      title={a?.name}
      closable={{ 'aria-label': '关闭详情' }}
      extra={
        a && (
          <Space>
            <Button icon={<EditOutlined />} onClick={() => onEdit(a)}>
              编辑
            </Button>
            <Button danger icon={<DeleteOutlined />} aria-label="删除素材" onClick={() => onDelete(a)} />
          </Space>
        )
      }
    >
      {a && (
        <div className="sp-lib-drawer">
          {preview}
          {!a.file_url && <p className="sp-muted sp-lib-drawer__hint">尚未配置文件地址，暂时无法预览。</p>}
          <Descriptions
            column={1}
            size="small"
            styles={{ label: { width: 96 } }}
            items={[
              { key: 'type', label: '类型', children: <Tag color={typeMetaOf(a.asset_type).color} bordered={false}>{typeLabelOf(a.asset_type)}</Tag> },
              { key: 'use', label: '用途', children: typeMetaOf(a.asset_type).desc },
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
