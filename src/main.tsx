import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import { StrictMode, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import { PageLoading } from '@/components/ui/PageLoading'
import { router } from '@/router'
import { themeConfig } from '@/theme/tokens'
import { feedback } from '@/utils/feedback'
import './index.css'
import './styles/components.css'

dayjs.locale('zh-cn')

/** 把带主题上下文的 message 暴露给 React 树外（axios 拦截器） */
function FeedbackBridge() {
  const { message } = AntdApp.useApp()
  useEffect(() => {
    feedback.message = message
  }, [message])
  return null
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfigProvider theme={themeConfig} locale={zhCN}>
      <AntdApp>
        <FeedbackBridge />
        <Suspense fallback={<div style={{ padding: 24 }}><PageLoading /></div>}>
          <RouterProvider router={router} />
        </Suspense>
      </AntdApp>
    </ConfigProvider>
  </StrictMode>,
)
