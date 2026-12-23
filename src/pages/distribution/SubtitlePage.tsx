import { DownloadOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Empty, Result, Select, Space, Table, Tag } from 'antd'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { subtitleApi } from '@/api/distribution'
import { getErrorMessage } from '@/api/client'
import { playsApi } from '@/api/plays'
import { AsyncPopconfirm } from '@/components/ui/AsyncPopconfirm'
import { PageHeader } from '@/components/ui/PageHeader'
import { PageLoading } from '@/components/ui/PageLoading'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { SubtitleStatus, SubtitleTrack } from '@/types/distribution'
import { downloadBlob } from '@/utils/media'
import { SUBTITLE_STATUS_LABELS } from '@/utils/statusMap'
import { canWritePlay } from '@/utils/permissions'
import { SubtitleEditor } from './SubtitleEditor'
import './distribution.css'

const STATUS_COLOR: Record<SubtitleStatus, string> = {
  PENDING: 'default', GENERATING: 'processing', REVIEW: 'gold', READY: 'green', SUPERSEDED: 'default',
}
const SOURCE = { AUTO: '自动生成', MANUAL: '人工编写', TRANSLATION: '翻译' }

export default function SubtitlePage() {
  const { id, episodeId } = useParams()
  const playId = Number(id)
  const epId = Number(episodeId)
  const valid = Number.isSafeInteger(playId) && playId > 0 && Number.isSafeInteger(epId) && epId > 0
  return valid ? <SubtitleWorkspace key={`${playId}:${epId}`} playId={playId} episodeId={epId} /> : <Result status="404" title="分集不存在" />
}

