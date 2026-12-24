// 创作助手类型：与 ShortPlayGenerating/apps/creation/assistant 下的 serializers/views 对齐
// 事件流后端实现在 events.py：事件 {id, seq, type, data, ts}，前端只用 type/seq/data

/** Anthropic 风格 content block（后端原样落库并回放给模型） */
export type TextBlock = { type: 'text'; text: string }
export type ToolUseBlock = { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
export type ToolResultBlock = {
  type: 'tool_result'
  tool_use_id: string
  content: string | TextBlock[]
  is_error?: boolean
}
export type ContentBlock = TextBlock | ToolUseBlock | ToolResultBlock

export type AssistantRole = 'user' | 'assistant' | 'tool'

export interface AssistantMessage {
  id: number
  session: number
  /** 会话内递增 */
  seq: number
  role: AssistantRole
  content: string | ContentBlock[]
  task_record: number | null
  created_at: string
}

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'CONSUMED' | 'CANCELLED'

/** 执行审批（AssistantApprovalSerializer）。
 *  字段名是 run / session / play / payer（不是 run_id / payer_id）；
 *  can_decide 由后端按请求用户计算：status=PENDING 且 payer=当前用户。
 *  注意：会话 pending_approval 的序列化器未传 request context，can_decide 恒为 false，
 *  前端需以当前登录用户 id 与 payer 比较兜底（见 canDecideApproval）。 */
export interface AssistantApproval {
  id: number
  run: number
  session: number
  play: number
  tool_name: string
  tool_use_id: string
  assistant_message: number | null
  args_hash: string
  args_summary: Record<string, unknown>
  risk: string
  effect: string
  stage: string
  status: ApprovalStatus
  scope: string
  policy_fingerprint: string
  payer: number
  requested_by: number | null
  reason: string
  requested_at: string
  expires_at: string
  decided_by: number | null
  decided_at: string | null
  decision_reason: string
  consumed_at: string | null
  resume_seq: number | null
  can_decide: boolean
  created_at: string
  updated_at: string
}

/** GET /assistant/runs/{run_id}/approvals/ */
export interface RunApprovalsResponse {
  run_id: number
  approvals: AssistantApproval[]
}

/** POST /assistant/approvals/{id}/approve|reject/ 的 resume 字段（run_journal.resume_run）。
 *  ok=false 时仍需展示审批已记录但恢复失败的原因，不伪装为运行中。 */
export interface ApprovalResume {
  run_id?: number
  task_record_id?: number | undefined
  ok: boolean
  dispatched?: boolean
  reason?: string
  status?: number
  approval_id?: number
  changes?: unknown[]
  tools?: string[]
  lease_epoch?: number
  replayed_from_seq?: number
  last_seq?: number
  safe_retry_tools?: string[]
}

export interface ApprovalDecisionResponse {
  approval: AssistantApproval
  resume: ApprovalResume | null
}

/** POST /assistant/sessions/{id}/cancel/ */
export interface CancelSessionResponse {
  task_record_id: number
  status: 'CANCELLED'
  cancelled_approvals: number
}

export interface AssistantSession {
  id: number
  play: number
  user: number
  title: string
  status: 'ACTIVE' | 'ARCHIVED'
  total_cost: string
  total_tokens: number
  /** 运行中的轮次（TaskRecord id）；刷新页面后据此续接。等待审批时为 null */
  running_task_id: number | null
  /** 等待审批的轮次（TaskRecord id）；与 running_task_id 互斥 */
  waiting_task_id: number | null
  /** 当前待审批（无则 null）；后端序列化时缺 request context，can_decide 恒为 false */
  pending_approval: AssistantApproval | null
  /** 事件流最后位置（Redis Stream ID `ms-seq`），续接起点 */
  last_cursor: string | null
  /** 会话预算上限（来自 AgentConfig.assistant_budget.max_cost），未配置为 null */
  max_cost: string | null
  created_at: string
  updated_at: string
}

export interface AssistantSessionDetail extends AssistantSession {
  messages: AssistantMessage[]
}

/** GET /assistant/realtime/config/：降级判据（不受 ENABLE_REALTIME_EVENTS 限制） */
export interface RealtimeConfig {
  enabled: boolean
  mode: 'ws' | 'polling'
}

/** GET /assistant/trust/：本人信任分与展示分档（只读；无手工设置端点） */
export type TrustLevel = 'cautious' | 'standard' | 'trusted'

export interface TrustLevelInfo {
  trust_score: number
  auto_approve_threshold: number
  level: TrustLevel
}

export type ProposalKind =
  | 'OUTLINE'
  | 'EPISODE_SCRIPT'
  | 'SCENE'
  | 'SHOT'
  | 'SHOT_CREATE'
  | 'SHOT_DELETE'
  | 'SCENE_CREATE'
  | 'CHARACTER_EDIT'
  | 'CHARACTER_CREATE'
  | 'GENERATION'
export type ProposalStatus = 'PENDING' | 'APPLIED' | 'DISCARDED' | 'STALE'

/** 提案可编辑字段：文本提案（OUTLINE/EPISODE_SCRIPT/SCENE/SHOT）用 string；结构/角色/生成提案含 number 与数组（如 shot_ids） */
export type ProposalFields = Record<string, string | number | boolean | (string | number)[] | null>

export interface AssistantProposal {
  id: number
  session: number
  message: number
  play: number
  kind: ProposalKind
  target_asset: number | null
  target_episode: number | null
  target_scene: number | null
  target_shot: number | null
  /** 角色提案：目标角色（新增角色提案为 null，用 payload.name 展示） */
  target_character: number | null
  /** 展示用目标名，如「第 3 集剧本」「第 2 集 · 场景 1」 */
  target_label: string
  base_version: number | null
  /** 生成提案时目标可编辑字段的原值，用于 diff 与过期判定 */
  base_snapshot: ProposalFields
  payload: ProposalFields
  summary: string
  impacted_asset_ids: number[]
  /** 按资产类型统计的受影响数量，如 { STORYBOARD: 4, IMAGE: 4 } */
  impacted_summary?: Partial<Record<string, number>>
  status: ProposalStatus
  applied_asset: number | null
  applied_by: number | null
  applied_at: string | null
  /** 应用结果：GENERATION 提案记录派发的任务 id，如 { task_record_ids: [...] } */
  result: Record<string, unknown>
  created_at: string
}

/** ask_user 的一个问题：type 决定回答控件（text 输入 / single 单选 / multi 多选） */
export interface AssistantQuestion {
  id: string
  prompt: string
  type: 'text' | 'single' | 'multi'
  options?: string[]
  required?: boolean
}

/** 短剧长期记忆：content 为 Markdown，revision 是其 SHA-256（空内容有固定的空串哈希） */
export interface AssistantMemory {
  content: string
  revision: string
  updated_at: string | null
}

/** 计划步骤（planning.py normalize_steps）：id/description/depends_on/status(+note) */
export interface PlanStep {
  id: number
  description: string
  depends_on: number[]
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED'
  note?: string
}

/** plan_created 事件 data（runner.py _planning_bootstrap） */
export interface PlanCreated {
  plan_id: number
  goal: string
  steps: PlanStep[]
  complexity: number
}

/** plan_progress 事件 data（planning.py advance_plan_for_tool） */
export interface PlanProgress {
  plan_id: number
  steps: PlanStep[]
  /** 0–1（后端 Plan.get_progress）；前端 PlanState 转成 0–100 */
  progress: number
}

/** plan_finished 事件 data：status ∈ COMPLETED / FAILED（/ plan_abandoned） */
export interface PlanFinished {
  plan_id: number
  status: 'COMPLETED' | 'FAILED'
}

/** ToT 候选方案（planning.py ToTCandidate） */
export interface TotCandidate {
  id: string
  description: string
  rationale: string
  score: number
}

/** tot_explored 事件 data（planning.py ToTResult.to_dict） */
export interface TotExplored {
  decision: string
  candidates: TotCandidate[]
  best_id: string | null
  complexity: number
}

/** 反思（planning.py Reflection.to_dict）：连续失败后的策略调整 */
export interface ReflectionData {
  tool: string
  root_cause: string
  lessons_learned: string
  strategy_adjustment: Record<string, unknown>
  fail_count: number
}

/** 上下文压缩（compaction.py CompactionEntry.to_dict） */
export interface CompactionData {
  summary: string
  first_kept_entry_id: string | null
  tokens_before: number
  compacted: number
  details: Record<string, unknown>
}

/** ─── Harness：span / tool_error / eval / trace ───────────────────────── */

/** span 属性（trace.py TraceRecorder：model_call 记 usage/cost，tool_call 记韧性元数据） */
export interface HarnessSpanAttributes {
  tool?: string
  args_summary?: string
  is_error?: boolean
  attempts?: number
  retries?: number
  repaired?: boolean
  error_class?: string | null
  fallback_chain?: string[]
  terminated?: boolean
  stop_reason?: string | null
  provider?: string
  model?: string
  iteration?: number
  input_tokens?: number
  output_tokens?: number
  cost?: number
  triggered_by_tool?: string | null
  [key: string]: unknown
}

/** 实时 span 事件与 trace.spans 的公共形状；trace_id 只在事件里出现 */
export interface HarnessSpan {
  trace_id?: string
  span_id: string
  parent_id: string | null
  kind: string
  name: string
  duration_ms?: number | null
  status?: string
  started_at?: string
  attributes: HarnessSpanAttributes
}

/** 终止型 tool_error（resilience.py _terminate）：单次工具终止，不代表整轮失败 */
export interface ToolErrorData {
  tool: string
  error_class: string
  stop_reason: string
  reason: string
  attempts: number
  retries: number
  repaired: boolean
  fallback_chain: string[]
}

/** eval 结果（eval_hooks.py）：仅诊断，不作为质量评分 */
export interface EvalResult {
  name: string
  ok: boolean
  detail: unknown
}

export interface EvalData {
  point: string
  results: EvalResult[]
}

/** 轮次 trace（trace.py TraceRecorder.finish） */
export interface TurnTraceTotals {
  model_calls: number
  tool_calls: number
  tool_retries: number
  tool_repairs: number
  input_tokens: number
  output_tokens: number
  cost: string
}

export interface TurnTrace {
  trace_id: string
  started_at: string | null
  finished_at: string
  outcome: string
  totals: TurnTraceTotals
  spans: HarnessSpan[]
  evals: EvalData[]
}

/** GET /assistant/sessions/{id}/turns/{record_id}/trace/
 *  轮次未结束时后端返回 status 而非 trace；404 只在轮次不属于本会话时出现 */
export type TurnTraceResponse =
  | { task_record_id: number; status: string; trace: TurnTrace }
  | { task_record_id: number; status: string; detail: string }

/** ─── 会话树（session_tree.py SessionTree.get_tree_structure）────────── */

export interface SessionTreeEntryNode {
  id: string
  type: string
  children: SessionTreeEntryNode[]
  content_preview?: string
  timestamp?: string
}

export interface SessionTreeResponse {
  session_id: number
  tree: SessionTreeEntryNode
  active_entry_id: string | null
  total_entries: number
}

export interface TreeBranchEntry {
  id: string
  type: string
  content: Record<string, unknown>
}

/** POST /assistant/sessions/{id}/tree/navigate/ */
export interface TreeNavigateResponse {
  active_entry_id: string
  branch_summary: string | null
  branch: TreeBranchEntry[]
}

/** POST /assistant/sessions/{id}/tree/fork/：仅分支预览，不代表已创建新会话 */
export interface TreeForkResponse {
  entry_id: string
  path: TreeBranchEntry[]
}

/** GET /assistant/sessions/{id}/plan/（Plan.get_progress 为 0..1） */
export interface PlanSnapshot {
  id: number
  goal: string
  status: 'ACTIVE' | 'COMPLETED' | 'FAILED' | 'ABANDONED'
  steps: PlanStep[]
  progress: number
  revisions: number
  created_at: string
  updated_at: string
}

export interface PlanResponse {
  plan: PlanSnapshot | null
  detail?: string
}

/** POST /assistant/sessions/{id}/plan/cancel/ */
export interface PlanCancelResponse {
  plan_id: number
  status: 'ABANDONED'
  completed_steps: PlanStep[]
}


/** ─── 提案预览（preview.py proposal_preview）────────────────────────── */

/** 字段级 diff 条目：change ∈ added|removed|modified；嵌套 dict 展平为 field.subfield */
export interface ProposalDiff {
  field: string
  old: unknown
  new: unknown
  change: 'added' | 'removed' | 'modified'
}

/** 分项成本（按资产类型聚合；按秒计价类型带 seconds） */
export interface CostBreakdownItem {
  asset_type: string
  count: number
  unit_cost: string
  subtotal: string
  seconds?: string
}

/** 后端原始 breakdown 形状（preview.py 两条路径不一致）：
 *  - redo_shot / redo_scene：asset_type / unit_cost
 *  - preview_episode：直接透传 cost_estimator 的 provider_type / unit / count_unit（按秒时 count=秒数）
 *  页面消费前统一归一化为 CostBreakdownItem。 */
export interface RawCostBreakdownItem {
  asset_type?: string
  provider_type?: string
  count: number
  unit_cost?: string
  unit?: string
  subtotal: string
  seconds?: string
  unit_per?: string
  count_unit?: string
}

/** 重生成成本估算（preview.py cost_estimate；estimated_cost 为字符串 Decimal） */
export interface CostEstimate {
  assets: Record<string, number>
  estimated_cost: string
  breakdown: RawCostBreakdownItem[]
  requires_confirm: boolean
}

/** GET /assistant/proposals/{id}/preview/ 响应 */
export interface ProposalPreview {
  id: number
  kind: ProposalKind
  summary: string
  status: ProposalStatus
  before: Record<string, unknown>
  after: Record<string, unknown>
  diff: ProposalDiff[]
  cost_estimate: CostEstimate
  stale_reason: string | null
  impacted_count: number
}

/** 事件流（D5）。message 携带完整落库消息；tool_call 只是进度提示。
 *  2026-11-14 扩展：消费后端 planning/compaction/eval 事件（ENABLE_PLANNING 开启时 emit），
 *  span / tool_error / eval 当前仅作展示补充，未消费的未知事件一律忽略不抛错。 */
export type AssistantEvent =
  | { type: 'message'; seq: string; data: AssistantMessage }
  | { type: 'tool_call'; seq: string; data: { tool_use_id: string; name: string; input: Record<string, unknown> } }
  | { type: 'tool_result'; seq: string; data: { tool_use_id: string; is_error: boolean } }
  /** 运行中指令入队（ENABLE_REALTIME_EVENTS）：seq/text 对应当前轮次的 USER 消息 */
  | { type: 'queued'; seq: string; data: { seq: number; text: string } }
  | { type: 'proposal'; seq: string; data: AssistantProposal }
  | { type: 'question'; seq: string; data: { tool_use_id: string; questions: AssistantQuestion[] } }
  | { type: 'error'; seq: string; data: { detail: string } }
  | { type: 'budget_exceeded'; seq: string; data: { total_cost: string; max_cost: string; limit?: string } }
  | { type: 'cancelled'; seq: string; data: Record<string, never> }
  | { type: 'done'; seq: string; data: { outcome: 'success' | 'error' | 'cancelled' | 'awaiting_user' | 'failed' } }
  /** 等待审批（事件 data 的键是 tool 不是 tool_name；不携带 args_hash/args_summary） */
  | { type: 'approval_required'; seq: string; data: { approval_id: number; tool: string; tool_use_id: string; risk: string; effect: string; reason: string; expires_at: string } }
  /** 审批决定（approved/rejected/expired/cancelled）；无 actor_id */
  | { type: 'approval_decided'; seq: string; data: { approval_id: number; tool_use_id: string; decision: 'approved' | 'rejected' | 'expired' | 'cancelled'; reason: string } }
  /** 审批过期（随后会发 done { outcome: 'failed' }） */
  | { type: 'approval_expired'; seq: string; data: { approval_id: number; tool_use_id: string } }
  | { type: 'plan_created'; seq: string; data: PlanCreated }
  | { type: 'plan_progress'; seq: string; data: PlanProgress }
  | { type: 'plan_finished'; seq: string; data: PlanFinished }
  | { type: 'plan_abandoned'; seq: string; data: { plan_id: number; goal?: string; reason?: string } }
  | { type: 'tot_explored'; seq: string; data: TotExplored }
  | { type: 'compaction'; seq: string; data: CompactionData }
  | { type: 'reflection'; seq: string; data: ReflectionData }
  | { type: 'span'; seq: string; data: HarnessSpan & { trace_id: string } }
  | { type: 'tool_error'; seq: string; data: ToolErrorData }
  | { type: 'eval'; seq: string; data: EvalData }

export interface EventsResponse {
  events: AssistantEvent[]
  cursor: string
}

export interface SendMessageResponse {
  task_record_id: number
  cursor: string
  /** 会话内消息序号（后端 202 响应体含 seq） */
  seq: number
  message: AssistantMessage
  /** true = 运行中指令已入队（不派发新轮次）；普通发送不带该字段 */
  queued?: boolean
}

/** ─── 工具注册表与市场（AssistantToolViewSet / registry）──────────────── */

export type ToolType = 'OFFICIAL' | 'CUSTOM'
export type ToolReviewAction = 'SUBMIT' | 'VERIFY' | 'REJECT' | 'REVOKE'

/** GET /assistant/tools/ 与 /marketplace/ 的条目（ToolRegistrySerializer）。
 *  handler_code 仅作者/管理员可见；my_rating 是当前用户自己的评分（未评 null）；
 *  review_action/review_note 仅在作者/管理员的响应中回显（驳回原因）。 */
export interface ToolRegistryEntry {
  id: number
  tool_name: string
  tool_type: ToolType
  category: string
  description: string
  input_schema: Record<string, unknown>
  is_verified: boolean
  is_active: boolean
  version: number
  /** 复制式安装的来源条目；自建为 null */
  installed_from: number | null
  /** 后端当前实现对列表恒为 false（序列化器缺 request 上下文）；前端以 handler_code 兜底判断作者 */
  mine: boolean
  handler_code: string | null
  my_rating: number | null
  review_action: ToolReviewAction | null
  review_note: string | null
  created_at: string
  updated_at: string
}

/** GET /assistant/tools/marketplace/：verified OFFICIAL + 评分/安装聚合 */
export interface MarketplaceTool extends ToolRegistryEntry {
  /** 两位小数字符串；无评分 null */
  avg_rating: string | null
  rating_count: number
  install_count: number
  /** 是否有参数文档（input_schema 非空）；文档端点对所有市场可见条目开放 */
  has_docs: boolean
}

export interface ToolListResponse {
  tools: ToolRegistryEntry[]
  /** 开关 ENABLE_TOOL_REGISTRY 关闭时 false（列表为空） */
  enabled: boolean
}

export interface MarketplaceResponse {
  tools: MarketplaceTool[]
  enabled: boolean
}

export interface ToolReviewQueueResponse {
  tools: Array<ToolRegistryEntry & { submitted_at: string | null; submit_note: string }>
}

/** POST /assistant/tools/{id}/try_run/：沙箱失败也是 HTTP 200（确定性错误，不重试） */
export interface ToolTryRunResult {
  ok: boolean
  result?: unknown
  error?: string
}

export interface ToolCreatePayload {
  tool_name: string
  category?: string
  description: string
  input_schema: Record<string, unknown>
  handler_code: string
  tool_type?: ToolType
}

/** PATCH 的写侧白名单（后端额外要求 expected_version） */
export type ToolUpdatePayload = Partial<ToolCreatePayload> & { expected_version: number }

export interface ToolInstallResult {
  /** true=新建副本；false=同源已安装，幂等返回既有副本 */
  installed: boolean
  id: number
  tool: ToolRegistryEntry
}

export interface ToolRateResult {
  rating: number
  comment: string
  avg_rating: string | null
}

export interface ToolDocsResponse {
  doc: string
}
