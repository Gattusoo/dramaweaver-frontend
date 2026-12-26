// 创作助手 mock：按脚本依次推送事件，长轮询用等待队列模拟 XREAD BLOCK
import type {
  ApprovalResume, ApprovalStatus, AssistantApproval, AssistantEvent, AssistantMessage, AssistantProposal,
  AssistantSession, AssistantQuestion, CompactionData, ContentBlock, EvalData, HarnessSpan, PlanSnapshot,
  ProposalFields, ReflectionData, SessionTreeEntryNode, ToolErrorData, TreeBranchEntry, TurnTrace,
} from '@/types/assistant'
import type { CharacterRole, Play, Scene, ShotType, TimeOfDay } from '@/types/models'
import { formatText } from '@/utils/text'
import { state as S, type MockBody, type MockCtx, type MockQuery } from './adapter'
import { billingReject, sessionUser } from './billing'
import { mockNow } from './deterministic'

type Ctx = MockCtx
type Ev = AssistantEvent

const sessions: AssistantSession[] = []
const messages = new Map<number, AssistantMessage[]>()
const proposals: AssistantProposal[] = []
const events = new Map<number, Ev[]>()
const waiters = new Map<number, (() => void)[]>()
const timers = new Map<number, number[]>()
/** 运行中指令队列（ENABLE_REALTIME_EVENTS 仿真）：每会话最多 3 条未消费指令 */
const turnQueues = new Map<number, { seq: number; text: string }[]>()
const TURN_QUEUE_MAX = 3

/** mock 实时通道开关：localStorage `sp-mock-realtime=on` 模拟 ENABLE_REALTIME_EVENTS */
const realtimeEnabled = () =>
  typeof localStorage !== 'undefined' && localStorage.getItem('sp-mock-realtime') === 'on'

/** mock 信任分：localStorage `sp-mock-trust`（0-1），默认 0.52 */
function mockTrustScore() {
  if (typeof localStorage === 'undefined') return 0.52
  const stored = localStorage.getItem('sp-mock-trust')
  if (stored == null || stored.trim() === '') return 0.52
  const raw = Number(stored)
  return Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : 0.52
}

/** mock 渐进自主：localStorage `sp-mock-autonomy=on` 时提案生成即自动应用 */
const autonomyEnabled = () =>
  typeof localStorage !== 'undefined' && localStorage.getItem('sp-mock-autonomy') === 'on'
/** 短剧长期记忆（D7）：content 的哈希作为版本号，保存需带最近读取的版本 */
const memories = new Map<number, { content: string; revision: string; updated_at: string | null }>()

/** ── Harness 诊断（mock 与后端 trace/tree/plan 接口同构）──────────────── */
type MockPlan = PlanSnapshot & { session_id: number }
type MockTreeEntry = { id: string; parent_id: string | null; type: string; content: Record<string, unknown>; timestamp: string }
/** 轮次 id → 归属会话，防止 A 会话读取 B 会话的 trace */
const turnOwners = new Map<number, number>()
/** 轮次 id → trace 快照；轮次未结束时没有条目（端点返回 pending 状态） */
const turnTraces = new Map<number, { status: string; trace?: TurnTrace }>()
const plans: MockPlan[] = []
const trees = new Map<number, MockTreeEntry[]>()
const treeActive = new Map<number, string | null>()

/** mock 故障注入（浏览器验收用）：一次性失败后自动复位 */
const harnessMock = {
  failTrace: false,
  failNavigateOnce: false,
}
if (typeof window !== 'undefined') {
  ;(window as Window & { __spHarnessMock?: typeof harnessMock }).__spHarnessMock = harnessMock
}

/** ── 执行审批（mock 状态机，与 backend approvals.py 对齐）──────────────────
 *  PENDING → APPROVED/REJECTED → CONSUMED；PENDING → EXPIRED/CANCELLED。
 *  等待审批时 session.running_task_id 为 null，waiting_task_id 指向等待的轮次。 */
const APPROVAL_STATUSES: ApprovalStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'CONSUMED', 'CANCELLED']
const approvals: AssistantApproval[] = []
/** 测试钩子 markExpiryPassed 手动回拨过期的审批：decide 前不被惰性过期抢占，由 decide 的过期优先分支消费（不进序列化字段） */
const manualExpiryIds = new Set<number>()
type MockRun = { id: number; sessionId: number; playId: number; taskId: number }
const runs = new Map<number, MockRun>()
const taskRun = new Map<number, number>()
const waitingTasks = new Map<number, number>()
const approvalTask = new Map<number, number>()
type PausedTurn = {
  session: AssistantSession
  play: Play
  runId: number
  taskId: number
  approvalId: number
  resume: (decision: 'approved' | 'rejected', reason: string) => void
}
const pausedTurns = new Map<number, PausedTurn>()
const _SENSITIVE_HINTS = ['api_key', 'apikey', 'secret', 'password', 'authorization', 'credential', 'access_token', 'refresh_token', 'token']

function redactApprovalValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return '…'
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redactApprovalValue(v, depth + 1))
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value as Record<string, unknown>).slice(0, 50)) {
      out[key] = _SENSITIVE_HINTS.some((hint) => key.toLowerCase().includes(hint))
        ? '***'
        : redactApprovalValue(item, depth + 1)
    }
    return out
  }
  if (typeof value === 'string' && value.length > 200) return `${value.slice(0, 200)}…`
  return value
}

function approvalArgsSummary(input: Record<string, unknown>): Record<string, unknown> {
  return redactApprovalValue(input) as Record<string, unknown>
}

/** 64 位确定性十六进制 hash（mock 用；真实后端是 sha256） */
function approvalArgsHash(toolName: string, input: Record<string, unknown>): string {
  const text = `${toolName}:${JSON.stringify(input)}`
  return Array.from({ length: 8 }, (_, i) => revisionOf(`${i}:${text}`)).join('')
}

/** 审批有效期：localStorage `sp-mock-approval-ttl`（秒）仅用于验收过期流程，默认 900 */
function approvalTtlMs(): number {
  const raw = typeof localStorage !== 'undefined' ? Number(localStorage.getItem('sp-mock-approval-ttl')) : NaN
  return (Number.isFinite(raw) && raw > 0 ? raw : 900) * 1000
}

const canReadPlay = (playId: number, user = sessionUser()) => {
  if (user.is_platform_admin) return true
  return S.findPlay(playId).members.some((m) => m.user === user.id)
}

/** 列表/详情/run approvals 的角度：can_decide 按当前请求用户准确计算 */
const serializeApproval = (a: AssistantApproval, user = sessionUser()): AssistantApproval => ({
  ...a,
  can_decide: a.status === 'PENDING' && a.payer === user.id,
})

/** 会话上的 pending_approval 复现后端序列化器缺 request context 的现状：can_decide 恒为 false */
const serializeSessionPending = (a: AssistantApproval): AssistantApproval => ({ ...a, can_decide: false })

function sessionView(s: AssistantSession): AssistantSession {
  const pending = approvals.find((a) => a.session === s.id && a.status === 'PENDING')
  return {
    ...s,
    waiting_task_id: waitingTasks.get(s.id) ?? null,
    pending_approval: pending ? serializeSessionPending(pending) : null,
  }
}

function emitApprovalDecided(a: AssistantApproval, decision: 'approved' | 'rejected' | 'expired' | 'cancelled', reason = '') {
  const s = sessions.find((x) => x.id === a.session)
  if (!s) return
  emit(s, 'approval_decided', {
    approval_id: a.id,
    tool_use_id: a.tool_use_id,
    decision,
    reason: (reason || '').slice(0, 500),
  })
}

/** 过期/作废：失败等待中的任务（approval_expired + done failed） */
function failWaitingTurn(a: AssistantApproval) {
  const taskId = approvalTask.get(a.id)
  const paused = taskId != null ? pausedTurns.get(taskId) : undefined
  const s = paused?.session ?? sessions.find((x) => x.id === a.session)
  if (!paused || !s) return
  pausedTurns.delete(paused.taskId)
  if (waitingTasks.get(s.id) === paused.taskId) waitingTasks.delete(s.id)
  if (s.running_task_id === paused.taskId) s.running_task_id = null
  turnTraces.set(paused.taskId, { status: 'FAILED' })
  emit(s, 'approval_expired', { approval_id: a.id, tool_use_id: a.tool_use_id })
  emit(s, 'done', { outcome: 'failed' })
}

/** 惰性过期：GET session / run approvals / messages / cancel 等入口调用（与后端一致，GET 列表不调用）。
 *  markExpiryPassed 标记过的审批跳过——验收「decide 过期优先」分支时不被迟到的 GET 抢先翻成 EXPIRED。 */
function expireStale(sessionId?: number) {
  const now = mockNow()
  const stale = approvals
    .filter((a) => a.status === 'PENDING' && !manualExpiryIds.has(a.id) && (sessionId == null || a.session === sessionId) && Date.parse(a.expires_at) <= now)
    .sort((a, b) => Date.parse(a.requested_at) - Date.parse(b.requested_at) || a.id - b.id)
  for (const a of stale) {
    if (a.status !== 'PENDING') continue
    const at = new Date(now).toISOString()
    a.status = 'EXPIRED'
    a.decided_at = at
    a.decision_reason = '审批已过期'
    a.updated_at = at
    emitApprovalDecided(a, 'expired', '审批已过期')
    failWaitingTurn(a)
  }
}

/** 作废某任务下所有未消费审批（PENDING/APPROVED → CANCELLED），返回作废数量 */
function cancelApprovalsForTask(taskId: number, reason: string): number {
  const runId = taskRun.get(taskId)
  if (runId == null) return 0
  let count = 0
  for (const a of approvals) {
    if (a.run !== runId || (a.status !== 'PENDING' && a.status !== 'APPROVED')) continue
    manualExpiryIds.delete(a.id)
    a.status = 'CANCELLED'
    a.decided_at = new Date(mockNow()).toISOString()
    a.decision_reason = reason
    a.updated_at = a.decided_at
    emitApprovalDecided(a, 'cancelled', reason)
    count += 1
  }
  return count
}

function mockApprovalById(id: number): AssistantApproval | null {
  return approvals.find((a) => a.id === id) ?? null
}

