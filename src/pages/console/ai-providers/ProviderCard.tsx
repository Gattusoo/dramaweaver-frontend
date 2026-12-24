import { ApiOutlined, DeleteOutlined, SettingOutlined, UnorderedListOutlined } from '@ant-design/icons'
import { Button, Select, Switch, Tooltip } from 'antd'
import { useEffect, useState } from 'react'
import { FailoverSourceTag } from '@/components/billing/FailoverSourceTag'
import { StatusBadge } from '@/components/ui/StatusBadge'
import type { ProviderStatus } from '@/types/api'
import type { AIProvider } from '@/types/models'
import { formatMoney } from '@/utils/labels'
import { modelBadges } from '@/utils/modelBadges'

export interface ProviderCardProps {
  provider: AIProvider
  /** 在降级链中的位置（1 = 首选） */
  rank: number
  /** 管理员视图才有健康状态；普通用户不请求状态端点 */
  circuit?: string | undefined
  live?: ProviderStatus | undefined
  /** 管理员可管理全部；普通用户只能管理自己创建的 custom 行 */
  canManage: boolean
  /** 模型管理（发现/批量/测试）后端 IsAdminOnly：custom 属主按钮置灰（design D2 Q6） */
  canUseModelAdmin: boolean
  /** custom 行：当前用户是否有启用中的凭证；undefined = 未知 */
  hasCredential?: boolean | undefined
  testing: boolean
  toggling: boolean
  onEdit: (p: AIProvider) => void
  /** modelId 缺省 = 自动（后端选 provider.provider_type 第一个 active 模型） */
  onTest: (p: AIProvider, modelId?: number) => void
  onToggle: (p: AIProvider, active: boolean) => void
  /** 统一模型工作台：发现/导入/启停/删除/冲突处理 */
  onManage: (p: AIProvider) => void
  onDelete: (p: AIProvider) => void
}

const pct = (n: number) => `${(n * 100).toFixed(n >= 0.995 ? 0 : 1)}%`
const AUTO_MODEL_ID = 0

