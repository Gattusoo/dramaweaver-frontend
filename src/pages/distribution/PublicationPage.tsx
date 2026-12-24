import { DownOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { Alert, App, Button, Descriptions, Dropdown, Empty, Form, Select, Space, Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getErrorMessage } from '@/api/client'
import { publicationApi } from '@/api/distribution'
import { playsApi } from '@/api/plays'
import { channelApi } from '@/api/resources'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { PageHeader } from '@/components/ui/PageHeader'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { Publication, PublicationStatus } from '@/types/distribution'
import type { Episode, Play, User } from '@/types/models'
import { formatDateTime } from '@/utils/labels'
import { safeMediaUrl } from '@/utils/media'
import { canManagePlay } from '@/utils/permissions'
import { PUBLICATION_STATUS_META, RENDITION_STATUS_META } from '@/utils/statusMap'
import { PublicationEditor, PublicationSyncModal } from './PublicationEditor'
import { publicationSyncTargets } from './publicationSync'
import './distribution.css'


function mediaLink(value: unknown, label: string) {
  const url = safeMediaUrl(value)
  return url ? <a href={url} target="_blank" rel="noopener noreferrer">{label}</a> : <Typography.Text type="secondary">{value ? '地址无效，无法打开' : '暂无'}</Typography.Text>
}

function PublicationDetails({ publication }: { publication: Publication }) {
  const rendition = publication.rendition ?? {}
  return (
    <div className="sp-distribution-stack" style={{ overflowWrap: 'anywhere' }}>
      {publication.reject_reason && <Alert showIcon type="warning" title="最近一次拒绝原因" description={<span style={{ whiteSpace: 'pre-wrap' }}>{publication.reject_reason}</span>} />}
      {rendition.error && <Alert showIcon type="error" title="渠道适配错误" description={rendition.error} />}
      {typeof rendition.reason === 'string' && rendition.reason && <Alert showIcon type="info" title="适配说明" description={rendition.reason} />}
      <Descriptions size="small" column={{ xs: 1, sm: 2, lg: 3 }} items={[
        { key: 'title', label: '平台标题', children: publication.title || '未填写' },
        { key: 'video', label: '视频产出物', children: publication.video_asset ? `#${publication.video_asset}` : '未关联视频，请核查成片产出' },
        { key: 'subtitle', label: '字幕轨', children: publication.subtitle_track ? `#${publication.subtitle_track}` : '未关联' },
        { key: 'rendition', label: '渠道视频', children: mediaLink(rendition.url, '打开渠道视频') },
        { key: 'platformUrl', label: '平台播放链接', children: mediaLink(publication.platform_url, '打开登记的播放链接') },
        { key: 'platformId', label: '平台视频 ID', children: publication.platform_video_id || '未登记' },
        { key: 'cover', label: '封面', children: mediaLink(publication.cover_url, '查看封面') },
        { key: 'publishedAt', label: '登记发布时间', children: formatDateTime(publication.published_at) },
        { key: 'createdAt', label: '创建时间', children: formatDateTime(publication.created_at) },
        { key: 'tags', label: '标签', children: publication.tags?.length ? <Space size={[4, 4]} wrap>{publication.tags.map((tag, i) => <Tag key={`${tag}-${i}`}>{tag}</Tag>)}</Space> : '未填写' },
        { key: 'description', label: '描述', span: 3, children: <span style={{ whiteSpace: 'pre-wrap' }}>{publication.description || '未填写'}</span> },
      ]} />
    </div>
  )
}

export function PublicationPage() {
  const user = useAuthStore((state) => state.user)
  if (!user) return <><PageHeader title="发布记录" subtitle="按分集管理渠道版本与发布元数据" /><Alert type="info" showIcon title="请先登录后查看发布记录" /></>
  // 身份切换时重建请求与弹窗，避免显示上一个账号的数据或草稿。
  return <PublicationWorkspace key={`${user.id}:${user.is_platform_admin ? 'admin' : 'user'}`} user={user} />
}

function PublicationWorkspace({ user }: { user: User }) {
  const { message } = App.useApp()
  const [searchParams, setSearchParams] = useSearchParams()
  const rawPlay = searchParams.get('play')
  const parsedPlay = rawPlay !== null && /^[1-9]\d*$/.test(rawPlay) ? Number(rawPlay) : undefined
  const playId = parsedPlay && Number.isSafeInteger(parsedPlay) ? parsedPlay : undefined
  const invalidPlay = rawPlay !== null && playId === undefined
  const [status, setStatus] = useState<PublicationStatus | 'all'>('all')
  const [editing, setEditing] = useState<Publication | 'new' | null>(null)
  const [syncing, setSyncing] = useState<Publication | null>(null)
  const [confirming, setConfirming] = useState<{ kind: 'remove' | 'rendition'; publication: Publication } | null>(null)
  const [busyId, setBusyId] = useState<number>()
  const [actionError, setActionError] = useState<string>()
  const busyRef = useRef(false)
  const publications = useRequest(() => publicationApi.list())
  const plays = useRequest(() => playsApi.list())
  const isAdmin = !!user.is_platform_admin
  const channels = useRequest(() => isAdmin ? channelApi.list() : Promise.resolve([]))

  const episodeIndex = useMemo(() => {
    const map = new Map<number, { play: Play; episode: Episode }>()
    for (const play of plays.data ?? []) for (const episode of play.episodes) map.set(episode.id, { play, episode })
    return map
  }, [plays.data])
  const channelIndex = useMemo(() => new Map((channels.data ?? []).map((channel) => [channel.id, channel])), [channels.data])
  const selectedPlay = plays.data?.find((play) => play.id === playId)
  const missingPlay = rawPlay !== null && !invalidPlay && !!plays.data && !selectedPlay
  const managedPlays = (plays.data ?? []).filter((play) => canManagePlay(user, play))
  const loading = publications.loading || plays.loading
  const writeUnavailable = loading || !!publications.error || !!plays.error || busyId !== undefined
  const rows = useMemo(() => {
    if (invalidPlay || (rawPlay !== null && !selectedPlay)) return []
    return (publications.data ?? []).filter((publication) =>
      (playId === undefined || episodeIndex.get(publication.episode)?.play.id === playId) && (status === 'all' || publication.status === status),
    ).sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.id - a.id)
  }, [publications.data, selectedPlay, invalidPlay, rawPlay, playId, episodeIndex, status])

  // 用函数式更新读当前 searchParams，避免为写 URL 再维护一份在渲染期同步的 ref。
  const choosePlay = (value?: string) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (value) next.set('play', value)
      else next.delete('play')
      return next
    })
  }
  const refresh = () => Promise.all([publications.refresh(), plays.refresh(), ...(isAdmin ? [channels.refresh()] : [])])
  const managed = (publication: Publication) => canManagePlay(user, episodeIndex.get(publication.episode)?.play)
  const requestConfirm = (kind: 'remove' | 'rendition', publication: Publication) => {
    setActionError(undefined)
    setConfirming({ kind, publication })
  }

  const confirmAction = async () => {
    if (!confirming || busyRef.current) return
    const publication = publications.data?.find((item) => item.id === confirming.publication.id)
    const play = publication ? episodeIndex.get(publication.episode)?.play : undefined
    if (!publication || !canManagePlay(useAuthStore.getState().user, play) || publications.error || plays.error) {
      setActionError('无法确认记录或管理权限，请关闭弹窗并刷新列表后重试。')
      return
    }
    if (confirming.kind === 'rendition' && publication.rendition?.status === 'processing') {
      setActionError('渠道版本正在生成，请等待处理完成后刷新状态，不要重复派发。')
      return
    }
    busyRef.current = true
    setBusyId(publication.id)
    setActionError(undefined)
    try {
      if (confirming.kind === 'remove') {
        await publicationApi.remove(publication.id)
        message.success('发布记录已删除；平台上的视频不会因此下架')
      } else {
        await publicationApi.rendition(publication.id)
        message.success('已重新检查渠道适配，请刷新查看处理状态')
      }
      setConfirming(null)
      await publications.refresh()
    } catch (err) {
      setActionError(getErrorMessage(err, confirming.kind === 'remove' ? '删除失败，请重试' : '渠道适配请求失败，请检查最新状态'))
      await publications.refresh(true)
    } finally {
      busyRef.current = false
      setBusyId(undefined)
    }
  }

  const columns: ColumnsType<Publication> = [
    {
      title: '发布记录 / 分集', key: 'title', width: 300,
      render: (_, publication) => {
        const owner = episodeIndex.get(publication.episode)
        return <div>
          <Typography.Text strong>{publication.title || `发布记录 #${publication.id}`}</Typography.Text>
          <div className="sp-muted" style={{ marginTop: 4 }}>{owner ? `${owner.play.title} / 第 ${owner.episode.episode_number} 集` : `分集 #${publication.episode}（无法解析所属短剧）`}</div>
          <Typography.Text type="secondary">记录 #{publication.id}</Typography.Text>
        </div>
      },
    },
    {
      title: '发布渠道', key: 'channel', width: 170,
      render: (_, publication) => {
        const channel = channelIndex.get(publication.channel)
        return <div>{channel?.name ?? `渠道 #${publication.channel}`}<div className="sp-muted">{channel ? `${channel.platform} / #${channel.id}${channel.is_active ? '' : ' / 已停用'}` : isAdmin ? '渠道信息不可用' : '名称仅管理员可见'}</div></div>
      },
    },
    { title: '发布状态', dataIndex: 'status', key: 'status', width: 140, render: (value: PublicationStatus) => <Tag color={PUBLICATION_STATUS_META[value].color}>{PUBLICATION_STATUS_META[value].label}</Tag> },
    {
      title: '渠道版本', key: 'rendition', width: 170,
      render: (_, publication) => {
        const rendition = publication.rendition ?? {}
        const meta = RENDITION_STATUS_META[rendition.status ?? '']
        return <div><Tag {...(meta?.color !== undefined ? { color: meta.color } : {})}>{meta?.label ?? '未判定'}</Tag>
          {rendition.error && <div style={{ marginTop: 4, color: 'var(--sp-color-error)' }}>展开查看适配错误</div>}
          {publication.reject_reason && <div className="sp-muted" style={{ marginTop: 4 }}>有拒绝原因，展开查看</div>}
        </div>
      },
    },
    { title: '更新时间', dataIndex: 'updated_at', key: 'updated_at', width: 160, render: formatDateTime },
    {
      title: '操作', key: 'actions', width: 205,
      render: (_, publication) => managed(publication) ? <Space size={8} wrap>
        <Button disabled={writeUnavailable} onClick={() => setEditing(publication)}>编辑</Button>
        <Dropdown trigger={['click']} disabled={writeUnavailable} menu={{ items: [
          { key: 'rendition', label: publication.rendition?.status === 'processing' ? '渠道适配进行中' : '重新渠道适配', disabled: publication.rendition?.status === 'processing' },
          { key: 'sync', label: '手动状态同步', disabled: !publicationSyncTargets(publication).length },
          { type: 'divider' },
          { key: 'remove', label: '删除记录', danger: true },
        ], onClick: ({ key }) => {
          if (key === 'sync') setSyncing(publication)
          else if (key === 'remove' || key === 'rendition') requestConfirm(key, publication)
        } }}>
          <Button loading={busyId === publication.id} aria-label={`发布记录 ${publication.id} 的更多操作`}>更多 <DownOutlined aria-hidden="true" /></Button>
        </Dropdown>
      </Space> : <Typography.Text type="secondary">仅可查看</Typography.Text>,
    },
  ]

  return (
    <>
      <PageHeader title="发布记录" subtitle="按分集登记渠道版本、编辑发布元数据并查看处理结果" extra={<Space wrap>
        <Button icon={<ReloadOutlined aria-hidden="true" />} loading={loading || channels.loading} disabled={busyId !== undefined} onClick={() => void refresh()}>刷新</Button>
        <Button type="primary" icon={<PlusOutlined aria-hidden="true" />} disabled={writeUnavailable || !managedPlays.length || invalidPlay || missingPlay || (!!selectedPlay && !canManagePlay(user, selectedPlay))} onClick={() => setEditing('new')}>新增单集发布</Button>
      </Space>} />
      <div className="sp-distribution-stack">
        <Alert type="info" showIcon title="这里管理发布记录，不会自动发布到外部平台" description="渠道适配会检查或生成视频版本；手动状态同步仅模拟平台流程。播放链接和发布时间为登记信息，不代表平台已完成上线。" />
        {!isAdmin && <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>渠道列表仅平台管理员可见，创建记录时需输入管理员提供的渠道 ID。发布记录仅该作品的属主（owner 成员）可创建、编辑、删除、适配和同步；编辑与只读成员只能查看。</Typography.Paragraph>}
        {!!publications.error && <Alert type="error" showIcon title="发布记录加载失败" description={getErrorMessage(publications.error, '请刷新重试；已有数据仅供查看')} action={<Button onClick={() => void publications.refresh()}>重试</Button>} />}
        {!!plays.error && <Alert type="error" showIcon title="短剧信息加载失败，暂不能确认管理权限" description={getErrorMessage(plays.error, '请重试加载短剧')} action={<Button onClick={() => void plays.refresh()}>重试</Button>} />}
        {isAdmin && !!channels.error && <Alert type="warning" showIcon title="渠道名称暂不可用，记录仍按渠道 ID 展示" description={getErrorMessage(channels.error, '请重试加载渠道')} action={<Button onClick={() => void channels.refresh()}>重试</Button>} />}
        {(invalidPlay || missingPlay) && <Alert type="warning" showIcon title={invalidPlay ? '短剧筛选 ID 无效' : '所选短剧不存在或你没有访问权限'} description="未展示其他短剧的数据。请选择可访问的短剧，或清除筛选。" action={<Button onClick={() => choosePlay()}>清除筛选</Button>} />}
        {!loading && !plays.error && (selectedPlay ? !canManagePlay(user, selectedPlay) : !managedPlays.length) && <Alert type="info" showIcon title="当前为只读视图" description="发布管理需要该作品的属主（owner 成员）操作；平台管理员不参与剧内业务权限，编辑与只读成员只能查看发布记录。" />}
        <section className="sp-panel" aria-label="发布记录列表" style={{ minWidth: 0 }}>
          <div className="sp-distribution-toolbar">
            <Form layout="inline" style={{ rowGap: 12, flexWrap: 'wrap' }}>
              <Form.Item label="短剧" htmlFor="publication-play-filter" style={{ marginBottom: 0 }}>
                <Select id="publication-play-filter" allowClear showSearch={{ optionFilterProp: 'label' }} loading={plays.loading} placeholder="全部短剧" style={{ width: 240, maxWidth: '100%' }}
                  value={rawPlay ?? undefined} onChange={choosePlay} options={[
                    ...(plays.data ?? []).map((play) => ({ value: String(play.id), label: play.title })),
                    ...(rawPlay !== null && !selectedPlay ? [{ value: rawPlay, label: invalidPlay ? `无效 ID：${rawPlay}` : `短剧 #${rawPlay}`, disabled: true }] : []),
                  ]} />
              </Form.Item>
              <Form.Item label="状态" htmlFor="publication-status-filter" style={{ marginBottom: 0 }}>
                <Select id="publication-status-filter" value={status} onChange={setStatus} style={{ width: 150 }} options={[
                  { value: 'all', label: '全部状态' },
                  ...Object.entries(PUBLICATION_STATUS_META).map(([value, meta]) => ({ value, label: meta.label })),
                ]} />
              </Form.Item>
            </Form>
            <Typography.Text type="secondary" aria-live="polite">{loading ? '正在加载记录…' : `筛选结果 ${rows.length} 条`}</Typography.Text>
          </div>
          <Typography.Paragraph type="secondary">展开记录可查看描述、字幕关联、拒绝原因及播放链接。适配任务不会自动轮询，请使用“刷新”查看最新状态。</Typography.Paragraph>
          <Table<Publication> key={`${rawPlay ?? 'all'}:${status}`} rowKey="id" size="middle" columns={columns} dataSource={rows} loading={loading}
            scroll={{ x: 1200 }} pagination={{ defaultPageSize: 10, showSizeChanger: true, showTotal: (total) => `共 ${total} 条` }}
            expandable={{ expandedRowRender: (publication) => <PublicationDetails publication={publication} />, columnTitle: '详情', columnWidth: 60 }}
            locale={{ emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  publications.error || plays.error ? '未能加载完整数据，请先重试'
                    : invalidPlay || missingPlay ? '请选择可访问的短剧'
                    : status !== 'all' ? '没有符合当前状态的记录，请切换筛选'
                    : '暂无发布记录'
                }
              >
                {!publications.error && !plays.error && !invalidPlay && !missingPlay && status === 'all' && managedPlays.length > 0 && (
                  <Button type="primary" icon={<PlusOutlined />} disabled={writeUnavailable} onClick={() => setEditing('new')}>
                    新增单集发布
                  </Button>
                )}
              </Empty>
            ) }} />
        </section>
      </div>
      {editing && <PublicationEditor key={editing === 'new' ? 'new' : editing.id} target={editing} plays={plays.error ? [] : plays.data ?? []} user={user} initialPlayId={playId}
        channels={channels.data ?? []} channelsLoading={channels.loading} channelsError={channels.error} onRefreshChannels={() => { if (isAdmin) void channels.refresh() }}
        onClose={() => setEditing(null)} onRefresh={refresh} onCreated={(publication) => { setEditing(publication); void publications.refresh() }}
        onSaved={() => { setEditing(null); void publications.refresh() }} />}
      {syncing && <PublicationSyncModal key={syncing.id} publication={syncing} play={plays.error ? undefined : episodeIndex.get(syncing.episode)?.play} onClose={() => setSyncing(null)} onRefresh={() => publications.refresh()}
        onSaved={() => { setSyncing(null); void publications.refresh() }} />}
      <ConfirmDialog open={!!confirming} title={confirming?.kind === 'remove' ? `删除发布记录 #${confirming.publication.id}？` : `重新适配发布记录 #${confirming?.publication.id ?? ''}？`}
        danger={confirming?.kind === 'remove'} okText={confirming?.kind === 'remove' ? '删除记录' : '确认重新适配'}
        content={<div className="sp-distribution-stack">
          <Typography.Paragraph style={{ marginBottom: 0 }}>{confirming?.kind === 'remove'
            ? '将永久删除此渠道的本地发布记录，不会删除原视频，也不会下架外部平台上的视频。'
            : '将重新检查渠道格式要求，必要时派发转码任务。这可能消耗较长处理时间，并替换该记录的适配结果，但不会上传到平台。处理中不能重复提交；等待中仅在确认任务需要重派时使用。'}</Typography.Paragraph>
          {actionError && <Alert type="error" showIcon title="操作未完成" description={actionError} />}
        </div>}
        onConfirm={confirmAction} onCancel={() => { if (!busyRef.current) { setConfirming(null); setActionError(undefined) } }} />
    </>
  )
}

export default PublicationPage
