import { Button, Result, Skeleton } from 'antd'
import { isAxiosError } from 'axios'
import { useNavigate, useParams } from 'react-router-dom'
import { playsApi } from '@/api/plays'
import { useRequest } from '@/hooks/useRequest'
import { StudioWorkspace } from './StudioWorkspace'
import './studio.css'

/** /studio/:playId —— 按 playId 作 key，换剧时整个工作台（会话、订阅）重建 */
export default function StudioPage() {
  const { playId } = useParams()
  const id = Number(playId)
  const navigate = useNavigate()
  const { data, loading, error, refresh } = useRequest(() => playsApi.get(id), [id])
  const play = data?.id === id ? data : undefined

  if (!play) {
    if (loading) return <Skeleton active paragraph={{ rows: 10 }} style={{ padding: 24 }} />
    const notFound = isAxiosError(error) && error.response?.status === 404
    return (
      <Result
        status={notFound ? '404' : 'error'}
        title={notFound ? '短剧不存在或已删除' : '加载失败'}
        extra={
          notFound ? (
            <Button onClick={() => { void navigate('/plays') }}>选择其他短剧</Button>
          ) : (
            <Button type="primary" onClick={() => void refresh()}>
              重试
            </Button>
          )
        }
      />
    )
  }
  return <StudioWorkspace key={play.id} play={play} onPlayChanged={() => void refresh(true)} />
}
