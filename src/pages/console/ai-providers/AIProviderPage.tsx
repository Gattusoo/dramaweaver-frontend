import { ArrowDownOutlined, PlusOutlined, SwapOutlined } from '@ant-design/icons'
import { Alert, App, Button, Empty, Modal, Skeleton } from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getErrorMessage } from '@/api/client'
import { aiProviderApi, gatewayApi } from '@/api/resources'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import { useCredentialedProviderIds } from '@/hooks/useCredentialedProviderIds'
import { useAuthStore } from '@/stores/authStore'
import { providerTypeColor } from '@/theme/tokens'
import type { AIProvider, ProviderType } from '@/types/models'
import { PROVIDER_TYPE_LABEL, PROVIDER_TYPES } from '@/utils/labels'
import { ProviderCard } from './ProviderCard'
import { ProviderFormModal } from './ProviderFormModal'
import { ProviderModelDrawer } from './ProviderModelDrawer'
import './providers.css'

/**
 * AI 供应商：借鉴 OpenRouter、Portkey 的网关控制台。
 * 按类型分组，每组以「降级链」展示（priority 从小到大，首选在上，熔断/超时自动顺延到下一个），
 * 卡片上直接给出实时成功率、延迟、负载；右侧是近 24 小时的降级记录。
 */
