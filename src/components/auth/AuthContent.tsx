import { CheckOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useState } from 'react'
import { useAuthModalStore } from '@/stores/authModalStore'
import { LoginForm, PhoneLoginForm } from './AuthForms'
import './auth.css'

const POINTS = ['一句话生成完整短剧', '分镜、配音、合成一站式完成', '每个镜头都能自由调整']

function AuthBrand() {
  return (
    <div className="sp-auth-brand">
      <svg width="27" height="27" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M4 8.5 5.6 3.8 20 5.4 18.4 10.1Z" fill="var(--sp-color-white-a90)" />
        <path d="m5.6 3.8 3 .5-1.5 4.4-3-.5Zm6 1 3 .5-1.5 4.4-3-.5Zm6 1 2.4.3-1.6 4.5-2.4-.3Z" fill="var(--sp-color-logo-cutout)" />
        <rect x="4" y="10" width="16" height="10" rx="2" fill="#fff" />
        <path d="m10 13 5 2.5-5 2.5Z" fill="var(--sp-color-primary)" />
      </svg>
      <span>短剧工坊</span>
    </div>
  )
}

/** 登录与注册统一为一张居中卡片：手机号 / 账号两种方式同宽同结构切换，仅换表单内容。 */
export function AuthContent({ onDone }: { onDone: () => void }) {
  const { mode, setMode } = useAuthModalStore()
  const [scanLogin, setScanLogin] = useState(false)

  if (mode === 'promote') return <PromoteCard />

  const isPhone = mode !== 'login' && !scanLogin
  const title = isPhone ? '手机号登录' : '账号登录'
  const subtitle = isPhone ? '未注册的手机号验证后将自动创建账号' : '使用已有的用户名和密码登录'

  return (
    <div className="sp-auth-card sp-auth-card--unified">
      <AuthBrand />
      <div className="sp-auth-heading">
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>

      <div className="sp-auth-login-tabs" role="tablist" aria-label="登录方式">
        <button
          type="button" role="tab" aria-selected={isPhone}
          className={isPhone ? 'is-on' : undefined}
          onClick={() => { setMode('scan'); setScanLogin(false) }}
        >手机号登录</button>
        <button
          type="button" role="tab" aria-selected={!isPhone}
          className={!isPhone ? 'is-on' : undefined}
          onClick={() => setScanLogin(true)}
        >账号登录</button>
      </div>

      {isPhone ? <PhoneLoginForm onDone={onDone} /> : <LoginForm onDone={onDone} />}

      <p className="sp-auth-agreement">
        继续即代表你同意<a href="/terms" target="_blank" rel="noreferrer">《用户协议》</a>和<a href="/privacy" target="_blank" rel="noreferrer">《隐私政策》</a>
      </p>
      <p className="sp-auth-panel__switch">
        首次使用？
        <button type="button" onClick={() => { setMode('scan'); setScanLogin(false) }}>
          手机号验证后自动注册
        </button>
      </p>
    </div>
  )
}

function PromoteCard() {
  const setMode = useAuthModalStore((s) => s.setMode)
  return (
    <div className="sp-auth-card sp-auth-card--promote">
      <AuthBrand />
      <div className="sp-auth-heading">
        <p className="sp-auth-eyebrow">AI 短剧创作平台</p>
        <h2>写一句梗概<br />拍一部短剧</h2>
        <p>把脑海里的故事，变成看得见的作品。</p>
      </div>
      <ul className="sp-auth-card__points">
        {POINTS.map((point) => <li key={point}><CheckOutlined aria-hidden="true" />{point}</li>)}
      </ul>
      <Button type="primary" size="large" block className="sp-auth-cta" onClick={() => setMode('scan')}>开始创作</Button>
      <p className="sp-auth-panel__switch">首次使用？<button type="button" onClick={() => setMode('scan')}>手机号验证后自动注册</button></p>
    </div>
  )
}
