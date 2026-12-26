import axios, { AxiosError, type AxiosRequestConfig, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { useAuthStore } from '@/stores/authStore'
import { useAuthModalStore } from '@/stores/authModalStore'
import { toastError } from '@/utils/feedback'

export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

// ─── 后端统一响应信封（dvadmin/utils/renderers.py CustomJSONRenderer）─────────
// 成功：{code:2000, msg:"ok", data}；分页：{code:2000, msg, page, limit, total, data}
// 错误：{code, msg, data}（字段校验失败时 data.errors）。HTTP 状态码与业务码并行存在。
// mock 模式返回裸对象（无 code 字段），下列解封函数对其原样放行，互不影响。
const CODE_OK = 2000

interface Envelope {
  code: number
  msg: string
  data?: unknown
  page?: number
  limit?: number
  total?: number
}

function isEnvelope(body: unknown): body is Envelope {
  return body != null && typeof body === 'object' && typeof (body as Envelope).code === 'number' && typeof (body as Envelope).msg === 'string'
}

/** 解封成功响应：分页信封重组成 DRF Paginated 形状（fetchAll/unwrapList 无需改动），其余取 data。 */
function unwrapSuccess(body: unknown): unknown {
  if (!isEnvelope(body)) return body
  if (typeof body.page === 'number' && typeof body.total === 'number') {
    const hasMore = body.page * (body.limit || 20) < body.total
    return { count: body.total, next: hasMore ? 'next' : null, previous: null, results: body.data }
  }
  return body.data
}

/**
 * 把信封错误体 {code,msg,data,...附加字段} 规整成 {code,detail, ...dataFields, ...topLevelExtras}，
 * 让 getErrorMessage 与既有 401 逻辑继续工作。
 * - data 为对象时展开，保留 data.errors 字段校验行为；data 为 null 时不贡献字段
 * - 信封顶层除 code / msg / data 外的附加键（status / reason / content / revision 等）一并合并
 * - **保留信封业务码 code**：4003（冻结）与未来可能落地的 4001/4029 计费码都在这里，
 *   不能因为取出 msg 就丢掉，否则页面无法识别专属错误类型
 * - detail 最后写入，任何同名字段都不覆盖 msg
 */
function normalizeEnvelopeError(body: unknown): { code: number; detail: string; [k: string]: unknown } | null {
  if (!isEnvelope(body)) return null
  const dataFields =
    body.data && typeof body.data === 'object' && !Array.isArray(body.data)
      ? (body.data as Record<string, unknown>)
      : {}
  const topLevelExtras: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(body)) {
    if (key !== 'code' && key !== 'msg' && key !== 'data') topLevelExtras[key] = value
  }
  return { ...dataFields, ...topLevelExtras, code: body.code, detail: body.msg }
}

// ─── 后端英文错误文案兜底 ───────────────────────────────────────────────────
// 后端 LANGUAGE_CODE=en-us，DRF / SimpleJWT 的默认错误是英文；前端不能把原文直接展示给
// 中文界面。这里只翻译「已知默认文案」；未知英文统一回退到调用方的中文 fallback，
// 避免英文泄漏。包含中文的消息（包括 TTS、AI 等英文缩写）原样保留。
const CJK_RE = /[㐀-鿿]/
const LATIN_RE = /[A-Za-z]/

type BackendMessageTranslation = string | ((match: RegExpMatchArray) => string)

