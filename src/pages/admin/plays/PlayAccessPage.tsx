import { ReloadOutlined, SwapOutlined, UserAddOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Empty, Form, Input, Modal, Result, Select, Space, Table, Tag, Typography } from 'antd'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { getErrorMessage } from '@/api/client'
import { playsApi } from '@/api/plays'
import { AsyncPopconfirm } from '@/components/ui/AsyncPopconfirm'
import { PageHeader } from '@/components/ui/PageHeader'
import { PageLoading } from '@/components/ui/PageLoading'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import { MEMBER_ROLE_LABEL } from '@/utils/labels'
import { canManagePlay } from '@/utils/permissions'
import type { PlayMember } from '@/types/models'
import '@/pages/distribution/distribution.css'

/** 后端成员端点把列表包在 { data: [...] } 里（非分页）；playsApi.members 已在 API 层解包成数组 */
const roleColor: Record<string, string> = { owner: 'gold', editor: 'blue', viewer: 'default' }

function parseUserIds(text: string): number[] {
  const parts = text.trim().split(/[\s,，]+/).filter(Boolean)
  if (!parts.length || parts.some((part) => !/^\d+$/.test(part) || !Number.isSafeInteger(Number(part)) || Number(part) <= 0)) {
    throw new Error('请输入正整数用户 ID，用逗号或空格分隔')
  }
  return [...new Set(parts.map(Number))]
}

export default function PlayAccessPage() {
  const playId = Number(useParams().id)
  return Number.isSafeInteger(playId) && playId > 0 ? <AccessWorkspace key={playId} playId={playId} /> : <Result status="404" title="作品不存在" />
}