/** mock 故障注入 / 验收辅助（浏览器验收用）：window.__spApprovalMock */
const approvalMock = {
  failNextDecide: null as null | { status?: number; body?: Record<string, unknown> },
  /** 下一次批准/拒绝已落库但不恢复执行（模拟后端 200 + resume.ok=false） */
  failNextResume: null as string | null,
  /** 调整会话累计费用（验收等待期间预算耗尽的上下文失效分支） */
  setSessionCost(sessionId: number, totalCost: number | string) {
    const s = sessions.find((x) => x.id === sessionId)
    if (!s) return false
    s.total_cost = String(totalCost)
    return true
  },
  list() {
    return approvals.map((a) => ({ ...a }))
  },
  /** 进行中的 mock 请求数（含模拟延迟）：等待本轮收尾刷新（run approvals / getSession）落地后再做时间敏感操作 */
  inflight() {
    return S.inflight()
  },
  expireNow(approvalId: number) {
    const a = mockApprovalById(approvalId)
    if (!a) return false
    manualExpiryIds.delete(approvalId)
    a.expires_at = new Date(mockNow() - 1000).toISOString()
    expireStale(a.session)
    return true
  },
  /** 仅把 PENDING 审批的 expires_at 置为过去（不触发惰性过期），验收 decide 的「过期优先」分支；
   *  标记后该审批在 decide 前不会被任何 GET 入口的惰性过期抢占（见 manualExpiryIds） */
  markExpiryPassed(approvalId: number) {
    const a = mockApprovalById(approvalId)
    if (!a || a.status !== 'PENDING') return false
    a.expires_at = new Date(mockNow() - 1000).toISOString()
    manualExpiryIds.add(a.id)
    return true
  },
  /** 把所有 PENDING 审批置为过期并触发惰性过期（视觉审计「过期只读」用） */
  expireAll() {
    manualExpiryIds.clear()
    const sessionsToExpire = new Set<number>()
    for (const a of approvals) {
      if (a.status !== 'PENDING') continue
      a.expires_at = new Date(mockNow() - 1000).toISOString()
      sessionsToExpire.add(a.session)
    }
    for (const sid of sessionsToExpire) expireStale(sid)
    return approvals.filter((a) => a.status === 'EXPIRED').length
  },
  /** 重复投递 approval_required 事件：验证前端事件幂等（不重复弹层/不重复条目） */
  duplicateRequired(approvalId: number) {
    const a = mockApprovalById(approvalId)
    const s = a ? sessions.find((x) => x.id === a.session) : undefined
    if (!a || !s) return false
    emit(s, 'approval_required', {
      approval_id: a.id, tool: a.tool_name, tool_use_id: a.tool_use_id,
      risk: a.risk, effect: a.effect, reason: a.reason, expires_at: a.expires_at,
    })
    return true
  },
  setPayer(approvalId: number, payer: number) {
    const a = mockApprovalById(approvalId)
    if (!a) return false
    a.payer = payer
    return true
  },
  /** 调整成员角色（验收非付款方只读 / 权限撤销导致的 approval_invalidated）；role=null 移出成员 */
  setMemberRole(playId: number, userId: number, role: 'owner' | 'editor' | 'viewer' | null) {
    let play: Play
    try {
      play = S.findPlay(playId)
    } catch {
      return false
    }
    const idx = play.members.findIndex((m) => m.user === userId)
    if (role == null) {
      if (idx >= 0) play.members.splice(idx, 1)
    } else if (idx >= 0) {
      const member = play.members[idx]
      if (member) play.members[idx] = { ...member, role }
    } else {
      play.members.push({ user: userId, username: `user${userId}`, role, accepted_at: S.nowIso() })
    }
    return true
  },
  reset() {
    approvals.length = 0
    manualExpiryIds.clear()
    runs.clear()
    taskRun.clear()
    waitingTasks.clear()
    approvalTask.clear()
    pausedTurns.clear()
    approvalMock.failNextDecide = null
    approvalMock.failNextResume = null
  },
}
if (typeof window !== 'undefined') {
  ;(window as Window & { __spApprovalMock?: typeof approvalMock }).__spApprovalMock = approvalMock
}

/** ── 视觉审计场景种子（window.__spApprovalScenario，由 tests/visual_audit.mjs 注入）──
 *  mode=dialog：等待审批会话（弹层自动打开 + 等待条）；
 *  mode=inbox：同上 + 已消费/已拒绝历史（关闭弹层后切「审批」页签看待办与历史）；
 *  mode=expired：无 PENDING，含已消费/已拒绝/已过期历史（展开历史点「查看」看只读弹层）。 */
type ApprovalVisualMode = 'dialog' | 'inbox' | 'expired'
declare global {
  interface Window {
    __spApprovalScenario?: { mode?: ApprovalVisualMode; playId?: number }
  }
}
let approvalScenarioSeeded = false
/** 验收钩子：localStorage `sp-mock-hold-sessions=1` 时把首屏会话列表挂起到新建会话后再释放，确定性复现会话自动选中竞态 */
let holdSessionsResolvers: (() => void)[] = []

function ensureApprovalScenario() {
  if (approvalScenarioSeeded || typeof window === 'undefined') return
  const scenario = window.__spApprovalScenario
  const mode = scenario?.mode
  if (mode !== 'dialog' && mode !== 'inbox' && mode !== 'expired') return
  approvalScenarioSeeded = true
  const playId = scenario?.playId ?? 1
  let p: Play
  try {
    p = S.findPlay(playId)
  } catch {
    return
  }
  const user = sessionUser()
  const now = mockNow()
  const at = new Date(now).toISOString()
  const sid = S.nextId()
  const s: AssistantSession = {
    id: sid, play: p.id, user: user.id, title: '保存记忆：女主当众反击设定', status: 'ACTIVE',
    total_cost: '0.004200', total_tokens: 480, running_task_id: null, waiting_task_id: null,
    pending_approval: null, last_cursor: null, max_cost: '0.050000', created_at: at, updated_at: at,
  }
  sessions.push(s)
  const content = '# 短剧创作约定\n\n- 女主在结尾当众反击，强化反转'
  const args = { content, revision: EMPTY_REVISION }
  const toolUseId = `toolu_seed_${sid}`
  pushMessage(s, 'user', '请保存记忆：女主当众反击设定')
  const assistantMsg = pushMessage(s, 'assistant', [
    { type: 'text', text: '这个操作需要你的执行审批，批准后才会继续。' },
    { type: 'tool_use', id: toolUseId, name: 'memory_save', input: args },
  ])
  const seedApproval = (
    id: number, runId: number, toolUse: string, inputArgs: Record<string, unknown>,
    status: ApprovalStatus, requestedAt: number, expiresAt: number,
    extra: Partial<AssistantApproval> = {},
  ): AssistantApproval => ({
    id, run: runId, session: sid, play: p.id, tool_name: 'memory_save', tool_use_id: toolUse,
    assistant_message: assistantMsg.id,
    args_hash: approvalArgsHash('memory_save', inputArgs), args_summary: approvalArgsSummary(inputArgs),
    risk: 'high', effect: 'write', stage: 'execution', status, scope: 'once',
    policy_fingerprint: 'mock-policy-v1', payer: user.id, requested_by: user.id,
    reason: 'execution_approval_required',
    requested_at: new Date(requestedAt).toISOString(), expires_at: new Date(expiresAt).toISOString(),
    decided_by: null, decided_at: null, decision_reason: '', consumed_at: null, resume_seq: 0,
    can_decide: false, created_at: new Date(requestedAt).toISOString(), updated_at: new Date(expiresAt).toISOString(),
    ...extra,
  })
  const registerRun = (runId: number, approvalId: number, taskId: number) => {
    runs.set(runId, { id: runId, sessionId: sid, playId: p.id, taskId })
    taskRun.set(taskId, runId)
    approvalTask.set(approvalId, taskId)
  }
  if (mode === 'dialog' || mode === 'inbox') {
    const runId = S.nextId()
    const taskId = S.nextId()
    const approvalId = S.nextId()
    approvals.push(seedApproval(approvalId, runId, toolUseId, args, 'PENDING', now, now + 15 * 60_000))
    registerRun(runId, approvalId, taskId)
    waitingTasks.set(sid, taskId)
  }
  if (mode === 'inbox' || mode === 'expired') {
    const rejRun = S.nextId()
    const rejTask = S.nextId()
    const rejId = S.nextId()
    approvals.push(seedApproval(
      rejId, rejRun, `toolu_seed_${sid}_rej`,
      { content: '# 短剧创作约定\n\n- 这条不需要写入', revision: EMPTY_REVISION },
      'REJECTED', now - 12 * 60_000, now + 3 * 60_000,
      {
        decided_by: user.id, decided_at: new Date(now - 11 * 60_000).toISOString(),
        decision_reason: '这条不需要写入',
      },
    ))
    registerRun(rejRun, rejId, rejTask)
    const conRun = S.nextId()
    const conTask = S.nextId()
    const conId = S.nextId()
    approvals.push(seedApproval(
      conId, conRun, `toolu_seed_${sid}_con`,
      { content: '# 短剧创作约定\n\n- 女主当众反击设定', revision: EMPTY_REVISION },
      'CONSUMED', now - 6 * 60_000, now + 9 * 60_000,
      {
        decided_by: user.id, decided_at: new Date(now - 5 * 60_000).toISOString(),
        consumed_at: new Date(now - 5 * 60_000).toISOString(), decision_reason: '同意写入记忆',
      },
    ))
    registerRun(conRun, conId, conTask)
  }
  if (mode === 'expired') {
    const expRun = S.nextId()
    const expTask = S.nextId()
    const expId = S.nextId()
    approvals.push(seedApproval(
      expId, expRun, toolUseId, args, 'EXPIRED', now - 16 * 60_000, now - 60_000,
      { decided_at: new Date(now - 1000).toISOString(), decision_reason: '审批已过期' },
    ))
    registerRun(expRun, expId, expTask)
  }
}

function planProgress(steps: PlanSnapshot['steps']) {
  return steps.length ? steps.filter((s) => s.status === 'COMPLETED').length / steps.length : 0
}

function activePlanOf(sessionId: number) {
  return [...plans].reverse().find((p) => p.session_id === sessionId && p.status === 'ACTIVE')
}

function updatePlan(sessionId: number, planId: number, patch: Partial<MockPlan>) {
  const p = plans.find((x) => x.session_id === sessionId && x.id === planId)
  if (p) Object.assign(p, patch, { updated_at: S.nowIso() })
}

/** 线性数据库消息 → 会话树条目（确定性 msg-{pk}），导航后新消息挂到活动条目下 */
function treeOf(s: AssistantSession): MockTreeEntry[] {
  let entries = trees.get(s.id)
  if (!entries) {
    entries = []
    trees.set(s.id, entries)
    treeActive.set(s.id, null)
  }
  for (const m of messages.get(s.id) ?? []) {
    const id = `msg-${m.id}`
    if (entries.some((e) => e.id === id)) continue
    const parent = treeActive.get(s.id) ?? entries.at(-1)?.id ?? null
    const text = typeof m.content === 'string' ? m.content : m.content.map((b) => (b.type === 'text' ? b.text : b.type)).join(' ')
    entries.push({
      id,
      parent_id: parent,
      type: m.role === 'user' ? 'user_message' : m.role === 'tool' ? 'tool_result' : 'assistant_message',
      content: { message_id: m.id, preview: text.slice(0, 80) },
      timestamp: m.created_at,
    })
    treeActive.set(s.id, id)
  }
  return entries
}

