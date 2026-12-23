import { useNavigate } from 'react-router-dom'
import { authApi } from '@/api/auth'
import { useAuthModalStore } from '@/stores/authModalStore'
import { useAuthStore } from '@/stores/authStore'

/**
 * 退出登录：先吊销 refresh token（失败也继续本地清理），再回到可浏览的创作首页并弹扫码登录卡。
 * 原先 MainLayout 与 SettingsPage 各写一份，两处的跳转目标与弹窗模式容易漂移。
 */
export function useLogout() {
  const navigate = useNavigate()
  const refreshToken = useAuthStore((s) => s.refreshToken)
  const clear = useAuthStore((s) => s.clear)
  const openAuth = useAuthModalStore((s) => s.openModal)

  return async () => {
    try {
      await authApi.logout(refreshToken)
    } catch {
      // 登出接口失败不影响本地清理
    }
    clear()
    // 不留在受限页：回到创作首页并弹登录卡提示重新登录
    void navigate('/create')
    openAuth('scan', '/create')
  }
}
