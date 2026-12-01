import { http } from './client'
import type { AuthResponse, LoginPayload, PhoneLoginPayload, RegisterPayload, SendSmsCodePayload, SendSmsCodeResponse } from '@/types/api'

export const authApi = {
  login: (data: LoginPayload) => http.post<AuthResponse>('/auth/login/', data),
  register: (data: RegisterPayload) => http.post<AuthResponse>('/auth/register/', data),
  sendSmsCode: (data: SendSmsCodePayload) => http.post<SendSmsCodeResponse>('/auth/sms/send/', data),
  phoneLogin: (data: PhoneLoginPayload) => http.post<AuthResponse>('/auth/sms/login/', data),
  logout: (refresh: string | null) => http.post<void>('/auth/logout/', { refresh }),
}