function addTreeEntry(s: AssistantSession, type: string, content: Record<string, unknown>, parentId?: string | null) {
  const entries = treeOf(s)
  entries.push({
    id: `${type}-${S.nextId()}`,
    parent_id: parentId === undefined ? (treeActive.get(s.id) ?? entries.at(-1)?.id ?? null) : parentId,
    type,
    content,
    timestamp: S.nowIso(),
  })
}

function branchPath(entries: MockTreeEntry[], entryId: string): TreeBranchEntry[] {
  const byId = new Map(entries.map((e) => [e.id, e]))
  const path: TreeBranchEntry[] = []
  let cur: string | null = entryId
  const seen = new Set<string>()
  while (cur && !seen.has(cur)) {
    seen.add(cur)
    const e = byId.get(cur)
    if (!e) break
    path.push({ id: e.id, type: e.type, content: e.content })
    cur = e.parent_id
  }
  return path.reverse()
}

function treeStructure(entries: MockTreeEntry[]): SessionTreeEntryNode {
  if (!entries.length) return { id: 'root', type: 'empty', children: [] }
  const ids = new Set(entries.map((e) => e.id))
  const children = new Map<string, MockTreeEntry[]>()
  const roots: MockTreeEntry[] = []
  for (const e of entries) {
    if (e.parent_id && ids.has(e.parent_id)) {
      children.set(e.parent_id, [...(children.get(e.parent_id) ?? []), e])
    } else {
      roots.push(e)
    }
  }
  const build = (e: MockTreeEntry): SessionTreeEntryNode => ({
    id: e.id,
    type: e.type,
    children: (children.get(e.id) ?? []).map(build),
    content_preview: JSON.stringify(e.content).slice(0, 50),
    timestamp: e.timestamp,
  })
  if (roots.length === 1) {
    const root = roots[0]
    if (root) return build(root)
  }
  return { id: 'virtual_root', type: 'virtual', children: roots.map(build) }
}

const dedupeSpans = (spans: HarnessSpan[]) => {
  const seen = new Set<string>()
  return spans.filter((s) => (seen.has(s.span_id) ? false : (seen.add(s.span_id), true)))
}

function totalsOf(spans: HarnessSpan[]): TurnTrace['totals'] {
  let model_calls = 0
  let tool_calls = 0
  let tool_retries = 0
  let tool_repairs = 0
  let input_tokens = 0
  let output_tokens = 0
  let cost = 0
  for (const s of spans) {
    const a = s.attributes
    if (s.kind === 'model_call') {
      model_calls += 1
      input_tokens += Number(a.input_tokens ?? 0)
      output_tokens += Number(a.output_tokens ?? 0)
      cost += Number(a.cost ?? 0)
    } else if (s.kind === 'tool_call') {
      tool_calls += 1
      tool_retries += Number(a.retries ?? 0)
      if (a.repaired) tool_repairs += 1
    }
  }
  return {
    model_calls, tool_calls, tool_retries, tool_repairs,
    input_tokens, output_tokens, cost: cost.toFixed(6),
  }
}

const STEP_MS = 900
/** 验收用：localStorage `sp-mock-turn-step-ms` 可放慢轮次，便于观察排队/中断 */
function stepMs() {
  const raw = typeof localStorage !== 'undefined' ? Number(localStorage.getItem('sp-mock-turn-step-ms')) : NaN
  return Number.isFinite(raw) && raw >= 100 ? raw : STEP_MS
}
const MAX_MEMORY_CHARS = 20000

/** mock 用确定性哈希代替 SHA-256：相同内容稳定、内容变化即不同 */
function revisionOf(content: string) {
  let h = 0
  for (let i = 0; i < content.length; i++) h = (h * 31 + content.charCodeAt(i)) >>> 0
  return h.toString(16).padStart(8, '0')
}
const EMPTY_REVISION = revisionOf('')

const findSession = (id: number) => {
  const s = sessions.find((x) => x.id === id)
  if (!s) throw S.httpError(404, { detail: '未找到。' })
  return s
}

function emit(s: AssistantSession, type: Ev['type'], data: unknown) {
  const list = events.get(s.id) ?? []
  list.push({ type, seq: String(list.length + 1), data } as Ev)
  events.set(s.id, list)
  s.last_cursor = String(list.length)
  for (const wake of waiters.get(s.id) ?? []) wake()
  waiters.set(s.id, [])
}

function pushMessage(s: AssistantSession, role: AssistantMessage['role'], content: string | ContentBlock[]) {
  const list = messages.get(s.id) ?? []
  const msg: AssistantMessage = { id: S.nextId(), session: s.id, seq: list.length + 1, role, content, task_record: s.running_task_id, created_at: S.nowIso() }
  list.push(msg)
  messages.set(s.id, list)
  return msg
}

const writable = (p: Play) => p.status.startsWith('PAUSED_AT_') || p.status === 'COMPLETED'

const findScene = (p: Play, sceneId: number | null) => p.episodes.flatMap((e) => e.scenes).find((x) => x.id === sceneId)
const sortedShots = (scene?: Scene) => (scene ? [...scene.shots].sort((a, b) => a.shot_number - b.shot_number) : [])

/** 读取目标当前可编辑字段（与提案 base_snapshot 比较判定过期） */
function currentFields(p: Play, pr: Pick<AssistantProposal, 'kind' | 'target_asset' | 'target_scene'>): ProposalFields | null {
  if (pr.kind === 'SCENE') {
    const sc = findScene(p, pr.target_scene)
    return sc ? { description: sc.description, mood: sc.mood } : null
  }
  const asset = S.assetsOf(p).find((a) => a.id === pr.target_asset)
  return asset ? { text: String(asset.metadata?.text ?? '') } : null
}

/** 结构提案的过期判定：有序 id 列表与快照不一致即 STALE */
function staleFor(pr: AssistantProposal, p: Play): boolean {
  if (pr.kind === 'SHOT_CREATE' || pr.kind === 'SHOT_DELETE') {
    const scene = findScene(p, pr.target_scene)
    if (!scene) return true
    const ids = sortedShots(scene).map((x) => x.id)
    const snap = pr.base_snapshot.shot_ids
    return Array.isArray(snap) && snap.join(',') !== ids.join(',')
  }
  if (pr.kind === 'SCENE_CREATE') {
    const ep = p.episodes.find((e) => e.id === pr.target_episode)
    if (!ep) return true
    const snap = pr.base_snapshot.scene_ids
    return Array.isArray(snap) && snap.join(',') !== ep.scenes.map((x) => x.id).join(',')
  }
  if (pr.kind === 'CHARACTER_CREATE' || pr.kind === 'CHARACTER_EDIT' || pr.kind === 'GENERATION') return false
  const cur = currentFields(p, pr)
  if (!cur) return true
  return Object.keys(pr.base_snapshot).some((k) => cur[k] !== pr.base_snapshot[k])
}

