import { isAxiosError } from 'axios'
import { App } from 'antd'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { assistantApi } from '@/api/assistant'
import { billingErrorOf, billingErrorMessage, getErrorMessage, localizeBackendMessage } from '@/api/client'
import { probeRealtimeConfig, useAssistantRealtime } from '@/hooks/useAssistantRealtime'
import type {
  ApprovalResume, AssistantApproval, AssistantEvent, AssistantMessage, AssistantProposal, AssistantQuestion,
  AssistantSession, CompactionData, ContentBlock, EvalData, HarnessSpan, PlanCreated, PlanFinished, PlanProgress,
  ReflectionData, ToolErrorData, TotExplored,
} from '@/types/assistant'
import { approvalErrorText, resumeFailureText, sortApprovalsAsc, statusFromDecision } from '@/utils/approval'

/** 待回答的提问：来自 question 事件，或从历史里最后一个未被用户回答的 ask_user 调用恢复 */
export type PendingQuestions = { toolUseId: string; questions: AssistantQuestion[] } | null

const asBlocks = (c: AssistantMessage['content']): ContentBlock[] => (typeof c === 'string' ? [{ type: 'text', text: c }] : c)

/** 刷新页面后从历史恢复：最后一条 ask_user 之后没有用户消息，即仍在等待回答 */
function pendingFromHistory(msgs: AssistantMessage[]): PendingQuestions {
  const sorted = [...msgs].sort((a, b) => a.seq - b.seq)
  for (let i = sorted.length - 1; i >= 0; i--) {
    const m = sorted[i]
    if (m === undefined) continue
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

/** billing = 402 积分不足 / 4029 额度 / 409 并发槽位：给钱包入口，不提供「重试」假动作；
 *  failure = 审批已记录但恢复失败：展示错误样式但不提供「重试」（恢复重试在运行诊断） */
export type TurnNotice = { kind: 'error' | 'budget' | 'cancelled' | 'billing' | 'failure'; text: string } | null

export type SendResult = 'ok' | 'queued' | 'busy' | 'queue_full' | 'budget' | 'approval_pending' | 'error'

/** 等待审批时发新消息的 409 approval_pending 信息（含无 PENDING 时的恢复/取消提示） */
export type ApprovalPendingInfo = {
  approvalId: number | null
  taskRecordId: number | null
  expiresAt: string
  toolName: string
  detail: string
  runId: number | null
  canResume: boolean
  canResumeReason: string
}

export type ApprovalDecisionOutcome =
  | { ok: true; approval: AssistantApproval; resume: ApprovalResume }
  | { ok: false; text: string; reason: string | null; resumeFailed?: boolean }

export type CancelWaitingOutcome =
  | { ok: true; cancelledApprovals: number; text: string }
  | { ok: false; text: string }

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
  /** 当前会话的执行审批（按会话全量拉取；PENDING 置顶由消费组件分组） */
  const [approvals, setApprovals] = useState<AssistantApproval[]>([])
  /** 当前弹层展示的审批 id（关闭弹层不清除审批列表/等待条） */
  const [approvalDialogId, setApprovalDialogId] = useState<number | null>(null)
  /** 等待审批时发送新消息收到的 409 approval_pending 信息 */
  const [approvalPending, setApprovalPending] = useState<ApprovalPendingInfo | null>(null)
  /** 审批已记录但本轮恢复失败（resume.ok=false 且非 running）：按审批 id 记录，关闭弹层/历史重开仍显示失败告警 */
  const [resumeFailures, setResumeFailures] = useState<Record<number, string>>({})
  /** 轮询代际：每次启动/停止长轮询递增，旧循环据此退出 */
  const generation = useRef(0)
  /** 视图代际：每次切换会话或卸载递增；加载与发送的异步结果据此判断是否仍属于当前视图 */
  const viewGen = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const lastUserText = useRef('')
  /** 审批列表 ref：异步回调/刷新对比过期时读取最新值，避免闭包陈旧 */
  const approvalsRef = useRef<AssistantApproval[]>([])
  /** 已自动弹过层的审批 id：重复事件/收尾刷新不重复弹层 */
  const surfacedApprovals = useRef<Set<number>>(new Set())
  /** 正在提交的审批 id：阻止同一审批重复提交 */
  const decidingIds = useRef<Set<number>>(new Set())
  /** 事件流最后位置（长轮询 cursor / WS 事件 id），审批恢复后从这里续订 */
  const cursorRef = useRef<string | null>(null)
  const sessionIdRef = useRef<number | null>(sessionId)
  /** 首条消息新建会话时，把订阅起点交给“切换会话”effect */
  const pendingResume = useRef<{ sid: number; cursor: string; message: AssistantMessage } | null>(null)
  /** 首条消息发送中：阻止首屏 listSessions 抢先自动选中会话，否则 pendingResume 晚到会错过切换 effect 的订阅 */
  const creatingSessionRef = useRef(false)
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

  // 会话 id 同步到 ref：审批异步回调（surface/refresh/cancel）在闭包外也能定位当前会话
  useEffect(() => {
    sessionIdRef.current = sessionId
  }, [sessionId])

  const updateApprovals = useCallback((fn: (list: AssistantApproval[]) => AssistantApproval[]) => {
    const next = fn(approvalsRef.current)
    approvalsRef.current = next
    setApprovals(next)
  }, [])

  /** 拉取本会话全部审批；有 PENDING 时对所在 run 再用 run approvals 刷新（触发后端惰性过期） */
  const loadApprovals = useCallback(
    async (sid: number, view: number, opts: { openPending?: boolean; openId?: number } = {}) => {
      try {
        const base = await assistantApi.listApprovals({ session: sid })
        if (view !== viewGen.current) return
        let merged = base
        const pending = base.filter((a) => a.status === 'PENDING')
        if (pending.length) {
          const runIds = [...new Set(pending.map((a) => a.run))]
          const groups = await Promise.all(
            runIds.map(async (runId) => {
              try {
                return (await assistantApi.listRunApprovals(runId)).approvals
              } catch {
                return null
              }
            }),
          )
          if (view !== viewGen.current) return
          const byRun = new Map<number, AssistantApproval[]>()
          runIds.forEach((runId, i) => {
            const group = groups[i]
            if (group) byRun.set(runId, group)
          })
          if (byRun.size) {
            const out: AssistantApproval[] = []
            const emitted = new Set<number>()
            for (const a of base) {
              if (!byRun.has(a.run)) {
                out.push(a)
                continue
              }
              if (emitted.has(a.run)) continue
              emitted.add(a.run)
              out.push(...(byRun.get(a.run) as AssistantApproval[]))
            }
            for (const [runId, group] of byRun) {
              if (emitted.has(runId)) continue
              const ids = new Set(out.map((x) => x.id))
              for (const x of group) if (!ids.has(x.id)) out.push(x)
            }
            merged = out
          }
        }
        const prev = approvalsRef.current
        updateApprovals(() => merged)
        const hasPending = merged.some((m) => m.status === 'PENDING')
        // 等待中收到过 409 approval_pending：对应审批转终态（过期/作废/已消费）或本会话已无 PENDING 时清掉，
        // 否则等待条会停在旧轮次；无 approval_id 的 orphan-waiting（无 PENDING 的等待任务）保留到取消本轮。
        setApprovalPending((cur) => {
          if (!cur || cur.approvalId == null) return cur
          const hit = merged.find((m) => m.id === cur.approvalId)
          if (hit) return hit.status === 'PENDING' ? cur : null
          return hasPending ? cur : null
        })
        const nowExpired = prev.some(
          (p) => p.status === 'PENDING' && merged.some((m) => m.id === p.id && m.status === 'EXPIRED'),
        )
        if (nowExpired) {
          const text = '审批已过期，本轮已结束，未执行该操作'
          setNotice({ kind: 'cancelled', text })
          setAnnouncement(text)
        }
        // 审批由 PENDING 变为终态（含 run approvals 触发的惰性过期）时，
        // 当前会话 meta 可能仍带着旧的 waiting_task_id/pending_approval：补一次会话刷新，避免等待条卡住
        const lostPending =
          prev.some((p) => p.status === 'PENDING') && !merged.some((m) => m.status === 'PENDING')
        if (lostPending) {
          void assistantApi
            .getSession(sid)
            .then((detail) => {
              if (view !== viewGen.current) return
              const { messages: _messages, ...meta } = detail
              setSessions((list) => upsert(list, meta))
            })
            .catch(() => undefined)
        }
        if (opts.openId != null) {
          const target = merged.find((a) => a.id === opts.openId)
          if (target) {
            surfacedApprovals.current.add(target.id)
            setApprovalDialogId(target.id)
            return
          }
        }
        if (opts.openPending) {
          const next = sortApprovalsAsc(merged.filter((a) => a.status === 'PENDING')).find(
            (a) => !surfacedApprovals.current.has(a.id),
          )
          if (next) {
            surfacedApprovals.current.add(next.id)
            setApprovalDialogId(next.id)
          }
        }
      } catch {
        // 审批列表拉取失败不打断会话主流程
      }
    },
    [updateApprovals],
  )

  /** 先刷新审批列表（run approvals 会触发后端惰性过期），再刷新会话 meta 使等待指针与列表一致 */
  const reloadApprovals = useCallback(
    async (sid: number, view: number, opts: { openPending?: boolean; openId?: number } = {}) => {
      await loadApprovals(sid, view, opts)
      if (view !== viewGen.current) return
      try {
        const detail = await assistantApi.getSession(sid)
        if (view !== viewGen.current) return
        const { messages: _messages, ...meta } = detail
        setSessions((list) => upsert(list, meta))
      } catch {
        // 会话元数据刷新失败不覆盖已更新的审批列表
      }
    },
    [loadApprovals],
  )

  /** 收到 approval_required：拉取完整审批（事件不带参数/摘要）后只弹一次层 */
  const surfaceApproval = useCallback(
    (approvalId: number) => {
      if (surfacedApprovals.current.has(approvalId)) return
      surfacedApprovals.current.add(approvalId)
      const view = viewGen.current
      assistantApi
        .getApproval(approvalId)
        .then((a) => {
          if (view !== viewGen.current) return
          updateApprovals((list) => upsert(list, a))
          if (a.status === 'PENDING') setApprovalDialogId(a.id)
        })
        .catch(() => {
          // 拉取失败：允许收尾刷新兜底重试打开
          surfacedApprovals.current.delete(approvalId)
          const sid = sessionIdRef.current
          if (sid != null && view === viewGen.current) void loadApprovals(sid, view, { openPending: true })
        })
    },
    [loadApprovals, updateApprovals],
  )

  const applyEvent = useCallback((ev: AssistantEvent) => {
    // 记录事件流位置：批准/拒绝后从暂停处续订，不丢后续事件
    if (ev.seq) cursorRef.current = ev.seq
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
      case 'approval_required':
        // 等待审批：本轮暂停（不发 done），结束当前订阅并由收尾刷新会话/审批
        setQueued([])
        setActiveTool(null)
        setNotice(null)
        setApprovalPending(null)
        setAnnouncement('有操作等待你的审批，请在审批弹层中处理')
        surfaceApproval(ev.data.approval_id)
        return true
      case 'approval_decided': {
        const d = ev.data
        const status = statusFromDecision(d.decision)
        const at = new Date().toISOString()
        updateApprovals((list) =>
          list.map((a) =>
            a.id === d.approval_id
              ? {
                  ...a,
                  status,
                  can_decide: false,
                  decided_at: a.decided_at ?? at,
                  decision_reason: d.reason || a.decision_reason,
                }
              : a,
          ),
        )
        setApprovalPending(null)
        if (d.decision === 'approved') setAnnouncement('已批准，助手继续执行')
        else if (d.decision === 'rejected') setAnnouncement('已拒绝该操作，助手继续处理')
        else if (d.decision === 'cancelled') setAnnouncement('审批已作废')
        return false
      }
      case 'approval_expired': {
        const d = ev.data
        const at = new Date().toISOString()
        updateApprovals((list) =>
          list.map((a) =>
            a.id === d.approval_id
              ? {
                  ...a,
                  status: 'EXPIRED',
                  can_decide: false,
                  decided_at: a.decided_at ?? at,
                  decision_reason: a.decision_reason || '审批已过期',
                }
              : a,
          ),
        )
        setApprovalPending(null)
        const text = '审批已过期，本轮已结束，未执行该操作'
        setNotice({ kind: 'cancelled', text })
        setAnnouncement(text)
        return false
      }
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
  }, [surfaceApproval, updateApprovals])

  /** 轮次收尾：清运行态并刷新会话元数据（标题、累计费用）与审批（含 CONSUMED 状态） */
  const finalizeTurn = useCallback(
    (sid: number) => {
      setRunning(false)
      setActiveTool(null)
      void reloadApprovals(sid, viewGen.current, { openPending: true })
    },
    [reloadApprovals],
  )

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
          cursorRef.current = res.cursor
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
          await sleep(BACKOFF_MS[Math.min(failures++, BACKOFF_MS.length - 1)] ?? 0)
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
    onInterruptError: (detail) => { void toast.error(detail || '停止失败') },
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
    void probeRealtimeConfig().then((cfg) => {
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
        // 发送首条消息期间可能已新建会话：与本地列表合并，不用迟到的首屏响应覆盖新会话
        setSessions((prev) => {
          const seen = new Set(list.map((s) => s.id))
          return [...list, ...prev.filter((s) => !seen.has(s.id))]
        })
        // 新建会话发送中不自动选中（否则 sessionId 先变、pendingResume 后到，切换 effect 错过订阅）
        setSessionId((cur) => cur ?? (creatingSessionRef.current ? null : list[0]?.id ?? null))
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
    cursorRef.current = null
    approvalsRef.current = []
    surfacedApprovals.current = new Set()
    decidingIds.current = new Set()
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
    setApprovals([])
    setApprovalDialogId(null)
    setApprovalPending(null)
    setResumeFailures({})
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
        cursorRef.current = detail.last_cursor
        // 合并而非覆盖：发送消息可能先于这里返回
        setMessages((m) => msgs.reduce(upsert, m).sort(bySeq))
        setProposals((p) => props.reduce(upsert, p))
        // 历史消息自带 task_record：刷新后 trace 入口不依赖已丢失的事件流
        const recs: Record<number, number> = {}
        for (const m of msgs) if (m.task_record != null) recs[m.id] = m.task_record
        setTaskRecords((cur) => ({ ...recs, ...cur }))
        // 轮次已结束且最后停在 ask_user：恢复待回答的问题（运行中的轮次由事件流补齐）
        if (!detail.running_task_id && !pendingResume.current) setQuestions(pendingFromHistory(msgs))
        // 刷新重放：会话 pending_approval / waiting_task_id 与审批列表重建弹层和待办
        void loadApprovals(sessionId, view, { openPending: true })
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
        if (view === viewGen.current) void loadApprovals(sessionId, view, { openPending: true })
        // 加载失败也要接上刚发出的那一轮
        const pending = pendingResume.current?.sid === sessionId ? pendingResume.current : null
        pendingResume.current = null
        if (pending) void startPolling(sessionId, pending.cursor, view)
      })
  }, [loadApprovals, playId, sessionId, startPolling])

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

  /** 发送消息；'queued' = 运行中指令已入队，'busy'/'queue_full' = 上一轮仍在进行/队列已满，
   *  'approval_pending' = 等待审批中（409），不创建新轮次 */
  const send = useCallback(
    async (text: string): Promise<SendResult> => {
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
      if (isNew) creatingSessionRef.current = true
      try {
        if (sid == null) {
          const created = await assistantApi.createSession(playId)
          setSessions((list) => [created, ...list])
          sid = created.id
        }
        const res = await assistantApi.sendMessage(sid, content)
        // 消息已发到原会话；视图已变则不追加消息、不订阅，回到该会话时会从历史加载
        if (view !== viewGen.current) return 'ok'
        // 新轮次已被接受：等待态结束，清掉之前 409 记录的等待信息
        setApprovalPending(null)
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
          // 409 语义：等待审批 / 运行中队列已满 / 会话费用已达上限 / 上一轮尚未结束。
          // 优先按后端语义标记 reason 分流，无 reason 的旧后端 / mock 回落到文案正则。
          const detail = getErrorMessage(e, '')
          const body = (e.response.data ?? {}) as Record<string, unknown>
          if (body.reason === 'approval_pending') {
            // 不创建新轮次、不自动批准；保留输入并展示待处理审批入口与 task_record_id/expires_at
            const info: ApprovalPendingInfo = {
              approvalId: typeof body.approval_id === 'number' ? body.approval_id : null,
              taskRecordId: typeof body.task_record_id === 'number' ? body.task_record_id : null,
              expiresAt: typeof body.expires_at === 'string' ? body.expires_at : '',
              toolName: typeof body.tool_name === 'string' ? body.tool_name : '',
              detail: typeof body.detail === 'string' && body.detail ? body.detail : '当前轮次等待审批，请先批准或拒绝',
              runId: typeof body.run_id === 'number' ? body.run_id : null,
              canResume: body.can_resume === true,
              canResumeReason: typeof body.can_resume_reason === 'string' ? body.can_resume_reason : '',
            }
            setApprovalPending(info)
            if (sid != null) void reloadApprovals(sid, view)
            return 'approval_pending'
          }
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
      } finally {
        if (isNew) creatingSessionRef.current = false
      }
    },
    [playId, questions, reloadApprovals, sessionId, startPolling],
  )

  const cancel = useCallback(async () => {
    if (sessionId == null) return
    const sid = sessionId
    // WS 已连接时走实时中断（interrupt_ack / 409 error）；否则沿用 HTTP cancel
    if (interruptRealtime()) return
    const view = viewGen.current
    try {
      const res = await assistantApi.cancel(sid)
      if (view !== viewGen.current) return
      setApprovalPending(null)
      if (res && res.cancelled_approvals > 0) {
        const text = `已取消本轮，作废 ${res.cancelled_approvals} 条待审批`
        setNotice({ kind: 'cancelled', text })
        setAnnouncement(text)
        setApprovalDialogId(null)
      }
      void reloadApprovals(sid, view)
    } catch {
      // 没有运行中的轮次（409）等：保持静默（silentErrorToast 已关闭全局 toast）
    }
  }, [interruptRealtime, reloadApprovals, sessionId])

  /** 取消等待审批的轮次：展示后端返回的 cancelled_approvals，未消费审批转 CANCELLED 后不可操作 */
  const cancelWaiting = useCallback(async (): Promise<CancelWaitingOutcome> => {
    if (sessionId == null) return { ok: false, text: '当前没有会话' }
    const sid = sessionId
    const view = viewGen.current
    try {
      const res = await assistantApi.cancel(sid)
      if (view !== viewGen.current) return { ok: false, text: '会话已切换' }
      const count = res?.cancelled_approvals ?? 0
      const text = count > 0 ? `已取消本轮，作废 ${count} 条待审批` : '已取消本轮'
      setApprovalPending(null)
      setApprovalDialogId(null)
      setRunning(false)
      setActiveTool(null)
      setNotice({ kind: 'cancelled', text })
      setAnnouncement(text)
      await reloadApprovals(sid, view)
      return { ok: true, cancelledApprovals: count, text }
    } catch (e) {
      if (view === viewGen.current) void reloadApprovals(sid, view)
      const text = getErrorMessage(e, '取消轮次失败')
      toast.error(text)
      return { ok: false, text }
    }
  }, [reloadApprovals, sessionId, toast])

  /** 批准/拒绝：提交 expected_args_hash 与理由；按响应 approval/resume 更新，不静默重试 */
  const decideApproval = useCallback(
    async (
      approval: AssistantApproval,
      decision: 'approved' | 'rejected',
      reason = '',
    ): Promise<ApprovalDecisionOutcome> => {
      if (decidingIds.current.has(approval.id)) {
        return { ok: false, text: '该审批正在处理中，请稍候', reason: null }
      }
      decidingIds.current.add(approval.id)
      const view = viewGen.current
      const trimmed = reason.trim()
      try {
        const res =
          decision === 'approved'
            ? await assistantApi.approveApproval(approval.id, {
                expected_args_hash: approval.args_hash,
                reason: trimmed,
              })
            : await assistantApi.rejectApproval(approval.id, { reason: trimmed })
        if (view !== viewGen.current) {
          return { ok: false, text: '会话已切换，审批结果将在重新打开后显示', reason: null }
        }
        const updated = res.approval
        updateApprovals((list) => upsert(list, updated))
        setApprovalPending(null)
        const resume = res.resume
        if (resume && resume.ok && (resume.dispatched || resume.reason === 'already_queued')) {
          setApprovalDialogId(null)
          setNotice(null)
          setAnnouncement(decision === 'approved' ? '已批准，助手继续执行' : '已拒绝该操作，助手继续处理')
          // 等待态结束：清掉会话上的等待指针（后台再以服务端为准刷新）
          setSessions((list) =>
            list.map((s) =>
              s.id === approval.session ? { ...s, waiting_task_id: null, pending_approval: null } : s,
            ),
          )
          // 事件流从暂停处续订：会收到 approval_decided 与恢复后的消息/done
          assistantApi
            .getSession(approval.session)
            .then((detail) => {
              if (view !== viewGen.current) return
              const { messages: _messages, ...meta } = detail
              setSessions((list) => upsert(list, meta))
            })
            .catch(() => undefined)
          if (approval.session === sessionIdRef.current) {
            void startPolling(approval.session, cursorRef.current, view)
          }
          return { ok: true, approval: updated, resume }
        }
        if (resume && resume.ok && resume.reason === 'waiting_approval') {
          setApprovalDialogId(null)
          setNotice(null)
          setAnnouncement(decision === 'approved' ? '已批准，还有待审批操作' : '已拒绝该操作，还有待审批操作')
          await reloadApprovals(approval.session, view, { openPending: true })
          return { ok: true, approval: updated, resume }
        }
        // 审批已记录但未恢复：不伪装为运行中，展示稳定失败原因且不自动重试；
        // resume.reason='running' 表示本轮已在运行、无需重复恢复，不算“未能恢复执行”失败告警
        const resumeReason = resume?.reason ?? null
        const resumeFailed = resumeReason !== 'running'
        if (resumeFailed) {
          setResumeFailures((cur) => ({ ...cur, [approval.id]: resumeFailureText(resumeReason) }))
        }
        const text = `审批已记录；${resumeFailureText(resumeReason)}。`
        setNotice({ kind: 'failure', text })
        setAnnouncement(text)
        await reloadApprovals(approval.session, view)
        return { ok: false, text, reason: resumeReason, resumeFailed }
      } catch (e) {
        if (view !== viewGen.current) return { ok: false, text: '会话已切换', reason: null }
        const body = isAxiosError(e) ? (e.response?.data as Record<string, unknown> | undefined) : undefined
        const reason = typeof body?.reason === 'string' ? body.reason : null
        const fallback = getErrorMessage(
          e,
          decision === 'approved' ? '批准失败，请稍后重试' : '拒绝失败，请稍后重试',
        )
        const text = approvalErrorText(reason, fallback)
        // 刷新服务端真实状态（过期/已消费/作废等）；不自动重试
        void reloadApprovals(approval.session, view)
        return { ok: false, text, reason }
      } finally {
        decidingIds.current.delete(approval.id)
      }
    },
    [reloadApprovals, startPolling, updateApprovals],
  )

  const openApproval = useCallback(
    (approvalId: number) => {
      const existing = approvalsRef.current.find((a) => a.id === approvalId)
      if (existing) {
        surfacedApprovals.current.add(approvalId)
        setApprovalDialogId(approvalId)
        return
      }
      const view = viewGen.current
      assistantApi
        .getApproval(approvalId)
        .then((a) => {
          if (view !== viewGen.current) return
          updateApprovals((list) => upsert(list, a))
          surfacedApprovals.current.add(approvalId)
          setApprovalDialogId(approvalId)
        })
        .catch(() => undefined)
    },
    [updateApprovals],
  )

  const closeApproval = useCallback(() => setApprovalDialogId(null), [])

  const refreshApprovals = useCallback(async () => {
    if (sessionId == null) return
    await reloadApprovals(sessionId, viewGen.current)
  }, [reloadApprovals, sessionId])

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
      void loadApprovals(sessionId, view)
    } catch {
      // 网络 / 权限失败：当前分支与消息保持不变
    }
  }, [loadApprovals, playId, sessionId])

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
  /** 当前等待中的审批：优先会话 pending_approval，其次最早请求的 PENDING */
  const pendingApproval = useMemo(() => {
    const list = sortApprovalsAsc(approvals.filter((a) => a.status === 'PENDING'))
    const fromSession = session?.pending_approval?.id
    if (fromSession != null) {
      const hit = list.find((a) => a.id === fromSession)
      if (hit) return hit
    }
    return list[0] ?? null
  }, [approvals, session])
  const dialogApproval = approvalDialogId != null ? approvals.find((a) => a.id === approvalDialogId) ?? null : null
  const waitingTaskId = approvalPending?.taskRecordId ?? session?.waiting_task_id ?? null
  // 等待审批不算运行中（running_task_id 为 null）；有等待任务或待审批即展示等待入口
  const waiting = !running && (pendingApproval != null || approvalPending != null || waitingTaskId != null)
  const waitExpiresAt = pendingApproval?.expires_at ?? approvalPending?.expiresAt ?? null
  // 等待态按 expires_at 注册一次性定时器：弹层关闭或未打开时到期也触发刷新（走后端惰性过期），
  // 避免等待条与「审批」页签停在旧的等待态；服务端时钟略慢仍返回 PENDING 时每秒重试，最多 30 次。
  useEffect(() => {
    if (!waiting || sessionId == null || !waitExpiresAt) return
    const expiresMs = Date.parse(waitExpiresAt)
    if (!Number.isFinite(expiresMs)) return
    let cancelled = false
    let retryTimer: number | undefined
    let attempts = 0
    const refresh = () => {
      void reloadApprovals(sessionId, viewGen.current).then(() => {
        if (cancelled || attempts >= 30) return
        attempts += 1
        retryTimer = window.setTimeout(refresh, 1000)
      })
    }
    const timer = window.setTimeout(refresh, Math.max(expiresMs - Date.now() + 150, 300))
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      if (retryTimer !== undefined) window.clearTimeout(retryTimer)
    }
  }, [waiting, sessionId, waitExpiresAt, reloadApprovals])
  return {
    sessions, session, sessionId, selectSession, newSession,
    messages, proposals, replaceProposal,
    running, runningTaskId: session?.running_task_id ?? null,
    queued, interrupting: realtimeInterrupting, realtimeEnabled, realtimeStatus,
    activeTool, notice, announcement, setAnnouncement,
    questions, dismissQuestions: () => setQuestions(null),
    planState, totState, harness, taskRecordOf,
    send, cancel, retry, refreshSession, cancelPlan,
    approvals, pendingApproval, dialogApproval, approvalDialogId, approvalPending, resumeFailures,
    waiting, waitingTaskId,
    openApproval, closeApproval, decideApproval, cancelWaiting, refreshApprovals,
  }
}
