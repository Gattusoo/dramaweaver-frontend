import { App as AntdApp } from 'antd'
import { useEffect } from 'react'
import { feedback } from '@/utils/feedback'

/** 把带主题上下文的 message 暴露给 React 树外（axios 拦截器） */
export function FeedbackBridge() {
  const { message } = AntdApp.useApp()
  useEffect(() => {
    feedback.message = message
  }, [message])
  return null
}
