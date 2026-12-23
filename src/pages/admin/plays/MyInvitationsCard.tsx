import { BellOutlined, CheckOutlined } from '@ant-design/icons'
import { App, Button, Card, List, Space, Tag, Typography } from 'antd'
import { useNavigate } from 'react-router-dom'
import { getErrorMessage } from '@/api/client'
import { MEMBER_ROLE_LABEL } from '@/utils/labels'
import type { PlayInvitation } from '@/types/models'
import { playsApi } from '@/api/plays'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'

const roleColor: Record<string, string> = { owner: 'gold', editor: 'blue', viewer: 'default' }

/** 我的待接受邀请（普通邀请 + 属主转让请求）：有 PENDING 邀请时显示在作品列表顶部 */
export function MyInvitationsCard() {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const token = useAuthStore((s) => s.token)
  // 登录才拉取；接受/拒绝后 refresh 清单并让作品列表重新加载（成员身份变了）
  const { data, loading, refresh, setData } = useRequest(
    () => playsApi.myInvitations(),
    [token],
    { manual: !token },
  )
  if (!token) return null
  const invitations = data ?? []

  const accept = async (inv: PlayInvitation) => {
    try {
      const result = await playsApi.acceptInvitation(inv.id)
      message.success(result.detail || '已加入作品')
      setData(invitations.filter((i) => i.id !== inv.id))
      void navigate(`/plays/${inv.play}`)
    } catch (e) {
      message.error(getErrorMessage(e, '接受邀请失败'))
      void refresh()
    }
  }

  if (!loading && !invitations.length) return null
  return (
    <Card size="small" style={{ marginBottom: 16 }} title={<span><BellOutlined aria-hidden="true" /> 待接受的邀请</span>} loading={loading && !data}>
      <List<PlayInvitation>
        size="small"
        dataSource={invitations}
        renderItem={(inv) => (
          <List.Item
            actions={[
              <Button key="accept" type="primary" size="small" icon={<CheckOutlined />} danger={inv.role === 'owner'}
                onClick={() => void accept(inv)}>
                {inv.role === 'owner' ? '接受转让' : '接受邀请'}
              </Button>,
            ]}
          >
            <List.Item.Meta
              title={<Space size={6}>
                <span>{inv.play_title}</span>
                <Tag color={roleColor[inv.role] ?? 'default'}>{MEMBER_ROLE_LABEL[inv.role] ?? inv.role}</Tag>
                {inv.role === 'owner' && <Tag color="warning">属主转让：接受后你将成为属主</Tag>}
              </Space>}
              description={
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  邀请于 {new Date(inv.created_at).toLocaleString()}
                  {inv.expired ? ' · 已过期（接受会提示失败）' : ` · ${new Date(inv.expires_at).toLocaleString()} 过期`}
                </Typography.Text>
              }
            />
          </List.Item>
        )}
      />
    </Card>
  )
}
