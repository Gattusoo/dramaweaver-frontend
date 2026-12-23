import { LockOutlined, MobileOutlined, SafetyOutlined, UserOutlined } from '@ant-design/icons'
import { Alert, Button, Form, Input } from 'antd'
import { useEffect, useState } from 'react'
import { authApi } from '@/api/auth'
import { getErrorMessage, USE_MOCK } from '@/api/client'
import { useAuthStore } from '@/stores/authStore'
import type { LoginPayload, PhoneLoginPayload } from '@/types/api'

const PHONE_RULE = /^1\d{10}$/

/** 手机号验证码登录：真实后端由 auth/sms 端点提供，mock 固定验证码 123456。 */
export function PhoneLoginForm({ onDone }: { onDone: () => void }) {
  const setAuth = useAuthStore((s) => s.setAuth)
  const [form] = Form.useForm<PhoneLoginPayload>()
  const [sending, setSending] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [countdown, setCountdown] = useState(0)
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!countdown) return
    const timer = window.setTimeout(() => setCountdown((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [countdown])

  const sendCode = async () => {
    setError(undefined)
    try {
      await form.validateFields(['phone'])
    } catch {
      return
    }
    setSending(true)
    try {
      const result = await authApi.sendSmsCode({ phone: form.getFieldValue('phone') })
      setCountdown(result.retry_after || 60)
    } catch (e) {
      setError(getErrorMessage(e, '验证码发送失败，请稍后重试'))
    } finally {
      setSending(false)
    }
  }

  const onFinish = async (values: PhoneLoginPayload) => {
    setSubmitting(true)
    setError(undefined)
    try {
      const res = await authApi.phoneLogin(values)
      setAuth({ token: res.access, refreshToken: res.refresh, user: res.user })
      onDone()
    } catch (e) {
      setError(getErrorMessage(e, '验证码错误或已过期'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Form form={form} layout="vertical" requiredMark={false} onFinish={(values: PhoneLoginPayload) => { void onFinish(values) }} onValuesChange={() => setError(undefined)} className="sp-auth-form">
      {USE_MOCK && <Alert type="info" showIcon style={{ marginBottom: 16 }} title="Mock 模式：验证码固定 123456" />}
      <Form.Item name="phone" rules={[{ required: true, message: '请输入手机号' }, { pattern: PHONE_RULE, message: '请输入正确的 11 位手机号' }]}>
        <Input prefix={<MobileOutlined aria-hidden="true" />} placeholder="手机号" autoComplete="tel" inputMode="numeric" maxLength={11} autoFocus aria-label="手机号" />
      </Form.Item>
      <Form.Item name="code" rules={[{ required: true, message: '请输入验证码' }, { pattern: /^\d{6}$/, message: '请输入 6 位数字验证码' }]}>
        <Input
          prefix={<SafetyOutlined aria-hidden="true" />}
          placeholder="6 位验证码"
          autoComplete="one-time-code"
          inputMode="numeric"
          maxLength={6}
          aria-label="短信验证码"
          suffix={<Button type="link" size="small" className="sp-auth-code-btn" loading={sending} disabled={countdown > 0} onClick={() => { void sendCode() }}>{countdown ? `${countdown}s 后重发` : '获取验证码'}</Button>}
        />
      </Form.Item>
      {error && <Alert type="error" showIcon role="alert" style={{ marginBottom: 16 }} title={error} />}
      <Button type="primary" htmlType="submit" block loading={submitting} className="sp-auth-form__submit">登录 / 注册</Button>
    </Form>
  )
}

/**
 * 登录表单：成功后写入 token 并回调。
 * 视觉对齐 liblib 实测账密/手机号视图：无 label、仅 placeholder（三平台账密视图都是这种简洁风）；
 * 输入 36px 高 + 8px 圆角，按钮 56px + 8px 圆角。可访问性靠 aria-label 保留语义。
 */
export function LoginForm({ onDone }: { onDone: () => void }) {
  const setAuth = useAuthStore((s) => s.setAuth)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string>()

  const onFinish = async (values: LoginPayload) => {
    setSubmitting(true)
    setError(undefined)
    try {
      const res = await authApi.login(values)
      setAuth({ token: res.access, refreshToken: res.refresh, user: res.user })
      onDone()
    } catch (e) {
      setError(getErrorMessage(e, '用户名或密码错误'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Form layout="vertical" requiredMark={false} onFinish={(values: LoginPayload) => { void onFinish(values) }} onValuesChange={() => setError(undefined)} className="sp-auth-form">
      {USE_MOCK && <Alert type="info" showIcon style={{ marginBottom: 16 }} title="Mock 模式：任意账号密码可登录" />}
      <Form.Item name="username" rules={[{ required: true, message: '请输入用户名' }]}>
        <Input
          prefix={<UserOutlined aria-hidden="true" />}
          placeholder="用户名"
          autoComplete="username"
          autoFocus
          aria-label="用户名"
        />
      </Form.Item>
      <Form.Item name="password" rules={[{ required: true, message: '请输入密码' }]}>
        <Input.Password
          prefix={<LockOutlined aria-hidden="true" />}
          placeholder="密码"
          autoComplete="current-password"
          aria-label="密码"
        />
      </Form.Item>
      {error && <Alert type="error" showIcon role="alert" style={{ marginBottom: 16 }} title={error} />}
      <Button type="primary" htmlType="submit" block loading={submitting} className="sp-auth-form__submit">
        登录
      </Button>
    </Form>
  )
}

// 新用户统一通过手机号验证码注册；RegisterForm 已移除，既有账号密码注册 API 不再由 UI 暴露。