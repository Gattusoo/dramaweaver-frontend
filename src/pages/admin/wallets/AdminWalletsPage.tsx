import { ReloadOutlined, WalletOutlined } from '@ant-design/icons'
import {
  Alert,
  App,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { isAxiosError } from 'axios'
import { useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { walletApi } from '@/api/wallet'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { Wallet, WalletEntry, WalletAdjustPayload } from '@/types/models'
import {
  formatCentsYuan,
  formatDateTime,
  formatPoints,
  WALLET_ENTRY_TYPE_LABEL,
} from '@/utils/labels'

/** 平台管理员钱包管理：列表 + 余额调整（写 adjust 流水与审计）。 */
export default function AdminWalletsPage() {
  const user = useAuthStore((s) => s.user)
  if (!user) {
    return (
      <>
        <PageHeader title="钱包管理" subtitle="平台管理员发放与调整用户积分" />
        <Alert type="info" showIcon title="请先登录" />
      </>
    )
  }
  if (!user.is_platform_admin) {
    return (
      <>
        <PageHeader title="钱包管理" />
        <Alert
          type="warning"
          showIcon
          title="仅平台管理员可访问"
          description="该页面需要平台管理员标记；普通用户访问管理员钱包端点会得到 403，不会显示为空表。"
        />
      </>
    )
  }
  return <WalletAdmin key={user.id} />
}

const entrySummary = (e: WalletEntry) => {
  const sign = e.amount > 0 ? '+' : ''
  return `${WALLET_ENTRY_TYPE_LABEL[e.type] ?? e.type} ${sign}${formatCentsYuan(e.amount)}`
}

function WalletAdmin() {
  const { message } = App.useApp()
  const [form] = Form.useForm<WalletAdjustPayload>()
  const [target, setTarget] = useState<Wallet | null>(null)
  const [busy, setBusy] = useState(false)
  const { data: wallets = [], loading, error, refresh } = useRequest(() => walletApi.adminList(), [])

  const forbidden = isAxiosError(error) && error.response?.status === 403
  const loadError = forbidden
    ? '无权限：仅平台管理员可查看钱包（服务端返回 403）'
    : getErrorMessage(error, '钱包列表加载失败')

  const openAdjust = (w: Wallet) => {
    form.resetFields()
    setTarget(w)
  }

  const submit = async (values: WalletAdjustPayload) => {
    if (!target?.user || busy) return
    setBusy(true)
    try {
      const result = await walletApi.adjust(target.user, {
        amount: values.amount,
        note: values.note.trim(),
      })
      message.success(
        `已调整「${target.username ?? `#${target.user}`}」余额：${formatCentsYuan(result.balance_after)}（${formatPoints(result.balance_after)}）`,
      )
      setTarget(null)
      form.resetFields()
      await refresh(true)
    } catch (e) {
      if (isAxiosError(e) && e.response?.status === 403) {
        message.error('无权限：仅平台管理员可调整钱包')
      } else {
        message.error(getErrorMessage(e, '余额调整失败'))
      }
    } finally {
      setBusy(false)
    }
  }

  const columns: ColumnsType<Wallet> = [
    {
      title: '用户',
      key: 'user',
      render: (_, w) => (
        <span>
          <span style={{ fontWeight: 600 }}>{w.username ?? '—'}</span>
          <span className="sp-mono sp-muted" style={{ marginLeft: 6, fontSize: 12 }}>
            #{w.user}
          </span>
        </span>
      ),
    },
    {
      title: '余额',
      dataIndex: 'balance',
      align: 'right',
      width: 190,
      render: (v: number) => (
        <span>
          <span className="sp-num" style={{ fontWeight: 600 }}>
            {formatCentsYuan(v)}
          </span>
          <span className="sp-muted sp-num" style={{ marginLeft: 6, fontSize: 12 }}>
            {formatPoints(v)}
          </span>
        </span>
      ),
    },
    {
      title: '近期流水',
      key: 'entries',
      width: 300,
      render: (_, w) => {
        const recent = [...w.entries].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 3)
        if (!recent.length) return <span className="sp-muted">暂无流水</span>
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {recent.map((e) => (
              <span key={e.id} className="sp-muted" style={{ fontSize: 12 }}>
                <span className="sp-num">{formatDateTime(e.created_at)}</span> · {entrySummary(e)}
              </span>
            ))}
            {w.entries.length > 3 && <span className="sp-muted" style={{ fontSize: 12 }}>共 {w.entries.length} 条</span>}
          </div>
        )
      },
    },
    {
      title: '最近变动',
      dataIndex: 'updated_at',
      width: 150,
      render: (v: string) => <span className="sp-num">{formatDateTime(v)}</span>,
    },
    {
      title: '操作',
      key: 'action',
      width: 110,
      render: (_, w) => (
        <Button size="small" icon={<WalletOutlined />} onClick={() => openAdjust(w)}>
          调整余额
        </Button>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="钱包管理"
        subtitle="查看用户余额与流水，发放/扣减积分（整数分）"
        extra={
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void refresh()}>
            刷新
          </Button>
        }
      />
      <div className="sp-distribution-stack">
        <Alert
          type="info"
          showIcon
          title="列表只包含已创建钱包的用户"
          description="注册赠金或访问过钱包页后才会创建钱包；未出现的用户可让对方先登录一次钱包页。adjust 会写一条只追加流水与一条 wallet_adjust 审计日志，不可撤销。"
        />
        {error !== undefined && (
          <Alert
            type="error"
            showIcon
            title={loadError}
            action={
              !forbidden ? (
                <Button size="small" onClick={() => void refresh()}>
                  重试
                </Button>
              ) : undefined
            }
          />
        )}
        <Card title={`钱包（${wallets.length}）`}>
          <Table<Wallet>
            rowKey="id"
            size="small"
            loading={loading}
            columns={columns}
            dataSource={wallets}
            scroll={{ x: 900 }}
            pagination={wallets.length > 20 ? { pageSize: 20, showSizeChanger: false } : false}
            expandable={{
              expandedRowRender: (w) => <AdminEntryTable entries={w.entries} />,
              rowExpandable: (w) => w.entries.length > 0,
            }}
            locale={{ emptyText: forbidden ? '无权查看（403）' : '暂无已创建的钱包' }}
          />
        </Card>
      </div>

      <Modal
        title={target ? `调整「${target.username ?? `#${target.user}`}」的钱包` : '调整钱包'}
        open={target !== null}
        onCancel={() => setTarget(null)}
        footer={null}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          当前余额：{formatCentsYuan(target?.balance ?? 0)}（{formatPoints(target?.balance ?? 0)}）。提交会写入一条
          <span className="sp-mono"> adjust </span>流水与一条 <span className="sp-mono">wallet_adjust</span> 审计日志，不可撤销。
        </Typography.Paragraph>
        <Form form={form} layout="vertical" onFinish={(values: WalletAdjustPayload) => { void submit(values) }} preserve={false}>
          <Form.Item
            name="amount"
            label="调整额（分，可正可负）"
            rules={[
              { required: true, message: '请输入调整额' },
              {
                validator: (_, value?: number) => {
                  if (value === undefined || value === null) return Promise.resolve()
                  if (!Number.isSafeInteger(value)) return Promise.reject(new Error('调整额必须是整数分'))
                  if (value === 0) return Promise.reject(new Error('调整额不可为 0'))
                  return Promise.resolve()
                },
              },
            ]}
            extra="正数加余额、负数扣余额；1 元 = 100 分。例如 +1000 = 发放 ¥10.00。"
          >
            <InputNumber<number> style={{ width: '100%' }} precision={0} step={100} placeholder="例如：1000 或 -500" />
          </Form.Item>
          <Form.Item
            name="note"
            label="调整原因"
            rules={[
              { required: true, whitespace: true, message: '请填写调整原因' },
              { max: 200, message: '调整原因最多 200 字' },
            ]}
          >
            <Input.TextArea rows={3} maxLength={200} showCount placeholder="例如：活动发放 / 退款补偿" />
          </Form.Item>
          <Space>
            <Button type="primary" htmlType="submit" loading={busy} disabled={!target?.user}>
              确认调整
            </Button>
            <Button onClick={() => setTarget(null)} disabled={busy}>
              取消
            </Button>
          </Space>
        </Form>
      </Modal>
    </>
  )
}

function AdminEntryTable({ entries }: { entries: WalletEntry[] }) {
  const sorted = [...entries].sort((a, b) => b.created_at.localeCompare(a.created_at))
  return (
    <Table<WalletEntry>
      rowKey="id"
      size="small"
      pagination={false}
      dataSource={sorted.slice(0, 20)}
      columns={[
        { title: '时间', dataIndex: 'created_at', width: 150, render: (v: string) => <span className="sp-num">{formatDateTime(v)}</span> },
        {
          title: '类型',
          dataIndex: 'type',
          width: 120,
          render: (v: WalletEntry['type']) => <Tag>{WALLET_ENTRY_TYPE_LABEL[v] ?? v}</Tag>,
        },
        {
          title: '金额',
          dataIndex: 'amount',
          width: 150,
          align: 'right',
          render: (v: number) => (
            <span className="sp-num" style={{ color: v < 0 ? 'var(--ant-color-error)' : 'var(--ant-color-success)' }}>
              {v > 0 ? '+' : ''}
              {formatCentsYuan(v)}
            </span>
          ),
        },
        {
          title: '余额快照',
          dataIndex: 'balance_after',
          width: 120,
          align: 'right',
          render: (v: number) => <span className="sp-num">{formatCentsYuan(v)}</span>,
        },
        {
          title: '引用 / 备注',
          key: 'ref',
          render: (_, e) => (
            <span className="sp-muted" style={{ fontSize: 12 }}>
              {e.ref_kind ? `${e.ref_kind}#${e.ref_id}` : ''} {e.note || ''}
            </span>
          ),
        },
      ]}
      locale={{ emptyText: '暂无流水' }}
    />
  )
}