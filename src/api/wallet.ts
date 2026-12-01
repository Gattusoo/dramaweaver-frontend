import type { Wallet, WalletAdjustPayload, WalletAdjustResult } from '@/types/models'
import { http } from './client'
import { fetchAll } from './list'

/**
 * 积分钱包 API（backend-billing-wallet）。
 * - 金额一律整数「分」；1 元 = 100 分 = 100 积分，前端只做换算展示。
 * - 流水只追加：后端不提供更新/删除端点。
 * - 管理员端点仅 is_platform_admin 可访问（非管理员返回 403）。
 */
export const walletApi = {
  /** GET /wallet/：当前用户钱包 + 全部流水（按创建时间倒序，嵌套返回，不分页） */
  my: () => http.get<Wallet>('/wallet/'),

  /**
   * GET /admin/wallets/：管理员查看全部钱包（分页，含 username 与流水）。
   * 只列出已创建钱包的用户；注册赠金或访问过钱包页后才会出现在列表。
   */
  adminList: () => fetchAll<Wallet>('/admin/wallets/', undefined, 20),

  /** POST /admin/wallets/{user}/adjust/：金额可正负（不可 0），note 必填；写 adjust 流水与审计 */
  adjust: (userId: number, data: WalletAdjustPayload) =>
    http.post<WalletAdjustResult>(`/admin/wallets/${userId}/adjust/`, data),
}