export default function AIProviderPage() {
  const { message, modal } = App.useApp()
  const user = useAuthStore((s) => s.user)
  const isAdmin = Boolean(user?.is_platform_admin)
  const [tab, setTab] = useState<ProviderType>('LLM')
  const [editing, setEditing] = useState<AIProvider | 'new' | null>(null)
  const [managing, setManaging] = useState<AIProvider | null>(null)
  const [testingId, setTestingId] = useState<number>()
  const [togglingId, setTogglingId] = useState<number>()
  const { data: providers = [], loading, refresh } = useRequest(() => aiProviderApi.list())
  const credentialedProviderIds = useCredentialedProviderIds()
  // 状态看板是管理员端点：普通用户请求会 403，只在管理员视图轮询
  const { data: status } = useRequest(
    () => (isAdmin ? gatewayApi.status() : Promise.resolve(undefined)),
    [isAdmin],
    isAdmin ? { pollInterval: 30_000 } : {},
  )

  const list = providers.filter((p) => p.provider_type === tab).sort((a, b) => a.priority - b.priority)
  // 管理弹窗持有 provider 快照；批量操作后 refresh 会换新对象，必须按 id 取最新引用（否则表格状态不更新）
  const managingProvider = managing ? (providers.find((p) => p.id === managing.id) ?? managing) : null
  // 降级链只算启用的供应商；停用的排在最后
  const chain = [...list.filter((p) => p.is_active), ...list.filter((p) => !p.is_active)]
  const liveOf = (p: AIProvider) => status?.providers.find((s) => s.id === p.id)
  // 普通用户看不到健康状态：启用行不给健康徽标，停用行仍显示 INACTIVE
  const circuitOf = (p: AIProvider) => (!p.is_active ? 'INACTIVE' : isAdmin ? (liveOf(p)?.state ?? 'CLOSED') : undefined)
  // provider 配置/启停：admin 或 custom 属主；模型管理（发现/批量/测试）后端 IsAdminOnly——custom 属主按钮置灰（design D2 Q6）
  const canManage = (p: AIProvider) => isAdmin || (p.visibility === 'custom' && p.created_by === user?.id)
  const canUseModelAdmin = isAdmin
  const nameOf = (id: number | null) => (id == null ? '无可用供应商' : (providers.find((p) => p.id === id)?.name ?? `#${id}`))
  const events = (status?.failover_events_24h ?? [])
    .filter((e) => providers.find((p) => p.id === e.from)?.provider_type === tab)
    .sort((a, b) => b.time - a.time)

  const summary = (t: ProviderType) => {
    const all = providers.filter((p) => p.provider_type === t)
    const active = all.filter((p) => p.is_active)
    const open = active.filter((p) => liveOf(p)?.state === 'OPEN').length
    return { total: all.length, active: active.length, open }
  }

  const test = async (p: AIProvider, modelId?: number) => {
    setTestingId(p.id)
    try {
      const res = await aiProviderApi.test(p.id, modelId ? { model_id: modelId } : {})
      if (res.requires_confirm) {
        // IMAGE/VIDEO 测试会真实计费：确认后带 confirm_cost:true 重发（design D2 Q5）
        modal.confirm({
          title: '测试会产生真实调用费用',
          content: `${p.name} 的 IMAGE/VIDEO 测试会向供应商发起一次真实调用并产生费用，确认继续？`,
          okText: '继续测试',
          cancelText: '取消',
          onOk: async () => {
            setTestingId(p.id)
            try {
              const retry = await aiProviderApi.test(p.id, { model_id: modelId, confirm_cost: true })
              showTestResult(p, retry)
            } catch (e) {
              message.error(getErrorMessage(e, '连接测试失败'))
            } finally {
              setTestingId(undefined)
            }
          },
        })
        return
      }
      showTestResult(p, res)
    } catch (e) {
      message.error(getErrorMessage(e, '连接测试失败'))
    } finally {
      setTestingId(undefined)
    }
  }

  const showTestResult = (p: AIProvider, res: Awaited<ReturnType<typeof aiProviderApi.test>>) => {
    if (res.success) {
      const echo = [
        res.model_name && `模型 ${res.model_name}`,
        res.api_protocol && `协议 ${res.api_protocol}`,
        res.model_type && `类型 ${res.model_type}`,
        `延迟 ${res.latency_ms} ms`,
      ].filter(Boolean).join(' · ')
      modal.success({ title: `${p.name} 连接成功`, content: echo || `延迟 ${res.latency_ms} ms` })
      return
    }
    if (res.error?.startsWith('no_model_for_provider_type')) {
      modal.warning({
        title: '没有与默认类型匹配的启用模型',
        content: (
          <div>
            <p style={{ marginBottom: 12 }}>请打开「模型管理」添加模型，或启用至少一个匹配供应商类型的模型。</p>
            <Button size="small" type="primary" onClick={() => { Modal.destroyAll(); setManaging(p) }}>模型管理</Button>
          </div>
        ),
      })
      return
    }
    modal.error({ title: `${p.name} 连接失败`, content: res.error ?? '未知错误' })
  }

  const remove = (p: AIProvider) => {
    modal.confirm({
      title: `删除供应商「${p.name}」？`,
      content: '删除后引用该供应商模型的配方与短剧需要重新选择模型，历史调用记录保留。',
      okText: '删除',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await aiProviderApi.remove(p.id)
          message.success(`已删除「${p.name}」`)
          await refresh(true)
        } catch (e) {
          message.error(getErrorMessage(e, '删除失败'))
        }
      },
    })
  }

  const toggle = async (p: AIProvider, active: boolean) => {
    setTogglingId(p.id)
    try {
      await aiProviderApi.update(p.id, { is_active: active })
      message.success(`${p.name} 已${active ? '启用' : '停用'}`)
      await refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '操作失败'))
    } finally {
      setTogglingId(undefined)
    }
  }

  return (
    <>
      <PageHeader
        title="AI 供应商"
        subtitle={
          isAdmin
            ? '网关按 priority 调度，熔断或超时时自动降级到下一个供应商'
            : '平台目录只读；接入自定义供应商后，到「我的凭证」添加 API Key'
        }
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing('new')}>
            {isAdmin ? '新增供应商' : '接入自定义供应商'}
          </Button>
        }
      />

      {!isAdmin && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          title="平台供应商由管理员维护"
          description={
            <span>
              你可以只读查看平台目录，或接入自己的 custom 供应商（仅公网 HTTPS）。API Key 不在这里填写，请到{' '}
              <Link to="/settings/credentials">我的凭证</Link> 添加；每个供应商一条凭证。
            </span>
          }
        />
      )}

      <div className="sp-prov-types" role="group" aria-label="供应商类型">
        {PROVIDER_TYPES.map((t) => {
          const s = summary(t)
          return (
            <button
              key={t}
              type="button"
              className={`sp-prov-type${tab === t ? ' is-active' : ''}`}
              style={{ '--sp-type': providerTypeColor[t] } as React.CSSProperties}
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
            >
              <span className="sp-prov-type__code">{t}</span>
              <span className="sp-prov-type__label">{PROVIDER_TYPE_LABEL[t]}</span>
              <span className="sp-prov-type__stat sp-num">
                <strong>{s.active}</strong> / {s.total} 启用
                {s.open > 0 && <span className="sp-prov-type__alert">{s.open} 个熔断</span>}
              </span>
            </button>
          )
        })}
      </div>

      <div className={`sp-prov-layout${isAdmin ? '' : ' is-single'}`}>
        <section className="sp-panel" aria-label={`${tab} 降级链`}>
          <header className="sp-prov-section__head">
            <h2>降级链</h2>
            <span className="sp-muted">请求先发给 1 号，失败或熔断时依次顺延</span>
          </header>
          {loading && providers.length === 0 ? (
            <Skeleton active paragraph={{ rows: 6 }} />
          ) : chain.length === 0 ? (
            <EmptyState title={`还没有 ${PROVIDER_TYPE_LABEL[tab]} 供应商`} description="接入至少一个供应商后，流水线才能调用这类能力" actionText={isAdmin ? '新增供应商' : '接入自定义供应商'} onAction={() => setEditing('new')} />
          ) : (
            <ol className="sp-prov-chain">
              {chain.map((p, i) => (
                <li key={p.id}>
                  {i > 0 && p.is_active && (
                    <div className="sp-prov-chain__arrow" aria-hidden="true">
                      <ArrowDownOutlined /> 失败时降级
                    </div>
                  )}
                  {!p.is_active && i > 0 && chain[i - 1]?.is_active && <div className="sp-prov-chain__divider">已停用，不参与调度</div>}
                  <ProviderCard
                    provider={p}
                    rank={i + 1}
                    circuit={circuitOf(p)}
                    live={liveOf(p)}
                    canManage={canManage(p)}
                    canUseModelAdmin={canUseModelAdmin}
                    hasCredential={p.visibility === 'custom' ? credentialedProviderIds?.has(p.id) : undefined}
                    testing={testingId === p.id}
                    toggling={togglingId === p.id}
                    onEdit={setEditing}
                    onTest={(p, modelId) => { void test(p, modelId) }}
                    onToggle={(p, active) => { void toggle(p, active) }}
                    onManage={setManaging}
                    onDelete={remove}
                  />
                </li>
              ))}
            </ol>
          )}
        </section>

        {isAdmin && (
          <aside className="sp-panel sp-prov-events" aria-label="近 24 小时降级记录">
            <header className="sp-prov-section__head">
              <h2>近 24 小时降级</h2>
              <Link to="/dashboard/provider">健康看板</Link>
            </header>
            {events.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有发生降级，调度一切正常" />
            ) : (
              <ol className="sp-prov-events__list">
                {events.slice(0, 20).map((e, i) => (
                  <li key={i}>
                    <span className="sp-prov-events__icon" aria-hidden="true">
                      <SwapOutlined />
                    </span>
                    <div>
                      <div className="sp-prov-events__route">
                        {nameOf(e.from)} → {nameOf(e.to)}
                      </div>
                      <div className="sp-prov-events__meta">
                        <span className="sp-num">{dayjs.unix(e.time).format('HH:mm:ss')}</span> · {e.reason}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </aside>
        )}
      </div>

      <ProviderFormModal
        target={editing}
        defaultType={tab}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          void refresh(true)
        }}
      />
      {managingProvider && (
        <ProviderModelDrawer
          provider={managingProvider}
          onClose={() => setManaging(null)}
          onChanged={() => refresh(true)}
        />
      )}
    </>
  )
}
