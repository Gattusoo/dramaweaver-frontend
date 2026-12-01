import { CheckCircleOutlined, ClockCircleOutlined, ExclamationCircleOutlined, EyeOutlined, MinusCircleOutlined, RightOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { App, Button, Space, Tag } from 'antd'
import { isAxiosError } from 'axios'
import { useEffect, useState } from 'react'
import { assistantApi } from '@/api/assistant'
import { getErrorMessage } from '@/api/client'
import { assetApi } from '@/api/plays'
import type { AssistantProposal, ProposalStatus } from '@/types/assistant'
import { ProposalPreviewModal } from './ProposalPreviewModal'
import {
  canRedo, FIELD_LABEL, fieldText, GENERATION_ACTION_LABEL, HIDDEN_FIELDS, IMPACT_TYPE_LABEL,
  PROPOSAL_KIND_LABEL, PROPOSAL_STATUS_META, proposalShape,
} from './labels'
import { TextDiff } from './TextDiff'

export interface ProposalCardProps {
  proposal: AssistantProposal
  /** 写入门禁：null 表示可应用，否则为不可应用原因（直接展示，不只放 tooltip） */
  blockedReason: string | null
  /** 无写权限时隐藏操作按钮 */
  canWrite: boolean
  onChange: (p: AssistantProposal) => void
  /** 应用成功后通知宿主页面刷新 */
  onApplied?: (p: AssistantProposal, redo: boolean) => void
  /** 过期提案：让助手基于最新版本重新生成 */
  onRegenerate: (p: AssistantProposal) => void
  onAnnounce: (text: string) => void
  /** compact：对话里的摘要卡，只能跳到工作区审阅；full：工作区里的完整卡，diff 不限高 */
  variant?: 'compact' | 'full'
  /** compact 卡点击「在工作区审阅」 */
  onOpen?: (p: AssistantProposal) => void
  /** 工作区当前选中的提案（compact 卡高亮） */
  active?: boolean
}

const STATUS_ICON: Record<ProposalStatus, React.ReactNode> = {
  PENDING: <ClockCircleOutlined />,
  APPLIED: <CheckCircleOutlined />,
  DISCARDED: <MinusCircleOutlined />,
  STALE: <ExclamationCircleOutlined />,
}

function impactText(p: AssistantProposal) {
  const total = p.impacted_asset_ids.length || Object.values(p.impacted_summary ?? {}).reduce<number>((a, b) => a + (b ?? 0), 0)
  if (!total) return null
  const parts = Object.entries(p.impacted_summary ?? {})
    .filter(([, n]) => n)
    .map(([t, n]) => `${IMPACT_TYPE_LABEL[t] ?? t} ${n}`)
  return { total, detail: parts.join(' · ') }
}

const visibleKeys = (fields: Record<string, unknown>) => Object.keys(fields).filter((k) => !HIDDEN_FIELDS.has(k))

/**
 * 按提案形态展示内容：
 * diff 逐字段对比；create 只列新内容；delete 列出将被删除的原内容；action 展示生成动作与预计任务数
 */
function ProposalBody({ p, shape }: { p: AssistantProposal; shape: ReturnType<typeof proposalShape> }) {
  // 大纲 / 剧本文本提案：后端生成提案时 base_snapshot 为空（只带 payload.text 与 target_asset），
  // 直接按空串做 before 会把整段新文本渲染成纯新增、看不到会被替换的原文。
  // 这里用 target_asset 回读当前文本作为对比基线；读不到时明确提示「整段替换」而不是假装 diff。
  const needBaseText =
    shape === 'diff' &&
    (p.kind === 'OUTLINE' || p.kind === 'EPISODE_SCRIPT') &&
    typeof p.payload.text === 'string' &&
    typeof p.base_snapshot.text !== 'string'
  // baseText：undefined = 读取中；null = 不可用；string = 原文。按 target_asset 记录读取结果，
  // 目标变化时渲染期自然回到「读取中」，无需在 effect 里同步 setState
  const [base, setBase] = useState<{ id: number; text: string | null } | null>(null)
  useEffect(() => {
    if (!needBaseText || p.target_asset == null) return
    const id = p.target_asset
    let alive = true
    assetApi
      .get(id)
      .then((a) => {
        if (alive) setBase({ id, text: typeof a.metadata.text === 'string' ? a.metadata.text : null })
      })
      .catch(() => {
        if (alive) setBase({ id, text: null })
      })
    return () => {
      alive = false
    }
  }, [needBaseText, p.target_asset])
  const baseText: string | null | undefined =
    !needBaseText || p.target_asset == null
      ? null
      : base?.id === p.target_asset
        ? base.text
        : undefined

  if (shape === 'action') {
    const action = String(p.payload.action ?? '')
    const tasks = Number(p.payload.estimated_tasks ?? 0)
    const ids = Array.isArray(p.result?.task_record_ids) ? (p.result.task_record_ids as number[]) : []
    return (
      <dl className="sp-proposal__fields">
        <div><dt>动作</dt><dd>{GENERATION_ACTION_LABEL[action] ?? action}</dd></div>
        <div><dt>预计任务</dt><dd className="sp-num">{tasks} 个（应用后立即派发，会产生生成费用）</dd></div>
        {ids.length > 0 && <div><dt>已派发</dt><dd className="sp-num">任务 #{ids.join('、#')}</dd></div>}
      </dl>
    )
  }
  if (shape === 'create' || shape === 'delete') {
    const src = shape === 'create' ? p.payload : p.base_snapshot
    // 删除镜头的快照把被删字段装在 fields 子对象里（另带 shot_ids 等定位字段）：
    // 展开成带中文标签的独立行，否则整卡只显示一行「fields: [object Object]」
    const rawNested = (src as Record<string, unknown>).fields
    const nested =
      rawNested && typeof rawNested === 'object' && !Array.isArray(rawNested)
        ? (rawNested as Record<string, unknown>)
        : null
    const flat: Record<string, unknown> = { ...(src as Record<string, unknown>) }
    if (nested) {
      delete flat.fields
      Object.assign(flat, nested)
    }
    const keys = visibleKeys(flat).filter((k) => fieldText(k, flat[k]))
    return (
      <dl className={`sp-proposal__fields sp-proposal__fields--${shape}`}>
        {keys.map((k) => (
          <div key={k}>
            <dt>{FIELD_LABEL[k] ?? k}</dt>
            <dd>{fieldText(k, flat[k])}</dd>
          </div>
        ))}
      </dl>
    )
  }
  const keys = visibleKeys(p.payload)
  return (
    <>
      {needBaseText && baseText === undefined && keys.includes('text') && (
        <p className="sp-proposal__blocked">正在读取原文，准备逐行对比…</p>
      )}
      {needBaseText && baseText === null && keys.includes('text') && (
        <p className="sp-proposal__blocked">提案未携带原文快照，无法逐行对比；应用后将整段替换为以下内容：</p>
      )}
      {keys.map((f) => {
        if (needBaseText && f === 'text' && baseText === undefined) return null
        const before = needBaseText && f === 'text' && typeof baseText === 'string'
          ? baseText
          : fieldText(f, p.base_snapshot[f])
        const after = fieldText(f, p.payload[f])
        return (
          <div key={f}>
            {keys.length > 1 && <div className="sp-proposal__field">{FIELD_LABEL[f] ?? f}</div>}
            {needBaseText && f === 'text' && baseText === null ? (
              <pre className="sp-mono" style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{after}</pre>
            ) : (
              <TextDiff
                before={before}
                after={after}
                label={`${p.target_label} ${FIELD_LABEL[f] ?? f}修改对比`}
                full
              />
            )}
          </div>
        )
      })}
    </>
  )
}

export function ProposalCard({
  proposal: p, blockedReason, canWrite, onChange, onApplied, onRegenerate, onAnnounce, variant = 'full', onOpen, active,
}: ProposalCardProps) {
  const { message, modal } = App.useApp()
  const [busy, setBusy] = useState<'apply' | 'redo' | 'discard' | null>(null)
  // 工作区里已应用的提案也默认展开，方便回看改了什么
  const [diffOpen, setDiffOpen] = useState(true)
  // 提案预览弹窗（before/after + 成本估算，PENDING 时可打开）
  const [previewOpen, setPreviewOpen] = useState(false)
  const meta = PROPOSAL_STATUS_META[p.status]
  const impact = impactText(p)
  const shape = proposalShape(p.kind)
  const version = p.base_version != null ? ` · v${p.base_version} → v${p.base_version + 1}` : ''
  // 渐进自主：自动应用与用户手动 apply 都落到 APPLIED，仅前者带 payload.auto_applied
  const autoApplied = p.status === 'APPLIED' && p.payload.auto_applied === true

  const apply = async (redo: boolean) => {
    setBusy(redo ? 'redo' : 'apply')
    try {
      const next = await assistantApi.applyProposal(p.id, redo)
      onChange(next)
      onApplied?.(next, redo)
      setDiffOpen(false)
      message.success(shape === 'action' ? '已派发生成任务' : redo ? '已应用，正在重做受影响的资产' : '修改已应用')
      onAnnounce('提案已应用')
    } catch (e) {
      const data = isAxiosError(e) ? (e.response?.data as { status?: ProposalStatus } | undefined) : undefined
      if (data?.status && data.status !== p.status) {
        onChange({ ...p, status: data.status })
      } else if (isAxiosError(e) && e.response?.status === 409) {
        // 新后端 409 会把 status 透传到错误体顶层（上方已优先读取）；缺失时回查提案最新状态，
        // 否则卡片可能停在 PENDING、每次重试都 409，过期说明与「重新生成」按钮不出现
        const fresh = await assistantApi
          .listProposals({ play: p.play, session: p.session })
          .then((list) => list.find((x) => x.id === p.id))
          .catch(() => undefined)
        if (fresh && fresh.status !== p.status) onChange(fresh)
      }
      message.error(getErrorMessage(e, '应用失败'))
    } finally {
      setBusy(null)
    }
  }

  const confirmRedo = () => {
    modal.confirm({
      title: '应用并重做受影响的资产？',
      icon: <ThunderboltOutlined />,
      content: (
        <div>
          <p style={{ margin: '0 0 8px' }}>将先应用修改，再重新生成以下资产，会产生生成费用：</p>
          <p className="sp-num" style={{ margin: 0 }}>{impact?.detail || `共 ${impact?.total ?? 0} 个`}</p>
        </div>
      ),
      okText: `应用并重做 ${impact?.total ?? ''} 个资产`,
      cancelText: '取消',
      onOk: () => apply(true),
    })
  }

  // 生成请求：应用即派发任务、产生费用，先确认
  const confirmGenerate = () => {
    const action = String(p.payload.action ?? '')
    modal.confirm({
      title: `${GENERATION_ACTION_LABEL[action] ?? '派发生成'}？`,
      icon: <ThunderboltOutlined />,
      content: `将派发约 ${Number(p.payload.estimated_tasks ?? 0)} 个生成任务，会产生生成费用。`,
      okText: '派发',
      cancelText: '取消',
      onOk: () => apply(false),
    })
  }

  const discard = async () => {
    setBusy('discard')
    try {
      onChange(await assistantApi.discardProposal(p.id))
      onAnnounce('提案已丢弃')
    } catch (e) {
      message.error(getErrorMessage(e, '丢弃失败'))
    } finally {
      setBusy(null)
    }
  }

  if (p.status === 'DISCARDED') {
    return (
      <div className="sp-proposal sp-proposal--discarded">
        <Tag icon={STATUS_ICON.DISCARDED}>{meta.label}</Tag>
        <span className="sp-muted">{p.target_label} 的修改提案</span>
      </div>
    )
  }

  // 对话里只放摘要，审阅与操作统一在工作区进行：先看完 diff 再决定是否应用
  if (variant === 'compact') {
    return (
      <article
        className={`sp-proposal sp-proposal--compact sp-proposal--${p.status.toLowerCase()}${active ? ' is-active' : ''}`}
        aria-label={`修改提案：${p.target_label}，${meta.label}`}
      >
        <header className="sp-proposal__head">
          <Tag color="cyan" bordered={false}>{PROPOSAL_KIND_LABEL[p.kind]}</Tag>
          <span className="sp-proposal__target">
            {p.target_label}
            <span className="sp-muted sp-num">{version}</span>
          </span>
          <Tag color={meta.color} icon={STATUS_ICON[p.status]} style={{ marginInlineEnd: 0 }}>
            {meta.label}
          </Tag>
          {autoApplied && (
            <Tag color="gold" icon={<ThunderboltOutlined />} style={{ marginInlineEnd: 0 }}>
              已自动应用
            </Tag>
          )}
        </header>
        {p.summary && <p className="sp-proposal__summary">{p.summary}</p>}
        <div>
          <Button size="small" type={p.status === 'PENDING' ? 'primary' : 'default'} ghost={p.status === 'PENDING'} onClick={() => onOpen?.(p)}>
            {p.status === 'PENDING' ? '在工作区审阅' : '查看修改'} <RightOutlined aria-hidden="true" />
          </Button>
          {p.status === 'PENDING' && (
            <Button size="small" type="text" icon={<EyeOutlined />} style={{ marginInlineStart: 8 }} onClick={() => setPreviewOpen(true)}>
              预览
            </Button>
          )}
        </div>
        {previewOpen && <ProposalPreviewModal proposal={p} onClose={() => setPreviewOpen(false)} onRegenerate={(x) => onRegenerate(x)} />}
      </article>
    )
  }

  const disabled = !!blockedReason || busy !== null
  return (
    <article className={`sp-proposal sp-proposal--${p.status.toLowerCase()}`} aria-label={`修改提案：${p.target_label}，${meta.label}`}>
      <header className="sp-proposal__head">
        <Tag color="cyan" bordered={false}>{PROPOSAL_KIND_LABEL[p.kind]}</Tag>
        <span className="sp-proposal__target">
          {p.target_label}
          <span className="sp-muted sp-num">{version}</span>
        </span>
        <Tag color={meta.color} icon={STATUS_ICON[p.status]} style={{ marginInlineEnd: 0 }}>
          {meta.label}
        </Tag>
        {autoApplied && (
          <Tag color="gold" icon={<ThunderboltOutlined />} style={{ marginInlineEnd: 0 }}>
            已自动应用
          </Tag>
        )}
      </header>
      {p.summary && <p className="sp-proposal__summary">{p.summary}</p>}

      {diffOpen ? (
        <ProposalBody p={p} shape={shape} />
      ) : (
        <Button type="link" size="small" style={{ paddingInline: 0 }} onClick={() => setDiffOpen(true)}>
          查看修改内容
        </Button>
      )}

      {impact && (
        <p className="sp-proposal__impact">
          影响 <strong className="sp-num">{impact.total}</strong> 个下游资产{impact.detail && `：${impact.detail}`}
        </p>
      )}

      {p.status === 'PENDING' && canWrite && (
        <>
          <Space size={8} wrap>
            <Button type="primary" size="small" danger={shape === 'delete'} loading={busy === 'apply'} disabled={disabled} onClick={() => (shape === 'action' ? confirmGenerate() : apply(false))}>
              {shape === 'action' ? '派发生成' : shape === 'delete' ? '确认删除' : '应用'}
            </Button>
            {canRedo(p.kind) && !!impact && (
              <Button size="small" icon={<ThunderboltOutlined />} loading={busy === 'redo'} disabled={disabled} onClick={confirmRedo}>
                应用并重做
              </Button>
            )}
            <Button size="small" icon={<EyeOutlined />} onClick={() => setPreviewOpen(true)}>
              预览
            </Button>
            <Button type="text" size="small" loading={busy === 'discard'} disabled={busy !== null} onClick={discard}>
              丢弃
            </Button>
          </Space>
          {blockedReason && <p className="sp-proposal__blocked">{blockedReason}</p>}
        </>
      )}

      {previewOpen && <ProposalPreviewModal proposal={p} onClose={() => setPreviewOpen(false)} onRegenerate={(x) => onRegenerate(x)} />}

      {p.status === 'STALE' && canWrite && (
        <>
          <p className="sp-proposal__blocked">目标内容在提案生成后被修改过，不能再应用。</p>
          <Button size="small" onClick={() => onRegenerate(p)}>
            基于最新版本重新生成
          </Button>
        </>
      )}
    </article>
  )
}