/** 生成一个只改一处的提案（mock 不调用模型）；按 prompt 关键词选择提案类型 */
function buildProposal(s: AssistantSession, p: Play, prompt: string, msgId: number): AssistantProposal | null {
  // 验收用：`sp-mock-impacted-ids` 注入受影响资产数（真实后端由 READY 资产推导），
  // 用于覆盖非 GENERATION 提案「应用并重做」的高成本提示；未设置时不注入。
  const injectedImpact =
    typeof localStorage !== 'undefined' ? Number(localStorage.getItem('sp-mock-impacted-ids')) : NaN
  const impactedIds =
    Number.isFinite(injectedImpact) && injectedImpact > 0
      ? Array.from({ length: injectedImpact }, (_, i) => 900000 + i)
      : []
  const base = {
    id: S.nextId(), session: s.id, message: msgId, play: p.id,
    target_asset: null, target_episode: null, target_scene: null, target_shot: null, target_character: null,
    base_version: null, impacted_asset_ids: impactedIds, result: {}, status: 'PENDING' as const,
    applied_asset: null, applied_by: null, applied_at: null, created_at: S.nowIso(),
  }
  const ep = p.episodes.find((e) => e.scenes.length) ?? p.episodes[0]
  const scene = ep?.scenes.at(-1)
  const shots = sortedShots(scene)

  // 插入镜头：after_shot_number=0 表示插到最前
  if (/插入镜头|新增一个镜头|加一个镜头|新增镜头/.test(prompt) && ep && scene) {
    const after = shots.at(-1)?.shot_number ?? 0
    return { ...base, kind: 'SHOT_CREATE', target_episode: ep.id, target_scene: scene.id, target_label: `第 ${ep.episode_number} 集 · 场景 ${scene.scene_number} · 在镜头 ${after} 之后插入`, base_snapshot: { shot_ids: shots.map((x) => x.id) }, payload: { after_shot_number: after, shot_type: 'CLOSE_UP', visual_prompt: '竖屏 9:16，特写，人物眼神由错愕转为决绝', dialogue: '林晚：这一次，换我说不。', dialogue_character_id: String(p.characters[1]?.id ?? ''), duration_estimate: 3 }, summary: '在场景结尾插入一个特写镜头，强化女主当众反击的决绝。', impacted_summary: { IMAGE: 1, AUDIO: 1 } }
  }
  // 删除镜头：payload 保留原内容用于展示（target_shot 因 SET_NULL 会变空）
  if (/删除镜头/.test(prompt) && ep && scene && shots.length) {
    const t = shots.at(-1)!
    return { ...base, kind: 'SHOT_DELETE', target_episode: ep.id, target_scene: scene.id, target_shot: t.id, target_label: `第 ${ep.episode_number} 集 · 场景 ${scene.scene_number} · 删除镜头 ${t.shot_number}`, base_snapshot: { shot_ids: shots.map((x) => x.id), shot_number: t.shot_number, visual_prompt: t.visual_prompt, dialogue: t.dialogue ?? '' }, payload: { shot_number: t.shot_number, visual_prompt: t.visual_prompt, dialogue: t.dialogue ?? '' }, summary: '删除这个拖节奏的镜头，让结尾更紧凑。', impacted_summary: { IMAGE: 1, AUDIO: 1, VIDEO: 1 } }
  }
  // 新增场景：追加到分集末尾
  if (/新增场景|新场景/.test(prompt) && ep) {
    return { ...base, kind: 'SCENE_CREATE', target_episode: ep.id, target_label: `第 ${ep.episode_number} 集 · 新增场景`, base_snapshot: { scene_ids: ep.scenes.map((x) => x.id) }, payload: { location: '废弃仓库', time_of_day: 'NIGHT', description: '女主孤身赴约，揭开幕后黑手真面目', mood: '惊悚' }, summary: '在分集末尾新增一场对峙戏，揭晓幕后黑手。', impacted_summary: { STORYBOARD: 2, IMAGE: 2, AUDIO: 2 } }
  }
  // 新增角色：name 在本剧内不能重复
  if (/新增角色|新角色|加个角色/.test(prompt)) {
    return { ...base, kind: 'CHARACTER_CREATE', target_label: '新角色 · 沈曼', base_snapshot: {}, payload: { name: '沈曼', role: 'SUPPORTING', description: '心机深沉的女二号，表面温柔', appearance_prompt: '27岁女性，酒红色长卷发，复古旗袍' }, summary: '新增女二号，制造三角冲突。', impacted_summary: { CHARACTER_REF: 1 } }
  }
  // 修改角色
  if (/修改角色|改角色|角色.*(更有气势|形象|性格)/.test(prompt) && p.characters[0]) {
    const c = p.characters[0]
    return { ...base, kind: 'CHARACTER_EDIT', target_character: c.id, target_label: `角色 · ${c.name}`, base_snapshot: { name: c.name, role: c.role, description: c.description, appearance_prompt: c.appearance_prompt }, payload: { name: c.name, role: c.role, description: '外冷内热，暗中布局，深不可测', appearance_prompt: c.appearance_prompt }, summary: '让男主更富层次：表面冷峻，实则步步为营。', impacted_summary: { CHARACTER_REF: 1, IMAGE: 3 } }
  }
  // 生成请求：redo_shot / redo_scene / preview_episode
  if (/重做|重新生成|重新渲染|生成预览/.test(prompt) && ep && scene) {
    const action = /预览/.test(prompt) ? 'preview_episode' : /场景/.test(prompt) ? 'redo_scene' : 'redo_shot'
    const targetId = action === 'redo_scene' ? scene.id : action === 'preview_episode' ? ep.id : (shots.at(-1)?.id ?? 0)
    const label = action === 'redo_shot' ? `第 ${ep.episode_number} 集 · 场景 ${scene.scene_number} · 重做镜头` : action === 'redo_scene' ? `第 ${ep.episode_number} 集 · 重做场景 ${scene.scene_number}` : `第 ${ep.episode_number} 集 · 生成预览`
    return { ...base, kind: 'GENERATION', target_episode: ep.id, target_scene: action === 'redo_scene' ? scene.id : null, target_shot: action === 'redo_shot' ? targetId : null, target_label: label, base_snapshot: {}, payload: { action, target_id: String(targetId), estimated_tasks: action === 'preview_episode' ? 1 : shots.length * 2 }, summary: '重新生成受影响资产，让画面与最新剧本一致。', impacted_summary: {} }
  }
  // 场景字段修改
  if (/场景|情绪/.test(prompt) && ep && scene) {
    const snap = { description: scene.description, mood: scene.mood }
    return { ...base, kind: 'SCENE', target_scene: scene.id, target_label: `第 ${ep.episode_number} 集 · 场景 ${scene.scene_number}`, base_snapshot: snap, payload: { description: `${scene.description}，女主忽然回头，当众撕碎婚约`, mood: '压抑后爆发' }, summary: '让场景结尾从被动离开改为主动反击，情绪由压抑转为爆发。', impacted_summary: { STORYBOARD: 3, IMAGE: 3, AUDIO: 2 } }
  }
  // 大纲 / 分集剧本
  const kind = /大纲/.test(prompt) ? 'OUTLINE' : 'EPISODE_SCRIPT'
  const asset = S.assetsOf(p).find((a) => a.asset_type === kind && a.status === 'READY' && (kind === 'OUTLINE' || a.episode === ep?.id))
  if (!asset) return null
  const text = String(asset.metadata?.text ?? '')
  const lines = text.split('\n')
  const last = lines.findLastIndex((l) => l.trim())
  lines[last] = kind === 'OUTLINE' ? `${lines[last]}（结尾追加反转：幕后黑手竟是陈叔）` : '大雨中，林晚停下脚步，转身将请柬当众撕碎。'
  lines.splice(last + 1, 0, ...(kind === 'OUTLINE' ? [] : ['顾承泽：你……', '林晚：这一次，换我说不。']))
  const label = kind === 'OUTLINE' ? '分集大纲' : ep ? `第 ${ep.episode_number} 集剧本` : '分集剧本'
  const impacted = kind === 'OUTLINE' ? { EPISODE_SCRIPT: p.episodes.length } : { STORYBOARD: 6, IMAGE: 6, AUDIO: 4 }
  return { ...base, kind, target_asset: asset.id, target_label: label, base_version: asset.version, base_snapshot: { text }, payload: { text: lines.join('\n') }, summary: '把结尾从女主离开改为当众反击，并补两句对白强化反转。', impacted_summary: impacted }
}

const QUESTIONS: AssistantQuestion[] = [
  { id: 'q_focus', prompt: '这次修改主要想强化哪一点？', type: 'single', options: ['结尾反转', '人物冲突', '节奏紧凑'], required: true },
  { id: 'q_length', prompt: '对白长度有没有上限要求？（如“不超过 20 字”）', type: 'text' },
]

