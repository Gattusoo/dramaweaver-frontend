// Mock 灵感库（与后端 assistant InspirationSerializer / InspirationViewSet 契约一致）
// 可见性：GLOBAL 全员可读；PLAY 级本剧成员可读（管理员全量）。写删：创建者本人，或 GLOBAL 平台管理员 /
// PLAY 级 can_write_play（管理员对已有 PLAY 级记录无绕过；新建 PLAY 级时管理员可代建）。
import type { Inspiration, InspirationCategory } from '@/types/inspiration'
import type { Play } from '@/types/models'
import { countChars, formatScalar } from '@/utils/text'
import { isRecord, state as S, type MockBody, type MockCtx, type MockQuery } from './adapter'
import { sessionUser } from './billing'
import { ago } from './seed'

type Ctx = MockCtx

const currentUser = () => sessionUser()
const isAdmin = () => Boolean(currentUser().is_platform_admin)
const fail = (status: number, detail: string): never => {
  throw S.httpError(status, { detail })
}
const validationError = (errors: Record<string, string[]>): never => {
  throw S.httpError(400, { detail: '参数校验失败', errors })
}

const CATEGORIES: readonly InspirationCategory[] = ['plot_twist', 'dialogue', 'scene', 'character', 'other']
const isCategory = (value: unknown): value is InspirationCategory =>
  typeof value === 'string' && CATEGORIES.some((c) => c === value)

const findPlay = (id: number): Play | undefined => S.db.plays.find((p) => p.id === id)
const canViewPlay = (play: Play) => isAdmin() || play.members.some((m) => m.user === currentUser().id)
const canWritePlay = (play: Play) =>
  play.members.some((m) => m.user === currentUser().id && (m.role === 'owner' || m.role === 'editor'))

/** queryset 可见性：管理员全量；非管理员 = GLOBAL ∪ 可访问短剧（非成员 `?play=` 返回空数组而非 404） */
const canRead = (insp: Inspiration): boolean => {
  if (isAdmin()) return true
  if (insp.play == null) return true
  const play = findPlay(insp.play)
  return play ? canViewPlay(play) : false
}

// 种子：GLOBAL 2 条管理员手动/助手沉淀 + 1 条他人创建的 GLOBAL（验证仅创建者/管理员可维护）、
// 短剧 1/2 若干（含 user 2 创建的 PLAY 级条目，验证创建者本人可维护与管理员无绕过）。
const inspirations: Inspiration[] = [
  {
    id: 1, play: null, user: 1, category: 'plot_twist',
    content: '每集结尾先抛出一个未解问题，下一集开场回收；反转要落在人物动机上，而不是巧合。',
    source: 'manual', rating: 5, used_count: 6, created_at: ago(60 * 24 * 12), updated_at: ago(60 * 24 * 2),
  },
  {
    id: 2, play: null, user: 1, category: 'dialogue',
    content: '对白去书面化：把长句拆成短句，保留角色口头禅，单句尽量不超过 20 字。',
    source: 'agent', rating: 4, used_count: 9, created_at: ago(60 * 24 * 9), updated_at: ago(60 * 24 * 1),
  },
  {
    id: 3, play: 1, user: 1, category: 'scene',
    content: '雨夜天台对峙：霓虹反光、湿发、双方各退半步的压迫感，镜头从中景推到特写。',
    source: 'manual', rating: 5, used_count: 3, created_at: ago(60 * 24 * 8), updated_at: ago(60 * 24),
  },
  {
    id: 4, play: 1, user: 1, category: 'character',
    content: '霸总角色侧写：说话短促、先给结论再解释，习惯用动作代替情绪词。',
    source: 'manual', rating: 3, used_count: 0, created_at: ago(60 * 24 * 6), updated_at: ago(60 * 24 * 1),
  },
  {
    id: 5, play: 2, user: 1, category: 'plot_twist',
    content: '弃妃翻盘钩子：第 3 集亮出身份信物，第 4 集被对手仿造，第 5 集当众验真。',
    source: 'agent', rating: 4, used_count: 2, created_at: ago(60 * 24 * 5), updated_at: ago(60 * 24 * 2),
  },
  {
    id: 6, play: 2, user: 1, category: 'other',
    content: '古装称谓一致性检查清单：王爷、王妃、侧妃在正式场合的称呼对照。',
    source: 'manual', rating: 2, used_count: 0, created_at: ago(60 * 24 * 4), updated_at: ago(60 * 24 * 3),
  },
  {
    id: 7, play: 1, user: 2, category: 'dialogue',
    content: '共创对白：把解释性台词改成反问，让对手接戏，信息量留给下一句。',
    source: 'manual', rating: 4, used_count: 1, created_at: ago(60 * 24 * 3), updated_at: ago(60 * 24 * 1),
  },
  {
    id: 8, play: null, user: 2, category: 'scene',
    content: '全局场景模板：医院走廊夜戏，冷光、长镜头跟随，脚步回声逐步放大。',
    source: 'agent', rating: 3, used_count: 5, created_at: ago(60 * 24 * 7), updated_at: ago(60 * 24 * 2),
  },
]

