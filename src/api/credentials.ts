import { http } from './client'
import { fetchAll } from './list'
import type { CredentialPayload, CredentialVerifyResult, UserProviderCredential } from '@/types/models'

/**
 * 用户供应商凭证（backend-user-credentials）：Key 只写不读。
 * - list 只返回当前用户的凭证（后端按 request.user 过滤）
 * - create 必须带 api_key；update 的 api_key 可省略（省略即保持原 Key）
 * - verify 返回 {ok, reason, last_verified_at}，无论成败都回写校验时间
 */
export const credentialApi = {
  list: () => fetchAll<UserProviderCredential>('/user-credentials/'),
  create: (data: CredentialPayload & { api_key: string }) =>
    http.post<UserProviderCredential>('/user-credentials/', data),
  update: (id: number, data: Partial<CredentialPayload>) =>
    http.patch<UserProviderCredential>(`/user-credentials/${id}/`, data),
  remove: (id: number) => http.delete(`/user-credentials/${id}/`),
  verify: (id: number) => http.post<CredentialVerifyResult>(`/user-credentials/${id}/verify/`),
}
