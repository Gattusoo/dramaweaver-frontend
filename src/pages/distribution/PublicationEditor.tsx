import { ReloadOutlined } from '@ant-design/icons'
import { Alert, App, Button, Form, Input, InputNumber, Modal, Select, Typography } from 'antd'
import { useRef, useState } from 'react'
import { getErrorMessage } from '@/api/client'
import { publicationApi, subtitleApi } from '@/api/distribution'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import type { Publication, PublicationPayload, PublicationStatus, PublicationSyncPayload, SyncStatus } from '@/types/distribution'
import type { DistributionChannel, Play, User } from '@/types/models'
import { isHttpUrl, safeMediaUrl } from '@/utils/media'
import { PUBLICATION_STATUS_META, SUBTITLE_STATUS_LABELS, SYNC_STATUS_LABELS } from '@/utils/statusMap'
import { canManagePlay } from '@/utils/permissions'

const SYNC_TARGETS: Record<PublicationStatus, SyncStatus[]> = {
  PENDING: ['uploading'],
  REJECTED: ['uploading'],
  UPLOADING: ['reviewing'],
  REVIEWING: ['published', 'rejected'],
  PUBLISHED: [],
  FAILED: [],
}


export function publicationSyncTargets(publication: Publication): SyncStatus[] {
  return SYNC_TARGETS[publication.status] ?? []
}

function uploadReady(publication: Publication) {
  return ['ready', 'not_needed'].includes(publication.rendition?.status ?? '') && !!safeMediaUrl(publication.rendition?.url)
}

const httpUrlRule = {
  validator: (_: unknown, value: string | undefined) => {
    if (!value) return Promise.resolve()
    return isHttpUrl(value) ? Promise.resolve() : Promise.reject(new Error('请输入完整的 HTTP 或 HTTPS 地址'))
  },
}

export interface PublicationEditorProps {
  target: Publication | 'new'
  plays: Play[]
  user: User
  initialPlayId?: number
  channels: DistributionChannel[]
  channelsLoading: boolean
  channelsError?: unknown
  onRefreshChannels: () => void
  onClose: () => void
  onCreated: (publication: Publication) => void
  onSaved: () => void
  onRefresh: () => Promise<unknown>
}

/** 创建仅提交 episode/channel；创建成功后由父级切换到独立的元数据 PATCH 表单。 */
export function PublicationEditor(props: PublicationEditorProps) {
  return props.target === 'new'
    ? <PublicationCreateForm {...props} />
    : <PublicationMetadataForm publication={props.target} play={props.plays.find((play) => play.episodes.some((episode) => episode.id === (props.target as Publication).episode))} onClose={props.onClose} onSaved={props.onSaved} />
}

interface CreateValues { play: number; episode: number; channel: number }