function AccessWorkspace({ playId }: { playId: number }) {
  const { message } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const [inviteForm] = Form.useForm<{ ids: string; role: 'editor' | 'viewer' }>()
  const [transferOpen, setTransferOpen] = useState(false)
  const [busy, setBusy] = useState<number | 'invite' | 'transfer'>()
  const [mutationError, setMutationError] = useState<string>()
  // 成员行来自专用端点（比 play.members 快照更新及时），play 只用于判 owner
  const playReq = useRequest(() => playsApi.get(playId), [playId])
  const membersReq = useRequest(() => playsApi.members(playId), [playId])
  const play = playReq.data
  const members = membersReq.data
  const manageable = canManagePlay(user, play)

  const refresh = () => Promise.all([playReq.refresh(), membersReq.refresh()])

  const invite = async ({ ids, role }: { ids: string; role: 'editor' | 'viewer' }) => {
    if (!manageable || busy !== undefined) return
    let targets: number[]
    try { targets = parseUserIds(ids) } catch (e) { setMutationError((e as Error).message); return }
    setBusy('invite')
    setMutationError(undefined)
    try {
      const result = await playsApi.invite(playId, { user_ids: targets, role })
      inviteForm.resetFields()
      message.success(result.detail || '邀请已发送，待对方接受')
      await membersReq.refresh()
    } catch (e) { setMutationError(getErrorMessage(e, '邀请失败，请确认用户 ID 存在')) }
    finally { setBusy(undefined) }
  }

  const removeMember = async (row: PlayMember) => {
    if (!manageable || busy !== undefined) return
    setBusy(row.user)
    setMutationError(undefined)
    try {
      const result = await playsApi.removeMembers(playId, [row.user])
      message.success(`已移除用户 #${row.user}`)
      if (result.removed.length) await refresh()
      else await membersReq.refresh()
    } catch (e) { setMutationError(getErrorMessage(e, '移除成员失败')) }
    finally { setBusy(undefined) }
  }

  const transfer = async (toUser: number) => {
    if (!manageable || busy !== undefined) return
    setBusy('transfer')
    setMutationError(undefined)
    try {
      const result = await playsApi.transferOwnership(playId, toUser)
      message.success(result.detail || '转让请求已发送，待对方接受')
      setTransferOpen(false)
    } catch (e) { setMutationError(getErrorMessage(e, '发起转让失败')) }
    finally { setBusy(undefined) }
  }

  if (playReq.loading && !play) return <PageLoading />
  const editors = (members ?? []).filter((m) => m.role === 'editor')
  const ownerRow = (members ?? []).find((m) => m.role === 'owner')
  return <>
    <PageHeader title="作品成员" subtitle={play?.title} backTo={`/plays/${playId}`}
      extra={<Button icon={<ReloadOutlined />} loading={playReq.loading || membersReq.loading} disabled={busy !== undefined} onClick={() => void refresh()}>刷新</Button>} />
    {(playReq.error !== undefined || membersReq.error !== undefined) &&
      <Alert type="error" showIcon title={getErrorMessage(playReq.error ?? membersReq.error, '加载失败')}
        action={<Button onClick={() => void refresh()}>重试</Button>} style={{ marginBottom: 16 }} />}
    {play && <div className="sp-distribution-stack">
      <Alert type="info" showIcon title="成员制访问：邀请需对方接受后生效，剧内角色决定权限。"
        description="编辑可修改内容，只读成员仅可查看；移除成员、邀请与转让仅限属主操作。平台管理员不参与剧内权限。" />
      <Card title="当前成员" extra={ownerRow && <Tag color="gold">属主 {ownerRow.username}（#{ownerRow.user}）</Tag>}>
        {mutationError && <Alert type="error" title={mutationError} showIcon style={{ marginBottom: 16 }} />}
        {members && <Table<PlayMember> rowKey="user" dataSource={members} pagination={{ pageSize: 15, hideOnSinglePage: true }}
          locale={{ emptyText: <Empty description="暂无成员" /> }} columns={[
            { title: '用户', dataIndex: 'username', render: (name: string, row) => `${name}（#${row.user}）` },
            { title: '剧内角色', dataIndex: 'role', width: 120, render: (role: string) => <Tag color={roleColor[role] ?? 'default'}>{MEMBER_ROLE_LABEL[role as keyof typeof MEMBER_ROLE_LABEL] ?? role}</Tag> },
            { title: '加入时间', dataIndex: 'accepted_at', width: 180, render: (t: string | null) => t ? new Date(t).toLocaleString() : '-' },
            { title: '操作', width: 140, render: (_, row) => {
              if (row.role === 'owner') return <span className="sp-muted">属主不可移除</span>
              if (!manageable) return <span className="sp-muted">只读</span>
              return <AsyncPopconfirm title={`移除成员 ${row.username}？`} description="对方将失去此作品访问权；在途任务不中断，其待处理提案将作废。"
                disabled={busy !== undefined} onConfirm={() => removeMember(row)} okText="移除" cancelText="取消" okButtonProps={{ danger: true }}>
                <Button danger size="small" disabled={busy !== undefined} loading={busy === row.user}>移除</Button>
              </AsyncPopconfirm>
            } },
          ]} scroll={{ x: 560 }} />}
      </Card>
      {manageable ? <>
        <Card title="邀请成员">
          <Form form={inviteForm} layout="vertical" onFinish={(values: { ids: string; role: 'editor' | 'viewer' }) => { void invite(values) }} style={{ maxWidth: 640 }} disabled={busy !== undefined}
            initialValues={{ role: 'viewer' }}>
            <Space.Compact block style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              <Form.Item name="ids" label="用户 ID" extra="后端暂未提供用户搜索接口，请向管理员获取用户 ID；多个 ID 用逗号或空格分隔。邀请发出后需对方接受才生效。"
                rules={[{ required: true, message: '请填写用户 ID' }, { validator: async (_, value: string) => { if (value) parseUserIds(value) } }]}>
                <Input placeholder="例如：12, 35" autoComplete="off" />
              </Form.Item>
              <Form.Item name="role" label="邀请角色" rules={[{ required: true }]}>
                <Select style={{ maxWidth: 200 }} options={[
                  { value: 'editor', label: '编辑（可修改内容）' },
                  { value: 'viewer', label: '只读（仅查看）' },
                ]} />
              </Form.Item>
            </Space.Compact>
            <Button type="primary" htmlType="submit" icon={<UserAddOutlined />} loading={busy === 'invite'}>发送邀请</Button>
          </Form>
        </Card>
        <Card title="属主转让" extra={<Button icon={<SwapOutlined />} onClick={() => setTransferOpen(true)} disabled={busy !== undefined || !editors.length}>转让给编辑成员</Button>}>
          <Typography.Text type="secondary">
            转让仅限现有编辑成员，且需对方接受后才生效（发起时不会立即变更属主）。接受后你将成为该作品的编辑。
            {!editors.length && ' 当前没有可受让的编辑成员。'}
          </Typography.Text>
        </Card>
      </> : <Alert type="info" title="仅属主可管理成员与转让。" showIcon />}
    </div>}
    <Modal title="转让属主" open={transferOpen} onCancel={() => setTransferOpen(false)} footer={null} destroyOnHidden>
      <Typography.Paragraph type="secondary">选择接收方（仅现有编辑成员）。对方接受后属主即时变更，不可自动撤回。</Typography.Paragraph>
      <Space direction="vertical" style={{ width: '100%' }}>
        {editors.map((m) => (
          <Button key={m.user} block disabled={busy !== undefined} loading={busy === 'transfer'}
            onClick={() => void transfer(m.user)}>
            {m.username}（#{m.user}）
          </Button>
        ))}
      </Space>
    </Modal>
  </>
}