const BACKEND_MESSAGE_ZH: Array<[RegExp, BackendMessageTranslation]> = [
  [/^No active account found with the given credentials\.?$/i, '用户名或密码错误'],
  [/^No active account found for the given token\.?$/i, '账号不存在或已失效'],
  [/^Authentication credentials were not provided\.?$/i, '请先登录'],
  [/^You do not have permission to perform this action\.?$/i, '无权限执行此操作'],
  [/^(Token is invalid( or expired)?|Given token not valid for any token type|Invalid token)\.?$/i, '登录已过期，请重新登录'],
  [/^Not found\.?$/i, '请求的资源不存在'],
  [/^Method "[^"]+" not allowed\.?$/i, '请求方式不支持'],
  [/^This field is required\.?$/i, '此项必填'],
  [/^This field may not be (blank|null)\.?$/i, '此项不能为空'],
  [/^Ensure this value is not (blank|null)\.?$/i, '此项不能为空'],
  // 非贪婪捕获数值，避免 DRF 句末句点被吞进 ${m[1]}（"0." → "不能小于 0."）
  [/^Ensure this value is greater than or equal to (.+?)\.?$/i, (m) => `不能小于 ${m[1]}`],
  [/^Ensure this value is less than or equal to (.+?)\.?$/i, (m) => `不能大于 ${m[1]}`],
  [/^Ensure this (field|value) has (no more than|at most) (\d+) characters?\.?$/i, (m) => `长度不能超过 ${m[3]} 个字符`],
  [/^Ensure this (field|value) has at least (\d+) characters?\.?$/i, (m) => `长度不能少于 ${m[2]} 个字符`],
  [/^Request was throttled\.?.*$/i, '请求过于频繁，请稍后重试'],
  [/^Enter a valid email address\.?$/i, '请输入有效的邮箱地址'],
  [/^Enter a valid URL\.?$/i, '请输入有效的链接'],
  [/^(Enter a (whole )?number|A valid (integer|number) is required)\.?$/i, '请输入数字'],
  [/^Date has wrong format.*$/i, '日期格式不正确'],
  [/^Not a valid string\.?$/i, '内容格式不正确'],
  [/^Unsupported media type.*$/i, '不支持的文件类型'],
  [/^JSON parse error.*$/i, '请求数据格式错误'],
  [/^CSRF Failed.*$/i, '请求已过期，请刷新后重试'],
  [/^Incorrect authentication credentials\.?$/i, '用户名或密码错误'],
  [/^Invalid password\.?$/i, '密码错误'],
  [/^This password is too short.*$/i, '密码太短'],
  [/^This password is too common.*$/i, '密码过于简单'],
  [/^This password is entirely numeric.*$/i, '密码不能全为数字'],
  [/^The two password fields didn.t match\.?$/i, '两次输入的密码不一致'],
  [/^User not found\.?$/i, '用户不存在'],
  [/^(Internal server error|Server Error)\.?$/i, '服务器错误，请稍后重试'],
  [/^(Service unavailable|Bad Gateway)\.?$/i, '服务暂不可用，请稍后重试'],
]

/** 把后端英文默认错误翻译成中文；未知英文回退到 fallback，含中文的消息原样返回。 */
export function localizeBackendMessage(text: unknown, fallback = '操作失败'): string {
  if (typeof text !== 'string') return fallback
  const message = text.trim()
  if (!message) return fallback
  // 含中文的消息已经是本地化文案（可能夹带 TTS / AI 等缩写），不要改写
  if (CJK_RE.test(message)) return message
  if (!LATIN_RE.test(message)) return message
  for (const [pattern, translation] of BACKEND_MESSAGE_ZH) {
    const match = message.match(pattern)
    if (match) return typeof translation === 'function' ? translation(match) : translation
  }
  return fallback
}


// 按需加载 mock 适配器，生产构建关闭 mock 时不会进入请求链路
const mockAdapterFn = async (config: InternalAxiosRequestConfig) => {
  const { mockAdapter } = await import('@/mock/adapter')
  return mockAdapter(config)
}

const instance = axios.create({
  baseURL: '/api',
  timeout: 20000,
})

// 刷新 token 用独立实例：与主实例共享 mock 适配器，但**不带任何拦截器**。
// 1) mock 模式下刷新走 mock（主 instance 才有 adapter，全局 axios 没有，会打真实网络）；
// 2) 刷新自身的失败不会被响应拦截器再兜底一次，避免重复提示。
const refreshHttp = axios.create({
  baseURL: '/api',
  timeout: 20000,
})

if (USE_MOCK) {
  instance.defaults.adapter = mockAdapterFn
  refreshHttp.defaults.adapter = mockAdapterFn
}

// ---- 请求拦截器：附加 Bearer token ----
instance.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// ---- 响应拦截器：统一错误处理 ----
type RefreshOutcome = { ok: true; access: string } | { ok: false; reason: 'missing' | 'invalid' | 'network' }

