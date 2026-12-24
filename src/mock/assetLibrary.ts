// 素材库 mock：与后端 AssetLibrarySerializer / AssetLibraryPermission / bgm.visible_library_queryset 同构
// （2026-12-18-backend-bgm-library-authorization）：公开 BGM 必填授权三字段、未授权公开 BGM 仅属主可见、
// 私有条目仅属主可见/可写、平台管理员无豁免、非 owner 写公开条目 403（对象权限先于写入校验）。
import type { AssetType, LibraryAsset } from '@/types/models'
import { missingBgmLicenseFields } from '@/utils/library'
import { formatScalar } from '@/utils/text'
import { isRecord, state as S, type MockCtx } from './adapter'
import { sessionUser } from './billing'

type Ctx = MockCtx

const LICENSE_ERROR = '公开 BGM 素材必须填写授权信息。'
const NULL_ERROR = '该字段不能为 null。'
/** 后端 AssetType 枚举（apps/creation/models/asset.py：含 SFX） */
const ASSET_TYPES = new Set([
  'OUTLINE', 'EPISODE_SCRIPT', 'STORYBOARD', 'CHARACTER_REF', 'IMAGE', 'AUDIO', 'BGM', 'VIDEO',
  'SUBTITLE', 'TRANSITION', 'INTRO', 'OUTRO', 'BG_IMAGE', 'PREVIEW', 'TRAILER', 'SFX',
])
const MAX_NAME_LEN = 200
const MAX_LICENSE_LEN = 100
const MAX_SOURCE_LEN = 500
/** 后端 AssetLibrarySerializer 所有字段均 allow_null=False（null 显式提交即 400） */
const NON_NULL_FIELDS = [
  'name', 'asset_type', 'file_url', 'thumbnail_url', 'metadata',
  'license', 'source', 'attribution', 'is_public',
] as const

let anonymous = false

const currentUser = () => {
  if (anonymous) throw S.httpError(401, { detail: '身份认证信息未提供。' })
  return sessionUser()
}

const trimText = (value: unknown): string => formatScalar(value, '').trim()
const isBlank = (value: unknown): boolean => value == null || (typeof value === 'string' && value.trim() === '')
const isValidUrl = (value: unknown): boolean => typeof value === 'string' && /^https?:\/\/\S+$/i.test(value.trim())

const unauthorizedPublicBgm = (a: LibraryAsset): boolean =>
  a.asset_type === 'BGM' && a.is_public === true && missingBgmLicenseFields(a.asset_type, a.is_public, a).length > 0

/** 后端 visible_library_queryset：公开非 BGM + 已授权公开 BGM + 自己的条目；未授权公开 BGM 对非 owner 隐藏 */
const visibleTo = (a: LibraryAsset, userId: number): boolean =>
  a.owner === userId || (a.is_public === true && !unauthorizedPublicBgm(a))

/** 与 DRF ModelSerializer 字段校验同构：必填（POST/PUT 全量、PATCH 仅已提供字段）、null 拒绝、trim 后非空/长度、URL/枚举 */
function fieldErrors(body: unknown, partial: boolean): Record<string, string[]> {
  const errors: Record<string, string[]> = {}
  const source = isRecord(body) ? body : null
  const has = (key: string) => source != null && Object.prototype.hasOwnProperty.call(source, key)
  const valueOf = (key: string): unknown => (source ? source[key] : undefined)
  const need = (key: string) => (partial ? has(key) : true)
  for (const key of NON_NULL_FIELDS) {
    if (has(key) && valueOf(key) === null) errors[key] = [NULL_ERROR]
  }
  if (!errors.name && need('name')) {
    const v = valueOf('name')
    if (isBlank(v)) errors.name = [v == null || v === '' ? '此项必填' : '此项不能为空']
    else if (typeof v === 'string' && v.trim().length > MAX_NAME_LEN) errors.name = [`不能超过 ${MAX_NAME_LEN} 个字符`]
  }
  if (!errors.asset_type && need('asset_type')) {
    const v = valueOf('asset_type')
    if (isBlank(v)) errors.asset_type = ['此项必填']
    else if (!ASSET_TYPES.has(formatScalar(v, ''))) errors.asset_type = ['无效选项']
  }
  if (!errors.file_url && need('file_url')) {
    const v = valueOf('file_url')
    if (isBlank(v)) errors.file_url = [v == null || v === '' ? '此项必填' : '此项不能为空']
    else if (!isValidUrl(v)) errors.file_url = ['请输入有效的 URL']
  }
  if (!errors.thumbnail_url && has('thumbnail_url')) {
    const v = valueOf('thumbnail_url')
    if (!isBlank(v) && !isValidUrl(v)) errors.thumbnail_url = ['请输入有效的 URL']
  }
  // license ≤100 / source ≤500（DRF max_length 在 trim_whitespace 之后校验）；attribution 为 TextField 无长度上限
  if (!errors.license && has('license')) {
    const v = valueOf('license')
    if (typeof v === 'string' && v.trim().length > MAX_LICENSE_LEN) errors.license = [`不能超过 ${MAX_LICENSE_LEN} 个字符`]
  }
  if (!errors.source && has('source')) {
    const v = valueOf('source')
    if (typeof v === 'string' && v.trim().length > MAX_SOURCE_LEN) errors.source = [`不能超过 ${MAX_SOURCE_LEN} 个字符`]
  }
  return errors
}

type LibraryItemFields = Omit<LibraryAsset, 'id' | 'owner' | 'created_at'>

