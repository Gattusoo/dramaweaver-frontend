import { create } from 'zustand'

export type AuthMode = 'promote' | 'scan' | 'login' | 'register'

/** 'auth' = 401/会话失效被动弹出；'intent' = 用户主动点登录（受限动作、导航、退出等） */
export type AuthReason = 'auth' | 'intent'

interface AuthModalState {
  open: boolean
  mode: AuthMode
  /** 登录成功后要回去的站内路径（守卫 / 401 跳来时带上） */
  redirect: string | null
  reason: AuthReason
  openModal: (mode?: AuthMode, redirect?: string | null, reason?: AuthReason) => void
  closeModal: () => void
  setMode: (mode: AuthMode) => void
}

/**
 * 登录 / 注册弹窗的全局状态（参照可灵 / liblib：右上角小卡片 + 浅色遮罩，压在当前页上，
 * 不跳独立登录页、不坠入内容广场）。退出、路由守卫、401 都只是 openModal()。
 * mode 'promote' = 获客小卡（卖点+权益+CTA，无表单）——入口型打开（用户菜单、退出）用它；
 * 'scan' = 二维码登录卡（三平台真实登录界面：扫码+协议+其他方式，账密兜底）——受限动作/401 直达；
 * 'login'/'register' = 账密/注册表单（兜底，从 scan 卡点开）。点 promote CTA 切到 scan。
 * 内存态即可——刷新后若仍未登录，守卫会重新开弹窗。
 */
export const useAuthModalStore = create<AuthModalState>((set) => ({
  open: false,
  mode: 'scan',
  redirect: null,
  reason: 'intent',
  openModal: (mode = 'scan', redirect = null, reason = 'intent') => set({ open: true, mode, redirect, reason }),
  closeModal: () => set({ open: false, redirect: null }),
  setMode: (mode) => set({ mode }),
}))