function PublicationCreateForm({ plays, user, initialPlayId, channels, channelsLoading, channelsError, onRefreshChannels, onClose, onCreated, onRefresh }: PublicationEditorProps) {
  const { message } = App.useApp()
  const [form] = Form.useForm<CreateValues>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const savingRef = useRef(false)
  const manageable = plays.filter((play) => canManagePlay(user, play))
  const initialPlay = manageable.find((play) => play.id === initialPlayId) ?? (manageable.length === 1 ? manageable[0] : undefined)
  const playId = Form.useWatch('play', form) ?? initialPlay?.id
  const selectedPlay = manageable.find((play) => play.id === playId)
  const isAdmin = !!user.is_platform_admin

  const save = async (values: CreateValues) => {
    if (savingRef.current) return
    const play = plays.find((item) => item.id === values.play)
    if (!canManagePlay(useAuthStore.getState().user, play) || !play?.episodes.some((episode) => episode.id === values.episode)) {
      setError('无法确认该分集的管理权限，请刷新列表后重新选择。')
      return
    }
    savingRef.current = true
    setSaving(true)
    setError(undefined)
    try {
      const publication = await publicationApi.create({ episode: values.episode, channel: values.channel })
      message.success('发布记录已准备，可继续编辑元数据；尚未上传到平台')
      onCreated(publication)
    } catch (err) {
      // 后端先 get_or_create 再校验素材，400 不代表没有写入记录。
      setError(`${getErrorMessage(err, '创建发布记录失败')}。接口可能已保存记录，已尝试刷新列表；请先检查列表，再决定是否重试。当前选择已保留。`)
      await onRefresh()
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <Modal open title="新增单集发布记录" width={600} okText="创建记录并检查适配" cancelText="取消" confirmLoading={saving}
      okButtonProps={{ disabled: manageable.length === 0 || (isAdmin && (channelsLoading || !!channelsError)) }}
      onOk={() => form.submit()} onCancel={() => { if (!savingRef.current) onClose() }}
      closable={!saving} mask={{ closable: !saving }} cancelButtonProps={{ disabled: saving }}>
      <div className="sp-distribution-stack">
        <Alert type="warning" showIcon title="创建后可能启动渠道转码任务" description="将使用该集最新的就绪视频，并检查渠道格式要求。需要适配时会消耗处理时间；此操作不会真正上传到平台。同集同渠道已有记录时会复用它，被拒绝的记录会重置为待发布。" />
        {error && <Alert type="error" showIcon title="未能完成创建" description={error} />}
        {!isAdmin && <Alert type="info" showIcon title="渠道列表仅管理员可见" description="请输入管理员提供的已知渠道 ID。本页不会请求渠道列表，请先向管理员确认渠道已启用及格式要求。" />}
        {isAdmin && !!channelsError && <Alert type="error" showIcon title="渠道列表加载失败" description={getErrorMessage(channelsError, '请重试加载渠道')} action={<Button onClick={onRefreshChannels}>重试</Button>} />}
        {isAdmin && !channelsLoading && !channelsError && !channels.some((channel) => channel.is_active) && <Alert type="info" showIcon title="暂无启用的渠道" description="请先在渠道管理中新增或启用渠道，再刷新渠道列表。" action={<Button onClick={onRefreshChannels}>刷新渠道</Button>} />}
        <Form form={form} name="publication-create" layout="vertical" initialValues={{ play: initialPlay?.id }} disabled={saving} onFinish={(values: CreateValues) => { void save(values) }} scrollToFirstError={{ focus: true }}>
          <Form.Item label="所属短剧" name="play" rules={[{ required: true, message: '请选择有管理权限的短剧' }]}>
            <Select showSearch={{ optionFilterProp: 'label' }} placeholder="选择短剧" options={manageable.map((play) => ({ value: play.id, label: play.title }))}
              onChange={() => form.setFieldValue('episode', undefined)} />
          </Form.Item>
          <Form.Item label="分集" name="episode" rules={[{ required: true, message: '请选择分集' }]} extra={selectedPlay && !selectedPlay.episodes.length ? '该短剧尚无分集，请先创建分集并生成就绪视频。' : '需要有已就绪的视频产出物；没有成片时，后端可能保存记录但返回校验错误。'}>
            <Select disabled={!selectedPlay || saving} placeholder="选择要登记的单集" options={(selectedPlay?.episodes ?? []).map((episode) => ({ value: episode.id, label: `第 ${episode.episode_number} 集 ${episode.title}` }))} />
          </Form.Item>
          <Form.Item label={isAdmin ? '发布渠道' : '发布渠道 ID'} name="channel" rules={[
            { required: true, message: isAdmin ? '请选择启用的渠道' : '请输入管理员提供的渠道 ID' },
            { validator: (_, value) => value == null || (Number.isSafeInteger(value) && value > 0) ? Promise.resolve() : Promise.reject(new Error('渠道 ID 必须是正整数')) },
          ]}>
            {isAdmin
              ? <Select loading={channelsLoading} placeholder="选择渠道" options={channels.map((channel) => ({ value: channel.id, label: `${channel.name}（${channel.platform} / #${channel.id}）${channel.is_active ? '' : ' · 已停用'}`, disabled: !channel.is_active }))} />
              : <InputNumber min={1} precision={0} style={{ width: '100%' }} placeholder="例如 1" />}
          </Form.Item>
          <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>标题、描述、封面和字幕在下一步编辑；创建时不会提交这些字段。</Typography.Paragraph>
        </Form>
      </div>
    </Modal>
  )
}

function PublicationMetadataForm({ publication, play, onClose, onSaved }: { publication: Publication; play?: Play; onClose: () => void; onSaved: () => void }) {
  const { message } = App.useApp()
  const [form] = Form.useForm<PublicationPayload>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const savingRef = useRef(false)
  const user = useAuthStore((state) => state.user)
  const canManage = canManagePlay(user, play)
  const tracks = useRequest(() => subtitleApi.forEpisode(publication.episode), [publication.episode])
  const episode = play?.episodes.find((item) => item.id === publication.episode)
  // subtitleApi.forEpisode 已按分集过滤，这里不再重复筛 track.episode。
  const options = tracks.data ?? []

  const save = async (values: PublicationPayload) => {
    if (savingRef.current) return
    if (!canManagePlay(useAuthStore.getState().user, play)) {
      setError('你当前没有这部短剧的管理权限，未提交修改。')
      return
    }
    savingRef.current = true
    setSaving(true)
    setError(undefined)
    try {
      const payload: Partial<PublicationPayload> = {
        title: values.title ?? '', description: values.description ?? '',
        tags: (values.tags ?? []).map((tag) => tag.trim()).filter(Boolean), cover_url: values.cover_url ?? '',
      }
      // 未更改关联时不写字幕字段，字幕请求失败也不妨碍保存其他元数据。
      const subtitle = values.subtitle_track ?? null
      if (subtitle !== publication.subtitle_track) payload.subtitle_track = subtitle
      await publicationApi.update(publication.id, payload)
      message.success('发布元数据已保存')
      onSaved()
    } catch (err) {
      setError(getErrorMessage(err, '保存失败，草稿已保留，请重试'))
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <Modal open title={`编辑发布元数据 #${publication.id}`} width={640} okText="保存元数据" cancelText="取消" confirmLoading={saving}
      okButtonProps={{ disabled: !canManage }} onOk={() => form.submit()} onCancel={() => { if (!savingRef.current) onClose() }}
      closable={!saving} mask={{ closable: !saving }} cancelButtonProps={{ disabled: saving }}>
      <div className="sp-distribution-stack">
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>{play?.title ?? '所属短剧不可用'} / {episode ? `第 ${episode.episode_number} 集 ${episode.title}` : `分集 #${publication.episode}`} / 渠道 #{publication.channel}。分集和渠道不可在此修改。</Typography.Paragraph>
        {!canManage && <Alert type="warning" showIcon title="仅该作品的属主（owner 成员）可以修改发布记录" />}
        {error && <Alert type="error" showIcon title="保存失败，草稿已保留" description={error} />}
        <Form form={form} name="publication-metadata" layout="vertical" disabled={saving || !canManage} onFinish={(values: PublicationPayload) => { void save(values) }} scrollToFirstError={{ focus: true }} initialValues={{
          title: publication.title, description: publication.description, tags: publication.tags ?? [], cover_url: publication.cover_url,
          subtitle_track: publication.subtitle_track ?? undefined,
        }}>
          <Form.Item label="平台标题" name="title" rules={[{ max: 200, message: '标题最多 200 个字符' }]}><Input maxLength={200} showCount /></Form.Item>
          <Form.Item label="描述" name="description"><Input.TextArea autoSize={{ minRows: 3, maxRows: 8 }} /></Form.Item>
          <Form.Item label="标签" name="tags" extra="输入后按回车添加，也可用逗号分隔。"><Select mode="tags" tokenSeparators={[',', '，']} placeholder="添加标签" /></Form.Item>
          <Form.Item label="封面地址" name="cover_url" rules={[httpUrlRule, { max: 200, message: '地址最多 200 个字符' }]}><Input inputMode="url" placeholder="https://" /></Form.Item>
          {!!tracks.error && <Alert type="error" showIcon title="字幕轨加载失败" description="可以继续保存其他元数据，原字幕关联会保持不变；重试后再选择字幕。" action={<Button icon={<ReloadOutlined aria-hidden="true" />} onClick={() => void tracks.refresh()} disabled={saving}>重试</Button>} style={{ marginBottom: 16 }} />}
          <Form.Item label="关联字幕" name="subtitle_track" extra={`仅列出当前分集的字幕轨，清空会解除关联。${publication.subtitle_track ? `原关联：#${publication.subtitle_track}。` : ''}`} rules={[{
            validator: (_, value: number | null | undefined) => {
              if (value == null || value === publication.subtitle_track) return Promise.resolve()
              return options.some((track) => track.id === value)
                ? Promise.resolve() : Promise.reject(new Error('请选择当前分集的字幕轨，或清空关联'))
            },
          }]}>
            <Select allowClear loading={tracks.loading} disabled={saving || !canManage || tracks.loading || !!tracks.error} placeholder="不关联字幕" options={options.map((track) => ({ value: track.id, label: `${track.language} / ${SUBTITLE_STATUS_LABELS[track.status] ?? track.status} / #${track.id}` }))} />
          </Form.Item>
          {!tracks.loading && !tracks.error && !options.length && <Typography.Text type="secondary">本集暂无字幕轨，可先在分集字幕页创建。</Typography.Text>}
        </Form>
      </div>
    </Modal>
  )
}

