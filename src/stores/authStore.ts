import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { User } from '@/types/models'

interface AuthState {
  token: string | null
  refreshToken: string | null
  user: User | null
  setAuth: (payload: { token: string; refreshToken: string; user: User }) => void
  setToken: (token: string) => void
  clear: () => void
}

/** token 持久化到 localStorage（key: shortplay-auth），应用启动时自动恢复 */
export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      refreshToken: null,
      user: null,
      setAuth: ({ token, refreshToken, user }) => set({ token, refreshToken, user }),
      setToken: (token) => set({ token }),
      clear: () => set({ token: null, refreshToken: null, user: null }),
    }),
    { name: 'shortplay-auth' },
  ),
)
