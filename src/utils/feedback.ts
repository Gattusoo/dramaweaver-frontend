import type { MessageInstance } from 'antd/es/message/interface'

/**
 * 在 React 树外（如 axios 拦截器）使用 antd 的 message，
 * 由 `src/components/FeedbackBridge.tsx` 在 antd <App> 内注入带主题上下文的实例。
 */
export const feedback: { message: MessageInstance | null } = { message: null }

export function toastError(content: string) {
  if (feedback.message) feedback.message.error(content)
  else console.error(content)
}