let refreshing: Promise<RefreshOutcome> | null = null

async function refreshAccessToken(): Promise<RefreshOutcome> {
  const { refreshToken, setToken } = useAuthStore.getState()
  if (!refreshToken) return { ok: false, reason: 'missing' }
  try {
    const res = await refreshHttp.post<{ access: string } | Envelope>('/auth/refresh/', { refresh: refreshToken })
    // 解封：真实后端返回 {code,msg,data:{access}}；mock 返回裸 {access}
    const access = isEnvelope(res.data) ? (res.data.data as { access?: string })?.access : res.data?.access
    if (!access) return { ok: false, reason: 'invalid' }
    setToken(access)
    return { ok: true, access }
  } catch (err) {
    // 刷新失败要区分「refresh token 已失效」（应登出）与「瞬时故障」（保留会话，下次再试）。
    // 无响应（网络断开）或服务端 5xx 都是后端/网络侧的瞬时问题，refresh token 可能仍有效，
    // 不能因为后端抖一下就把用户登出；其余 4xx（400 等）才是 token 真正被拒。
    if (!axios.isAxiosError(err) || !err.response) return { ok: false, reason: 'network' }
    const status = err.response.status
    return { ok: false, reason: status >= 500 ? 'network' : 'invalid' }
  }
}

/**
 * 登录失效：清掉 token，原地弹出登录框（不整页刷新、不跳转），登录成功后弹窗跳回原页面。
 * redirecting 标记是同步守卫：一次 401 突发里可能有多个请求各自跑到 redirectToLogin，
 * 先置一个模块级标记，后续调用直接返回，避免叠加 N 个弹窗 / 反复 clear。
 */
let redirecting = false
function redirectToLogin() {
  if (redirecting) return
  redirecting = true
  useAuthStore.getState().clear()
  const { pathname, search } = window.location
  // reason='auth'：登录成功后若仍在同一路由，需要整页刷新重放那次被判 401 的请求
  useAuthModalStore.getState().openModal('scan', pathname + search, 'auth')
}

// 守卫必须能解除：一次 401 突发结束后，用户重新登录成功（token 由空变有）或主动关掉登录框，
// 都要把标记复位。否则第一次会话失效后标记永久为 true，之后再遇到 refresh 失败既不 clear
// 也不弹登录框，用户只能整页刷新才能恢复。
useAuthStore.subscribe((state, prev) => {
  if (!prev.token && state.token) redirecting = false
})
useAuthModalStore.subscribe((state, prev) => {
  if (prev.open && !state.open) redirecting = false
})

/** 可选增强端点：后端尚未实现或按权限不可用时，页面应静默降级，而不是
 *  触发 401 弹登录 / 403 全局 toast。用 axios config 标记，不走 URL 匹配。
 *  （/ai-models/creation/ 待 openspec 2026-11-12-backend-play-gen-params 实现）
 */
declare module 'axios' {
  interface AxiosRequestConfig {
    /** true 时 401/403/404 不触发全局副作用，直接 reject 交由调用方 .catch 降级 */
    optionalEndpoint?: boolean
    /** true 时 403/5xx/网络错误不弹全局 toast，由调用方展示稳定业务文案（401 刷新流程不受影响） */
    silentErrorToast?: boolean
  }
}

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean }

/**
 * 信封解封拦截器（fulfilled 分支）。主 instance 与 publicHttp 共用：
 * 真实后端走 CustomJSONRenderer 返回统一信封，这里解封；mock 裸响应无 code 字段原样放行。
 */
function envelopeFulfilled(response: AxiosResponse): AxiosResponse | Promise<AxiosResponse> {
  const body = response.data
  if (isEnvelope(body)) {
    if (body.code !== CODE_OK) {
      // 业务错误（HTTP 2xx 但 code 非 2000，罕见）：fulfilled 分支的 reject 不会再回到同一拦截器的
      // rejected 分支，因此必须在这里就地规整，调用方才能拿到 {detail, ...data, ...附加字段}
      const norm = normalizeEnvelopeError(body)
      if (norm) response.data = norm as unknown
      return Promise.reject(new AxiosError(body.msg, undefined, response.config, response, response))
    }
    response.data = unwrapSuccess(body)
  }
  return response
}

