import { Outlet } from 'react-router-dom'
import { AuthModal } from '@/components/auth/AuthModal'

/**
 * 未登录也能进门浏览（参照可灵/即梦/liblib：访客可逛内容，登录是按需才弹的浮层，
 * 不是进门就拦）。本层不再判 token——登录拦截发生在具体受限操作上（创作/保存/登出/401），
 * 那些动作调 useAuthModalStore.openModal() 触发右上角登录卡片。
 * 这里统一挂全局 AuthModal，让所有受限操作都能在原地弹浮层。
 */
export default function ProtectedRoute() {
  return (
    <>
      <Outlet />
      <AuthModal />
    </>
  )
}
