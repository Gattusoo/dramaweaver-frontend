import { EditOutlined } from '@ant-design/icons'
import { Button, Table, Typography } from 'antd'
import { StatusBadge } from '@/components/ui/StatusBadge'
import type { Character, Shot } from '@/types/models'
import { SHOT_TYPE_LABEL } from '@/utils/labels'

export interface ShotTableProps {
  shots: Shot[]
  characters: Character[]
  onEdit: (shot: Shot) => void
}

export function ShotTable({ shots, characters, onEdit }: ShotTableProps) {
  const nameOf = (id: number | null) => characters.find((c) => c.id === id)?.name
  return (
    <Table<Shot>
      rowKey="id"
      size="small"
      dataSource={shots}
      pagination={false}
      scroll={{ x: 760 }}
      columns={[
        { title: '#', dataIndex: 'shot_number', width: 52 },
        { title: '镜头', dataIndex: 'shot_type', width: 72, render: (v: Shot['shot_type']) => SHOT_TYPE_LABEL[v] },
        {
          title: '画面 Prompt',
          dataIndex: 'visual_prompt',
          render: (v: string) => (
            <Typography.Paragraph ellipsis={{ rows: 2, tooltip: v }} style={{ margin: 0 }}>
              {v}
            </Typography.Paragraph>
          ),
        },
        {
          title: '对白',
          dataIndex: 'dialogue',
          width: 220,
          render: (v: string, r) =>
            v ? (
              <span>
                <strong>{nameOf(r.dialogue_character) ?? '旁白'}：</strong>
                {v}
              </span>
            ) : (
              <span className="sp-muted">无对白</span>
            ),
        },
        { title: '时长', dataIndex: 'duration_estimate', width: 64, align: 'right', render: (v: number) => `${v}s` },
        { title: '状态', dataIndex: 'status', width: 92, render: (v: string) => <StatusBadge status={v} size="small" /> },
        {
          title: '操作',
          key: 'op',
          width: 72,
          fixed: 'right',
          render: (_, r) => (
            <Button type="link" size="small" icon={<EditOutlined />} onClick={() => onEdit(r)} aria-label={`编辑 Shot ${r.shot_number}`}>
              编辑
            </Button>
          ),
        },
      ]}
    />
  )
}
