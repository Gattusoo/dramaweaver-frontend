import { isAxiosError } from 'axios'
import { App } from 'antd'
import { useCallback, useEffect, useRef, useState } from 'react'
import { assistantApi } from '@/api/assistant'
import { billingErrorOf, billingErrorMessage, getErrorMessage, localizeBackendMessage } from '@/api/client'
import { probeRealtimeConfig, useAssistantRealtime } from '@/hooks/useAssistantRealtime'
import type {
  AssistantEvent, AssistantMessage, AssistantProposal, AssistantQuestion, AssistantSession,
  CompactionData, ContentBlock, EvalData, HarnessSpan, PlanCreated, PlanFinished, PlanProgress,
  ReflectionData, ToolErrorData, TotExplored,
} from '@/types/assistant'

/** 待回答的提问：来自 question 事件，或从历史里最后一个未被用户回答的 ask_user 调用恢复 */
export type PendingQuestions = { toolUseId: string; questions: AssistantQuestion[] } | null

const asBlocks = (c: AssistantMessage['content']): ContentBlock[] => (typeof c === 'string' ? [{ type: 'text', text: c }] : c)

/** 刷新页面后从历史恢复：最后一条 ask_user 之后没有用户消息，即仍在等待回答 */
function pendingFromHistory(msgs: AssistantMessage[]): PendingQuestions {
  const sorted = [...msgs].sort((a, b) => a.seq - b.seq)
  for (let i = sorted.length - 1; i >= 0; i--) {
    const m = sorted[i]
    if (m.role === 'user') return null
    if (m.role !== 'assistant') continue
    const ask = asBlocks(m.content).find((b) => b.type === 'tool_use' && b.name === 'ask_user')
    if (ask && ask.type === 'tool_use') {
      const qs = (ask.input as { questions?: AssistantQuestion[] }).questions
      return Array.isArray(qs) && qs.length ? { toolUseId: ask.id, questions: qs } : null
    }
  }
  return null
}

/** billing = 402 积分不足 / 4029 额度 / 409 并发槽位：给钱包入口，不提供「重试」假动作 */
export type TurnNotice = { kind: 'error' | 'budget' | 'cancelled' | 'billing'; text: string } | null

/** 运行中指令队列（ENABLE_REALTIME_EVENTS）：已提交但当前轮次尚未消费的用户指令 */
export type QueuedInstruction = { seq: number; text: string }

/** 当前轮计划进度：plan_created 建立，plan_progress 更新，plan_finished/plan_abandoned 收尾 */
export type PlanState = {
  planId: number
  goal: string
  steps: PlanProgress['steps']
  progress: number
  status: 'ACTIVE' | 'COMPLETED' | 'FAILED' | 'ABANDONED'
  complexity: number
}

/** 当前轮次的 harness 诊断：span 按 trace_id 隔离、span_id 幂等更新；切换会话清空 */
export interface HarnessDiagnostics {
  traceId: string | null
  spans: HarnessSpan[]
  toolErrors: ToolErrorData[]
  compactions: CompactionData[]
  reflections: ReflectionData[]
  evals: EvalData[]
}

const emptyHarness = (): HarnessDiagnostics => ({
  traceId: null, spans: [], toolErrors: [], compactions: [], reflections: [], evals: [],
})

/** 同一 span 可能因重连 / 重复投递再出现：按 span_id 覆盖，不重复计数 */
function upsertSpan(list: HarnessSpan[], span: HarnessSpan): HarnessSpan[] {
  const i = list.findIndex((s) => s.span_id === span.span_id)
  if (i < 0) return [...list, span]
  const next = list.slice()
  next[i] = span
  return next
}

const BACKOFF_MS = [1000, 2000, 5000, 10000, 30000]
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms))

function upsert<T extends { id: number }>(list: T[], item: T) {
  const i = list.findIndex((x) => x.id === item.id)
  if (i < 0) return [...list, item]
  const next = list.slice()
  next[i] = item
  return next
}
const bySeq = (a: AssistantMessage, b: AssistantMessage) => a.seq - b.seq

/**
 * 助手会话状态：加载会话与提案、发送消息、cursor 长轮询事件流、断线退避重连。
 * 每次切换会话或停止订阅都会递增 generation，旧循环与旧响应一律丢弃。
 */