function runTurn(s: AssistantSession, p: Play, prompt: string) {
  const recordId = s.running_task_id!
  const traceId = `trace-${recordId}`
  const startedAt = S.nowIso()
  const spans: HarnessSpan[] = []
  const evals: EvalData[] = []
  const pushSpan = (span: Omit<HarnessSpan, 'trace_id'>) => {
    const full = { ...span, trace_id: traceId }
    spans.push(full)
    emit(s, 'span', full)
  }
  const saveTrace = (outcome: string) => {
    const unique = dedupeSpans(spans)
    turnTraces.set(recordId, {
      status: outcome === 'success' || outcome === 'awaiting_user' ? 'SUCCESS' : 'CANCELLED',
      trace: {
        trace_id: traceId, started_at: startedAt, finished_at: S.nowIso(),
        outcome, totals: totalsOf(unique), spans: unique, evals,
      },
    })
  }

  // ask_user 流程：问题以普通消息回答，下一轮模型从历史中看到问题与回答
  const isAskUser = /[?？]/.test(prompt) && /要不要|可以吗|选择|还是|用哪个|选哪个|哪个/.test(prompt)
  // 复杂指令触发规划（模拟 ENABLE_PLANNING + ENABLE_PLANNING_TOT）：
  // 带多目标/结构性词汇的消息走 plan_created → plan_progress → plan_finished + tot_explored 序列
  const isPlanning = /同时|并且|全部|每一集|各集|结构|节奏|重写|整体/.test(prompt)
  // 持续计划：本轮结束后保留 ACTIVE，用于验证「进入/刷新会话时 GET /plan/ 恢复」
  const keepPlanActive = /持续计划|长期计划|暂停计划/.test(prompt)
  // 韧性演示（按提示词触发，便于浏览器验收不同 harness 状态）
  const retryDemo = /重试|瞬时|不稳定/.test(prompt)
  const repairDemo = /参数修复|修复参数/.test(prompt)
  const fallbackDemo = /备用|降级|兜底/.test(prompt)
  const terminateDemo = /工具终止|终止工具|工具失败|工具不可用/.test(prompt)
  const reflectionDemo = /反思|连续失败/.test(prompt)
  const evalDemo = /评估|诊断/.test(prompt)
  const compactDemo = /压缩/.test(prompt)
  const duplicateSpanDemo = /重复事件/.test(prompt)
  // 执行审批演示：memory_save（stage=execution / effect=write / risk=high）触发等待审批
  const isApprovalDemo = /审批|保存记忆|写入记忆|直接写入|更新记忆|更新长期记忆/.test(prompt)

  if (isApprovalDemo) {
    const step = stepMs()
    const toolUseId = `toolu_${S.nextId()}`
    const runId = S.nextId()
    const content = `用户要求：${prompt.slice(0, 80)}`
    const args: Record<string, unknown> = {
      content,
      revision: (memories.get(p.id) ?? { revision: EMPTY_REVISION }).revision,
    }
    const approvalId = S.nextId()
    let assistantMsgId: number | null = null
    let approvalCreated = false
    const steps: (() => void)[] = [
      () => {
        pushSpan({
          span_id: 's1', parent_id: null, kind: 'model_call', name: 'mock-tools', duration_ms: 320, status: 'ok',
          attributes: { provider: 'Mock', model: 'mock-tools', iteration: 1, input_tokens: 320, output_tokens: 96, cost: 0.0032, triggered_by_tool: null },
        })
        const msg = pushMessage(s, 'assistant', [
          { type: 'text', text: '这个操作需要你的执行审批，批准后才会继续。' },
          { type: 'tool_use', id: toolUseId, name: 'memory_save', input: args },
        ])
        assistantMsgId = msg.id
        emit(s, 'message', msg)
        emit(s, 'tool_call', { tool_use_id: toolUseId, name: 'memory_save', input: args })
      },
      () => {
        if (assistantMsgId == null || approvalCreated) return
        approvalCreated = true
        const now = mockNow()
        const at = new Date(now).toISOString()
        const approval: AssistantApproval = {
          id: approvalId, run: runId, session: s.id, play: p.id,
          tool_name: 'memory_save', tool_use_id: toolUseId, assistant_message: assistantMsgId,
          args_hash: approvalArgsHash('memory_save', args),
          args_summary: approvalArgsSummary(args),
          risk: 'high', effect: 'write', stage: 'execution', status: 'PENDING', scope: 'once',
          policy_fingerprint: 'mock-policy-v1', payer: s.user, requested_by: s.user,
          reason: 'execution_approval_required', requested_at: at,
          expires_at: new Date(now + approvalTtlMs()).toISOString(),
          decided_by: null, decided_at: null, decision_reason: '', consumed_at: null,
          resume_seq: 0, can_decide: false, created_at: at, updated_at: at,
        }
        approvals.push(approval)
        runs.set(runId, { id: runId, sessionId: s.id, playId: p.id, taskId: recordId })
        taskRun.set(recordId, runId)
        approvalTask.set(approval.id, recordId)
        waitingTasks.set(s.id, recordId)
        s.running_task_id = null
        pausedTurns.set(recordId, {
          session: s, play: p, runId, taskId: recordId, approvalId: approval.id,
          resume: (decision, reasonText) => {
            const approved = decision === 'approved'
            pausedTurns.delete(recordId)
            if (waitingTasks.get(s.id) === recordId) waitingTasks.delete(s.id)
            s.running_task_id = recordId
            const timer = window.setTimeout(() => {
              if (approved) {
                approval.status = 'CONSUMED'
                approval.consumed_at = new Date(mockNow()).toISOString()
                approval.updated_at = approval.consumed_at
                memories.set(p.id, {
                  content,
                  revision: revisionOf(content),
                  updated_at: approval.consumed_at,
                })
              }
              const result: ContentBlock = approved
                ? { type: 'tool_result', tool_use_id: toolUseId, content: JSON.stringify({ saved: true }) }
                : {
                    type: 'tool_result', tool_use_id: toolUseId, is_error: true,
                    content: JSON.stringify({ error: 'approval_rejected', reason: reasonText || '用户拒绝了该操作' }),
                  }
              emit(s, 'message', pushMessage(s, 'tool', [result]))
              emit(s, 'tool_result', { tool_use_id: toolUseId, is_error: !approved })
              pushSpan({
                span_id: 's2', parent_id: null, kind: 'tool_call', name: 'memory_save', duration_ms: 120,
                status: approved ? 'ok' : 'error',
                attributes: {
                  tool: 'memory_save', args_summary: JSON.stringify(approvalArgsSummary(args)), is_error: !approved,
                  attempts: 1, retries: 0, repaired: false, error_class: approved ? null : 'REJECTED',
                  fallback_chain: [], terminated: false, stop_reason: null,
                },
              })
              pushSpan({
                span_id: 's3', parent_id: null, kind: 'model_call', name: 'mock-tools', duration_ms: 210, status: 'ok',
                attributes: {
                  provider: 'Mock', model: 'mock-tools', iteration: 2, input_tokens: 300, output_tokens: 80,
                  cost: 0.0021, triggered_by_tool: 'memory_save',
                },
              })
              const text = approved ? '已完成「更新长期记忆」。' : '已收到拒绝，未执行该操作。'
              emit(s, 'message', pushMessage(s, 'assistant', [{ type: 'text', text }]))
              saveTrace('success')
              finish(s, 'success')
            }, step)
            timers.set(s.id, [timer])
          },
        })
        emit(s, 'approval_required', {
          approval_id: approval.id, tool: approval.tool_name, tool_use_id: approval.tool_use_id,
          risk: approval.risk, effect: approval.effect, reason: approval.reason, expires_at: approval.expires_at,
        })
        // 重复投递同一 approval_required：验证前端按 approval_id 幂等（不重复弹层/不重复条目）
        if (localStorage.getItem('sp-mock-dup-approval-event') === '1') {
          emit(s, 'approval_required', {
            approval_id: approval.id, tool: approval.tool_name, tool_use_id: approval.tool_use_id,
            risk: approval.risk, effect: approval.effect, reason: approval.reason, expires_at: approval.expires_at,
          })
        }
      },
    ]
    timers.set(s.id, steps.map((fn, i) => window.setTimeout(fn, step * (i + 1))))
    return
  }

  const planId = S.nextId()
  const overviewId = `toolu_${S.nextId()}`
  const toolId = `toolu_${S.nextId()}`
  const askId = `toolu_${S.nextId()}`
  const overview = { name: 'get_play_overview', input: {} }
  const tool = /大纲/.test(prompt)
    ? { name: 'get_outline', input: {} }
    : /角色|定妆/.test(prompt)
      ? { name: 'get_characters', input: {} }
      : { name: 'get_episode_script', input: { episode_number: 1 } }
  const blocks: ContentBlock[] = [
    { type: 'text', text: '我先看一下当前内容。' },
    { type: 'tool_use', id: overviewId, ...overview },
    { type: 'tool_use', id: toolId, ...tool },
    ...(isAskUser ? [{ type: 'tool_use' as const, id: askId, name: 'ask_user', input: { questions: QUESTIONS } }] : []),
  ]
  const planSteps = [
    { id: 1, description: '读取大纲与相关剧本现状', depends_on: [] as number[], status: 'PENDING' as const },
    { id: 2, description: '定位需要修改的分集与场景', depends_on: [1], status: 'PENDING' as const },
    { id: 3, description: '生成修改提案并等待用户审阅', depends_on: [2], status: 'PENDING' as const },
  ]
  if (isPlanning) {
    plans.push({
      id: planId, session_id: s.id, goal: prompt.slice(0, 60), steps: planSteps,
      status: 'ACTIVE', progress: 0, revisions: 0, created_at: S.nowIso(), updated_at: S.nowIso(),
    })
  }
  // 第二个工具本轮的实际结果（成功重试 / 参数修复 / 降级 / 终止只在最终 span 出现后展示）
  const attempts = terminateDemo || fallbackDemo || repairDemo ? 2 : retryDemo ? 3 : 1
  const toolSpan: Omit<HarnessSpan, 'trace_id'> = {
    span_id: 's3', parent_id: null, kind: 'tool_call', name: tool.name,
    duration_ms: retryDemo ? 980 : terminateDemo ? 140 : 260,
    status: terminateDemo ? 'error' : 'ok',
    attributes: {
      tool: tool.name, args_summary: JSON.stringify(tool.input), is_error: terminateDemo,
      attempts, retries: retryDemo ? 2 : 0, repaired: repairDemo,
      error_class: terminateDemo ? 'PERMANENT' : retryDemo ? 'TRANSIENT' : null,
      fallback_chain: fallbackDemo ? ['get_scene'] : [],
      terminated: terminateDemo, stop_reason: terminateDemo ? 'STOP_CLASS' : null,
    },
  }

  const steps: (() => void)[] = [
    () => {
      if (isPlanning) {
        emit(s, 'plan_created', { plan_id: planId, goal: prompt.slice(0, 60), steps: planSteps, complexity: 0.82 })
        emit(s, 'tot_explored', {
          decision: '在保持既有角色设定与主线冲突不变的前提下，逐场景微调节奏与对白密度',
          candidates: [
            { id: 'A', description: '逐场景微调节奏与对白密度', rationale: '改动局部、可分步应用，风险最低', score: 0.86 },
            { id: 'B', description: '整集重写后整体替换', rationale: '效果统一但会覆盖既有编辑，重做成本高', score: 0.61 },
          ],
          best_id: 'A',
          complexity: 0.82,
        })
      }
      pushSpan({
        span_id: 's1', parent_id: null, kind: 'model_call', name: 'mock-tools', duration_ms: 320, status: 'ok',
        attributes: { provider: 'Mock', model: 'mock-tools', iteration: 1, input_tokens: 320, output_tokens: 96, cost: 0.0032, triggered_by_tool: null },
      })
      const m = pushMessage(s, 'assistant', blocks)
      emit(s, 'message', m)
      emit(s, 'tool_call', { tool_use_id: overviewId, ...overview })
    },
    () => {
      emit(s, 'tool_result', { tool_use_id: overviewId, is_error: false })
      pushSpan({
        span_id: 's2', parent_id: null, kind: 'tool_call', name: overview.name, duration_ms: 90, status: 'ok',
        attributes: {
          tool: overview.name, args_summary: '{}', is_error: false, attempts: 1, retries: 0,
          repaired: false, error_class: null, fallback_chain: [], terminated: false, stop_reason: null,
        },
      })
      emit(s, 'tool_call', { tool_use_id: toolId, ...tool })
    },
    () => {
      emit(s, 'message', pushMessage(s, 'tool', [
        { type: 'tool_result', tool_use_id: overviewId, content: `《${p.title}》共 ${p.episodes.length} 集，当前状态 ${p.status}` },
        { type: 'tool_result', tool_use_id: toolId, content: '（当前内容）' },
      ]))
      emit(s, 'tool_result', { tool_use_id: toolId, is_error: terminateDemo })
      pushSpan(toolSpan)
      if (duplicateSpanDemo) pushSpan(toolSpan)
      if (terminateDemo) {
        const err: ToolErrorData = {
          tool: tool.name, error_class: 'PERMANENT', stop_reason: 'STOP_CLASS',
          reason: '上游供应商持续返回不可重试错误', attempts: 2, retries: 0, repaired: false, fallback_chain: [],
        }
        emit(s, 'tool_error', err)
      }
      if (reflectionDemo || terminateDemo) {
        const reflection: ReflectionData = {
          tool: tool.name, root_cause: '上游返回不可重试错误',
          lessons_learned: '该工具不可用时先跳过，改用已读取的内容继续',
          strategy_adjustment: { skip_tool: tool.name }, fail_count: 2,
        }
        emit(s, 'reflection', reflection)
        addTreeEntry(s, 'reflection', { ...reflection })
      }
      if (compactDemo) {
        const compaction: CompactionData = {
          summary: '已压缩早期对话，保留角色设定与当前修改目标。',
          first_kept_entry_id: treeActive.get(s.id) ?? null,
          tokens_before: 1800, compacted: 6, details: { source: 'mock' },
        }
        emit(s, 'compaction', compaction)
        addTreeEntry(s, 'compaction', { summary: compaction.summary })
      }
      if (isPlanning) {
        const progressSteps = planSteps.map((st, i) => (i < 2 ? { ...st, status: 'COMPLETED' as const } : { ...st, status: 'IN_PROGRESS' as const }))
        emit(s, 'plan_progress', { plan_id: planId, steps: progressSteps, progress: 0.66 })
        updatePlan(s.id, planId, { steps: progressSteps, progress: 0.66 })
      }
      if (isAskUser) emit(s, 'tool_call', { tool_use_id: askId, name: 'ask_user', input: { questions: QUESTIONS } })
    },
    () => {
      if (isAskUser) {
        emit(s, 'tool_result', { tool_use_id: askId, is_error: false })
        emit(s, 'question', { tool_use_id: askId, questions: QUESTIONS })
        emit(s, 'message', pushMessage(s, 'assistant', [{ type: 'text', text: '有几个细节需要你确认，回答后我再继续。' }]))
        saveTrace('awaiting_user')
        finish(s, 'awaiting_user')
        return
      }
      const pr = buildProposal(s, p, prompt, messages.get(s.id)!.at(-1)!.id)
      if (pr) {
        // 渐进自主仿真：四条件在真实后端内部判定，这里用 localStorage 开关直接演示角标
        if (autonomyEnabled()) {
          pr.status = 'APPLIED'
          pr.payload = { ...pr.payload, auto_applied: true }
          pr.applied_at = S.nowIso()
        }
        proposals.push(pr)
        emit(s, 'proposal', pr)
      }
      pushSpan({
        span_id: 's4', parent_id: null, kind: 'model_call', name: 'mock-tools', duration_ms: 360, status: 'ok',
        attributes: {
          provider: 'Mock', model: 'mock-tools', iteration: 2, input_tokens: 480, output_tokens: 120,
          cost: 0.0042, triggered_by_tool: tool.name,
        },
      })
      if (evalDemo) {
        const ev: EvalData = {
          point: 'turn_end',
          results: [{ name: 'script_consistency', ok: true, detail: { note: '结尾与角色设定一致' } }],
        }
        evals.push(ev)
        emit(s, 'eval', ev)
      }
      if (isPlanning && !keepPlanActive) {
        const doneSteps = planSteps.map((st) => ({ ...st, status: 'COMPLETED' as const }))
        emit(s, 'plan_progress', { plan_id: planId, steps: doneSteps, progress: 1 })
        emit(s, 'plan_finished', { plan_id: planId, status: 'COMPLETED' })
        updatePlan(s.id, planId, { steps: doneSteps, progress: 1, status: 'COMPLETED' })
      }
      const text = pr
        ? pr.status === 'APPLIED'
          ? `已自动应用修改「${pr.target_label}」（信任分达到阈值）。`
          : `已生成修改提案「${pr.target_label}」。${writable(p) ? '确认 diff 后点击应用即可。' : '当前流水线正在运行，暂停或完成后才能应用。'}`
        : '这部短剧还没有可修改的内容，等大纲或剧本生成后再试。'
      emit(s, 'message', pushMessage(s, 'assistant', [{ type: 'text', text }]))
      saveTrace('success')
      finish(s, 'success')
    },
  ]
  const step = stepMs()
  timers.set(s.id, steps.map((fn, i) => window.setTimeout(fn, step * (i + 1))))
}