instance.interceptors.response.use(
  (response) => envelopeFulfilled(response),
  async (error: AxiosError<{ detail?: string }>) => {
    const config = error.config as RetriableConfig | undefined
    const status = error.response?.status

    // 信封错误体规整：{code,msg,data,...附加字段} → {..., detail: msg}，保留 data.errors 供 getErrorMessage
    // 后端已把 409 的 status / reason、记忆的 content / revision 透传到错误体顶层（见 ProposalCard / MemoryPanel）；
    // 旧后端 / mock 缺少这些字段时，调用方仍按原有逻辑回查资源或回落文案
    const envBody = error.response?.data as unknown
    if (isEnvelope(envBody)) {
      const norm = normalizeEnvelopeError(envBody)
      if (norm && error.response) error.response.data = norm as { detail?: string }
    }

    // 可选增强端点：401/403/404 一律静默 reject，由调用方降级，不弹登录、不全局 toast
    if (config?.optionalEndpoint && status !== undefined && [401, 403, 404].includes(status)) {
      return Promise.reject(error)
    }

    if (status === 401) {
      // 登录/注册/刷新自身的 401 = 凭证无效，重试刷新无意义，交由调用方展示错误（不跳登录）
      const credentialError =
        config?.url === '/auth/login/' || config?.url === '/auth/register/' || config?.url === '/auth/refresh/'
      if (credentialError) return Promise.reject(error)

      // 其余 401（含 /auth/me/、/auth/logout/）先刷新再重试；logout 例外：后端要求已认证才能吊销
      // refresh token，access 过期时也要先刷新再重试，否则 token 不会被拉黑
      if (config && !config._retried) {
        config._retried = true
        // 并发 401 共享同一个 refreshing promise：只有创建它的第一个请求会执行提示/跳转，
        // 其余并发请求只是等待同一结果，避免 N 条重复「网络异常」toast 或 N 次叠加 redirectToLogin。
        refreshing ??= (async () => {
          const outcome = await refreshAccessToken()
          if (!outcome.ok) {
            if (outcome.reason === 'network') {
              // 刷新遇瞬时网络故障：refresh token 仍有效，保留会话，只提示网络异常，不登出
              toastError('网络异常，请检查网络连接')
            } else {
              redirectToLogin()
            }
          }
          return outcome
        })().finally(() => {
          refreshing = null
        })
        const outcome = await refreshing
        if (outcome.ok) {
          config.headers.Authorization = `Bearer ${outcome.access}`
          return instance(config)
        }
        return Promise.reject(error)
      }
      // 走到这里：刷新失败（token 已失效）或重试后仍 401 → 会话真正失效
      redirectToLogin()
      return Promise.reject(error)
    }

    if (config?.silentErrorToast) {
      // 调用方自带业务文案（审批 403/409、轮次取消等）：只规整错误体，不弹全局 toast
      return Promise.reject(error)
    }

    if (status === 403) {
      // 业务码 4003：作品被平台管理员冻结——展示冻结原因（错误体带 reason='play_frozen' 与详情），
      // 并用更具体的文案替代通用「无权限」，让属主知道去找管理员而不是排查自己的权限。
      const body = error.response?.data as Record<string, unknown> | undefined
      if (body?.code === 4003) {
        toastError(`该作品已被冻结：${localizeBackendMessage(body.detail, '请联系平台管理员')}`)
      } else {
        toastError('无权限执行此操作')
      }
    } else if (status !== undefined && status >= 500) {
      toastError('服务器错误，请稍后重试')
    } else if (!error.response && error.code !== 'ERR_CANCELED') {
      toastError('网络异常，请检查网络连接')
    }
    return Promise.reject(error)
  },
)

/** 成功响应直接返回 response.data */
export const http = {
  get: <T>(url: string, config?: AxiosRequestConfig) => instance.get<T>(url, config).then((r) => r.data),
  post: <T>(url: string, data?: unknown, config?: AxiosRequestConfig) =>
    instance.post<T>(url, data, config).then((r) => r.data),
  put: <T>(url: string, data?: unknown) => instance.put<T>(url, data).then((r) => r.data),
  patch: <T>(url: string, data?: unknown) => instance.patch<T>(url, data).then((r) => r.data),
  delete: <T = void>(url: string) => instance.delete<T>(url).then((r) => r.data),
}