export function useAssistantSession(playId: number, initialSessionId: number | null = null) {
  const { message: toast } = App.useApp()
  const [sessions, setSessions] = useState<AssistantSession[]>([])
  // 工作台从 URL ?session= 恢复会话；未指定时默认打开最近一个
  const [sessionId, setSessionId] = useState<number | null>(initialSessionId)
  const [messages, setMessages] = useState<AssistantMessage[]>([])
  const [proposals, setProposals] = useState<AssistantProposal[]>([])
  const [running, setRunning] = useState(false)
  /** 当前步骤文案来源：最近一次 tool_call */
  const [activeTool, setActiveTool] = useState<{ name: string; input: Record<string, unknown> } | null>(null)
  const [notice, setNotice] = useState<TurnNotice>(null)
  /** 供 role=status 播报的一句话 */
  const [announcement, setAnnouncement] = useState('')
  const [questions, setQuestions] = useState<PendingQuestions>(null)
  /** 计划进度（ENABLE_PLANNING 开启时随 plan_* 事件建立/更新/收尾；下一轮 plan_created 时重置） */
  const [planState, setPlanState] = useState<PlanState | null>(null)
  /** ToT 多路径探索结果（ENABLE_PLANNING_TOT 开启、复杂度 > 0.7 时单次） */
  const [totState, setTotState] = useState<TotExplored | null>(null)
  /** 当前轮 harness 诊断（span/tool_error/compaction/reflection/eval） */
  const [harness, setHarness] = useState<HarnessDiagnostics>(emptyHarness)
  /** 消息 id → 本轮 TaskRecord id：发送响应即时登记，历史加载时用 message.task_record 补齐 */
  const [taskRecords, setTaskRecords] = useState<Record<number, number>>({})
  /** 运行中已提交、尚未被当前轮次消费的指令（queued 事件 / 202 响应） */
  const [queued, setQueued] = useState<QueuedInstruction[]>([])
  /** 实时通道开关（后端 ENABLE_REALTIME_EVENTS）：决定运行中是否允许排队发送 */
  const [realtimeEnabled, setRealtimeEnabled] = useState(false)
  /** 轮询代际：每次启动/停止长轮询递增，旧循环据此退出 */
  const generation = useRef(0)
  /** 视图代际：每次切换会话或卸载递增；加载与发送的异步结果据此判断是否仍属于当前视图 */
  const viewGen = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const lastUserText = useRef('')
  /** 首条消息新建会话时，把订阅起点交给“切换会话”effect */
  const pendingResume = useRef<{ sid: number; cursor: string; message: AssistantMessage } | null>(null)
  /** 实时 hook 在 useAssistantSession 闭包之外调用回调，用 ref 指向最新的收尾/降级实现 */
  const realtimeFinalizeRef = useRef<(sid: number) => void>(() => undefined)
  const realtimeFallbackRef = useRef<(sid: number, cursor: string | null) => void>(() => undefined)
  const realtimeDisconnectRef = useRef<() => void>(() => undefined)

  const stopPolling = useCallback(() => {
    generation.current += 1
    abortRef.current?.abort()
    abortRef.current = null
    realtimeDisconnectRef.current()
  }, [])

  const applyEvent = useCallback((ev: AssistantEvent) => {
    switch (ev.type) {
      case 'message':
        setMessages((m) => upsert(m, ev.data).sort(bySeq))
        if (ev.data.role === 'assistant' && Array.isArray(ev.data.content) && ev.data.content.some((b) => b.type === 'text' && b.text)) {
          setAnnouncement('助手已回复')
        }
        return false
      case 'tool_call':
        setActiveTool({ name: ev.data.name, input: ev.data.input })
        return false
      case 'tool_result':
        return false
      case 'queued':
        // 运行中指令入队：只显示排队提示，不并入消息流（后端在当前轮次迭代前合并）
        setQueued((list) => (list.some((q) => q.seq === ev.data.seq) ? list : [...list, ev.data]))
        setAnnouncement('指令已排队，将在当前步骤结束后处理')
        return false
      case 'proposal':
        setProposals((p) => upsert(p, ev.data))
        setAnnouncement('生成了 1 个修改提案')
        return false
      case 'question':
        setQuestions({ toolUseId: ev.data.tool_use_id, questions: ev.data.questions })
        setAnnouncement(`助手有 ${ev.data.questions.length} 个问题需要你回答`)
        return false
      case 'error':
        setNotice({ kind: 'error', text: localizeBackendMessage(ev.data.detail, '本轮执行失败') })
        setQueued([])
        return true
      case 'budget_exceeded':
        setNotice({ kind: 'budget', text: `本会话已达费用上限 ¥${ev.data.max_cost}` })
        setQueued([])
        return true
      case 'cancelled':
        setNotice({ kind: 'cancelled', text: '已停止本轮' })
        setQueued([])
        return true
      case 'plan_created': {
        // 新一轮计划：覆盖上一轮残留（后端同一会话多轮可各有一份 ACTIVE 计划）
        const d = ev.data as PlanCreated
        setPlanState({
          planId: d.plan_id, goal: d.goal, steps: d.steps,
          progress: 0, status: 'ACTIVE', complexity: d.complexity,
        })
        return false
      }
      case 'plan_progress': {
        const d = ev.data as PlanProgress
        // 后端 Plan.get_progress 为 0–1；PlanState.progress 统一用 0–100
        setPlanState((cur) =>
          cur && cur.planId === d.plan_id ? { ...cur, steps: d.steps, progress: d.progress * 100 } : cur,
        )
        return false
      }
      case 'plan_finished': {
        const d = ev.data as PlanFinished
        setPlanState((cur) => (cur && cur.planId === d.plan_id ? { ...cur, status: d.status, progress: 100 } : cur))
        return false
      }
      case 'plan_abandoned':
        setPlanState((cur) => (cur && cur.planId === ev.data.plan_id ? { ...cur, status: 'ABANDONED' } : cur))
        return false
      case 'tot_explored':
        setTotState(ev.data)
        return false
      case 'span':
        setHarness((cur) => {
          const tid = ev.data.trace_id
          const same = cur.traceId === tid
          return {
            ...(same ? cur : emptyHarness()),
            traceId: tid,
            spans: upsertSpan(same ? cur.spans : [], ev.data),
          }
        })
        return false
      case 'tool_error':
        setHarness((cur) => ({ ...cur, toolErrors: [...cur.toolErrors, ev.data] }))
        setAnnouncement(`工具「${ev.data.tool}」已终止，助手继续处理`)
        return false
      case 'compaction':
        setHarness((cur) => ({ ...cur, compactions: [...cur.compactions, ev.data] }))
        setAnnouncement('上下文已压缩')
        return false
      case 'reflection':
        setHarness((cur) => ({ ...cur, reflections: [...cur.reflections, ev.data] }))
        return false
      case 'eval':
        setHarness((cur) => ({ ...cur, evals: [...cur.evals, ev.data] }))
        return false
      case 'done':
        setQueued([])
        return true
    }
  }, [])

  /** 轮次收尾：清运行态并刷新会话元数据（标题、累计费用） */
  const finalizeTurn = useCallback((sid: number) => {
    setRunning(false)
    setActiveTool(null)
    assistantApi
      .getSession(sid)
      .then((s) => setSessions((list) => upsert(list, s)))
      .catch(() => undefined)
  }, [])

  /** 长轮询循环（实时通道关闭 / 降级后的既有路径） */
  const runPollLoop = useCallback(
    async (sid: number, cursor: string | null, gen: number) => {
      if (gen !== generation.current) return
      const controller = new AbortController()
      abortRef.current = controller
      let cur = cursor
      let failures = 0
      while (gen === generation.current) {
        try {
          const res = await assistantApi.pollEvents(sid, cur, controller.signal)
          if (gen !== generation.current) return
          failures = 0
          cur = res.cursor
          let terminal = false
          for (const ev of res.events) terminal = applyEvent(ev) || terminal
          if (terminal) break
        } catch (e) {
          if (gen !== generation.current || controller.signal.aborted) return
          const status = isAxiosError(e) ? e.response?.status : undefined
          // 4xx（除 408/429）重试无意义：会话不存在、cursor 失效、无权限等，直接结束本轮
          if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
            if (status !== 404) {
              setNotice({
                kind: 'cancelled',
                text: status === 403 ? '没有权限查看该会话的进度' : '进度订阅已失效，请重新打开会话查看结果',
              })
            }
            break
          }
          await sleep(BACKOFF_MS[Math.min(failures++, BACKOFF_MS.length - 1)])
        }
      }
      if (gen !== generation.current) return
      finalizeTurn(sid)
    },
    [applyEvent, finalizeTurn],
  )

  const realtime = useAssistantRealtime({
    onEvent: applyEvent,
    onTerminal: (sid) => realtimeFinalizeRef.current(sid),
    onFallback: (sid, cursor) => realtimeFallbackRef.current(sid, cursor),
    onInterruptError: (detail) => toast.error(detail || '停止失败'),
  })
  const {
    connect: connectRealtime, disconnect: disconnectRealtime, interrupt: interruptRealtime,
    interrupting: realtimeInterrupting, status: realtimeStatus,
  } = realtime
  // 实时 hook 的回调在渲染之外触发：每次渲染后把最新实现写入 ref
  useEffect(() => {
    realtimeDisconnectRef.current = disconnectRealtime
    realtimeFinalizeRef.current = finalizeTurn
    // WS 退避耗尽：从最后事件 id 接长轮询，不重建运行态（轮次仍在后端运行）
    realtimeFallbackRef.current = (sid, cursor) => {
      setRunning(true)
      void runPollLoop(sid, cursor, generation.current)
    }
  }, [disconnectRealtime, finalizeTurn, runPollLoop])

  const startPolling = useCallback(
    async (sid: number, cursor: string | null, view: number) => {
      // 视图已切换或已卸载：不再启动（否则订阅无人清理）
      if (view !== viewGen.current) return
      stopPolling()
      const gen = generation.current
      setRunning(true)
      // 启动探测：enabled=false 直接长轮询（现状路径不变）
      const cfg = await probeRealtimeConfig()
      if (view !== viewGen.current || gen !== generation.current) {
        disconnectRealtime()
        return
      }
      setRealtimeEnabled(cfg.enabled)
      if (cfg.enabled) {
        // WS 建连失败 / 首次鉴权被拒：connect 返回 false，回退长轮询
        const ok = await connectRealtime(sid, cursor)
        if (view !== viewGen.current || gen !== generation.current) {
          disconnectRealtime()
          return
        }
        if (ok) return
      }
      await runPollLoop(sid, cursor, gen)
    },
    [connectRealtime, disconnectRealtime, runPollLoop, stopPolling],
  )

  // 挂载即探测降级判据：运行中是否允许排队发送（不受开关限制，关闭时也要探测）
  useEffect(() => {
    let alive = true
    probeRealtimeConfig().then((cfg) => {
      if (alive) setRealtimeEnabled(cfg.enabled)
    })
    return () => {
      alive = false
    }
  }, [])

  // 首次加载：拉会话列表，默认打开最近一个（Drawer 按 play 挂载，playId 不会在实例内变化）
  useEffect(() => {
    let alive = true
    assistantApi
      .listSessions(playId)
      .then((list) => {
        if (!alive) return
        setSessions(list)
        setSessionId((cur) => cur ?? list[0]?.id ?? null)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [playId])

  /** 切换/新建会话时清空视图（在事件里做，不放 effect） */
  const resetView = useCallback(() => {
    viewGen.current += 1
    pendingResume.current = null
    stopPolling()
    setMessages([])
    setProposals([])
    setRunning(false)
    setActiveTool(null)
    setNotice(null)
    setQuestions(null)
    setPlanState(null)
    setTotState(null)
    setHarness(emptyHarness())
    setTaskRecords({})
    setQueued([])
  }, [stopPolling])

  const selectSession = useCallback(
    (id: number | null) => {
      if (id === sessionId) return
      resetView()
      setSessionId(id)
    },
    [resetView, sessionId],
  )

  // 会话变化：加载消息与提案；有运行中的轮次则从 last_cursor 续接
  useEffect(() => {
    if (sessionId == null) return
    // 用视图代际而非轮询代际判断：发送消息启动轮询不应作废正在进行的历史加载
    const view = viewGen.current
    Promise.all([assistantApi.getSession(sessionId), assistantApi.listProposals({ play: playId, session: sessionId })])
      .then(([detail, props]) => {
        if (view !== viewGen.current) return
        const { messages: msgs, ...meta } = detail
        setSessions((list) => upsert(list, meta))
        // 合并而非覆盖：发送消息可能先于这里返回
        setMessages((m) => msgs.reduce(upsert, m).sort(bySeq))
        setProposals((p) => props.reduce(upsert, p))
        // 历史消息自带 task_record：刷新后 trace 入口不依赖已丢失的事件流
        const recs: Record<number, number> = {}
        for (const m of msgs) if (m.task_record != null) recs[m.id] = m.task_record
        setTaskRecords((cur) => ({ ...recs, ...cur }))
        // 轮次已结束且最后停在 ask_user：恢复待回答的问题（运行中的轮次由事件流补齐）
        if (!detail.running_task_id && !pendingResume.current) setQuestions(pendingFromHistory(msgs))
        const pending = pendingResume.current?.sid === sessionId ? pendingResume.current : null
        pendingResume.current = null
        if (pending) {
          setMessages((m) => upsert(m, pending.message).sort(bySeq))
          void startPolling(sessionId, pending.cursor, view)
        } else if (detail.running_task_id && !abortRef.current) {
          // 已有订阅（加载期间刚发出消息）时不重启，避免用旧 cursor 覆盖
          void startPolling(sessionId, detail.last_cursor, view)
        }
      })
      .catch(() => {
        // 加载失败也要接上刚发出的那一轮
        const pending = pendingResume.current?.sid === sessionId ? pendingResume.current : null
        pendingResume.current = null
        if (pending) void startPolling(sessionId, pending.cursor, view)
      })
  }, [playId, sessionId, startPolling])

  // 进入 / 切换会话时从服务端恢复活跃计划：只依赖 GET /plan/，
  // 不把上一轮已结束的事件状态误恢复成执行中。已有事件建立的计划优先（cur ??）。
  useEffect(() => {
    if (sessionId == null) return
    const view = viewGen.current
    assistantApi
      .getPlan(sessionId)
      .then((res) => {
        if (view !== viewGen.current || !res.plan || res.plan.status !== 'ACTIVE') return
        const p = res.plan
        setPlanState((cur) => cur ?? {
          planId: p.id, goal: p.goal, steps: p.steps,
          progress: Math.round(p.progress * 100), status: p.status, complexity: 0,
        })
      })
      .catch(() => undefined)
  }, [sessionId])

  /** 发送消息；'queued' = 运行中指令已入队，'busy'/'queue_full' = 上一轮仍在进行/队列已满 */
  const send = useCallback(
    async (text: string): Promise<'ok' | 'queued' | 'busy' | 'queue_full' | 'budget' | 'error'> => {
      const content = text.trim()
      if (!content) return 'error'
      setNotice(null)
      // 回答以普通消息发送；发出后问题卡收起（发送失败时恢复，见 catch）
      const prevQuestions = questions
      setQuestions(null)
      // 发送前就记下，失败后「重试」才会重发这一条而不是上一条
      lastUserText.current = content
      // 记下发起时的视图；await 之后若用户已切换会话或面板已卸载，结果不再写入当前视图
      const view = viewGen.current
      const isNew = sessionId == null
      let sid = sessionId
      try {
        if (sid == null) {
          const created = await assistantApi.createSession(playId)
          setSessions((list) => [created, ...list])
          sid = created.id
        }
        const res = await assistantApi.sendMessage(sid, content)
        // 消息已发到原会话；视图已变则不追加消息、不订阅，回到该会话时会从历史加载
        if (view !== viewGen.current) return 'ok'
        if (res.queued) {
          // 运行中指令：不立即进消息流（后端不派发新轮次，queued 事件补同一 seq）
          setQueued((list) => (list.some((q) => q.seq === res.seq) ? list : [...list, { seq: res.seq, text: content }]))
          return 'queued'
        }
        setMessages((m) => upsert(m, res.message).sort(bySeq))
        // 发送响应是 task_record_id 的权威来源：trace 入口跟着这条用户消息走
        setTaskRecords((cur) => ({ ...cur, [res.message.id]: res.task_record_id }))
        if (!isNew) {
          void startPolling(sid, res.cursor, view)
        } else {
          // 新建会话：先登记订阅起点，再切换 sessionId，保证会话 effect 运行时一定能读到
          pendingResume.current = { sid, cursor: res.cursor, message: res.message }
          setSessionId(sid)
        }
        return 'ok'
      } catch (e) {
        if (view !== viewGen.current) return 'error'
        setQuestions(prevQuestions)
        // 会话已建好但消息没发出去：仍切到该会话，避免下次重试再建一个空会话
        if (isNew && sid != null) setSessionId(sid)
        // 计费类拒绝（402 积分不足 / 4029 每日额度 / 409 并发槽位）必须给可操作文案，
        // 不能落成「发送失败，请检查网络」；真实后端对本轮已置 FAILED，前端不重试、不进入运行态。
        const billing = billingErrorOf(e)
        if (billing) {
          setNotice({ kind: 'billing', text: billingErrorMessage(billing) })
          return 'error'
        }
        if (isAxiosError(e) && e.response?.status === 409) {
          // 409 有三种语义：上一轮尚未结束 / 运行中指令队列已满 / 会话费用已达上限。
          // 优先按后端语义标记 reason 分流，无 reason 的旧后端 / mock 回落到文案正则。
          const detail = getErrorMessage(e, '')
          const body = (e.response.data ?? {}) as Record<string, unknown>
          if (body.reason === 'queue_full') {
            setNotice({ kind: 'error', text: '运行中指令队列已满（每轮最多 3 条），请等当前轮次结束' })
            return 'queue_full'
          }
          if (body.reason === 'budget_exceeded' || /费用|预算/.test(detail)) {
            setNotice({ kind: 'budget', text: detail || '本会话已达费用上限' })
            return 'budget'
          }
          return 'busy'
        }
        setNotice({ kind: 'error', text: '发送失败，请检查网络后重试' })
        return 'error'
      }
    },
    [playId, questions, sessionId, startPolling],
  )

  const cancel = useCallback(async () => {
    if (sessionId == null) return
    // WS 已连接时走实时中断（interrupt_ack / 409 error）；否则沿用 HTTP cancel
    if (interruptRealtime()) return
    await assistantApi.cancel(sessionId).catch(() => undefined)
  }, [interruptRealtime, sessionId])

  const retry = useCallback(() => (lastUserText.current ? send(lastUserText.current) : Promise.resolve('error' as const)), [send])

  const newSession = useCallback(() => selectSession(null), [selectSession])

  /** 本地替换提案（apply / discard 后） */
  const replaceProposal = useCallback((p: AssistantProposal) => setProposals((list) => upsert(list, p)), [])

  /** 分支导航 / 压缩后重新加载会话、提案与计划；失败保留当前视图，不伪造成功 */
  const refreshSession = useCallback(async () => {
    if (sessionId == null) return
    const view = viewGen.current
    try {
      const [detail, props, planRes] = await Promise.all([
        assistantApi.getSession(sessionId),
        assistantApi.listProposals({ play: playId, session: sessionId }),
        assistantApi.getPlan(sessionId),
      ])
      if (view !== viewGen.current) return
      const { messages: msgs, ...meta } = detail
      setSessions((list) => upsert(list, meta))
      setMessages([...msgs].sort(bySeq))
      setProposals(props)
      if (!detail.running_task_id) setQuestions(pendingFromHistory(msgs))
      const recs: Record<number, number> = {}
      for (const m of msgs) if (m.task_record != null) recs[m.id] = m.task_record
      setTaskRecords(recs)
      setPlanState(planRes.plan ? {
        planId: planRes.plan.id, goal: planRes.plan.goal, steps: planRes.plan.steps,
        progress: Math.round(planRes.plan.progress * 100),
        status: planRes.plan.status, complexity: 0,
      } : null)
    } catch {
      // 网络 / 权限失败：当前分支与消息保持不变
    }
  }, [playId, sessionId])

  /** 放弃活跃计划：确认成功后保留已放弃态摘要，不继续显示为执行中 */
  const cancelPlan = useCallback(async () => {
    if (sessionId == null) return
    const res = await assistantApi.cancelPlan(sessionId)
    setPlanState((cur) => (cur && cur.planId === res.plan_id ? { ...cur, status: 'ABANDONED' } : cur))
  }, [sessionId])

  /** 用户消息 → 轮次 TaskRecord id（历史 task_record 优先，发送响应兜底） */
  const taskRecordOf = useCallback(
    (m: AssistantMessage) => m.task_record ?? taskRecords[m.id] ?? null,
    [taskRecords],
  )

  // 卸载时中止长轮询，并作废所有进行中的加载/发送，防止卸载后再启动轮询
  useEffect(
    () => () => {
      viewGen.current += 1
      stopPolling()
    },
    [stopPolling],
  )

  const session = sessions.find((s) => s.id === sessionId) ?? null
  return {
    sessions, session, sessionId, selectSession, newSession,
    messages, proposals, replaceProposal,
    running, runningTaskId: session?.running_task_id ?? null,
    queued, interrupting: realtimeInterrupting, realtimeEnabled, realtimeStatus,
    activeTool, notice, announcement, setAnnouncement,
    questions, dismissQuestions: () => setQuestions(null),
    planState, totState, harness, taskRecordOf,
    send, cancel, retry, refreshSession, cancelPlan,
  }
}