export function PublicationSyncModal({ publication, play, onClose, onSaved, onRefresh }: { publication: Publication; play?: Play; onClose: () => void; onSaved: () => void; onRefresh: () => Promise<unknown> }) {
  const { message } = App.useApp()
  const [form] = Form.useForm<PublicationSyncPayload>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const savingRef = useRef(false)
  const user = useAuthStore((state) => state.user)
  const request = useRequest(() => publicationApi.get(publication.id), [publication.id])
  const current = request.data
  const targets = current ? publicationSyncTargets(current) : []
  const chosen = Form.useWatch('status', form) as SyncStatus | undefined
  const ready = current ? uploadReady(current) : false
  const canManage = canManagePlay(user, play)

  const save = async (values: PublicationSyncPayload) => {
    if (savingRef.current || !current) return
    if (!canManagePlay(useAuthStore.getState().user, play)) {
      setError('你当前没有这部短剧的管理权限，未提交状态变更。')
      return
    }
    savingRef.current = true
    setSaving(true)
    setError(undefined)
    try {
      const payload: PublicationSyncPayload = { status: values.status }
      if (values.status === 'reviewing') payload.platform_video_id = values.platform_video_id ?? ''
      if (values.status === 'published') payload.platform_url = values.platform_url ?? ''
      if (values.status === 'rejected') payload.reject_reason = values.reject_reason ?? ''
      await publicationApi.sync(publication.id, payload)
      message.success('本地发布状态已更新，未调用平台上传接口')
      onSaved()
    } catch (err) {
      setError(getErrorMessage(err, '同步失败，输入已保留，请检查最新状态'))
      await Promise.all([request.refresh(), onRefresh()])
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <Modal open title={`手动状态同步 #${publication.id}`} width={600} okText="确认记录状态" cancelText="取消" confirmLoading={saving}
      okButtonProps={{ disabled: !canManage || request.loading || !!request.error || !targets.length || (chosen === 'uploading' && !ready) }}
      onOk={() => form.submit()} onCancel={() => { if (!savingRef.current) onClose() }} closable={!saving} mask={{ closable: !saving }} cancelButtonProps={{ disabled: saving }}>
      <div className="sp-distribution-stack">
        <Alert type="warning" showIcon title="仅模拟平台状态，不会上传视频" description="此接口用于手动登记或测试状态流转，未真正对接抖音等平台。登记“已发布”也不代表视频已在平台上线。" />
        {error && <Alert type="error" showIcon title="状态同步失败，输入已保留" description={error} />}
        {!!request.error && <Alert type="error" showIcon title="无法获取最新发布状态" description={getErrorMessage(request.error, '请重试加载')} action={<Button onClick={() => void request.refresh()}>重试</Button>} />}
        <Typography.Text>当前状态：{current ? PUBLICATION_STATUS_META[current.status]?.label ?? current.status : '正在加载…'}</Typography.Text>
        {current && !targets.length && <Alert type="info" showIcon title="该状态没有合法的下一步" description={current.status === 'FAILED' ? '失败记录目前不支持状态迁移。请核查产出物和错误原因，不要重复提交同步。' : '已发布是终态，不支持在这里回退。'} />}
        {targets.includes('uploading') && !ready && <Alert type="info" showIcon title="渠道版本尚不满足上传条件" description="需要适配状态为“就绪”或“无需适配”，且已有有效视频地址。请检查适配错误，必要时重新适配，再刷新状态。" action={<Button onClick={() => void request.refresh()} disabled={saving}>刷新状态</Button>} />}
        <Form form={form} name="publication-sync" layout="vertical" disabled={saving || !canManage || request.loading || !!request.error} onFinish={(values: PublicationSyncPayload) => { void save(values) }} scrollToFirstError={{ focus: true }} initialValues={{ status: publicationSyncTargets(publication)[0] }}>
          <Form.Item label="记录为" name="status" rules={[
            { required: true, message: '请选择下一步状态' },
            { validator: (_, value: SyncStatus) => targets.includes(value) && (value !== 'uploading' || ready) ? Promise.resolve() : Promise.reject(new Error('当前状态或渠道版本不允许此操作，请刷新后重新选择')) },
          ]}>
            <Select placeholder="选择合法的下一步" options={targets.map((status) => ({ value: status, label: SYNC_STATUS_LABELS[status], disabled: status === 'uploading' && !ready }))} />
          </Form.Item>
          {chosen === 'reviewing' && <Form.Item label="平台视频 ID（可选）" name="platform_video_id" rules={[{ max: 200, message: '视频 ID 最多 200 个字符' }]}><Input maxLength={200} /></Form.Item>}
          {chosen === 'published' && <Form.Item label="平台播放链接（可选）" name="platform_url" rules={[httpUrlRule, { max: 200, message: '地址最多 200 个字符' }]} extra="只登记你提供的地址，不验证平台上的发布结果。"><Input inputMode="url" placeholder="https://" /></Form.Item>}
          {chosen === 'rejected' && <Form.Item label="拒绝原因" name="reject_reason" rules={[{ required: true, whitespace: true, message: '请填写拒绝原因，便于后续排查' }]}><Input.TextArea autoSize={{ minRows: 3, maxRows: 8 }} /></Form.Item>}
        </Form>
      </div>
    </Modal>
  )
}
