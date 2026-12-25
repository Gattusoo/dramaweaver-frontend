import { AuditOutlined, InboxOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Empty, Input, Modal, Result, Space, Table, Tabs, Tag, Tooltip, Typography, type TableColumnsType } from 'antd'
import dayjs from 'dayjs'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toolApi } from '@/api/assistant'
import { getErrorMessage } from '@/api/client'
import { rememberToolCategories } from '@/components/assistant/labels'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { ToolRegistryEntry } from '@/types/assistant'

type QueueEntry = ToolRegistryEntry & { submitted_at: string | null; submit_note: string }
type ReviewKind = 'verify' | 'reject' | 'revoke'

const ACTION_META: Record<ReviewKind, { title: string; okText: string; done: string; danger?: boolean; noteRequired: boolean }> = {
  verify: { title: '通过验证', okText: '通过并上架', done: '已通过验证，条目进入工具市场', noteRequired: false },
  reject: { title: '驳回工具', okText: '驳回', done: '已驳回并停用；驳回原因已回显作者', danger: true, noteRequired: true },
  revoke: { title: '下架工具', okText: '下架', done: '已下架：清除已验证标记并停用', danger: true, noteRequired: true },
}

/**
 * 审核工作台（仅平台管理员）：审核队列 = 最新动作 SUBMIT 的条目；
 * verify/reject/revoke 全部落 append-only 审计，reject/revoke 必须填写原因。
 */
