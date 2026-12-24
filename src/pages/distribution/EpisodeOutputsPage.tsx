import { PlayCircleOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Checkbox, Empty, Image, Result, Space, Table, Tag } from 'antd'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { assetApi, DERIVATIVE_KINDS, episodeApi, playsApi, taskRecordApi } from '@/api/plays'
import { getErrorMessage } from '@/api/client'
import { AssetDownloadButton } from '@/components/asset/AssetDownloadButton'
import { BillingErrorContent } from '@/components/billing/BillingErrorContent'
import { BillingFailureTag } from '@/components/billing/BillingFailureTag'
import { AsyncPopconfirm } from '@/components/ui/AsyncPopconfirm'
import { PageHeader } from '@/components/ui/PageHeader'
import { PageLoading } from '@/components/ui/PageLoading'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { EpisodeDerivatives } from '@/types/distribution'
import { canWritePlay } from '@/utils/permissions'
import { safeMediaUrl } from '@/utils/media'
import { latestReadyAsset } from '@/utils/assets'
import './distribution.css'

type Kind = (typeof DERIVATIVE_KINDS)[number]
const KIND_LABEL: Record<Kind, string> = { trailer: '预告片', gif: '动图', posters: '封面候选', hls: 'HLS 流媒体' }
const ACTIVE = ['PENDING', 'RUNNING', 'RETRYING']

export default function EpisodeOutputsPage() {
  const { id, episodeId } = useParams()
  const playId = Number(id), epId = Number(episodeId)
  const valid = Number.isSafeInteger(playId) && playId > 0 && Number.isSafeInteger(epId) && epId > 0
  return valid ? <OutputsWorkspace key={`${playId}:${epId}`} playId={playId} episodeId={epId} /> : <Result status="404" title="分集不存在" />
}

