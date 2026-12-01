import { RightOutlined } from '@ant-design/icons'
import { Button, Table } from 'antd'
import { StatusBadge } from '@/components/ui/StatusBadge'
import type { Episode } from '@/types/models'

export interface EpisodeTableProps {
  episodes: Episode[]
  onOpen: (episodeId: number) => void
}

/** 分集列表：集号 / 标题 / 状态 / 摘要，点击进入分集编辑 */
export function EpisodeTable({ episodes, onOpen }: EpisodeTableProps) {
  return (
    <Table<Episode>
      rowKey="id"
      size="small"
      dataSource={episodes}
      pagination={episodes.length > 10 ? { pageSize: 10, size: 'small' } : false}
      scroll={{ x: 560 }}
      onRow={(ep) => ({ onClick: () => onOpen(ep.id), style: { cursor: 'pointer' } })}
      locale={{ emptyText: '暂无分集' }}
      columns={[
        { title: '集号', dataIndex: 'episode_number', width: 64, render: (n: number) => <span className="sp-num">EP{n}</span> },
        { title: '标题', dataIndex: 'title', width: 160, ellipsis: true },
        { title: '状态', dataIndex: 'status', width: 120, render: (s: string) => <StatusBadge status={s} size="small" /> },
        { title: '摘要', dataIndex: 'synopsis', ellipsis: true, render: (v: string) => v || <span className="sp-muted">剧本生成后自动填充</span> },
        {
          title: <span className="sp-visually-hidden">操作</span>,
          key: 'op',
          width: 64,
          render: (_, ep) => (
            <Button
              type="link"
              size="small"
              aria-label={`编辑第 ${ep.episode_number} 集`}
              icon={<RightOutlined />}
              onClick={(e) => {
                e.stopPropagation()
                onOpen(ep.id)
              }}
            />
          ),
        },
      ]}
    />
  )
}