function SubtitleWorkspace({ playId, episodeId }: { playId: number; episodeId: number }) {
  const user = useAuthStore((s) => s.user)
  const { message } = App.useApp()
  const { data, loading, error, refresh } = useRequest(async () => {
    // 作品与字幕轨两次请求互不依赖，并行发起；分集归属校验只作用于最终返回。
    const [play, tracks] = await Promise.all([playsApi.get(playId), subtitleApi.forEpisode(episodeId)])
    if (!play.episodes.some((ep) => ep.id === episodeId)) throw new Error('该作品下不存在此分集')
    return { play, tracks }
  }, [playId, episodeId])
  const [selected, setSelected] = useState<number>()
  const [editing, setEditing] = useState<SubtitleTrack | null | undefined>()
  const [busy, setBusy] = useState<string>()
  const track = data?.tracks.find((row) => row.id === selected) ?? data?.tracks[0]
  const episode = data?.play.episodes.find((ep) => ep.id === episodeId)
  const writable = canWritePlay(user, data?.play)
  const editable = writable && track?.status !== 'GENERATING' && track?.status !== 'SUPERSEDED'
  const act = async (key: string, fn: () => Promise<unknown>, success: string) => {
    if (busy) return
    setBusy(key)
    try {
      await fn()
      message.success(success)
      await refresh(true)
    } catch (e) {
      message.error(getErrorMessage(e, '操作失败'))
    } finally { setBusy(undefined) }
  }
  const exportFile = (format: 'srt' | 'vtt') => {
    if (!track) return
    void act(format, async () => {
      const blob = await subtitleApi.export(track.id, format)
      downloadBlob(blob, `subtitle_${track.id}.${format}`)
    }, '字幕文件已下载')
  }
  if (loading && !data) return <PageLoading />
  return <>
    <PageHeader title="字幕编辑" subtitle={episode ? `${data!.play.title} / 第 ${episode.episode_number} 集 · ${episode.title}` : '按语言维护分集字幕'}
      backTo={`/plays/${playId}/episodes/${episodeId}`}
      extra={<Button icon={<ReloadOutlined />} loading={loading} disabled={!!busy} onClick={() => void refresh()}>刷新</Button>} />
    {error !== undefined && <Alert type="error" showIcon title="字幕加载失败" description={getErrorMessage(error, error instanceof Error ? error.message : '请重试')}
      action={<Button onClick={() => void refresh()}>重试</Button>} style={{ marginBottom: 16 }} />}
    {data && <Card>
      <div className="sp-distribution-toolbar">
        <Space wrap>
          <Select aria-label="选择字幕语言" value={track?.id} style={{ minWidth: 200 }} placeholder="暂无字幕轨" disabled={!data.tracks.length || !!busy}
            options={data.tracks.map((item) => ({ value: item.id, label: `${item.language} · ${SUBTITLE_STATUS_LABELS[item.status] ?? item.status}` }))} onChange={setSelected} />
          {track && <><Tag color={STATUS_COLOR[track.status]}>{SUBTITLE_STATUS_LABELS[track.status] ?? track.status}</Tag><span className="sp-muted">{SOURCE[track.source_type]} · 已编辑 {track.review_count} 次</span></>}
        </Space>
        {writable && <Button type="primary" icon={<PlusOutlined />} disabled={!!busy} onClick={() => setEditing(null)}>新建语言轨</Button>}
      </div>
      {!writable && <Alert type="info" title="你可以查看和导出字幕；编辑需要作品内容编辑权限。" showIcon style={{ marginBottom: 16 }} />}
      {track ? <>
        <div className="sp-distribution-toolbar">
          <Space wrap>
            <Button disabled={!editable || !!busy} onClick={() => setEditing(track)}>编辑字幕</Button>
            <AsyncPopconfirm title="审核通过此字幕轨？" description="请确认时间轴及文字已校对；再次编辑会重新进入待审核状态。"
              onConfirm={() => act('approve', () => subtitleApi.approve(track.id), '字幕已审核通过')} okText="审核通过" cancelText="取消" disabled={!editable || track.status === 'READY' || !!busy}>
              <Button disabled={!editable || track.status === 'READY' || !!busy} loading={busy === 'approve'}>审核通过</Button>
            </AsyncPopconfirm>
            <AsyncPopconfirm title="删除此语言的字幕轨？" description="发布记录中关联的此字幕轨会被清空，操作不可撤销。" okText="删除" cancelText="取消" okButtonProps={{ danger: true }}
              disabled={!editable || !!busy} onConfirm={() => act('delete', () => subtitleApi.remove(track.id), '字幕轨已删除')}>
              <Button danger disabled={!editable || !!busy} loading={busy === 'delete'}>删除字幕轨</Button>
            </AsyncPopconfirm>
          </Space>
          <Space wrap>
            <Button icon={<DownloadOutlined />} disabled={!!busy} loading={busy === 'srt'} onClick={() => exportFile('srt')}>导出 SRT</Button>
            <Button icon={<DownloadOutlined />} disabled={!!busy} loading={busy === 'vtt'} onClick={() => exportFile('vtt')}>导出 VTT</Button>
          </Space>
        </div>
        <Table rowKey={(_, index) => String(index)} dataSource={track.subtitle_data} pagination={{ pageSize: 30, hideOnSinglePage: true }} scroll={{ x: 560 }}
          locale={{ emptyText: '这条字幕轨还没有内容，点击“编辑字幕”添加对白。' }} columns={[
            { title: '序号', width: 70, render: (_, __, i) => i + 1 },
            { title: '开始（秒）', dataIndex: 'start', width: 110, render: (value: number) => <span className="sp-num">{value.toFixed(3)}</span> },
            { title: '结束（秒）', dataIndex: 'end', width: 110, render: (value: number) => <span className="sp-num">{value.toFixed(3)}</span> },
            { title: '字幕内容', dataIndex: 'text', render: (text: string) => <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{text}</span> },
          ]} />
      </> : <Empty description={writable ? '本集还没有字幕轨。新建一种语言，添加时间轴和对白。' : '本集还没有字幕轨，请联系作品创建者。'} />}
      <p className="sp-muted" style={{ marginTop: 16, marginBottom: 0 }}>保存字幕不会自动重新合成成片。可在发布记录中选择本集字幕轨；<Link to={`/plays/${playId}/episodes/${episodeId}/outputs`}>分集产出</Link> 提供独立的预览和衍生品任务。</p>
    </Card>}
    {editing !== undefined && <SubtitleEditor key={editing?.id ?? 'new'} track={editing} episodeId={episodeId} onClose={() => setEditing(undefined)}
      onSaved={() => { setEditing(undefined); void refresh(true) }} />}
  </>
}
