import { ReloadOutlined, WalletOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Empty, Skeleton, Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useEffect, useMemo } from 'react'
import { getErrorMessage } from '@/api/client'
import { walletApi } from '@/api/wallet'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import { useAuthModalStore } from '@/stores/authModalStore'
import { useAuthStore } from '@/stores/authStore'
import type { Wallet, WalletEntry, WalletEntryType } from '@/types/models'
import {
  formatCentsYuan,
  formatDateTime,
  formatPoints,
  WALLET_ENTRY_STATUS_LABEL,
  WALLET_ENTRY_TYPE_LABEL,
} from '@/utils/labels'
import './wallet.css'

const TYPE_COLOR: Record<WalletEntryType, string | undefined> = {
  grant: 'green',
  hold: 'orange',
  settle: 'blue',
  refund: 'cyan',
  adjust: 'purple',
  fee: 'red',
  meter: undefined,
}

/** 未登录访问 /wallet：走全局按需登录浮层（与导航一致），登录后自动加载钱包。 */
function WalletGuest() {
  const openAuth = useAuthModalStore((s) => s.openModal)
  useEffect(() => {
    openAuth('scan', '/settings?tab=wallet')
  }, [openAuth])
  return (
    <>
      <PageHeader title="钱包" subtitle="登录后查看积分余额与流水" />
      <Card>
        <Empty description="登录后可查看积分余额与只追加流水">
          <Button type="primary" icon={<WalletOutlined />} onClick={() => openAuth('scan', '/settings?tab=wallet')}>
            登录
          </Button>
        </Empty>
      </Card>
    </>
  )
}

export default function WalletPage() {
  const token = useAuthStore((s) => s.token)
  if (!token) return <WalletGuest />
  return <WalletView />
}

function WalletView() {
  const token = useAuthStore((s) => s.token)
  const { data, loading, error, refresh } = useRequest(() => walletApi.my(), [token])

  const entries = useMemo(
    () => [...(data?.entries ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [data],
  )
  // 冻结中 = 未结算 hold 的绝对值；余额本身已扣除预扣，单独展示避免用户误解可用余额
  const frozen = entries
    .filter((e) => e.type === 'hold' && e.status === 'ACTIVE')
    .reduce((sum, e) => sum + Math.abs(e.amount), 0)

  return (
    <>
      <PageHeader
        title="钱包"
        subtitle="积分余额与只追加流水（1 元 = 100 分；扣费以整数分计）"
        extra={
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void refresh()}>
            刷新
          </Button>
        }
      />
      {error !== undefined && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          title="钱包加载失败"
          description={getErrorMessage(error, '网络异常，请稍后重试')}
          action={
            <Button size="small" onClick={() => void refresh()}>
              重试
            </Button>
          }
        />
      )}
      {loading && !data ? (
        <Card>
          <Skeleton active paragraph={{ rows: 4 }} />
        </Card>
      ) : data ? (
        <WalletBody wallet={data} entries={entries} frozen={frozen} />
      ) : null}
    </>
  )
}