function licenseErrors(eff: LibraryItemFields): Record<string, string[]> {
  const missing = missingBgmLicenseFields(eff.asset_type, eff.is_public, eff)
  return Object.fromEntries(missing.map((field) => [field, [LICENSE_ERROR]]))
}

function buildItem(body: unknown, old?: LibraryAsset): LibraryItemFields {
  const source = isRecord(body) ? body : null
  const has = (key: string) => source != null && Object.prototype.hasOwnProperty.call(source, key)
  const valueOf = (key: string): unknown => (source ? source[key] : undefined)
  return {
    name: trimText(has('name') ? valueOf('name') : old?.name ?? ''),
    // 仅 asset_type 由 fieldErrors 校验枚举；metadata（后端 JSONField）与 is_public 不做运行时类型校验，
    // 保持旧 mock 原样透传，仅在此写边界收口类型
    asset_type: (has('asset_type') ? valueOf('asset_type') : old?.asset_type ?? '') as AssetType,
    file_url: trimText(has('file_url') ? valueOf('file_url') : old?.file_url ?? ''),
    thumbnail_url: trimText(has('thumbnail_url') ? valueOf('thumbnail_url') : old?.thumbnail_url ?? ''),
    metadata: (has('metadata') ? valueOf('metadata') : old?.metadata ?? {}) as LibraryAsset['metadata'],
    license: trimText(has('license') ? valueOf('license') : old?.license ?? ''),
    source: trimText(has('source') ? valueOf('source') : old?.source ?? ''),
    attribution: trimText(has('attribution') ? valueOf('attribution') : old?.attribution ?? ''),
    is_public: (has('is_public') ? valueOf('is_public') : old?.is_public ?? true) as boolean,
  }
}

function validateCreate(body: unknown) {
  const req = fieldErrors(body, false)
  if (Object.keys(req).length) throw S.httpError(400, { detail: '参数校验失败', errors: req })
  const eff = buildItem(body)
  const lic = licenseErrors(eff)
  if (Object.keys(lic).length) throw S.httpError(400, { detail: '参数校验失败', errors: lic })
  return eff
}

function findItemForWrite(id: number): LibraryAsset {
  const user = currentUser()
  const item = S.db.library.find((a) => a.id === id)
  if (!item || !visibleTo(item, user.id)) throw S.httpError(404, { detail: '未找到。' })
  if (item.owner !== user.id) throw S.httpError(403, { detail: '无权操作该素材库条目。' })
  return item
}

function updateItem(id: number, body: unknown, full: boolean): LibraryAsset {
  const item = findItemForWrite(id)
  const req = fieldErrors(body, !full)
  if (Object.keys(req).length) throw S.httpError(400, { detail: '参数校验失败', errors: req })
  const eff = buildItem(body, item)
  const lic = licenseErrors(eff)
  if (Object.keys(lic).length) throw S.httpError(400, { detail: '参数校验失败', errors: lic })
  Object.assign(item, eff)
  return item
}

export const assetLibraryRoutes: Record<string, (ctx: Ctx) => unknown> = {
  'GET /asset-library/': ({ query }) => {
    const user = currentUser()
    const visible = S.db.library.filter((a) => visibleTo(a, user.id)).sort((a, b) => a.id - b.id)
    return S.paginate(visible, query)
  },
  'GET /asset-library/(\\d+)/': ({ params }) => {
    const user = currentUser()
    const item = S.db.library.find((a) => a.id === Number(params[0]))
    if (!item || !visibleTo(item, user.id)) throw S.httpError(404, { detail: '未找到。' })
    return item
  },
  'POST /asset-library/': ({ body }) => {
    const user = currentUser()
    const eff = validateCreate(body ?? {})
    const item: LibraryAsset = { ...eff, id: S.nextId(), owner: user.id, created_at: S.nowIso() }
    S.db.library.push(item)
    return item
  },
  'PUT /asset-library/(\\d+)/': ({ params, body }) => updateItem(Number(params[0]), body ?? {}, true),
  'PATCH /asset-library/(\\d+)/': ({ params, body }) => updateItem(Number(params[0]), body ?? {}, false),
  'DELETE /asset-library/(\\d+)/': ({ params }) => {
    const item = findItemForWrite(Number(params[0]))
    S.db.library = S.db.library.filter((a) => a.id !== item.id)
    return null
  },
}

/** mock 验收辅助：window.__spAssetLibraryMock（注入 ORM 绕过校验的条目 / 匿名态） */
const assetLibraryMock = {
  setAnonymous(value: boolean) {
    anonymous = value
  },
  list() {
    return S.db.library.map((a) => ({ ...a }))
  },
  /** 直接注入一条素材（模拟 ORM 绕过写入校验产生的未授权公开 BGM / 他人私有条目） */
  inject(partial: Partial<LibraryAsset> & Pick<LibraryAsset, 'name' | 'asset_type' | 'file_url'>): LibraryAsset {
    const item: LibraryAsset = {
      id: S.nextId(),
      thumbnail_url: '',
      metadata: {},
      license: '',
      source: '',
      attribution: '',
      is_public: true,
      owner: null,
      created_at: S.nowIso(),
      ...partial,
    }
    S.db.library.push(item)
    return { ...item }
  },
}
if (typeof window !== 'undefined') {
  ;(window as Window & { __spAssetLibraryMock?: typeof assetLibraryMock }).__spAssetLibraryMock = assetLibraryMock
}