/** 降级链上的一个节点：优先级序号 + 名称/适配器 + 实时指标 + 模型 + 限流 + 操作 */
export function ProviderCard({ provider: p, rank, circuit, live, canManage, canUseModelAdmin, hasCredential, testing, toggling, onEdit, onTest, onToggle, onManage, onDelete }: ProviderCardProps) {
  const [testModelId, setTestModelId] = useState<number>()
  // 模型被停用/删除后，本地下拉选择不能继续指向失效 id（后端按 is_active 查询会 400 model_not_found）
  useEffect(() => {
    if (testModelId === undefined) return
    // oxlint-disable-next-line react/set-state-in-effect -- 模型被停用/删除后清掉失效的下拉选择，避免按失效 id 提交 400
    if (!p.models.some((m) => m.id === testModelId && m.is_active !== false)) setTestModelId(undefined)
  }, [p.models, testModelId])
  const s = live?.stats
  const rl = live?.rate_limit
  const rpmLoad = rl?.max_rpm ? Math.min(1, rl.current_rpm / rl.max_rpm) : 0
  const metrics = [
    { label: '成功率', value: s ? pct(s.success_rate) : '—', tone: s && s.success_rate < 0.95 ? 'warn' : undefined },
    { label: '平均延迟', value: s ? `${Math.round(s.avg_latency_ms)} ms` : '—' },
    { label: '调用', value: s ? s.total_calls.toLocaleString('zh-CN') : '—' },
    { label: '费用', value: s ? formatMoney(s.total_cost) : '—' },
  ]

  // presence-card 语义：降级链首选且启用时描边高亮为「当前主用」
  const isPrimary = rank === 1 && p.is_active
  return (
    <article className={`sp-prov${isPrimary ? ' is-primary' : ''}${p.is_active ? '' : ' is-off'}`} aria-label={`${p.name}，优先级 ${p.priority}`}>
      <div className="sp-prov__rank" aria-hidden="true">
        <span className="sp-num">{rank}</span>
      </div>
      <div className="sp-prov__main">
        <header className="sp-prov__head">
          <div className="sp-prov__title">
            <h3>{p.name}</h3>
            {p.adapter_type && <span className="sp-mono sp-prov__adapter">{p.adapter_type}</span>}
            <FailoverSourceTag provider={p} hasCredential={hasCredential} />
            {rank === 1 && p.is_active && <span className="sp-prov__primary">首选</span>}
          </div>
          {circuit && <StatusBadge status={circuit} />}
          {canManage ? (
            <Switch size="small" checked={p.is_active} loading={toggling} onChange={(c) => onToggle(p, c)} aria-label={`${p.is_active ? '停用' : '启用'} ${p.name}`} />
          ) : (
            <span className="sp-muted">只读</span>
          )}
        </header>
        <div className="sp-prov__url sp-mono">{p.base_url}</div>

        <dl className="sp-prov__metrics">
          {metrics.map((m) => (
            <div key={m.label} className={m.tone === 'warn' ? 'is-warn' : undefined}>
              <dt>{m.label}</dt>
              <dd className="sp-num">{m.value}</dd>
            </div>
          ))}
        </dl>

        <div className="sp-prov__row">
          <span className="sp-prov__key">模型</span>
          <span className="sp-prov__models">
            {p.models.length ? (
              p.models.map((m) => {
                const badges = modelBadges(m, { showType: m.model_type !== p.provider_type })
                return (
                  <span key={m.id} className={`sp-prov__model${m.is_active === false ? ' is-off' : ''}`}>
                    <span className="sp-prov__model-name">{m.display_name || m.model_name}</span>
                    {badges.map((badge) => (
                      <span
                        key={badge.kind}
                        className={`sp-prov__badge is-${badge.kind}`}
                        title={badge.kind === 'free' ? '供应商侧不收费' : undefined}
                      >
                        {badge.label}
                      </span>
                    ))}
                  </span>
                )
              })
            ) : (
              <span className="sp-muted">未配置模型</span>
            )}
          </span>
        </div>
        <div className="sp-prov__row">
          <span className="sp-prov__key">限流</span>
          <span className="sp-num sp-prov__limits">
            {p.rate_limit.max_rpm ?? '∞'} rpm · 并发 {p.rate_limit.max_concurrent ?? '∞'} · 超时 {p.timeout_seconds}s · 重试 {p.retry_count}
          </span>
          {rl?.max_rpm ? (
            <Tooltip title={`当前 ${rl.current_rpm} / ${rl.max_rpm} rpm`}>
              <span className={`sp-prov__load${rpmLoad >= 0.8 ? ' is-hot' : ''}`} role="img" aria-label={`当前负载 ${Math.round(rpmLoad * 100)}%`}>
                <span style={{ width: `${rpmLoad * 100}%` }} />
              </span>
            </Tooltip>
          ) : null}
        </div>

        <footer className="sp-prov__foot">
          {canManage ? (
            <>
              <Button size="small" icon={<SettingOutlined />} onClick={() => onEdit(p)}>
                配置
              </Button>
              <Tooltip title={canUseModelAdmin ? undefined : '自助管理待后端开放（后端 tasks 5.6 另立 change）'}>
                <span className="sp-prov__gate">
                  <Button size="small" icon={<UnorderedListOutlined />} disabled={!canUseModelAdmin} onClick={() => onManage(p)}>
                    模型管理
                  </Button>
                </span>
              </Tooltip>
              <span className="sp-prov__test-combo">
                <Tooltip title={canUseModelAdmin ? undefined : '自助测试待后端开放（后端 tasks 5.6 另立 change）'}>
                  <Select
                    size="small"
                    value={testModelId ?? AUTO_MODEL_ID}
                    onChange={(v) => setTestModelId(v === AUTO_MODEL_ID ? undefined : v)}
                    allowClear
                    placeholder="自动（默认）"
                    style={{ minWidth: 110, maxWidth: 150 }}
                    disabled={!canUseModelAdmin || !p.is_active}
                    options={[
                      { value: AUTO_MODEL_ID, label: '自动（默认）' },
                      ...p.models.filter((m) => m.is_active).map((m) => ({ value: m.id, label: m.display_name || m.model_name })),
                    ]}
                    aria-label={`选择 ${p.name} 的测试模型`}
                  />
                </Tooltip>
                <Tooltip title={canUseModelAdmin ? undefined : '自助测试待后端开放（后端 tasks 5.6 另立 change）'}>
                  <span className="sp-prov__gate">
                    <Button size="small" icon={<ApiOutlined />} loading={testing} disabled={!canUseModelAdmin || !p.is_active} onClick={() => onTest(p, testModelId)}>
                      测试连接
                    </Button>
                  </span>
                </Tooltip>
              </span>
              <Tooltip title="删除供应商">
                <Button size="small" danger type="text" icon={<DeleteOutlined />} aria-label={`删除供应商 ${p.name}`} onClick={() => onDelete(p)} />
              </Tooltip>
            </>
          ) : (
            <span className="sp-muted">
              平台目录只读；需要自定义供应商请点右上角「接入自定义供应商」，Key 在「我的凭证」维护
            </span>
          )}
        </footer>
      </div>
    </article>
  )
}
