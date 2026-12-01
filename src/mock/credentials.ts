// Mock 用户供应商凭证（backend-user-credentials）：
// Key 只写不读——模块内只保存末 4 位，绝不保存明文；真实后端还做加密落库。
import type { UserProviderCredential } from '@/types/models'
import { state as S } from './adapter'
import { billingMock } from './billing'
import { ago } from './seed'

const now = () => S.nowIso()
const currentUser = () => billingMock.getState().currentUser

let nextId = 8001
const credentials: UserProviderCredential[] = [
  {
    id: 1,
    user: 1,
    provider: 3,
    provider_name: 'Qwen',
    label: '主账号',
    key_last4: '9f3c',
    is_active: true,
    last_verified_at: ago(120),
    created_at: ago(60 * 24 * 10),
    updated_at: ago(120),
  },
  {
    id: 2,
    user: 7,
    provider: 8,
    provider_name: '我的通义千问',
    label: '个人 Key',
    key_last4: 'a1b2',
    is_active: true,
    last_verified_at: null,
    created_at: ago(60 * 24 * 3),
    updated_at: ago(60 * 24 * 3),
  },
]

const own = () => credentials.filter((c) => c.user === currentUser().id)
const last4 = (key: string) => (key.length >= 4 ? key.slice(-4) : '')

function providerOf(id: number) {
  return S.db.providers.find((p) => p.id === id)
}

function validationError(errors: Record<string, string[]>) {
  return S.httpError(400, { detail: '参数校验失败', errors })
}

export const credentialRoutes: Record<string, (ctx: { params: string[]; body: any; query: Record<string, any> }) => unknown> = {
  'GET /user-credentials/': ({ query }) => S.paginate(own(), query),

  'POST /user-credentials/': ({ body }) => {
    const errors: Record<string, string[]> = {}
    const provider = providerOf(Number(body?.provider))
    if (!provider) errors.provider = ['供应商不存在。']
    else if (provider.visibility !== 'custom') errors.provider = ['仅 visibility=custom 的供应商支持用户凭证；platform 行的 Key 由平台维护。']
    if (typeof body?.api_key !== 'string' || !body.api_key.trim()) errors.api_key = ['创建凭证必须提供 api_key。']
    if (Object.keys(errors).length) throw validationError(errors)
    if (credentials.some((c) => c.user === currentUser().id && c.provider === provider!.id)) {
      throw validationError({ provider: ['该供应商已存在凭证。'] })
    }
    const cred: UserProviderCredential = {
      id: nextId++,
      user: currentUser().id,
      provider: provider!.id,
      provider_name: provider!.name,
      label: String(body.label ?? '').slice(0, 100),
      key_last4: last4(String(body.api_key).trim()),
      is_active: body.is_active ?? true,
      last_verified_at: null,
      created_at: now(),
      updated_at: now(),
    }
    credentials.push(cred)
    return cred
  },

  '(?:PUT|PATCH) /user-credentials/(\\d+)/': ({ params, body }) => {
    const cred = credentials.find((c) => c.id === Number(params[0]) && c.user === currentUser().id)
    if (!cred) throw S.httpError(404, { detail: '未找到。' })
    const nextProvider = body?.provider != null ? providerOf(Number(body.provider)) : providerOf(cred.provider)
    const errors: Record<string, string[]> = {}
    if (!nextProvider) errors.provider = ['供应商不存在。']
    else if (nextProvider.visibility !== 'custom') errors.provider = ['仅 visibility=custom 的供应商支持用户凭证。']
    if (body?.api_key != null && (typeof body.api_key !== 'string' || !body.api_key.trim())) {
      errors.api_key = ['api_key 不可为空。']
    }
    if (Object.keys(errors).length) throw validationError(errors)
    if (nextProvider!.id !== cred.provider && credentials.some((c) => c.user === cred.user && c.provider === nextProvider!.id)) {
      throw validationError({ provider: ['该供应商已存在凭证。'] })
    }
    if ('label' in (body ?? {})) cred.label = String(body.label ?? '').slice(0, 100)
    if ('is_active' in (body ?? {})) cred.is_active = Boolean(body.is_active)
    if (nextProvider!.id !== cred.provider) {
      cred.provider = nextProvider!.id
      cred.provider_name = nextProvider!.name
    }
    if (typeof body?.api_key === 'string' && body.api_key.trim()) {
      cred.key_last4 = last4(body.api_key.trim())
      cred.is_active = body.is_active ?? cred.is_active
    }
    cred.updated_at = now()
    return cred
  },

  'DELETE /user-credentials/(\\d+)/': ({ params }) => {
    const index = credentials.findIndex((c) => c.id === Number(params[0]) && c.user === currentUser().id)
    if (index < 0) throw S.httpError(404, { detail: '未找到。' })
    credentials.splice(index, 1)
    return null
  },

  'POST /user-credentials/(\\d+)/verify/': ({ params }) => {
    const cred = credentials.find((c) => c.id === Number(params[0]) && c.user === currentUser().id)
    if (!cred) throw S.httpError(404, { detail: '未找到。' })
    // 演示失败分支：Key 末 4 位为 bad0 时视为鉴权失败（与后端分类文案一致）
    const ok = cred.key_last4 !== 'bad0'
    cred.last_verified_at = now()
    cred.updated_at = cred.last_verified_at
    return {
      ok,
      reason: ok ? 'ok' : '鉴权失败（API Key 无效或无权限）',
      last_verified_at: cred.last_verified_at,
    }
  },
}