import { App as AntdApp, ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { FeedbackBridge } from '@/components/FeedbackBridge'
import { PageLoading } from '@/components/ui/PageLoading'
import { AppRouter } from '@/router'
import { themeConfig } from '@/theme/tokens'
import './index.css'
import './styles/components.css'

dayjs.locale('zh-cn')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfigProvider theme={themeConfig} locale={zhCN}>
      <AntdApp>
        <FeedbackBridge />
        <Suspense fallback={<div style={{ padding: 24 }}><PageLoading /></div>}>
          <AppRouter />
        </Suspense>
      </AntdApp>
    </ConfigProvider>
  </StrictMode>,
)
