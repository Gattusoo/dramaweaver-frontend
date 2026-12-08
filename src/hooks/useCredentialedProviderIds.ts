import { useMemo } from 'react'
import { credentialApi } from '@/api/credentials'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { UserProviderCredential } from '@/types/models'

export interface CredentialedProviderIdsState {
  /** undefined = 尚未加载成功（loading / 请求失败 / 未登录） */
  ids: Set<number> | undefined
  loading: boolean
  error: unknown
  refresh: () => void
}

/**
 * 当前用户「启用中」凭证所绑定的供应商 id 集合（含加载/错误状态）。
 *
 * 后端解析链只认 (user, provider, is_active=True) 的凭证；停用/缺失的 custom 节点会在
 * 降级时被跳过。前端据此把这类节点标为「未配置凭证 · 不可用」，并禁用其模型选项，
 * 不把无凭证节点展示成可用渠道。
 *
 * `ids === undefined` 表示「尚未加载成功」——调用方若需要严格口径（不把未知当可用），
 * 请区分 loading 与 error 后自行决定等待或降级。
 */
export function useCredentialedProviderIdsState(): CredentialedProviderIdsState {
  const token = useAuthStore((s) => s.token)
  const { data, loading, error, refresh } = useRequest(
    () => (token ? credentialApi.list() : Promise.resolve<UserProviderCredential[]>([])),
    [token],
  )
  const ids = useMemo(() => {
    if (!token) return undefined
    if (loading && data == null) return undefined
    // 请求失败且无数据时保持「未知」：不要把网络故障误判成所有 custom 供应商都无凭证
    if (error != null && data == null) return undefined
    return new Set((data ?? []).filter((c) => c.is_active).map((c) => c.provider))
  }, [data, loading, error, token])
  return { ids, loading, error, refresh: () => void refresh() }
}

/**
 * 兼容便捷版：只返回 id 集合。
 * 返回 undefined 表示「尚未加载/未登录」——调用方应保持旧口径，不要误判为无凭证。
 */
export function useCredentialedProviderIds(): Set<number> | undefined {
  return useCredentialedProviderIdsState().ids
}