// ─── 二进制下载（项目导出 ZIP / 成片下载）───────────────────────────────
export interface BinaryResponse {
  blob: Blob
  status: number
  /** 小写响应头；Content-Disposition / X-Export-* / X-Artifact-Kind 从这里读取 */
  headers: Record<string, string>
  filename?: string | undefined
}

/** 解析 Content-Disposition 的 filename / filename*=UTF-8''（后端中文文件名走后者）。 */
export function filenameFromDisposition(disposition?: string): string | undefined {
  if (!disposition) return undefined
  const star = /filename\*=UTF-8''([^;]+)/i.exec(disposition)
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''))
    } catch {
      return star[1].trim()
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(disposition)
  return plain?.[1]?.trim()
}

/**
 * responseType=blob 时错误体也是 Blob，全局拦截器看不到 {code,detail}。
 * 这里就地解出 JSON（含统一信封），供调用方复用 getErrorMessage；解析失败则保持原样。
 */
export async function parseBinaryError(error: unknown): Promise<unknown> {
  if (error instanceof AxiosError && error.response?.data instanceof Blob) {
    try {
      const text = await error.response.data.text()
      const parsed: unknown = JSON.parse(text)
      const normalized = isEnvelope(parsed) ? normalizeEnvelopeError(parsed) : parsed
      if (normalized) error.response.data = normalized
    } catch {
      // 非 JSON 错误体（代理页等）：保留 Blob，由调用方兜底文案
    }
  }
  return error
}

const toBinaryResponse = (res: AxiosResponse<Blob>): BinaryResponse => {
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(res.headers ?? {})) {
    if (value != null) headers[key.toLowerCase()] = String(value)
  }
  return {
    blob: res.data,
    status: res.status,
    headers,
    filename: filenameFromDisposition(headers['content-disposition']),
  }
}

/** 二进制下载请求：保留响应头与文件名，不走信封解封。错误 blob 会先解析成 JSON。 */
export const httpBinary = {
  get: async (url: string, config?: AxiosRequestConfig): Promise<BinaryResponse> => {
    try {
      return toBinaryResponse(await instance.get<Blob>(url, { ...config, responseType: 'blob' }))
    } catch (e) {
      throw await parseBinaryError(e)
    }
  },
  post: async (url: string, data?: unknown, config?: AxiosRequestConfig): Promise<BinaryResponse> => {
    try {
      return toBinaryResponse(await instance.post<Blob>(url, data, { ...config, responseType: 'blob' }))
    } catch (e) {
      throw await parseBinaryError(e)
    }
  },
}

/** 403 + 业务码 4003：作品被冻结（错误体 reason='play_frozen'）。页面据此禁用重复提交。 */
export function isFrozenError(err: unknown): boolean {
  if (!(err instanceof AxiosError)) return false
  if (err.response?.status !== 403) return false
  const body = err.response.data as Record<string, unknown> | undefined
  return body?.code === 4003 || body?.reason === 'play_frozen'
}

// ─── flow 错误（creator-mvp-flow）───────────────────────────────────────────
// 后端 FlowError 统一信封：HTTP 非 2xx + 顶层 reason/blockers；normalizeEnvelopeError
// 已把顶层 extras 合并到 error.data。这里提供类型化读取，禁止只取 detail 丢掉
// reason/blockers。计费（4001/4029/quota_exceeded）与冻结（4003/play_frozen）已
// 分别由 billingErrorOf / isFrozenError 识别，本 helper 只管 flow 业务 reason。

/** flow 业务错误的稳定 reason（与后端 FlowError 一致）。 */
export type FlowErrorReason =
  | 'no_episode'
  | 'step_unknown'
  | 'flow_blocked'
  | 'compose_incomplete'
  | 'active_task'
  | 'version_conflict'
  | 'scene_removal_conflict'
  | 'invalid_script'
  | 'invalid_draft'
  | 'no_script'
  | 'play_frozen'
  | 'insufficient_points'
  | 'daily_render_exhausted'
  | 'quota_exceeded'
  | 'not_ready'