export default function ToolReviewPage() {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const isAdmin = Boolean(user?.is_platform_admin)
  // 非管理员不发队列请求：避免 403 全局 toast 叠加在权限提示页上
  const queue = useRequest(
    () => (isAdmin ? toolApi.reviews() : Promise.resolve({ tools: [] as QueueEntry[] })),
    [isAdmin],
  )
  const allTools = useRequest(() => toolApi.list(), [isAdmin])
  const [action, setAction] = useState<{ kind: ReviewKind; tool: ToolRegistryEntry } | null>(null)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (allTools.data?.tools) rememberToolCategories(allTools.data.tools)
  }, [allTools.data])

  const enabled = allTools.data?.enabled !== false
  const queueRows = useMemo(() => queue.data?.tools ?? [], [queue.data])
  const verifiedRows = useMemo(() => (allTools.data?.tools ?? []).filter((t) => t.is_verified), [allTools.data])

  const openAction = (kind: ReviewKind, tool: ToolRegistryEntry) => {
    setAction({ kind, tool })
    setNote('')
  }

  const submitAction = async () => {
    if (!action) return
    const meta = ACTION_META[action.kind]
    if (meta.noteRequired && !note.trim()) {
      message.error('驳回/下架必须填写原因（会回显给作者并写入审计）')
      return
    }
    setSaving(true)
    try {
      if (action.kind === 'verify') await toolApi.verify(action.tool.id, note.trim())
      else if (action.kind === 'reject') await toolApi.reject(action.tool.id, note.trim())
      else await toolApi.revoke(action.tool.id, note.trim())
      message.success(meta.done)
      setAction(null)
      await Promise.all([queue.refresh(true), allTools.refresh(true)])
    } catch (e) {
      message.error(getErrorMessage(e, `${meta.title}失败`))
    } finally {
      setSaving(false)
    }
  }

  const queueColumns: TableColumnsType<QueueEntry> = [
    {
      title: '送审工具',
      dataIndex: 'tool_name',
      render: (value: string, row) => (
        <div>
          <Space size={6} wrap>
            <strong className="sp-mono">{value}</strong>
            <Tag color="default">自定义</Tag>
            <Tag color="warning">待审核</Tag>
          </Space>
          <Typography.Paragraph type="secondary" ellipsis={{ rows: 2, tooltip: row.description }} style={{ margin: '2px 0 0', fontSize: 12 }}>
            {row.description}
          </Typography.Paragraph>
          {row.submit_note && (
            <div className="sp-muted" style={{ fontSize: 12, marginTop: 2 }}>
              送审说明：{row.submit_note}
            </div>
          )}
        </div>
      ),
    },
    { title: '分类', dataIndex: 'category', width: 110, render: (v: string) => v || <span className="sp-muted">—</span> },
    { title: '版本', dataIndex: 'version', width: 74, render: (v: number) => <span className="sp-num">v{v}</span> },
    {
      title: '送审时间',
      dataIndex: 'submitted_at',
      width: 158,
      render: (v: string | null) => (v ? <span className="sp-num">{dayjs(v).format('YYYY-MM-DD HH:mm')}</span> : <span className="sp-muted">—</span>),
    },
    {
      title: '操作',
      key: 'op',
      width: 190,
      fixed: 'right',
      render: (_, row) => (
        <Space size={0} wrap>
          <Button type="link" size="small" onClick={() => openAction('verify', row)}>
            验证
          </Button>
          <Button type="link" size="small" danger onClick={() => openAction('reject', row)}>
            驳回
          </Button>
        </Space>
      ),
    },
  ]

  const verifiedColumns: TableColumnsType<ToolRegistryEntry> = [
    {
      title: '已上架工具',
      dataIndex: 'tool_name',
      render: (value: string, row) => (
        <div>
          <Space size={6} wrap>
            <strong className="sp-mono">{value}</strong>
            <Tag color={row.tool_type === 'OFFICIAL' ? 'gold' : 'default'}>{row.tool_type === 'OFFICIAL' ? '官方' : '自定义'}</Tag>
            <Tag color="success">已验证</Tag>
            {row.is_active ? <Tag color="success">启用中</Tag> : <Tag>已停用</Tag>}
          </Space>
          <Typography.Paragraph type="secondary" ellipsis={{ rows: 2, tooltip: row.description }} style={{ margin: '2px 0 0', fontSize: 12 }}>
            {row.description}
          </Typography.Paragraph>
        </div>
      ),
    },
    { title: '分类', dataIndex: 'category', width: 110, render: (v: string) => v || <span className="sp-muted">—</span> },
    { title: '版本', dataIndex: 'version', width: 74, render: (v: number) => <span className="sp-num">v{v}</span> },
    {
      title: '更新时间',
      dataIndex: 'updated_at',
      width: 158,
      render: (v: string) => <span className="sp-num">{dayjs(v).format('YYYY-MM-DD HH:mm')}</span>,
    },
    {
      title: '操作',
      key: 'op',
      width: 130,
      fixed: 'right',
      render: (_, row) => (
        <Tooltip title="下架后清 verified + 停用；已安装副本不受影响">
          <Button type="link" size="small" danger onClick={() => openAction('revoke', row)}>
            下架
          </Button>
        </Tooltip>
      ),
    },
  ]

  if (!isAdmin) {
    return (
      <Result
        status="403"
        title="仅平台管理员可访问审核工作台"
        subTitle="审核动作会变更工具的市场可见性并写入不可修改的审计日志。"
        extra={<Button onClick={() => { void navigate('/settings?tab=tools&sub=marketplace') }}>返回工具市场</Button>}
      />
    )
  }

  return (
    <>
      <PageHeader
        title="工具审核"
        subtitle="审核队列 = 最新动作为送审的条目；验证/驳回/下架全部写入 append-only 审计，驳回与下架必须填写原因"
        extra={
          <Space wrap>
            <Button icon={<AuditOutlined />} onClick={() => { void navigate('/settings?tab=tools&sub=marketplace') }}>
              工具市场
            </Button>
            <Button
              icon={<ReloadOutlined />}
              onClick={() => {
                void queue.refresh(true)
                void allTools.refresh(true)
              }}
            >
              刷新
            </Button>
          </Space>
        }
      />

      {allTools.error !== undefined && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          title={`加载失败：${getErrorMessage(allTools.error, '网络异常')}`}
          action={<Button size="small" onClick={() => void allTools.refresh()}>重试</Button>}
        />
      )}

      {enabled ? (
        <Card variant="outlined">
          <Tabs
            items={[
              {
                key: 'queue',
                label: `审核队列（${queueRows.length}）`,
                children: (
                  <Table<QueueEntry>
                    rowKey="id"
                    size="middle"
                    loading={queue.loading && !queue.data}
                    columns={queueColumns}
                    dataSource={queueRows}
                    pagination={{ pageSize: 20, hideOnSinglePage: true }}
                    scroll={{ x: 900 }}
                    locale={{ emptyText: <Empty image={<InboxOutlined />} description="暂无待审核工具；作者送审后会出现在这里" /> }}
                  />
                ),
              },
              {
                key: 'verified',
                label: `已上架（${verifiedRows.length}）`,
                children: (
                  <Table<ToolRegistryEntry>
                    rowKey="id"
                    size="middle"
                    loading={allTools.loading && !allTools.data}
                    columns={verifiedColumns}
                    dataSource={verifiedRows}
                    pagination={{ pageSize: 20, hideOnSinglePage: true }}
                    scroll={{ x: 900 }}
                    locale={{ emptyText: <Empty image={<InboxOutlined />} description="暂无已验证工具" /> }}
                  />
                ),
              },
            ]}
          />
        </Card>
      ) : (
        <Card variant="outlined">
          <EmptyState
            title="工具注册表未启用"
            description="审核队列与市场复用 ENABLE_TOOL_REGISTRY 开关；后端开启后这里才会有待审核条目。"
            icon={<AuditOutlined />}
          />
        </Card>
      )}

      <Modal
        open={action != null}
        title={action ? `${ACTION_META[action.kind].title}：${action.tool.tool_name}` : ''}
        width={520}
        okText={action ? ACTION_META[action.kind].okText : '确认'}
        cancelText="取消"
        okButtonProps={{ ...(action ? { danger: ACTION_META[action.kind].danger } : {}) }}
        confirmLoading={saving}
        onOk={() => void submitAction()}
        onCancel={() => setAction(null)}
        destroyOnHidden
      >
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          title="审核动作会写入不可修改的审计日志"
          description={
            action?.kind === 'verify'
              ? '通过后条目标记为已验证，若为官方工具则进入市场；附注可选。'
              : action?.kind === 'reject'
                ? '驳回会停用条目；原因必填并回显给作者。'
                : '下架会清除验证标记并停用条目；已安装副本不受影响。原因必填。'
          }
        />
        <Input.TextArea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={action?.kind === 'verify' ? '审核附注（可选，≤500 字）' : '审核原因（必填，≤500 字，作者可见）'}
          maxLength={500}
          showCount
          autoSize={{ minRows: 3, maxRows: 6 }}
          aria-label="审核附注"
        />
      </Modal>
    </>
  )
}
