import { Modal } from 'antd'
import { useNavigate } from 'react-router-dom'
import { safeRedirect } from '@/utils/redirect'
import { useAuthModalStore } from '@/stores/authModalStore'
import { AuthContent } from './AuthContent'
import './auth.css'

/** 登录卡统一宽度：手机号/账号两种登录方式切换时框体不变；获客小卡单独更窄 */
const FORM_WIDTH = 400
const PROMOTE_WIDTH = 380

/**
 * 登录浮层（实测三平台：登录框是二维码卡，不是账密表单）。
 * - promote：右上角获客小卡（卖点+权益+CTA，无表单）。
 * - scan：居中登录卡（手机号验证码 / 账号密码两个 tab 同尺寸切换）。
 * - login / register：兼容入口，与 scan 同宽。
 * 打开状态由 useAuthModalStore 控制；登录/注册成功走 onDone → closeModal + 回跳。
 */
export function AuthModal() {
  const navigate = useNavigate()
  const { open, mode, redirect, reason, closeModal } = useAuthModalStore()

  const done = () => {
    closeModal()
    const target = safeRedirect(redirect)
    // 401 触发、且登录后仍在同一路由：SPA 不会重挂载页面，触发 401 的那次请求永远不会重试，
    // 页面会停在空态。整页刷新让页面带着新 token 重新取数。
    // 用户主动登录（intent）不走刷新：同行导航本就停在原页，没必要丢页面本地状态（如已输入的梗概）。
    if (reason === 'auth' && target === window.location.pathname + window.location.search) {
      window.location.assign(target)
      return
    }
    void navigate(target, { replace: true })
  }

  const isPromote = mode === 'promote'

  return (
    <Modal
      open={open}
      onCancel={closeModal}
      footer={null}
      width={isPromote ? PROMOTE_WIDTH : FORM_WIDTH}
      centered={!isPromote}
      rootClassName={`sp-auth-pop${isPromote ? ' is-promote' : ' is-form'}`}
      destroyOnHidden
      title={<span className="sp-visually-hidden">登录或注册短剧工坊</span>}
    >
      <AuthContent onDone={done} />
    </Modal>
  )
}
