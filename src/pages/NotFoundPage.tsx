import { Button, Result } from 'antd'
import { useNavigate } from 'react-router-dom'

export default function NotFoundPage() {
  const navigate = useNavigate()
  return (
    <Result
      status="404"
      title="页面不存在"
      subTitle="你访问的页面可能已被移除，或链接有误。"
      extra={
        <Button type="primary" onClick={() => { void navigate('/plays') }}>
          返回短剧列表
        </Button>
      }
    />
  )
}
