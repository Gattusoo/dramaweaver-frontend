import { DeleteOutlined, EditOutlined } from '@ant-design/icons'
import { Button, Space, Table, Tag } from 'antd'
import dayjs from 'dayjs'
import type { LibraryAsset } from '@/types/models'
import { formatDuration } from '@/utils/labels'
import { LibraryCover, LicenseTag, VisibilityTag, type LibraryCardProps } from './LibraryCard'
import { typeLabelOf, typeMetaOf } from './libraryMeta'

type Handlers = Omit<LibraryCardProps, 'asset' | 'editable'>

/** 列表视图：信息密度更高，适合按名称/时长批量查找；分页由外层统一控制 */
export function LibraryList({ items, canEdit, onOpen, onEdit, onDelete, onTag }: Handlers & { items: LibraryAsset[]; canEdit: (a: LibraryAsset) => boolean }) {
  return (
    <Table<LibraryAsset>
      rowKey="id"
      dataSource={items}
      pagination={false}
      size="middle"
      tableLayout="fixed"
      scroll={{ x: 1010 }}
      onRow={(r) => ({ onDoubleClick: () => onOpen(r) })}
      columns={[
        {
          title: '素材',
          key: 'name',
          render: (_, r) => (
            <div className="sp-lib-row">
              <button type="button" className="sp-lib-row__thumb" aria-label={`查看素材 ${r.name}`} onClick={() => onOpen(r)}>
                <LibraryCover asset={r} />
              </button>
              <div className="sp-lib-row__text">
                <button type="button" className="sp-lib-card__name" onClick={() => onOpen(r)}>
                  {r.name}
                </button>
                <span className="sp-lib-card__meta">
                  {(r.metadata.tags ?? []).map((t) => (
                    <button key={t} type="button" className="sp-lib-tag" aria-label={`按标签 ${t} 筛选`} onClick={() => onTag(t)}>
                      #{t}
                    </button>
                  ))}
                </span>
              </div>
            </div>
          ),
        },
        {
          title: '类型',
          dataIndex: 'asset_type',
          width: 100,
          render: (t: LibraryAsset['asset_type']) => (
            <Tag color={typeMetaOf(t).color} variant="filled">
              {typeLabelOf(t)}
            </Tag>
          ),
        },
        { title: '时长', key: 'dur', width: 90, render: (_, r) => <span className="sp-num">{formatDuration(r.metadata.duration) ?? '—'}</span> },
        { title: '可见性', dataIndex: 'is_public', width: 100, render: (v: boolean) => <VisibilityTag isPublic={v} /> },
        {
          title: '授权',
          key: 'license',
          width: 150,
          render: (_, r) => (r.asset_type === 'BGM' ? <LicenseTag asset={r} /> : <span className="sp-muted">—</span>),
        },
        { title: '添加时间', dataIndex: 'created_at', width: 130, render: (v: string) => <span className="sp-num sp-muted">{dayjs(v).format('YYYY-MM-DD')}</span> },
        {
          title: '操作',
          key: 'op',
          width: 140,
          render: (_, r) =>
            canEdit(r) ? (
              <Space size={0}>
                <Button type="link" size="small" icon={<EditOutlined />} onClick={() => onEdit(r)}>
                  编辑
                </Button>
                <Button type="link" size="small" danger icon={<DeleteOutlined />} onClick={() => onDelete(r)}>
                  删除
                </Button>
              </Space>
            ) : (
              <span className="sp-muted">只读</span>
            ),
        },
      ]}
    />
  )
}
