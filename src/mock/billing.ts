// Mock 积分钱包（backend-billing-wallet）：金额一律整数「分」。
// 真实后端没有 4001/4029 emitter：设计稿中的业务码尚未落地，助手走 402+reason、
// 生成类走 FAILED TaskRecord。mock 同时支持这两种口径，供前端错误分支回归：
// - start/redo/publish/助手发送在余额不足时直接抛 402（code=4001，便于测试 UI）
// - 每日渲染额度开关打开时渲染类写操作抛 402（code=4029）
import type { User, Wallet, WalletEntry, WalletAdjustResult, WalletEntryType } from '@/types/models'
import { state as S, type MockCtx } from './adapter'
import { ago } from './seed'
import { mockNow } from './deterministic'

/** mock 预扣估算（分）：低于该余额即模拟「积分不足」 */
export const MOCK_ESTIMATE_POINTS = 1200

const at = (minutes: number) => ago(minutes)

function mkEntry(
  id: number,
  walletId: number,
  type: WalletEntryType,
  amount: number,
  balanceAfter: number,
  opts: Partial<Pick<WalletEntry, 'status' | 'ref_kind' | 'ref_id' | 'note' | 'expires_at' | 'created_at'>> = {},
): WalletEntry {
  return {
    id,
    wallet: walletId,
    type,
    status: opts.status ?? 'SETTLED',
    amount,
    balance_after: balanceAfter,
    ref_kind: opts.ref_kind ?? '',
    ref_id: opts.ref_id ?? '',
    note: opts.note ?? '',
    expires_at: opts.expires_at ?? null,
    created_at: opts.created_at ?? S.nowIso(),
  }
}

// 初始流水按时间正序构造后再倒序展示，保证每条 balance_after 与链一致。
// 管理员（id=1）：注册赠金 → 任务预扣 → 结算差额退回 → 新任务预扣（冻结中）
const wallets: Wallet[] = [
  {
    id: 1,
    user: 1,
    username: 'admin',
    balance: 6800,
    created_at: at(60 * 24 * 30),
    updated_at: at(20),
    entries: [
      mkEntry(7004, 1, 'hold', -1500, 6800, {
        status: 'ACTIVE',
        ref_kind: 'task_record',
        ref_id: '8802',
        note: '生成任务预扣',
        expires_at: new Date(mockNow() + 24 * 3600_000).toISOString(),
        created_at: at(20),
      }),
      mkEntry(7003, 1, 'refund', 300, 8300, {
        ref_kind: 'task_record',
        ref_id: '8801',
        note: '结算差额退回',
        created_at: at(90),
      }),
      mkEntry(7002, 1, 'hold', -2000, 8000, {
        status: 'SETTLED',
        ref_kind: 'task_record',
        ref_id: '8801',
        note: '生成任务预扣',
        created_at: at(120),
      }),
      mkEntry(7001, 1, 'grant', 10000, 10000, {
        ref_kind: 'signup',
        ref_id: '1',
        note: '注册赠金',
        created_at: at(60 * 24 * 30),
      }),
    ],
  },
  {
    id: 2,
    user: 2,
    username: 'creator',
    balance: 1200,
    created_at: at(60 * 24 * 7),
    updated_at: at(60),
    entries: [
      mkEntry(7012, 2, 'adjust', 200, 1200, {
        note: '活动发放',
        created_at: at(60),
      }),
      mkEntry(7011, 2, 'grant', 1000, 1000, {
        ref_kind: 'signup',
        ref_id: '2',
        note: '注册赠金',
        created_at: at(60 * 24 * 7),
      }),
    ],
  },
]

type MockUser = Pick<User, 'id' | 'username' | 'is_platform_admin'>
let currentUser: MockUser = { id: 1, username: 'admin', is_platform_admin: true }
/** setUser 表示登录/注册或测试的显式覆盖；页面刷新后内存态重置，改以持久认证态为准 */
let userOverridden = false
let dailyExhausted = false

/**
 * mock 的「当前用户」唯一解析入口。
 * 刷新后模块内的 currentUser 会回落默认 admin，但真实登录用户仍在 zustand persist
 * （`shortplay-auth`）里；归属写入、成员权限、凭证/供应商可见性必须共用它，
 * 否则会出现「按 user2 建剧、按 admin 判权」的双源错位。
 * `billingMock.setUser` 是显式覆盖（登录/注册也会调用），优先于持久态。
 */
export function sessionUser(): MockUser {
  if (!userOverridden) {
    try {
      const raw = localStorage.getItem('shortplay-auth')
      const u = raw ? JSON.parse(raw)?.state?.user : null
      if (u && typeof u.id === 'number') {
        return {
          id: u.id,
          username: u.username ?? u.email ?? `user${u.id}`,
          is_platform_admin: Boolean(u.is_platform_admin),
        }
      }
    } catch {
      /* 持久态不可读时回退内存态 */
    }
  }
  return currentUser
}

const isAdmin = () => Boolean(sessionUser().is_platform_admin)

