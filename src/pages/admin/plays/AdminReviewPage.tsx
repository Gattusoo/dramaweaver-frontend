import { LockOutlined, ReloadOutlined, SearchOutlined, UnlockOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Descriptions, Empty, Form, Input, Modal, Space, Table, Tag, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { adminPlayApi, type AdminPlayReview } from '@/api/plays'
import { getErrorMessage } from '@/api/client'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import { TASK_TYPE_LABEL } from '@/utils/labels'
import { getStatusMeta } from '@/utils/statusMap'

/**
 * 平台管理员审核工作台（跨剧只读 + 冻结/解冻）。
 * 后端缺口：管理员没有「列出全部剧」的端点（业务列表对非成员管理员为空），
 * 只能按 play id 显式输入加载——不得把空列表当无数据；后端补列表端点后再升级为列表/搜索。
 */
export default function AdminReviewPage() {
  const user = useAuthStore((s) => s.user)
  if (!user) return <><PageHeader title="管理员审核" subtitle="跨剧只读审核与冻结" /><Alert type="info" showIcon title="请先登录" /></>
  if (!user.is_platform_admin) return <><PageHeader title="管理员审核" /><Alert type="warning" showIcon title="仅平台管理员可访问" description="此工作台提供跨剧只读审核与冻结能力，需要平台管理员标记。" /></>
  return <ReviewWorkspace key={user.id} />
}

function ReviewWorkspace() {
  const { message } = App.useApp()
  const [form] = Form.useForm<{ id: string }>()
  const [playId, setPlayId] = useState<number>()
  const [freezeOpen, setFreezeOpen] = useState(false)
  const [busy, setBusy] = useState<'freeze' | 'unfreeze'>()
  const { data, loading, error, refresh } = useRequest(
    () => (playId ? adminPlayApi.review(playId) : Promise.reject(new Error('NO_PLAY'))),
    [playId],
    { manual: true },
  )
  const frozen = Boolean(data?.frozen_reason)

  // manual 模式在依赖变化时只清旧数据、不请求：由这里的 effect 在选定剧 ID 后发起加载。
  // 同一 ID 重复提交不改变 playId，需在 load 中显式 refresh（见下）。
  useEffect(() => {
    if (playId !== undefined) void refresh()
  }, [playId, refresh])

  const load = ({ id }: { id: string }) => {
    const n = Number(id)
    if (!/^\d+$/.test(id.trim()) || !Number.isSafeInteger(n) || n <= 0) {
      message.warning('请输入正整数短剧 ID'); return
    }
    if (n === playId) { void refresh(); return }
    setPlayId(n)
  }

  const doFreeze = async ({ reason }: { reason: string }) => {
    if (!playId || busy) return
    setBusy('freeze')
    try {
      const result = await adminPlayApi.freeze(playId, reason)
      message.success(result.detail)
      setFreezeOpen(false)
      await refresh()
    } catch (e) { message.error(getErrorMessage(e, '冻结失败')) }
    finally { setBusy(undefined) }
  }

  const doUnfreeze = async () => {
    if (!playId || busy) return
    setBusy('unfreeze')
    try {
      await adminPlayApi.unfreeze(playId)
      message.success('已解冻')
      await refresh()
    } catch (e) { message.error(getErrorMessage(e, '解冻失败')) }
    finally { setBusy(undefined) }
  }

  return <>
    <PageHeader title="管理员审核" subtitle="跨剧只读审核快照与冻结管理"
      extra={data && <Space>
        {frozen
          ? <Button icon={<UnlockOutlined />} loading={busy === 'unfreeze'} disabled={busy !== undefined} onClick={() => void doUnfreeze()}>解冻</Button>
          : <Button danger icon={<LockOutlined />} disabled={busy !== undefined} onClick={() => setFreezeOpen(true)}>冻结</Button>}
        <Button icon={<ReloadOutlined />} loading={loading} disabled={busy !== undefined} onClick={() => void refresh()}>刷新</Button>
      </Space>} />
    <div className="sp-distribution-stack">
      <Alert type="info" showIcon title="每次打开审核快照都会写入一条审计日志。"
        description="按短剧 ID 加载只读快照（后端暂无管理员「列出全部剧」端点，请从数据库或属主处获取 ID）。冻结后该作品的生成、发布等写操作将返回 4003。" />
      <Card>
        <Form form={form} layout="inline" onFinish={load}>
          <Form.Item name="id" label="短剧 ID" rules={[{ required: true, message: '请输入短剧 ID' }]}>
            <Input placeholder="例如：3" style={{ width: 200 }} prefix={<SearchOutlined aria-hidden="true" />} autoComplete="off" />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={loading}>加载审核快照</Button>
        </Form>
      </Card>
      {error !== undefined && <Alert type="error" showIcon title={getErrorMessage(error, '审核快照加载失败')} />}
      {data && <ReviewSnapshot data={data} />}
    </div>
    <Modal title={`冻结「${data?.title}」`} open={freezeOpen} onCancel={() => setFreezeOpen(false)} footer={null} destroyOnHidden>
      <Typography.Paragraph type="secondary">冻结原因必填，属主在 4003 提示与审核快照中可见。冻结后该作品的生成、重做、发布与助手写操作都会被拒绝。</Typography.Paragraph>
      <Form layout="vertical" onFinish={(values: { reason: string }) => { void doFreeze(values) }}>
        <Form.Item name="reason" label="冻结原因" rules={[{ required: true, message: '请填写冻结原因' }]}>
          <Input.TextArea rows={3} maxLength={200} placeholder="例如：内容涉嫌违规，待属主整改后解冻" />
        </Form.Item>
        <Button danger type="primary" htmlType="submit" loading={busy === 'freeze'} disabled={busy !== undefined}>确认冻结</Button>
      </Form>
    </Modal>
  </>
}

function ReviewSnapshot({ data }: { data: AdminPlayReview }) {
  const status = getStatusMeta(data.status)
  const assetStat = data.assets.reduce<Record<string, number>>((acc, a) => { acc[a.status] = (acc[a.status] ?? 0) + 1; return acc }, {})
  return <>
    <Card title={<Space size={8}><span>{data.title}（#{data.id}）</span>
      <Tag color={status.tone === 'processing' ? 'processing' : status.tone === 'success' ? 'success' : status.tone === 'warning' ? 'warning' : status.tone === 'error' ? 'error' : 'default'}>{status.label}</Tag>
      {data.frozen_reason && <Tag color="error">已冻结</Tag>}
    </Space>}>
      {data.frozen_reason && <Alert type="error" showIcon title="该作品已被冻结" description={`原因：${data.frozen_reason}`} style={{ marginBottom: 16 }} />}
      <Descriptions column={{ xs: 1, sm: 2, lg: 3 }} size="small" bordered>
        <Descriptions.Item label="属主">#{data.created_by ?? '未知'}</Descriptions.Item>
        <Descriptions.Item label="题材">{data.genre || '-'}</Descriptions.Item>
        <Descriptions.Item label="审核模式">{data.audit_mode}</Descriptions.Item>
        <Descriptions.Item label="创建时间">{new Date(data.created_at).toLocaleString()}</Descriptions.Item>
        <Descriptions.Item label="更新时间">{new Date(data.updated_at).toLocaleString()}</Descriptions.Item>
        <Descriptions.Item label="规模">{data.episodes.length} 集 · {data.scene_count} 场景 · {data.assets.length} 项资产（快照截取 200）</Descriptions.Item>
        <Descriptions.Item label="梗概" span={3}>{data.synopsis || '-'}</Descriptions.Item>
      </Descriptions>
    </Card>
    <Card title="分集状态" size="small">
      <Table rowKey="id" size="small" dataSource={data.episodes} pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: <Empty description="无分集" /> }} columns={[
          { title: '#', dataIndex: 'episode_number', width: 48 },
          { title: '标题', dataIndex: 'title' },
          { title: '状态', dataIndex: 'status', width: 130, render: (s: string) => <Tag>{getStatusMeta(s).label}</Tag> },
          { title: '时长（秒）', dataIndex: 'duration_seconds', width: 110 },
        ]} />
    </Card>
    <Card size="small" title="资产状态摘要">
      <Space size={[8, 16]} wrap>
        {Object.entries(assetStat).map(([s, n]) => <Tag key={s}>{s}: {n}</Tag>)}
        {!Object.keys(assetStat).length && <Empty description="无资产" image={Empty.PRESENTED_IMAGE_SIMPLE} />}
      </Space>
    </Card>
    <Card size="small" title="最近任务（截取 50 条）">
      <Table rowKey="id" size="small" dataSource={data.recent_tasks} pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: <Empty description="无任务" /> }} columns={[
          { title: '类型', dataIndex: 'task_type', width: 130, render: (t: string) => TASK_TYPE_LABEL[t] ?? t },
          { title: '状态', dataIndex: 'status', width: 110, render: (s: string) => <Tag>{s}</Tag> },
          { title: '创建时间', dataIndex: 'created_at', render: (t: string) => new Date(t).toLocaleString() },
        ]} />
    </Card>
  </>
}
