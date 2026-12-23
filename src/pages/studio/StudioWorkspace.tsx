import { ArrowLeftOutlined, ClockCircleOutlined, ControlOutlined, DownOutlined, InfoCircleOutlined, NodeIndexOutlined, WarningOutlined } from '@ant-design/icons'
import { Alert, App, Button, Grid, Progress, Segmented, Tag, Tooltip } from 'antd'
import type { TextAreaRef } from 'antd/es/input/TextArea'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { assetApi } from '@/api/plays'
import { assistantApi } from '@/api/assistant'
import { getErrorMessage } from '@/api/client'
import { ApprovalDialog } from '@/components/assistant/ApprovalDialog'
import { Composer, type Mention } from '@/components/assistant/Composer'
import { gateReason, quickPrompts, useCanWrite } from '@/components/assistant/gate'
import { HarnessDrawer } from '@/components/assistant/HarnessDrawer'
import { PROPOSAL_KIND_LABEL, toolLabel } from '@/components/assistant/labels'
import { MessageList } from '@/components/assistant/MessageList'
import { PlanProgressIndicator } from '@/components/assistant/PlanProgressIndicator'
import { ProposalCard } from '@/components/assistant/ProposalCard'
import { QuestionCard } from '@/components/assistant/QuestionCard'
import { TotExploredBadge } from '@/components/assistant/TotExploredBadge'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { useAssistantSession } from '@/hooks/useAssistantSession'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { AssistantProposal } from '@/types/assistant'
import type { Play } from '@/types/models'
import { formatApprovalTime } from '@/utils/approval'
import { latestReadyAsset } from '@/utils/assets'
import { formatMoney } from '@/utils/labels'
import { isPausedStatus, isRunningStatus } from '@/utils/statusMap'
import { mentionMenu, resolveMention, withMentions } from './mentions'
import { SelectionQuote } from './SelectionQuote'
import { StudioCanvas, type CanvasTab } from './StudioCanvas'
import { StudioNavigator, type CanvasFocus } from './StudioNavigator'
import { useSplitter } from './useSplitter'

const NEAR_BOTTOM = 80
type Pane = 'nav' | 'chat' | 'canvas'

export interface StudioWorkspaceProps {
  play: Play
  /** 提案应用后刷新短剧数据（状态、版本） */
  onPlayChanged: () => void
}

function defaultFocus(play: Play): CanvasFocus {
  const first = [...play.episodes].sort((a, b) => a.episode_number - b.episode_number)[0]
  return play.status === 'PAUSED_AT_OUTLINE' || !first ? { type: 'outline' } : { type: 'episode', id: first.id }
}

/**
 * 创作工作台：结构导航 / 对话 / 工作区三栏。
 * 借鉴 Claude Artifacts、v0 的「对话 + 常驻工作区」与 Cursor 的就地 diff 审阅：
 * 对话负责驱动，提案在工作区里对照原文审阅后再应用。窄屏（< lg）退化为三个标签页切换。
 */