function ensureWallet(): Wallet {
  const user = sessionUser()
  let w = wallets.find((x) => x.user === user.id)
  if (!w) {
    w = {
      id: S.nextId(),
      user: user.id,
      username: user.username,
      balance: 0,
      entries: [],
      created_at: S.nowIso(),
      updated_at: S.nowIso(),
    }
    wallets.push(w)
  }
  return w
}

function appendAdjust(w: Wallet, amount: number, note: string): WalletAdjustResult {
  w.balance += amount
  const entry: WalletEntry = mkEntry(S.nextId(), w.id, 'adjust', amount, w.balance, { note })
  w.entries.unshift(entry)
  w.updated_at = S.nowIso()
  return { balance: w.balance, entry_id: entry.id, amount, balance_after: w.balance }
}

/**
 * 测试/演示用状态操作。
 * 同一页面模块缓存内有效；同时挂到 window.__spBillingMock，避免浏览器测试
 * 动态 import 因 Vite HMR 时间戳拿到另一份模块实例（导致 setUser 不生效）。
 */
export const billingMock = {
  setUser(user: MockUser) {
    currentUser = user
    userOverridden = true
  },
  /** 把某用户余额调到指定值（追加一条 adjust 流水，保持账链一致） */
  setBalance(userId: number, balance: number) {
    const w = wallets.find((x) => x.user === userId)
    if (!w) return
    const delta = balance - w.balance
    if (delta !== 0) appendAdjust(w, delta, '演示余额调整')
  },
  setDailyExhausted(value: boolean) {
    dailyExhausted = value
  },
  getState() {
    return { currentUser: { ...sessionUser() }, dailyExhausted, wallets }
  },
  reset() {
    currentUser = { id: 1, username: 'admin', is_platform_admin: true }
    userOverridden = false
    dailyExhausted = false
    for (const w of wallets) {
      w.balance = w.user === 1 ? 6800 : 1200
      w.updated_at = S.nowIso()
    }
  },
}

declare global {
  interface Window {
    __spBillingMock?: typeof billingMock
  }
}
// mock 只在 VITE_USE_MOCK=true 的构建里加载；测试通过该引用操作应用实际使用的那份实例
if (typeof window !== 'undefined') window.__spBillingMock = billingMock

/** 派发前的计费闸（模拟）：余额不足 → 402/4001；渲染类日额度用完 → 402/4029。 */
export function billingReject(kind: 'render' | 'ai' = 'render'): void {
  const w = ensureWallet()
  if (kind === 'render' && dailyExhausted) {
    throw S.httpError(402, {
      code: 4029,
      reason: 'daily_render_exceeded',
      detail: '今日渲染时长额度已用完（剩余 0 秒）',
    })
  }
  if (w.balance < MOCK_ESTIMATE_POINTS) {
    throw S.httpError(402, {
      code: 4001,
      reason: 'insufficient_points',
      detail: `积分余额不足：需要 ${MOCK_ESTIMATE_POINTS} 分，当前余额 ${w.balance} 分`,
      needed: MOCK_ESTIMATE_POINTS,
      balance: w.balance,
    })
  }
}

const sortedEntries = (w: Wallet) => [...w.entries].sort((a, b) => b.created_at.localeCompare(a.created_at))

function adjustBodyError(amount: unknown, note: unknown) {
  const errors: Record<string, string[]> = {}
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount)) errors.amount = ['调整额必须是整数分']
  else if (amount === 0) errors.amount = ['调整额不可为 0']
  if (typeof note !== 'string' || !note.trim()) errors.note = ['该字段不能为空。']
  else if (note.length > 200) errors.note = ['调整原因最多 200 字。']
  return errors
}

export const billingRoutes: Record<string, (ctx: MockCtx) => unknown> = {
  // 当前用户钱包（自查）：所有登录用户可读；mock 的当前用户由 login/register 更新
  'GET /wallet/': () => {
    const w = ensureWallet()
    return { id: w.id, balance: w.balance, entries: sortedEntries(w), updated_at: w.updated_at }
  },
  'GET /admin/wallets/': ({ query }) => {
    if (!isAdmin()) throw S.httpError(403, { detail: '无权限执行此操作' })
    const list = [...wallets]
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map((w) => ({ ...w, entries: sortedEntries(w) }))
    return S.paginate(list, query)
  },
  'POST /admin/wallets/(\\d+)/adjust/': ({ params, body }) => {
    if (!isAdmin()) throw S.httpError(403, { detail: '无权限执行此操作' })
    const w = wallets.find((x) => x.user === Number(params[0]))
    if (!w) throw S.httpError(404, { detail: '未找到。' })
    const amount = body?.amount
    const note = body?.note
    const errors = adjustBodyError(amount, note)
    if (Object.keys(errors).length) {
      throw S.httpError(400, { detail: '参数校验失败', errors })
    }
    // adjustBodyError 已校验 amount / note 类型，这里为类型收窄保留同口径兜底
    if (typeof amount !== 'number' || typeof note !== 'string') {
      throw S.httpError(400, { detail: '参数校验失败', errors })
    }
    return appendAdjust(w, amount, note.trim())
  },
}