export interface FlowBlockerInfo {
  code: string
  message: string
  /** 形状随 code 变化（镜头/角色/场号数组等），调用方按 code 收窄 */
  refs?: unknown
}

export interface FlowErrorInfo {
  /** 稳定 reason；非 flow 错误或无 reason 时为 null */
  reason: string | null
  /** 顶层 blockers[]；无则空数组 */
  blockers: FlowBlockerInfo[]
  /** 信封 msg（规整后 detail） */
  detail: string
  /** 业务码（4003/4001/4029 等） */
  code?: number | undefined
}

/** 从规整后的错误体读取 flow reason + blockers。非 flow 错误 reason 为 null。 */
export function flowErrorOf(err: unknown): FlowErrorInfo {
  if (!(err instanceof AxiosError)) return { reason: null, blockers: [], detail: '' }
  const body = (err.response?.data ?? {}) as Record<string, unknown>
  const reason = typeof body.reason === 'string' ? body.reason : null
  const detail = typeof body.detail === 'string' ? body.detail : ''
  const code = typeof body.code === 'number' && Number.isSafeInteger(body.code) ? body.code : undefined
  const blockers: FlowBlockerInfo[] = Array.isArray(body.blockers)
    ? (body.blockers as unknown[]).filter(
        (b): b is FlowBlockerInfo =>
          typeof b === 'object' && b !== null &&
          typeof (b as FlowBlockerInfo).code === 'string' &&
          typeof (b as FlowBlockerInfo).message === 'string',
      )
    : []
  return { reason, blockers, detail, code }
}

/** flow 错误文案：优先 blocker 第一条 message，回退 detail，再回退 fallback。 */
export function flowErrorMessage(err: unknown, fallback = '操作失败'): string {
  const info = flowErrorOf(err)
  const firstBlocker = info.blockers[0]
  if (firstBlocker !== undefined) return localizeBackendMessage(firstBlocker.message, fallback)
  if (info.detail) return localizeBackendMessage(info.detail, fallback)
  return fallback
}

// ─── 计费错误（backend-billing-wallet）─────────────────────────────────────
// 后端契约（2026-11-25 复测，backend-billing-error-contract-alignment 已实现）：
// - 助手发送/start 预检余额不足 → HTTP 402 + code=4001 + reason="insufficient_points"，
//   顶层 needed/balance（data=null）
// - start 预检每日额度 → HTTP 402 + code=4029 + reason="daily_render_exhausted"；
//   并发槽位 → HTTP 409 + reason="quota_exceeded"
// - 生成/重做/发布异步派发被拒 → **不是 HTTP 错误**：接口仍 202，TaskRecord 被置 FAILED，
//   error_message 以「钱包余额不足 / 每日渲染时长超限 / 并发槽位已满」开头。
// 这里同时识别 reason / 4029 / 4001，兼容旧后端与 mock 的错误码。
export type BillingErrorKind = 'insufficient_points' | 'daily_render' | 'quota_exceeded'

export interface BillingErrorInfo {
  kind: BillingErrorKind
  detail: string
  /** 402/失败任务可能回显；旧后端缺失时前端不臆造 */
  needed?: number | undefined
  balance?: number | undefined
}

const intOf = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isSafeInteger(v) ? v : undefined

/** 识别计费类错误（402 积分不足 / 4029 每日渲染 / 409 并发槽位）。非计费错误返回 null。 */
export function billingErrorOf(err: unknown): BillingErrorInfo | null {
  if (!(err instanceof AxiosError)) return null
  const status = err.response?.status
  const body = (err.response?.data ?? {}) as Record<string, unknown>
  const reason = typeof body.reason === 'string' ? body.reason : ''
  const code = intOf(body.code)
  const detail = typeof body.detail === 'string' ? body.detail : ''
  // 每日额度与并发槽位必须先于通用 402 判断：mock/后端若用 402 承载 4029，
  // 否则会被误分类为「积分不足」并把 detail 当成积分文案展示。
  if (code === 4029 || reason === 'daily_render' || reason === 'daily_render_exceeded') {
    return { kind: 'daily_render', detail }
  }
  if (status === 409 && reason === 'quota_exceeded') {
    return { kind: 'quota_exceeded', detail }
  }
  if (status === 402 || code === 4001 || reason === 'insufficient_points') {
    return {
      kind: 'insufficient_points',
      detail,
      needed: intOf(body.needed),
      balance: intOf(body.balance),
    }
  }
  return null
}