type ParsedFields = {
  play?: number | null
  category?: InspirationCategory
  content?: string
  rating?: number
}

/** 与 DRF InspirationSerializer 同序校验：字段校验先于 validate_content/validate_rating，错误文案同后端 */
function parseFields(
  body: unknown,
  opts: { partial: boolean; old?: Inspiration },
): ParsedFields {
  const source = isRecord(body) ? (body as MockBody) : {}
  const has = (key: string) => Object.prototype.hasOwnProperty.call(source, key)
  const errors: Record<string, string[]> = {}
  const out: ParsedFields = {}

  if (!opts.partial || has('content')) {
    if (!has('content')) {
      errors.content = ['This field is required.']
    } else {
      const raw = source.content
      if (raw === null) errors.content = ['This field may not be null.']
      else if (typeof raw !== 'string') errors.content = ['Not a valid string.']
      else {
        const text = raw.trim()
        if (!text) errors.content = ['This field may not be blank.']
        else if (countChars(text) > 2000) errors.content = ['Ensure this field has no more than 2000 characters.']
        else out.content = text
      }
    }
  }

  if (has('category')) {
    const raw = source.category
    if (raw === null) errors.category = ['This field may not be null.']
    else if (!isCategory(raw)) errors.category = [`"${typeof raw === 'string' ? raw : JSON.stringify(raw)}" is not a valid choice.`]
    else out.category = raw
  }

  if (has('rating')) {
    const raw = source.rating
    if (raw === null) errors.rating = ['This field may not be null.']
    else {
      let parsed: number | null = null
      if (typeof raw === 'number' && Number.isInteger(raw)) parsed = raw
      else if (typeof raw === 'string' && /^-?\d+$/.test(raw.trim())) parsed = Number(raw.trim())
      if (parsed === null) errors.rating = ['A valid integer is required.']
      // 与 DRF PositiveSmallIntegerField 同序（隔离后端 SQLite 实测）：字段级 min(0) 先于 validate_rating；
      // 上限随数据库后端变化（SQLite 64 位 / PostgreSQL 32767），> 5 的数值统一落到 validate_rating 文案
      else if (parsed < 0) errors.rating = ['Ensure this value is greater than or equal to 0.']
      else if (parsed < 1 || parsed > 5) errors.rating = ['评分须为 1-5 的整数']
      else out.rating = parsed
    }
  }

  if (has('play')) {
    const raw = source.play
    if (raw === null) out.play = null
    else {
      let id: number | null = null
      if (typeof raw === 'number' && Number.isInteger(raw)) id = raw
      else if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) id = Number(raw.trim())
      if (id === null || !findPlay(id)) {
        errors.play = [`Invalid pk "${typeof raw === 'string' || typeof raw === 'number' ? String(raw) : ''}" - object does not exist.`]
      } else out.play = id
    }
  }

  if (Object.keys(errors).length) validationError(errors)
  return out
}

function visibleInspiration(id: number): Inspiration {
  const insp = inspirations.find((i) => i.id === id)
  // 与 DRF GenericAPIView.get_object（get_object_or_404，LANGUAGE_CODE=en-us）同文案
  if (!insp || !canRead(insp)) return fail(404, 'No Inspiration matches the given query.')
  return insp
}