function finish(s: AssistantSession, outcome: 'success' | 'cancelled' | 'awaiting_user') {
  for (const t of timers.get(s.id) ?? []) window.clearTimeout(t)
  timers.delete(s.id)
  turnQueues.delete(s.id)
  s.running_task_id = null
  s.total_cost = (Number(s.total_cost) + 0.0042).toFixed(6)
  // 与后端 cancel 语义一致：先 cancelled 再 done {outcome:"cancelled"}
  if (outcome === 'cancelled') emit(s, 'cancelled', {})
  emit(s, 'done', { outcome })
}

function waitEvents(s: AssistantSession, cursor: number, waitSec: number) {
  const ready = () => (events.get(s.id) ?? []).slice(cursor)
  if (ready().length) return Promise.resolve(ready())
  return new Promise<Ev[]>((resolve) => {
    const timer = window.setTimeout(() => resolve([]), Math.min(waitSec, 25) * 1000)
    waiters.set(s.id, [...(waiters.get(s.id) ?? []), () => (window.clearTimeout(timer), resolve(ready()))])
  })
}

const findProposal = (id: number) => {
  const pr = proposals.find((x) => x.id === id)
  if (!pr) throw S.httpError(404, { detail: '未找到。' })
  return pr
}

/** 与后端一致：大纲、删除镜头、生成请求不支持 redo（redo=true 返回 400） */
const NO_REDO = new Set(['OUTLINE', 'SHOT_DELETE', 'GENERATION'])

/** 审批列表过滤：status 大小写不敏感，非法值 → 空；session/run/play 非数字 → 空 */
function filterApprovalList(list: AssistantApproval[], query: MockQuery, user = sessionUser()): AssistantApproval[] {
  let rows = list.filter((a) => canReadPlay(a.play, user))
  if (query.status) {
    const upper = formatText(query.status, '').toUpperCase()
    rows = APPROVAL_STATUSES.includes(upper as ApprovalStatus)
      ? rows.filter((a) => a.status === upper)
      : []
  }
  for (const [param, field] of [['session', 'session'], ['run', 'run'], ['play', 'play']] as const) {
    const value = query[param]
    if (!value) continue
    const text = formatText(value, '').trim()
    rows = /^\d+$/.test(text) ? rows.filter((a) => a[field] === Number(text)) : []
  }
  return rows
}

function decideMockApproval(approvalId: number, decision: 'approved' | 'rejected', body: MockBody) {
  const user = sessionUser()
  const a = mockApprovalById(approvalId)
  // 非成员 / 不存在：与后端 get_object 一致返回 404
  if (!a || !canReadPlay(a.play, user)) throw S.httpError(404, { detail: '未找到。' })
  const reasonRaw: unknown = body?.reason ?? ''
  if (typeof reasonRaw !== 'string') {
    throw S.httpError(400, { detail: '参数校验失败', errors: { reason: ['应为字符串'] } })
  }
  const reason = reasonRaw
  if (reason.length > 2000) {
    throw S.httpError(400, { detail: '参数校验失败', errors: { reason: ['过长（上限2000字）'] } })
  }
  const expectedRaw: unknown = body?.expected_args_hash ?? ''
  if (typeof expectedRaw !== 'string' || expectedRaw.length > 64) {
    throw S.httpError(400, { detail: '参数校验失败', errors: { expected_args_hash: ['应为不超过64字符的字符串'] } })
  }
  const expected = expectedRaw
  if (approvalMock.failNextDecide) {
    const injected = approvalMock.failNextDecide
    approvalMock.failNextDecide = null
    throw S.httpError(injected.status ?? 409, injected.body ?? { detail: '审批操作失败', reason: 'approval_policy_changed' })
  }
  const now = mockNow()
  const nowIso = new Date(now).toISOString()
  // 后端 decide 顺序：过期优先于付款方/状态校验（过期 → 409 approval_expired）
  if (a.status === 'PENDING' && Date.parse(a.expires_at) <= now) {
    manualExpiryIds.delete(a.id)
    a.status = 'EXPIRED'
    a.decided_at = nowIso
    a.decision_reason = '审批已过期'
    a.updated_at = nowIso
    emitApprovalDecided(a, 'expired', '审批已过期')
    failWaitingTurn(a)
    throw S.httpError(409, { detail: '审批已过期', reason: 'approval_expired' })
  }
  if (user.id !== a.payer) {
    throw S.httpError(403, { detail: '只有付款方可以审批', reason: 'approval_payer_mismatch' })
  }
  if (a.status !== 'PENDING') {
    const code = a.status === 'CONSUMED' ? 'approval_consumed' : 'approval_not_pending'
    throw S.httpError(409, { detail: '审批已处理', reason: code })
  }
  if (expected.trim() && expected.trim() !== a.args_hash) {
    // 参数不匹配：审批保持 PENDING，不标记为已批准
    throw S.httpError(409, { detail: '审批参数已变化', reason: 'approval_invalidated' })
  }
  // validate_context（对齐后端 approvals.py）：payer/play 未变、仍有写权限（成员表 owner/editor）、未超预算
  const play = S.findPlay(a.play)
  const session = sessions.find((x) => x.id === a.session)
  const member = play.members.find((m) => m.user === a.payer)
  const canWrite = Boolean(member && (member.role === 'owner' || member.role === 'editor'))
  const overBudget = Boolean(session?.max_cost && Number(session.total_cost) >= Number(session.max_cost))
  let invalidReason = ''
  if (!session || session.user !== a.payer) invalidReason = 'approval_payer_changed'
  else if (a.play !== session.play) invalidReason = 'approval_play_changed'
  else if (!canWrite) invalidReason = 'approval_permission_revoked'
  else if (overBudget) invalidReason = 'approval_budget_exceeded'
  if (invalidReason) {
    a.status = 'CANCELLED'
    a.decided_at = nowIso
    a.decision_reason = `审批上下文已变化：${invalidReason}`
    a.updated_at = nowIso
    emitApprovalDecided(a, 'cancelled', a.decision_reason)
    failWaitingTurn(a)
    throw S.httpError(409, { detail: '审批上下文已变化，请重新发起', reason: 'approval_invalidated' })
  }
  a.status = decision === 'approved' ? 'APPROVED' : 'REJECTED'
  a.decided_by = user.id
  a.decided_at = nowIso
  a.decision_reason = reason.slice(0, 2000)
  a.updated_at = nowIso
  emitApprovalDecided(a, decision, a.decision_reason)
  const taskId = approvalTask.get(a.id)
  const paused = taskId != null ? pausedTurns.get(taskId) : undefined
  let resume: ApprovalResume
  if (paused) {
    const failReason = approvalMock.failNextResume
    if (failReason) {
      // 审批决定已落库，但恢复失败（对齐后端 resume.ok=false：任务转恢复确认，不再等待审批）
      approvalMock.failNextResume = null
      pausedTurns.delete(paused.taskId)
      if (waitingTasks.get(paused.session.id) === paused.taskId) waitingTasks.delete(paused.session.id)
      turnTraces.set(paused.taskId, { status: 'FAILED' })
      resume = { run_id: paused.runId, task_record_id: paused.taskId, ok: false, reason: failReason, status: 409 }
    } else {
      paused.resume(decision, reason)
      resume = {
        run_id: paused.runId, task_record_id: paused.taskId, ok: true, dispatched: true,
        lease_epoch: 1, replayed_from_seq: 0, last_seq: 0, safe_retry_tools: [], status: 202,
      }
    }
  } else {
    resume = { run_id: a.run, task_record_id: taskId, ok: false, reason: 'not_resumable', status: 409 }
  }
  return { approval: serializeApproval(a, user), resume }
}