function OutputsWorkspace({ playId, episodeId }: { playId: number; episodeId: number }) {
  const user = useAuthStore((s) => s.user)
  const { message } = App.useApp()
  const [busy, setBusy] = useState<string>()
  const [kinds, setKinds] = useState<Kind[]>(['posters', 'trailer'])
  const [pendingIds, setPendingIds] = useState<number[]>([])
  const request = useRequest(async () => {
    const play = await playsApi.get(playId)
    const episode = play.episodes.find((ep) => ep.id === episodeId)
    if (!episode) throw new Error('该作品下不存在此分集')
    const [assets, allTasks] = await Promise.all([assetApi.listForPlay(playId), taskRecordApi.forEpisode(episodeId)])
    return { play, episode, assets: assets.filter((asset) => asset.episode === episodeId), tasks: allTasks }
  }, [playId, episodeId])
  const { data, loading, error, refresh } = request
  const relevantTasks = data?.tasks.filter((task) => ['PREVIEW_RENDER', 'DERIVATIVES'].includes(task.task_type)) ?? []
  const running = relevantTasks.some((task) => ACTIVE.includes(task.status)) || pendingIds.some((id) => !relevantTasks.some((task) => task.id === id && !ACTIVE.includes(task.status)))
  // 只在任务运行时轮询；新任务提交后可重新启动，不依赖终态后永久关闭的 shouldPoll。
  useEffect(() => {
    if (!running) return
    const timer = window.setTimeout(() => { void refresh(true) }, 5000)
    return () => window.clearTimeout(timer)
  }, [running, data, error, refresh])
  const writable = canWritePlay(user, data?.play)
  const video = latestReadyAsset((data?.assets ?? []).filter((asset) => asset.asset_type === 'VIDEO'))
  const preview = latestReadyAsset((data?.assets ?? []).filter((asset) => asset.asset_type === 'PREVIEW'))
  const videoSrc = safeMediaUrl(video?.artifact_url || data?.episode.video_url)
  const previewSrc = safeMediaUrl(preview?.artifact_url)
  const derivatives = (video?.metadata.derivatives ?? {}) as EpisodeDerivatives
  const posters = (Array.isArray(derivatives.posters) ? derivatives.posters : []).flatMap((poster) => {
    const src = safeMediaUrl(poster?.url)
    return src ? [{ poster, src }] : []
  })
  const selectedPoster = video?.metadata.poster_url
  const previewBusy = relevantTasks.some((task) => task.task_type === 'PREVIEW_RENDER' && ACTIVE.includes(task.status))
  const derivativesBusy = relevantTasks.some((task) => task.task_type === 'DERIVATIVES' && ACTIVE.includes(task.status))
  const dispatch = async (kind: 'preview' | 'derivatives') => {
    if (busy) return
    setBusy(kind)
    try {
      const result = kind === 'preview' ? await episodeApi.preview(episodeId) : await episodeApi.derivatives(episodeId, kinds)
      setPendingIds((ids) => [...ids, result.task_record_id])
      message.success(`任务 #${result.task_record_id} 已提交，产出完成后会自动刷新`)
      await refresh(true)
    } catch (e) { message.error(<BillingErrorContent err={e} fallback="任务提交失败" />) }
    finally { setBusy(undefined) }
  }
  const choosePoster = async (url: string) => {
    if (busy) return
    setBusy(url)
    try {
      await episodeApi.poster(episodeId, url)
      // EpisodeSerializer 未返回 poster_url，必须重读 VIDEO Asset.metadata.poster_url。
      await refresh(true)
      message.success('分集封面已保存')
    } catch (e) { message.error(getErrorMessage(e, '封面保存失败')) }
    finally { setBusy(undefined) }
  }
  if (loading && !data) return <PageLoading />
  return <>
    <PageHeader title="分集产出" backTo={`/plays/${playId}/episodes/${episodeId}`}
      subtitle={data ? `${data.play.title} / 第 ${data.episode.episode_number} 集 · ${data.episode.title}` : '预览、衍生品与封面'}
      extra={<Space wrap><Link to={`/plays/${playId}/episodes/${episodeId}/subtitles`}><Button>编辑字幕</Button></Link><Button icon={<ReloadOutlined />} loading={loading} onClick={() => void refresh()}>刷新</Button></Space>} />
    {error !== undefined && <Alert type="error" showIcon title="产出加载失败" description={getErrorMessage(error, error instanceof Error ? error.message : '请重试')}
      action={<Button onClick={() => void refresh()}>重试</Button>} style={{ marginBottom: 16 }} />}
    {data && <div className="sp-distribution-stack">
      {!writable && <Alert type="info" showIcon title="当前为只读；提交任务和更换封面需要作品内容编辑权限。" />}
      <div className="sp-output-videos">
        <Card title="当前成片" extra={video ? <AssetDownloadButton asset={video} showVersions /> : undefined}>
          {videoSrc ? <video className="sp-output-video" controls preload="metadata" src={videoSrc} /> : <Empty description="暂无成片，完成合成后可生成衍生品" />}
        </Card>
        <Card title="最近预览" extra={<Space size={8}><AsyncPopconfirm title="提交分集预览任务？" description="后端将重新合成本集预览，可能需要一些时间。" okText="提交任务" cancelText="取消"
          onConfirm={() => dispatch('preview')} disabled={!writable || !!busy || previewBusy}>
          <Button icon={<PlayCircleOutlined />} loading={busy === 'preview'} disabled={!writable || !!busy || previewBusy}>生成预览</Button>
        </AsyncPopconfirm>{preview && <AssetDownloadButton asset={preview} />}</Space>}>
          {previewSrc ? <video className="sp-output-video" controls preload="metadata" src={previewSrc} /> : <Empty description={previewBusy ? '预览任务进行中，完成后显示在这里' : '尚未生成预览'} />}
          <p className="sp-muted">预览与正式成片分开保存，不替换当前成片。</p>
        </Card>
      </div>
      <Card title="衍生品">
        <div className="sp-distribution-toolbar">
          <Checkbox.Group aria-label="衍生品种类" value={kinds} disabled={!writable || !!busy || derivativesBusy}
            options={DERIVATIVE_KINDS.map((kind) => ({ label: KIND_LABEL[kind], value: kind }))} onChange={(values) => setKinds(values as Kind[])} />
          <AsyncPopconfirm title="生成所选衍生品？" description="将从最新可用成片生成，任务可能产生计算费用；已有产出会更新。" okText="提交任务" cancelText="取消"
            disabled={!writable || !video || !kinds.length || !!busy || derivativesBusy} onConfirm={() => dispatch('derivatives')}>
            <Button type="primary" loading={busy === 'derivatives'} disabled={!writable || !video || !kinds.length || !!busy || derivativesBusy}>生成衍生品</Button>
          </AsyncPopconfirm>
        </div>
        {!video && <Alert type="info" title="本集尚无就绪的成片，请先完成视频合成。" showIcon />}
        <Space wrap>
          {([['预告片', derivatives.trailer?.url], ['动图', derivatives.gif_url], ['HLS 播放列表', derivatives.hls_url]] as const).map(([label, url]) => {
            const link = safeMediaUrl(url)
            return link && <Button key={label} href={link} target="_blank" rel="noopener noreferrer">查看{label}</Button>
          })}
        </Space>
        {posters.length > 0 ? <div className="sp-poster-options">
          {posters.map(({ poster, src }) => (
            <div className={`sp-poster-option${selectedPoster === poster.url ? ' is-selected' : ''}`} key={poster.url}>
              <Image src={src} alt={`封面候选${poster.time != null ? `，时间 ${poster.time} 秒` : ''}`} />
              <Space wrap>
                {selectedPoster === poster.url ? <Tag color="cyan">当前封面</Tag> : <Button disabled={!writable || !!busy} loading={busy === poster.url} onClick={() => void choosePoster(poster.url)}>设为封面</Button>}
                {poster.time != null && <span className="sp-muted">{poster.time.toFixed(2)} 秒</span>}
              </Space>
            </div>
          ))}
        </div> : video && <p className="sp-muted">还没有封面候选。勾选“封面候选”后生成，即可在这里挑选。</p>}
      </Card>
      <Card title="本集预览与衍生任务" extra={running ? <Tag color="processing">每 5 秒刷新</Tag> : undefined}>
        <Table rowKey="id" dataSource={relevantTasks} scroll={{ x: 650 }} pagination={{ pageSize: 10, hideOnSinglePage: true }} columns={[
          { title: '任务', dataIndex: 'id', width: 100, render: (value: number) => `#${value}` },
          { title: '类型', dataIndex: 'task_type', width: 130, render: (value: string) => value === 'PREVIEW_RENDER' ? '分集预览' : '衍生品生成' },
          { title: '状态', dataIndex: 'status', width: 110, render: (value: string) => <StatusBadge status={value} /> },
          { title: '结果 / 错误', render: (_, task) => (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, overflowWrap: 'anywhere' }}>
              {task.status === 'FAILED' && <BillingFailureTag text={task.error_message} />}
              <span>{task.error_message || (task.output_summary.errors ? JSON.stringify(task.output_summary.errors) : task.status === 'SUCCESS' ? '生成完成' : '—')}</span>
            </div>
          ) },
        ]} />
      </Card>
    </div>}
  </>
}