export function StudioWorkspace({ play, onPlayChanged }: StudioWorkspaceProps) {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const screens = Grid.useBreakpoint()
  const narrow = screens.lg === false
  const [pane, setPane] = useState<Pane>('chat')
  const gridRef = useRef<HTMLDivElement>(null)
  const splitter = useSplitter(gridRef)

  const initialSession = Number(params.get('session')) || null
  const a = useAssistantSession(play.id, initialSession)
  const currentUserId = useAuthStore((s) => s.user?.id ?? null)
  const [cancellingWait, setCancellingWait] = useState(false)
  const canWrite = useCanWrite(play)
  const blocked = gateReason(play)
  const assets = useRequest(() => assetApi.listForPlay(play.id), [play.id])
  // 信任分级只展示、失败静默隐藏（无手工设置端点，分数由提案生命周期累积）
  const trust = useRequest(() => assistantApi.getTrustLevel(), [])
  const playAssets = useMemo(() => (assets.data ?? []).filter((x) => x.play === play.id), [assets.data, play.id])
  // 助手每来一条事件都会重渲染：输入区依赖的这些派生值按 play 缓存，避免无谓重建菜单
  const prompts = useMemo(() => quickPrompts(play), [play])
  const menu = useMemo(() => mentionMenu(play), [play])
  const pending = useMemo(() => a.proposals.filter((p) => p.status === 'PENDING').length, [a.proposals])

  // ?episode=<id>：兼容历史 /studio 首页「继续创作」链接，优先恢复到上次的分集
  const [focus, setFocus] = useState<CanvasFocus>(() => {
    const ep = play.episodes.find((e) => e.id === Number(params.get('episode')))
    return ep ? { type: 'episode', id: ep.id } : defaultFocus(play)
  })
  const [tab, setTab] = useState<CanvasTab>('content')
  const [activeId, setActiveId] = useState<number | null>(null)
  const [harnessOpen, setHarnessOpen] = useState(false)
  const [cancelPlanOpen, setCancelPlanOpen] = useState(false)
  const [quote, setQuote] = useState<string | null>(null)
  const docRef = useRef<HTMLDivElement>(null)
  const [mentions, setMentions] = useState<Mention[]>(() => {
    const m = params.get('mention')
    const r = m ? resolveMention(play, m) : null
    return r ? [r] : []
  })

  // 会话 id 与当前分集写回 URL，刷新或分享链接能回到同一位置；只在变化时替换，不新增历史记录
  useEffect(() => {
    const curSession = params.get('session')
    const nextSession = a.sessionId ? String(a.sessionId) : null
    const curEpisode = params.get('episode')
    const nextEpisode = focus.type === 'episode' ? String(focus.id) : null
    if (curSession === nextSession && curEpisode === nextEpisode && !params.has('mention')) return
    const p = new URLSearchParams(params)
    if (nextSession) p.set('session', nextSession)
    else p.delete('session')
    if (nextEpisode) p.set('episode', nextEpisode)
    else p.delete('episode')
    p.delete('mention') // 引用只在进入时消费一次
    setParams(p, { replace: true })
  }, [a.sessionId, focus, params, setParams])

  // 运行中产生的新提案：自动在工作区打开（渲染期同步，避免 effect 内 setState）
  const newest = a.proposals.at(-1)
  const [seenProposal, setSeenProposal] = useState<number | null>(null)
  if (newest && newest.id !== seenProposal) {
    setSeenProposal(newest.id)
    if (a.running) {
      setActiveId(newest.id)
      setTab('proposals')
    }
  }

  const openProposal = (p: AssistantProposal) => {
    setActiveId(p.id)
    setTab('proposals')
    if (narrow) setPane('canvas')
  }

  const addMention = (key: string) => {
    const m = resolveMention(play, key)
    if (m) setMentions((list) => (list.some((x) => x.key === m.key) ? list : [...list, m]))
    window.setTimeout(() => inputRef.current?.focus(), 0)
    if (narrow) setPane('chat')
  }

  /** 划选引用：选区原文进入输入框（带 quote 的富引用），用户只补一句改法 */
  const addQuote = (text: string) => {
    setQuote(text)
    const key = focus.type === 'outline' ? 'outline' : `ep:${play.episodes.find((e) => e.id === focus.id)?.episode_number ?? ''}`
    const base = resolveMention(play, key)
    if (base) {
      // 同一目标已有引用时升级为带选区的引用，而不是并排两条
      setMentions((list) => {
        const rest = list.filter((m) => m.key !== base.key && !m.quote)
        return [...rest, { ...base, quote: text }]
      })
    }
    window.setTimeout(() => inputRef.current?.focus(), 0)
    if (narrow) setPane('chat')
  }

  const send = async (text: string) => {
    const res = await a.send(withMentions(text, mentions))
    if (res === 'ok' || res === 'queued') {
      setMentions([])
      setQuote(null)
    }
    return res
  }

  const regenerate = async (p: AssistantProposal) => {
    const res = await a.send(`请基于${p.target_label}的最新版本，重新生成刚才的${PROPOSAL_KIND_LABEL[p.kind]}修改。`)
    if (res === 'busy') message.warning('上一轮还在进行，请稍候或先停止')
    else if (res === 'budget') message.warning('本会话已达费用上限，请联系管理员调整')
    else if (res === 'approval_pending') message.warning('本轮正在等待审批，请先批准或拒绝')
  }

  const cancelWaitingRound = async () => {
    if (cancellingWait) return
    setCancellingWait(true)
    await a.cancelWaiting()
    setCancellingWait(false)
  }

  const onApplied = () => {
    onPlayChanged()
    void assets.refresh(true)
    if (isPausedStatus(play.status)) message.info('内容已更新，仍需在生成控制台点击“通过”以继续流水线')
  }

  const cancelPlan = async () => {
    try {
      await a.cancelPlan()
      setCancelPlanOpen(false)
      message.success('已放弃当前计划')
    } catch (e) {
      message.error(getErrorMessage(e, '放弃计划失败'))
    }
  }

  // ---- 对话滚动：停在底部附近则跟随，否则提示「有新消息」 ----
  const inputRef = useRef<TextAreaRef>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const nearBottom = useRef(true)
  const [hasUnseen, setHasUnseen] = useState(false)
  const contentKey = `${a.messages.length}-${a.proposals.length}-${a.running}-${a.activeTool?.name ?? ''}-${a.questions?.toolUseId ?? ''}`
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    if (nearBottom.current) el.scrollTop = el.scrollHeight
    else setHasUnseen(true)
  }, [contentKey])
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const card = (p: AssistantProposal, variant: 'compact' | 'full') => (
    <ProposalCard
      key={`${variant}-${p.id}`}
      proposal={p}
      variant={variant}
      active={variant === 'compact' && p.id === activeId && tab === 'proposals'}
      onOpen={openProposal}
      canWrite={canWrite}
      blockedReason={blocked}
      onChange={a.replaceProposal}
      onApplied={onApplied}
      onRegenerate={(x) => void regenerate(x)}
      onAnnounce={a.setAnnouncement}
    />
  )

  // ---- 欢迎屏内容预览：从当前焦点内容出发（大纲或第一集），让首条指令有处落点 ----
  const welcomeDoc = useMemo(() => {
    if (focus.type === 'outline') {
      const o = latestReadyAsset(playAssets.filter((x) => x.asset_type === 'OUTLINE'))
      const text = o?.metadata.text?.trim()
      return o && text ? { title: '分集大纲', version: o.version, text: text.length > 160 ? `${text.slice(0, 160)}…` : text } : null
    }
    const ep = play.episodes.find((e) => e.id === focus.id)
    const s = latestReadyAsset(playAssets.filter((x) => x.asset_type === 'EPISODE_SCRIPT' && x.episode === focus.id))
    const text = s?.metadata.text?.trim()
    return s && text
      ? { title: `第 ${ep?.episode_number ?? '?'} 集剧本`, version: s.version, text: text.length > 160 ? `${text.slice(0, 160)}…` : text }
      : null
  }, [focus, playAssets, play.episodes])

  // 选区上下文快捷指令：有划选引用时给出针对选区的改法，比通用提示更近一步
  const contextualPrompts = useMemo(
    () =>
      quote
        ? ['把这段对白改得更口语', '强化这段的情绪张力', '这段再压缩三分之一', '换个说法保留原意']
        : a.messages.length === 0
          ? prompts
          : [],
    [quote, a.messages.length, prompts],
  )

  // ---- 顶栏状态 ----
  const cost = Number(a.session?.total_cost ?? 0)
  const maxCost = a.session?.max_cost ? Number(a.session.max_cost) : null
  const budgetHit = a.notice?.kind === 'budget' || (maxCost != null && cost >= maxCost)
  const banner = budgetHit
    ? { tone: 'warning', icon: <WarningOutlined />, text: `本会话已达费用上限${maxCost != null ? ` ${formatMoney(maxCost)}` : ''}，请联系管理员调整` }
    : !canWrite
      ? { tone: 'neutral', icon: <InfoCircleOutlined />, text: '你对该短剧只有查看权限，可以提问，不能应用修改' }
      : isRunningStatus(play.status)
        ? { tone: 'info', icon: <InfoCircleOutlined />, text: '流水线运行中，可以提问，修改提案需在暂停或完成后应用' }
        : null

  const nav = (
    <StudioNavigator
      play={play}
      focus={focus}
      onFocus={(f) => {
        setFocus(f)
        setTab('content')
        if (narrow) setPane('canvas')
      }}
      onMention={addMention}
      sessions={a.sessions}
      sessionId={a.sessionId}
      running={a.running}
      trust={trust.data ?? null}
      onSelectSession={(id) => {
        a.selectSession(id)
        setActiveId(null)
        if (narrow) setPane('chat')
      }}
      onNewSession={() => {
        a.newSession()
        setActiveId(null)
      }}
    />
  )

  const chat = (
    <section className="sp-studio__chat" aria-label="对话">
      <div ref={scrollRef} className="sp-studio__scroll" onScroll={() => {
        const el = scrollRef.current!
        nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM
        if (nearBottom.current) setHasUnseen(false)
      }}>
        {/* 计划进度与 ToT 探索（ENABLE_PLANNING 开启时随事件出现）：消息流上方独立区 */}
        {(a.planState || a.totState) && (
          <div className="sp-studio__planstrip">
            {a.planState && (
              <PlanProgressIndicator
                plan={a.planState}
                onCancel={a.planState.status === 'ACTIVE' && canWrite && !a.running ? () => setCancelPlanOpen(true) : undefined}
              />
            )}
            {a.totState && <TotExploredBadge tot={a.totState} />}
          </div>
        )}
        {a.messages.length === 0 && !a.running && a.notice?.kind !== 'error' && a.notice?.kind !== 'billing' ? (
          <div className="sp-studio__welcome">
            <span className="sp-studio__welcome-mark" aria-hidden="true">✦</span>
            <h2>想怎么改「{play.title}」？</h2>
            <p className="sp-muted">
              助手会先读取大纲和剧本，再给出修改提案。提案在右侧工作区对照原文审阅，确认后才会写入新版本。
            </p>
            {welcomeDoc && (
              <div className="sp-studio__welcome-doc">
                <div className="sp-studio__welcome-doc-head">
                  <strong>{welcomeDoc.title}</strong>
                  <span className="sp-muted sp-num">v{welcomeDoc.version}</span>
                </div>
                <p className="sp-studio__welcome-doc-body">{welcomeDoc.text}</p>
                <p className="sp-studio__welcome-doc-hint">在工作区选中任意一段，点「让 AI 改这段」即可定位修改</p>
              </div>
            )}
            <ol className="sp-studio__howto">
              <li><strong>描述意图</strong><span>用自然语言说想改什么，可以在工作区划选原文直接定位</span></li>
              <li><strong>查看执行计划</strong><span>助手读取了哪些内容、做了什么，每一步都可以展开查看</span></li>
              <li><strong>审阅并应用</strong><span>逐行对比修改，确认后应用；不满意可以丢弃或继续追问</span></li>
            </ol>
          </div>
        ) : (
          <MessageList
            sessionId={a.sessionId ?? 0}
            messages={a.messages}
            proposals={a.proposals}
            running={a.running}
            activeTool={a.activeTool}
            notice={a.notice}
            harness={a.harness}
            taskRecordOf={a.taskRecordOf}
            pendingApprovalToolUseId={a.pendingApproval?.tool_use_id ?? null}
            onRetry={() => void a.retry()}
            renderProposal={(p) => card(p, 'compact')}
          />
        )}
      </div>
      {hasUnseen && (
        <button type="button" className="sp-assistant__unseen" onClick={() => {
          scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
          setHasUnseen(false)
        }}>
          有新消息 <DownOutlined aria-hidden="true" />
        </button>
      )}
      <div className="sp-studio__composer">
        {a.waiting && !a.running && (() => {
          const waitApproval = a.pendingApproval
          const waitInfo = a.approvalPending
          const waitToolName = waitApproval?.tool_name ?? waitInfo?.toolName ?? ''
          const waitToolText = waitToolName
            ? toolLabel(waitToolName, waitApproval?.args_summary ?? {})
            : ''
          const waitApprovalId = waitApproval?.id ?? waitInfo?.approvalId ?? null
          const waitTaskId = waitInfo?.taskRecordId ?? a.waitingTaskId
          const waitExpiresAt = waitApproval?.expires_at ?? waitInfo?.expiresAt ?? ''
          return (
            <div className="sp-approval-wait" role="status" aria-live="polite">
              <div className="sp-approval-wait__body">
                <strong className="sp-approval-wait__title">
                  当前轮次等待审批{waitToolText ? `：${waitToolText}` : ''}
                </strong>
                <span className="sp-approval-wait__meta sp-muted">
                  {waitApprovalId != null && <>审批 #{waitApprovalId}</>}
                  {waitApprovalId != null && waitTaskId != null && ' · '}
                  {waitTaskId != null && <>轮次 #{waitTaskId}</>}
                  {waitExpiresAt && (
                    <>
                      {(waitApprovalId != null || waitTaskId != null) && ' · '}
                      有效期至 {formatApprovalTime(waitExpiresAt)}
                    </>
                  )}
                </span>
                <span className="sp-approval-wait__detail sp-muted">
                  {waitInfo?.detail ?? '批准或拒绝后助手才会继续执行；等待期间发送的新消息不会创建新轮次。'}
                </span>
              </div>
              <div className="sp-approval-wait__actions">
                {waitApprovalId != null && (
                  <Button size="small" type="primary" onClick={() => a.openApproval(waitApprovalId)}>
                    处理审批
                  </Button>
                )}
                <Button size="small" danger loading={cancellingWait} onClick={() => void cancelWaitingRound()}>
                  取消本轮
                </Button>
              </div>
            </div>
          )
        })()}
        {a.questions && !a.running && (
          <QuestionCard
            key={a.questions.toolUseId}
            questions={a.questions.questions}
            disabled={budgetHit}
            onSubmit={send}
            onSkip={() => {
              a.dismissQuestions()
              inputRef.current?.focus()
            }}
          />
        )}
        {banner && (
          <div className={`sp-assistant__status sp-assistant__status--${banner.tone}`}>
            <span aria-hidden="true">{banner.icon}</span>
            <span>{banner.text}</span>
          </div>
        )}
        {a.queued.length > 0 && (
          <div className="sp-studio__queued" role="status" aria-live="polite">
            <span className="sp-muted">已排队（本轮结束后处理）</span>
            {a.queued.map((q) => (
              <Tag key={q.seq} icon={<ClockCircleOutlined />} color="blue" style={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {q.text}
              </Tag>
            ))}
          </div>
        )}
        <Composer
          ref={inputRef}
          running={a.running}
          canQueue={a.realtimeEnabled}
          stopping={a.interrupting}
          disabled={budgetHit}
          quickPrompts={contextualPrompts}
          mentions={mentions}
          mentionMenu={menu}
          onAddMention={addMention}
          onRemoveMention={(k) => {
            const rest = mentions.filter((m) => m.key !== k)
            setMentions(rest)
            if (!rest.some((m) => m.quote)) setQuote(null)
          }}
          onSend={send}
          onStop={() => void a.cancel()}
        />
      </div>
    </section>
  )

  const canvas = (
    <section className="sp-studio__canvas" aria-label="工作区">
      <StudioCanvas
        play={play}
        assets={playAssets}
        assetsLoading={assets.loading}
        focus={focus}
        tab={tab}
        onTab={setTab}
        proposals={a.proposals}
        activeId={activeId}
        approvals={a.approvals}
        currentUserId={currentUserId}
        onOpenApproval={a.openApproval}
        renderFull={(p) => card(p, 'full')}
        renderCompact={(p) => card(p, 'compact')}
        canWrite={canWrite}
        contentRef={docRef}
      />
      <SelectionQuote containerRef={docRef} onQuote={addQuote} />
    </section>
  )

  return (
    <div className="sp-studio">
      <header className="sp-studio__bar">
        <Button type="text" icon={<ArrowLeftOutlined />} aria-label="返回短剧详情" onClick={() => { void navigate(`/plays/${play.id}`) }} />
        <div className="sp-studio__heading">
          <h1>{play.title}</h1>
          <span className="sp-studio__sub">创作工作台</span>
        </div>
        <StatusBadge status={play.status} />
        <div className="sp-studio__spacer" />
        {a.session && (
          <Tooltip title={maxCost != null ? `本会话费用上限 ${formatMoney(maxCost)}` : '本会话未设费用上限'}>
            <div className="sp-studio__cost" aria-label={`本会话已用 ${formatMoney(cost)}${maxCost != null ? `，上限 ${formatMoney(maxCost)}` : ''}`}>
              <span className="sp-num">{formatMoney(cost)}{maxCost != null && <span className="sp-muted"> / {formatMoney(maxCost)}</span>}</span>
              {maxCost != null && (
                <Progress percent={Math.min(100, (cost / maxCost) * 100)} showInfo={false} size={{ width: 64, height: 4 }}
                  status={budgetHit ? 'exception' : 'normal'} />
              )}
            </div>
          </Tooltip>
        )}
        <Button icon={<NodeIndexOutlined />} onClick={() => setHarnessOpen(true)} disabled={a.sessionId == null}>
          运行诊断
        </Button>
        <Button icon={<ControlOutlined />} onClick={() => { void navigate(`/console/${play.id}`) }}>
          生成控制台
        </Button>
      </header>

      {narrow ? (
        <>
          <Segmented<Pane>
            className="sp-studio__switch"
            block
            value={pane}
            onChange={setPane}
            options={[
              { value: 'nav', label: '结构' },
              { value: 'chat', label: '对话' },
              { value: 'canvas', label: pending ? `工作区 · ${pending}` : '工作区' },
            ]}
          />
          <div className="sp-studio__single">{pane === 'nav' ? nav : pane === 'chat' ? chat : canvas}</div>
        </>
      ) : (
        <div
          ref={gridRef}
          className={`sp-studio__grid${splitter.dragging ? ' is-resizing' : ''}`}
          style={{ '--sp-canvas-w': `${splitter.width}px` } as React.CSSProperties}
        >
          <aside className="sp-studio__nav">{nav}</aside>
          {chat}
          <div className="sp-studio__canvas-wrap">
            {/* 工作区左边框即拖拽把手 */}
            <div className="sp-splitter" {...splitter.handleProps} />
            {canvas}
          </div>
        </div>
      )}

      {/* 唯一的播报区域：只播报有意义的完整句子 */}
      <div className="sp-visually-hidden" role="status" aria-atomic="true">
        {a.running ? '助手正在处理' : a.announcement}
      </div>

      {harnessOpen && a.sessionId != null && (
        <HarnessDrawer
          sessionId={a.sessionId}
          running={a.running}
          canWrite={canWrite}
          plan={a.planState}
          diagnostics={a.harness}
          onClose={() => setHarnessOpen(false)}
          onAfterNavigate={() => a.refreshSession()}
          onAfterCompact={() => a.refreshSession()}
          onRequestCancelPlan={() => setCancelPlanOpen(true)}
        />
      )}

      {a.dialogApproval && (
        <ApprovalDialog
          key={a.dialogApproval.id}
          approval={a.dialogApproval}
          currentUserId={currentUserId}
          waiting={a.waiting}
          resumeFailedReason={a.resumeFailures[a.dialogApproval.id] ?? null}
          onClose={a.closeApproval}
          onApprove={(ap, reason) => a.decideApproval(ap, 'approved', reason)}
          onReject={(ap, reason) => a.decideApproval(ap, 'rejected', reason)}
          onCancelRound={a.cancelWaiting}
          onRefresh={() => void a.refreshApprovals()}
        />
      )}

      <ConfirmDialog
        open={cancelPlanOpen}
        title="放弃当前计划"
        content={
          <Alert
            type="warning"
            showIcon
            title="放弃后该计划显示为已放弃，已完成的步骤仍会保留。"
            description="计划取消只影响后续步骤，不会删除会话消息或提案。"
          />
        }
        okText="放弃计划"
        danger
        onConfirm={cancelPlan}
        onCancel={() => setCancelPlanOpen(false)}
      />
    </div>
  )
}