export const assistantRoutes: Record<string, (ctx: Ctx) => unknown> = {
  // 实时通道降级判据与本人信任分级（mock 开关：sp-mock-realtime / sp-mock-trust）
  'GET /assistant/realtime/config/': () => {
    const enabled = realtimeEnabled()
    return { enabled, mode: enabled ? 'ws' : 'polling' }
  },
  'GET /assistant/trust/': () => {
    const score = mockTrustScore()
    return {
      trust_score: score,
      auto_approve_threshold: 0.8,
      level: score < 0.3 ? 'cautious' : score <= 0.7 ? 'standard' : 'trusted',
    }
  },
  'GET /assistant/sessions/': async ({ query }) => {
    if (typeof localStorage !== 'undefined' && localStorage.getItem('sp-mock-hold-sessions') === '1') {
      await new Promise<void>((resolve) => { holdSessionsResolvers.push(resolve) })
    }
    ensureApprovalScenario()
    return S.paginate(
      sessions.filter((s) => s.play === Number(query.play)).toReversed().map(sessionView),
      query,
    )
  },
  'POST /assistant/sessions/': ({ body }) => {
    const playId = Number(body.play_id)
    S.findPlay(playId)
    const s: AssistantSession = {
      id: S.nextId(), play: playId, user: sessionUser().id, title: '新会话', status: 'ACTIVE',
      total_cost: '0', total_tokens: 0, running_task_id: null, waiting_task_id: null, pending_approval: null,
      last_cursor: null, max_cost: '0.050000', created_at: S.nowIso(), updated_at: S.nowIso(),
    }
    sessions.push(s)
    const releaseHold = holdSessionsResolvers
    holdSessionsResolvers = []
    if (releaseHold.length) {
      if (typeof localStorage !== 'undefined') localStorage.removeItem('sp-mock-hold-sessions')
      window.setTimeout(() => { for (const resolve of releaseHold) resolve() }, 50)
    }
    return sessionView(s)
  },
  'GET /assistant/sessions/(\\d+)/': ({ params }) => {
    const s = findSession(Number(params[0]))
    // 后端序列化 running_task_id / waiting_task_id / pending_approval 时触发惰性过期
    expireStale(s.id)
    return { ...sessionView(s), messages: messages.get(s.id) ?? [] }
  },
  'POST /assistant/sessions/(\\d+)/messages/': async ({ params, body }) => {
    // 验收钩子：一次性延迟首条发送响应，配合 sp-mock-hold-sessions 确定性复现首屏会话列表迟到竞态
    const onceDelay = typeof localStorage !== 'undefined' ? localStorage.getItem('sp-mock-send-delay') : null
    if (onceDelay != null) {
      localStorage.removeItem('sp-mock-send-delay')
      const ms = Number(onceDelay)
      if (Number.isFinite(ms) && ms > 0) await new Promise((resolve) => window.setTimeout(resolve, ms))
    }
    const s = findSession(Number(params[0]))
    const content = formatText(body.text ?? '', '').trim()
    if (!content) throw S.httpError(400, { text: ['消息不能为空'] })
    expireStale(s.id)
    // 等待审批中：新消息返回 409 approval_pending，不创建新轮次（与后端 _approval_pending_response 对齐）
    const waiting = waitingTasks.get(s.id)
    if (waiting != null) {
      const pending = approvals.find((a) => a.session === s.id && a.status === 'PENDING')
      const payload: Record<string, unknown> = {
        detail: '当前轮次等待审批，请先批准或拒绝',
        reason: 'approval_pending',
        task_record_id: waiting,
      }
      if (pending) {
        payload.approval_id = pending.id
        payload.tool_name = pending.tool_name
        payload.expires_at = pending.expires_at
        throw S.httpError(409, payload)
      }
      const runId = taskRun.get(waiting)
      const run = runId != null ? runs.get(runId) : undefined
      if (run) payload.run_id = run.id
      const runApprovals = run ? approvals.filter((a) => a.run === run.id) : []
      const decided = runApprovals.some((a) => a.status === 'APPROVED' || a.status === 'REJECTED')
      payload.can_resume = decided
      if (!decided) {
        const statuses = new Set(runApprovals.map((a) => a.status))
        payload.can_resume_reason = statuses.has('EXPIRED')
          ? 'approval_expired'
          : statuses.has('CANCELLED')
            ? 'approval_cancelled'
            : 'approval_missing'
        payload.detail = '当前轮次等待审批但没有可用的审批决定，无法恢复；可用 task_record_id 调用取消接口结束该轮次'
      }
      throw S.httpError(409, payload)
    }
    // Phase 3.2（realtime D5）：运行中 → 有界指令队列（开关关闭保持既有 409）
    if (s.running_task_id) {
      if (!realtimeEnabled()) throw S.httpError(409, { detail: '上一轮还在进行，请稍候或先停止' })
      const queue = turnQueues.get(s.id) ?? []
      if (queue.length >= TURN_QUEUE_MAX) {
        throw S.httpError(409, { detail: `运行中指令队列已满（每轮最多 ${TURN_QUEUE_MAX} 条）`, reason: 'queue_full' })
      }
      const seq = S.nextId()
      queue.push({ seq, text: content })
      turnQueues.set(s.id, queue)
      emit(s, 'queued', { seq, text: content })
      const message: AssistantMessage = {
        id: S.nextId(), session: s.id, seq, role: 'user', content, task_record: s.running_task_id, created_at: S.nowIso(),
      }
      // 202 + queued：不派发新轮次，前端不并入消息流
      return S.mockResponse({ queued: true, task_record_id: s.running_task_id, seq, message }, {}, 202)
    }
    if (s.max_cost && Number(s.total_cost) >= Number(s.max_cost)) throw S.httpError(409, { detail: '本会话已达费用上限' })
    // 与真实后端一致：计费闸在占用 running_task 之前；余额不足 → 402/4001，不进入运行态
    billingReject('ai')
    if (s.title === '新会话') s.title = content.slice(0, 20)
    s.running_task_id = S.nextId()
    turnOwners.set(s.running_task_id, s.id)
    const cursor = s.last_cursor ?? '0'
    const message = pushMessage(s, 'user', content)
    runTurn(s, S.findPlay(s.play), content)
    return { task_record_id: s.running_task_id, cursor, seq: message.seq, message }
  },
  'GET /assistant/sessions/(\\d+)/events/': async ({ params, query }) => {
    const s = findSession(Number(params[0]))
    const evs = await waitEvents(s, Number(query.cursor ?? 0), Number(query.wait ?? 25))
    return { events: evs, cursor: evs.at(-1)?.seq ?? query.cursor ?? s.last_cursor ?? '0' }
  },
  'POST /assistant/sessions/(\\d+)/cancel/': ({ params }) => {
    const s = findSession(Number(params[0]))
    expireStale(s.id)
    let taskId: number | null = null
    let mode: 'running' | 'waiting' | null = null
    if (s.running_task_id) {
      taskId = s.running_task_id
      mode = 'running'
    } else if (waitingTasks.get(s.id) != null) {
      taskId = waitingTasks.get(s.id)!
      mode = 'waiting'
    }
    if (taskId == null || mode == null) {
      throw S.httpError(409, { detail: '没有运行中的轮次' })
    }
    const cancelledApprovals = cancelApprovalsForTask(taskId, '轮次已取消')
    pausedTurns.delete(taskId)
    turnTraces.set(taskId, { status: 'CANCELLED' })
    if (mode === 'running') {
      // 取消后轮次可能没有 trace；trace 端点返回轮次状态而不是 404
      finish(s, 'cancelled')
    } else {
      waitingTasks.delete(s.id)
      s.running_task_id = null
      emit(s, 'cancelled', {})
      emit(s, 'done', { outcome: 'cancelled' })
    }
    return { task_record_id: taskId, status: 'CANCELLED', cancelled_approvals: cancelledApprovals }
  },

  // ---- 执行审批（AssistantApprovalViewSet / AssistantRunViewSet.approvals）----
  'GET /assistant/approvals/': ({ query }) => {
    ensureApprovalScenario()
    const user = sessionUser()
    const rows = filterApprovalList(approvals, query, user)
      .sort((a, b) => Date.parse(b.requested_at) - Date.parse(a.requested_at) || b.id - a.id)
      .map((a) => serializeApproval(a, user))
    return S.paginate(rows, query)
  },
  'GET /assistant/approvals/(\\d+)/': ({ params }) => {
    const user = sessionUser()
    const a = mockApprovalById(Number(params[0]))
    if (!a || !canReadPlay(a.play, user)) throw S.httpError(404, { detail: '未找到。' })
    return serializeApproval(a, user)
  },
  'POST /assistant/approvals/(\\d+)/approve/': ({ params, body }) =>
    decideMockApproval(Number(params[0]), 'approved', body),
  'POST /assistant/approvals/(\\d+)/reject/': ({ params, body }) =>
    decideMockApproval(Number(params[0]), 'rejected', body),
  'GET /assistant/runs/(\\d+)/approvals/': ({ params, query }) => {
    const user = sessionUser()
    const run = runs.get(Number(params[0]))
    if (!run || !canReadPlay(run.playId, user)) throw S.httpError(404, { detail: '未找到。' })
    // 该端点先对会话做惰性过期（对齐后端 AssistantRunViewSet.approvals）
    expireStale(run.sessionId)
    let rows = approvals.filter((a) => a.run === run.id)
    if (query.status) {
      const upper = formatText(query.status, '').toUpperCase()
      rows = APPROVAL_STATUSES.includes(upper as ApprovalStatus)
        ? rows.filter((a) => a.status === upper)
        : []
    }
    rows = rows.sort((a, b) => Date.parse(a.requested_at) - Date.parse(b.requested_at) || a.id - b.id)
    return { run_id: run.id, approvals: rows.map((a) => serializeApproval(a, user)) }
  },

  // ---- Harness：轮次 trace / 会话树 / 压缩 / 计划（与后端 views.py 同构）----
  'GET /assistant/sessions/(\\d+)/turns/(\\d+)/trace/': ({ params }) => {
    const s = findSession(Number(params[0]))
    const recordId = Number(params[1])
    const owner = turnOwners.get(recordId)
    if (owner === undefined || owner !== s.id) throw S.httpError(404, { detail: '轮次不存在' })
    if (harnessMock.failTrace) {
      throw S.httpError(500, { detail: '轨迹服务暂时不可用（mock 故障注入）' })
    }
    const rec = turnTraces.get(recordId)
    if (!rec?.trace) {
      return { task_record_id: recordId, status: rec?.status ?? 'RUNNING', detail: '轮次尚未产出 trace' }
    }
    return { task_record_id: recordId, status: rec.status, trace: rec.trace }
  },
  'GET /assistant/sessions/(\\d+)/tree/': ({ params }) => {
    const s = findSession(Number(params[0]))
    const entries = treeOf(s)
    return {
      session_id: s.id,
      tree: treeStructure(entries),
      active_entry_id: treeActive.get(s.id) ?? null,
      total_entries: entries.length,
    }
  },
  'POST /assistant/sessions/(\\d+)/tree/navigate/': ({ params, body }) => {
    const s = findSession(Number(params[0]))
    if (s.running_task_id) throw S.httpError(409, { detail: '上一轮对话尚未结束' })
    if (harnessMock.failNavigateOnce) {
      harnessMock.failNavigateOnce = false
      throw S.httpError(409, { detail: '分支切换失败（mock 故障注入）' })
    }
    const entries = treeOf(s)
    const target = formatText(body?.entry_id ?? '', '')
    const entry = entries.find((e) => e.id === target)
    if (!entry) throw S.httpError(400, { entry_id: '条目不存在' })
    const previous = treeActive.get(s.id) ?? null
    treeActive.set(s.id, entry.id)
    let branchSummary: string | null = null
    if (previous && previous !== entry.id) {
      branchSummary = `已切换到条目 ${entry.id} 所在分支，被放弃分支的后续内容已摘要保留。`
      addTreeEntry(s, 'branch_summary', { summary: branchSummary }, entry.parent_id)
    }
    return {
      active_entry_id: entry.id,
      branch_summary: branchSummary,
      branch: branchPath(entries, entry.id),
    }
  },
  'POST /assistant/sessions/(\\d+)/tree/fork/': ({ params, body }) => {
    const s = findSession(Number(params[0]))
    const entries = treeOf(s)
    const target = formatText(body?.entry_id ?? '', '')
    const entry = entries.find((e) => e.id === target)
    if (!entry) throw S.httpError(400, { entry_id: '条目不存在' })
    return { entry_id: entry.id, path: branchPath(entries, entry.id) }
  },
  'POST /assistant/sessions/(\\d+)/compact/': ({ params, body }) => {
    const s = findSession(Number(params[0]))
    if (s.running_task_id) throw S.httpError(409, { detail: '上一轮对话尚未结束，暂不能压缩' })
    const instructions = formatText(body?.instructions ?? '', '')
    if (instructions.length > 1000) throw S.httpError(400, { instructions: '过长（上限1000字）' })
    const msgs = messages.get(s.id) ?? []
    const result: CompactionData = {
      summary: `已压缩早期对话，保留角色设定与当前修改目标。${instructions ? `聚焦：${instructions}` : ''}`,
      first_kept_entry_id: treeActive.get(s.id) ?? null,
      tokens_before: msgs.length * 800,
      compacted: Math.max(0, msgs.length - 4),
      details: { instructions },
    }
    addTreeEntry(s, 'compaction', { summary: result.summary })
    emit(s, 'compaction', result)
    return result
  },
  'GET /assistant/sessions/(\\d+)/plan/': ({ params }) => {
    const s = findSession(Number(params[0]))
    const plan = activePlanOf(s.id)
    if (!plan) return { plan: null, detail: '当前无活跃计划' }
    const snapshot: PlanSnapshot = {
      id: plan.id, goal: plan.goal, status: plan.status, steps: plan.steps,
      progress: planProgress(plan.steps), revisions: plan.revisions,
      created_at: plan.created_at, updated_at: plan.updated_at,
    }
    return { plan: snapshot }
  },
  'POST /assistant/sessions/(\\d+)/plan/cancel/': ({ params }) => {
    const s = findSession(Number(params[0]))
    const plan = activePlanOf(s.id)
    if (!plan) throw S.httpError(404, { detail: '当前无活跃计划' })
    plan.status = 'ABANDONED'
    plan.updated_at = S.nowIso()
    emit(s, 'plan_abandoned', { plan_id: plan.id, goal: plan.goal })
    return {
      plan_id: plan.id,
      status: 'ABANDONED',
      completed_steps: plan.steps.filter((st) => st.status === 'COMPLETED'),
    }
  },
  'GET /assistant/proposals/': ({ query }) => {
    const playId = Number(query.play)
    const sessionId = Number(query.session)
    const status = formatText(query.status ?? '', '')
    return S.paginate(
      proposals.filter((x) => x.play === playId && (!query.session || x.session === sessionId) && (!query.status || x.status === status)),
      query,
    )
  },
  'POST /assistant/proposals/(\\d+)/apply/': ({ params, body }) => {
    const pr = findProposal(Number(params[0]))
    const p = S.findPlay(pr.play)
    if (pr.status !== 'PENDING') throw S.httpError(409, { detail: '提案已处理', status: pr.status })
    if (!writable(p)) throw S.httpError(409, { detail: '流水线运行中，请在暂停或完成后应用' })
    if (staleFor(pr, p)) {
      pr.status = 'STALE'
      throw S.httpError(409, { detail: '目标内容已被修改，提案已过期', status: 'STALE' })
    }
    if (body?.redo && NO_REDO.has(pr.kind)) throw S.httpError(400, { detail: '该提案不支持应用并重做' })
    // oxlint-disable-next-line typescript/switch-exhaustiveness-check -- mock 只实现这几种提案的落库效果，其余类型由后面的 default 兜底
    switch (pr.kind) {
      case 'SHOT_CREATE': {
        const sc = findScene(p, pr.target_scene)!
        const after = Number(pr.payload.after_shot_number ?? 0)
        for (const sh of sortedShots(sc).reverse()) if (sh.shot_number > after) sh.shot_number += 1
        sc.shots.push({
          id: S.nextId(), scene: sc.id, shot_number: after + 1,
          shot_type: String(pr.payload.shot_type ?? 'CLOSE_UP') as ShotType, visual_prompt: String(pr.payload.visual_prompt ?? ''),
          dialogue: String(pr.payload.dialogue ?? ''), dialogue_character: pr.payload.dialogue_character_id ? Number(pr.payload.dialogue_character_id) : null,
          action_note: '', emotion_tag: '', duration_estimate: Number(pr.payload.duration_estimate ?? 3),
          status: 'PENDING', current_image_asset: null, current_audio_asset: null, created_at: S.nowIso(), updated_at: S.nowIso(),
        })
        break
      }
      case 'SHOT_DELETE': {
        const sc = findScene(p, pr.target_scene)!
        sc.shots = sc.shots.filter((x) => x.id !== pr.target_shot)
        sortedShots(sc).forEach((sh, i) => { sh.shot_number = i + 1 })
        break
      }
      case 'SCENE_CREATE': {
        const epp = p.episodes.find((e) => e.id === pr.target_episode)!
        epp.scenes.push({
          id: S.nextId(), episode: epp.id, scene_number: epp.scenes.length + 1,
          location: String(pr.payload.location ?? ''), time_of_day: String(pr.payload.time_of_day ?? 'DAY') as TimeOfDay,
          description: String(pr.payload.description ?? ''), mood: String(pr.payload.mood ?? ''),
          status: 'PENDING', shots: [], created_at: S.nowIso(), updated_at: S.nowIso(),
        })
        break
      }
      case 'CHARACTER_CREATE': {
        const name = String(pr.payload.name ?? '')
        if (p.characters.some((c) => c.name === name)) throw S.httpError(400, { detail: '本剧已有同名角色' })
        p.characters.push({
          id: S.nextId(), play: p.id, name, role: String(pr.payload.role ?? 'SUPPORTING') as CharacterRole,
          description: String(pr.payload.description ?? ''), appearance_prompt: String(pr.payload.appearance_prompt ?? ''),
          reference_image: null, voice_profile: null, lora_model_id: '', created_at: S.nowIso(), updated_at: S.nowIso(),
        })
        break
      }
      case 'CHARACTER_EDIT': {
        const c = p.characters.find((x) => x.id === pr.target_character)
        if (c) Object.assign(c, {
          name: String(pr.payload.name ?? c.name), role: String(pr.payload.role ?? c.role) as CharacterRole,
          description: String(pr.payload.description ?? c.description), appearance_prompt: String(pr.payload.appearance_prompt ?? c.appearance_prompt),
        })
        break
      }
      case 'GENERATION':
        pr.result = { task_record_ids: [S.nextId(), S.nextId()] }
        break
      case 'SCENE':
        Object.assign(findScene(p, pr.target_scene)!, pr.payload)
        break
      default: {
        const asset = S.assetsOf(p).find((a) => a.id === pr.target_asset)!
        // 与后端 _new_text_asset 一致：应用产生新版本，旧版本保留为 SUPERSEDED（版本条回看）
        S.assetsOf(p).push({
          ...asset, id: S.nextId(), status: 'SUPERSEDED',
          metadata: { ...asset.metadata }, updated_at: S.nowIso(),
        })
        asset.metadata = { ...asset.metadata, text: String(pr.payload.text ?? ''), source: 'assistant', proposal_id: pr.id }
        asset.version += 1
        asset.updated_at = S.nowIso()
      }
    }
    // 同一目标的其它 PENDING 提案标记 STALE
    for (const other of proposals) {
      if (other !== pr && other.status === 'PENDING'
        && other.target_asset === pr.target_asset && other.target_scene === pr.target_scene
        && other.target_shot === pr.target_shot && other.target_character === pr.target_character
        && other.target_episode === pr.target_episode) other.status = 'STALE'
    }
    Object.assign(pr, { status: 'APPLIED', applied_by: 1, applied_at: S.nowIso() })
    return pr
  },
  'POST /assistant/proposals/(\\d+)/discard/': ({ params }) => {
    const pr = findProposal(Number(params[0]))
    if (pr.status !== 'PENDING') throw S.httpError(409, { detail: '提案已处理', status: pr.status })
    pr.status = 'DISCARDED'
    return pr
  },

  // 提案预览（preview.py proposal_preview 的 mock 形状）：before/after + 字段级 diff + 成本估算
  'GET /assistant/proposals/(\\d+)/preview/': async ({ params }) => {
    // 验收用故障注入：`sp-mock-preview-down=1` 模拟预览端点不可用（费用提示应降级为「未加载」）
    // `sp-mock-preview-delay` 延迟响应，用于验证费用请求期间防重与卸载后不弹旧确认框
    const delay = typeof localStorage !== 'undefined' ? Number(localStorage.getItem('sp-mock-preview-delay')) : NaN
    if (Number.isFinite(delay) && delay > 0) await new Promise((resolve) => setTimeout(resolve, delay))
    if (typeof localStorage !== 'undefined' && localStorage.getItem('sp-mock-preview-down') === '1') {
      throw S.httpError(500, { detail: '预览服务暂不可用' })
    }
    const pr = findProposal(Number(params[0]))
    const stale = staleFor(pr, S.findPlay(pr.play))
    // before 取 mock 当前的真实数据（currentFields），after = before + payload
    const before = (currentFields(S.findPlay(pr.play), pr) ?? {}) as Record<string, unknown>
    const after = { ...before, ...pr.payload } as Record<string, unknown>
    const diff = Object.keys(new Set([...Object.keys(before), ...Object.keys(after)]))
      .filter((k) => before[k] !== after[k])
      .map((k) => ({
        field: k,
        old: before[k],
        new: after[k],
        change: !(k in before) ? 'added' : !(k in after) ? 'removed' : 'modified',
      }))
    const impacted = pr.impacted_asset_ids.length
    // 与后端 preview.py 一致：requires_confirm 由合计金额 >= ALERT_THRESHOLD(1.00) 决定
    const estimated = impacted ? (0.05 * (impacted - 1) + 0.02).toFixed(4) : '0'
    return {
      id: pr.id, kind: pr.kind, summary: pr.summary, status: pr.status,
      before, after, diff,
      cost_estimate: impacted
        ? {
            assets: { IMAGE: impacted - 1, AUDIO: 1 },
            estimated_cost: estimated,
            breakdown: [
              { asset_type: 'IMAGE', count: impacted - 1, unit_cost: '0.05', subtotal: (0.05 * (impacted - 1)).toFixed(4) },
              { asset_type: 'AUDIO', count: 1, unit_cost: '0.02', seconds: '2.0', subtotal: '0.0200' },
            ],
            requires_confirm: Number(estimated) >= 1,
          }
        : { assets: {}, estimated_cost: '0', breakdown: [], requires_confirm: false },
      stale_reason: stale ? '目标内容已被更新' : null,
      impacted_count: impacted,
    }
  },

  // 长期记忆：短剧成员可读；保存需带 revision，不一致返回 409 并附最新内容
  'GET /assistant/memories/(\\d+)/': ({ params }) => {
    const p = S.findPlay(Number(params[0]))
    return memories.get(p.id) ?? { content: '', revision: EMPTY_REVISION, updated_at: null }
  },
  'PUT /assistant/memories/(\\d+)/': ({ params, body }) => {
    const p = S.findPlay(Number(params[0]))
    const content = formatText(body.content ?? '', '')
    const revision = formatText(body.revision ?? '', '')
    if (content.length > MAX_MEMORY_CHARS) throw S.httpError(400, { content: [`记忆超过 ${MAX_MEMORY_CHARS} 字`] })
    const cur = memories.get(p.id) ?? { content: '', revision: EMPTY_REVISION, updated_at: null }
    if (revision !== cur.revision) throw S.httpError(409, { detail: '记忆已被修改，请重新读取并合并后再保存', ...cur })
    const next = { content, revision: revisionOf(content), updated_at: S.nowIso() }
    memories.set(p.id, next)
    return next
  },
}