function WalletBody({ wallet, entries, frozen }: { wallet: Wallet; entries: WalletEntry[]; frozen: number }) {
  const total = wallet.balance + frozen
  const frozenPct = total > 0 ? Math.min(100, (frozen / total) * 100) : 0

  const columns: ColumnsType<WalletEntry> = [
    {
      title: '时间',
      dataIndex: 'created_at',
      width: 150,
      render: (v: string) => <span className="sp-num">{formatDateTime(v)}</span>,
    },
    {
      title: '类型',
      dataIndex: 'type',
      width: 150,
      render: (v: WalletEntryType, e) => (
        <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
          <Tag {...(TYPE_COLOR[v] !== undefined ? { color: TYPE_COLOR[v] } : {})} style={{ marginInlineEnd: 0 }}>
            {WALLET_ENTRY_TYPE_LABEL[v] ?? v}
          </Tag>
          {e.type === 'hold' && (
            <Tag {...(e.status === 'ACTIVE' ? { color: 'warning' } : {})} style={{ marginInlineEnd: 0 }}>
              {WALLET_ENTRY_STATUS_LABEL[e.status] ?? e.status}
            </Tag>
          )}
        </span>
      ),
    },
    {
      title: '金额',
      dataIndex: 'amount',
      width: 190,
      align: 'right',
      render: (amount: number) => (
        <span>
          <span
            className="sp-num"
            style={{ color: amount < 0 ? 'var(--ant-color-error)' : 'var(--ant-color-success)', fontWeight: 600 }}
          >
            {amount > 0 ? '+' : ''}
            {formatCentsYuan(amount)}
          </span>
          <span className="sp-muted sp-num" style={{ marginLeft: 6, fontSize: 12 }}>
            {formatPoints(amount)}
          </span>
        </span>
      ),
    },
    {
      title: '余额快照',
      dataIndex: 'balance_after',
      width: 160,
      align: 'right',
      render: (v: number) => (
        <span>
          <span className="sp-num">{formatCentsYuan(v)}</span>
          <span className="sp-muted sp-num" style={{ marginLeft: 6, fontSize: 12 }}>
            {formatPoints(v)}
          </span>
        </span>
      ),
    },
    {
      title: '引用 / 备注',
      key: 'ref',
      render: (_, e) => (
        <div>
          {e.ref_kind || e.ref_id ? (
            <div className="sp-mono" style={{ fontSize: 12 }}>
              {e.ref_kind || '—'}
              {e.ref_id ? `#${e.ref_id}` : ''}
            </div>
          ) : null}
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {e.note || '—'}
          </Typography.Text>
          {e.expires_at && e.status === 'ACTIVE' && (
            <div className="sp-muted" style={{ fontSize: 12 }}>
              冻结至 {formatDateTime(e.expires_at)}
            </div>
          )}
        </div>
      ),
    },
  ]

  return (
    <div className="sp-wallet">
      {/* 账本主卡：余额 + 冻结额度可视条，一眼看清钱在哪 */}
      <section className="sp-wallet__ledger">
        <div className="sp-wallet__balance-block">
          <div className="sp-wallet__balance-label">可用余额</div>
          <div className="sp-wallet__balance-value sp-num">{formatCentsYuan(wallet.balance)}</div>
          <div className="sp-wallet__balance-points sp-muted">{formatPoints(wallet.balance)}</div>
        </div>
        {frozen > 0 && (
          <div className="sp-wallet__frozen-block">
            <div className="sp-wallet__frozen-head">
              <span>冻结中 <span className="sp-num">{formatPoints(frozen)}</span></span>
              <span className="sp-muted">预扣待结算</span>
            </div>
            <div className="sp-wallet__frozen-bar" role="img" aria-label={`冻结占总额度 ${frozenPct.toFixed(1)}%`}>
              <i style={{ width: `${frozenPct}%` }} />
            </div>
            <div className="sp-wallet__frozen-note sp-muted">任务结束后按实际结算退回差额</div>
          </div>
        )}
        <div className="sp-wallet__recharge-note">
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            暂未接入在线充值，余额由平台管理员发放或调整。流水只追加，任何变动都可核对。
          </Typography.Text>
        </div>
      </section>

      <Card title="流水" extra={<span className="sp-muted">共 {entries.length} 条</span>}>
        <Table<WalletEntry>
          rowKey="id"
          size="small"
          columns={columns}
          dataSource={entries}
          scroll={{ x: 880 }}
          pagination={entries.length > 20 ? { pageSize: 20, showSizeChanger: false, showTotal: (t) => `共 ${t} 条` } : false}
          locale={{
            emptyText: (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无流水">
                <span className="sp-muted">发放、消费或调整积分后会出现在这里</span>
              </Empty>
            ),
          }}
        />
      </Card>
    </div>
  )
}