/** 计费错误的可操作文案（不自动重试；金额缺失时不臆造数值）。 */
export function billingErrorMessage(info: BillingErrorInfo): string {
  if (info.kind === 'insufficient_points') {
    const parts = ['积分不足']
    if (info.needed != null) parts.push(`需要 ${info.needed} 分`)
    if (info.balance != null) parts.push(`当前余额 ${info.balance} 分`)
    return parts.length > 1
      ? `${parts.join('，')}，请充值后重试`
      : localizeBackendMessage(info.detail, '积分余额不足，请充值后重试')
  }
  if (info.kind === 'daily_render') {
    return '今日渲染时长额度已用完，请明日再试或联系平台管理员调整额度'
  }
  return localizeBackendMessage(info.detail, '并发任务已达上限，请稍后重试')
}

/**
 * 识别「失败 TaskRecord」里的计费原因。
 * 生成/重做/发布的派发闸拒绝不会返回 402，而是留下一条 FAILED 任务；列表页据此
 * 给出计费专属提示，避免把「钱包余额不足」显示成普通生成失败。
 */
export interface BillingFailureHint {
  kind: BillingErrorKind
  /** 列表/任务表的短标签 */
  label: string
}

export function billingFailureHint(text: string | null | undefined): BillingFailureHint | null {
  if (!text) return null
  if (/钱包余额不足|积分余额不足|积分不足/.test(text)) return { kind: 'insufficient_points', label: '积分不足' }
  if (/每日渲染时长/.test(text)) return { kind: 'daily_render', label: '今日渲染额度用完' }
  if (/并发槽位已满|并发任务已达上限/.test(text)) return { kind: 'quota_exceeded', label: '并发已满' }
  return null
}

/**
 * 读取后端字段级校验错误（DRF 信封 `data.errors` 经 normalizeEnvelopeError 后保留在 errors；
 * mock 裸 `{detail, errors}` 同样兼容），返回本地化后的 `{字段: [文案]}`；无字段错误返回空对象。
 */
export function getFieldErrors(err: unknown): Record<string, string[]> {
  if (!(err instanceof AxiosError)) return {}
  const data = err.response?.data as Record<string, unknown> | undefined
  const errors = data?.errors
  if (!errors || typeof errors !== 'object' || Array.isArray(errors)) return {}
  const out: Record<string, string[]> = {}
  for (const [field, value] of Object.entries(errors as Record<string, unknown>)) {
    const list = Array.isArray(value) ? value : [value]
    const messages = list
      .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
      .map((item) => localizeBackendMessage(item, '校验未通过'))
    if (messages.length) out[field] = messages
  }
  return out
}

/** 从 DRF 错误响应中提取可读信息 */
export function getErrorMessage(err: unknown, fallback = '操作失败'): string {
  if (err instanceof AxiosError) {
    const billing = billingErrorOf(err)
    if (billing) return billingErrorMessage(billing)
    const data = err.response?.data as Record<string, unknown> | undefined
    if (data) {
      // 字段校验错误 data.errors 优先：信封 detail 只是笼统的「参数校验失败」，
      // 具体原因（如「调整额不可为 0」）在 errors 里，不能让前者吞掉后者。
      const errors = data.errors
      if (errors && typeof errors === 'object') {
        const first = Object.values(errors as Record<string, unknown>)[0]
        if (Array.isArray(first) && typeof first[0] === 'string') return localizeBackendMessage(first[0], fallback)
        if (typeof first === 'string') return localizeBackendMessage(first, fallback)
      }
      // 信封规整后为 {detail, ...}
      if (typeof data.detail === 'string' && data.detail) return localizeBackendMessage(data.detail, fallback)
      // 未规整的裸信封：取 msg
      if (typeof data.msg === 'string' && data.msg) return localizeBackendMessage(data.msg, fallback)
    }
  }
  return fallback
}

export default instance