/** 已有记录的写权限（后端 _check_write）：本人直接允许；GLOBAL 仅管理员；PLAY 级按 can_write_play（管理员无绕过） */
function checkMaintain(insp: Inspiration) {
  if (insp.user === currentUser().id) return
  if (insp.play == null) {
    if (!isAdmin()) fail(403, '仅平台管理员可维护全局灵感')
    return
  }
  const play = findPlay(insp.play)
  if (!play || !canWritePlay(play)) fail(403, '对该短剧只有只读权限，不能维护灵感')
}

/** 新建权限（后端 perform_create）：GLOBAL 仅管理员；PLAY 级需 can_write_play 或管理员 */
function checkCreate(playId: number | null) {
  if (playId == null) {
    if (!isAdmin()) fail(403, '仅平台管理员可创建全局灵感')
    return
  }
  const play = findPlay(playId)
  if (!play || !(canWritePlay(play) || isAdmin())) fail(403, '对该短剧只有只读权限，不能创建灵感')
}

function applyFilters(rows: Inspiration[], query: MockQuery): Inspiration[] {
  let out = rows
  const playText = formatScalar(query.play, '')
  if (playText !== '') {
    // 后端：str(play).isdigit() 才按短剧过滤，否则空集；无 play=null 过滤
    out = /^\d+$/.test(playText) ? out.filter((i) => i.play === Number(playText)) : []
  }
  const categoryText = formatScalar(query.category, '')
  if (categoryText !== '') out = out.filter((i) => i.category === categoryText)
  // 后端 q strip 后匹配 content__icontains | category__icontains（匹配枚举原始值）
  const q = typeof query.q === 'string' ? query.q.trim().toLowerCase() : ''
  if (q) out = out.filter((i) => i.content.toLowerCase().includes(q) || i.category.toLowerCase().includes(q))
  return out
}

function updateInspiration(id: number, body: unknown, partial: boolean): Inspiration {
  const insp = visibleInspiration(id)
  const parsed = parseFields(body, { partial, old: insp })
  checkMaintain(insp)
  if (parsed.play !== undefined) insp.play = parsed.play
  if (parsed.category !== undefined) insp.category = parsed.category
  if (parsed.content !== undefined) insp.content = parsed.content
  if (parsed.rating !== undefined) insp.rating = parsed.rating
  insp.updated_at = S.nowIso()
  return { ...insp }
}

export const inspirationRoutes: Record<string, (ctx: Ctx) => unknown> = {
  'GET /inspirations/': ({ query }) => {
    const rows = applyFilters(inspirations.filter(canRead), query)
    // 后端 Meta.ordering = ["-rating", "-created_at"]；同分同时间以新 id 在前保证可复现
    rows.sort((a, b) => b.rating - a.rating || b.created_at.localeCompare(a.created_at) || b.id - a.id)
    return S.paginate(rows, query)
  },
  'GET /inspirations/(\\d+)/': ({ params }) => ({ ...visibleInspiration(Number(params[0])) }),
  'POST /inspirations/': ({ body }) => {
    const parsed = parseFields(body, { partial: false })
    const playId = parsed.play ?? null
    checkCreate(playId)
    const now = S.nowIso()
    const created: Inspiration = {
      id: S.nextId(),
      play: playId,
      user: currentUser().id,
      category: parsed.category ?? 'other',
      content: parsed.content ?? '',
      source: 'manual',
      rating: parsed.rating ?? 3,
      used_count: 0,
      created_at: now,
      updated_at: now,
    }
    inspirations.push(created)
    return { ...created }
  },
  'PUT /inspirations/(\\d+)/': ({ params, body }) => updateInspiration(Number(params[0]), body, false),
  'PATCH /inspirations/(\\d+)/': ({ params, body }) => updateInspiration(Number(params[0]), body, true),
  'DELETE /inspirations/(\\d+)/': ({ params }) => {
    const id = Number(params[0])
    const insp = visibleInspiration(id)
    checkMaintain(insp)
    const index = inspirations.findIndex((i) => i.id === id)
    if (index >= 0) inspirations.splice(index, 1)
    return null
  },
}
