import type { Publication, PublicationStatus, SubtitleCue, SubtitleSource, SubtitleTrack, SyncStatus } from '@/types/distribution'
import type { Asset, DistributionChannel, Episode, Play, TaskRecord } from '@/types/models'
import { state as S, type MockCtx } from './adapter'
import { channels as seedChannels } from './seed'

type Ctx = MockCtx
const channels: DistributionChannel[] = structuredClone(seedChannels)
const tracks: SubtitleTrack[] = []
const publications: Publication[] = []
const fail = (message: string, status = 400): never => { throw S.httpError(status, { detail: message }) }
const episodeOf = (id: number): { target: Episode; play: Play } => S.locate('episodes', id)
const trackOf = (id: number) => tracks.find((track) => track.id === id) ?? fail('字幕轨不存在', 404)
const publicationOf = (id: number) => publications.find((pub) => pub.id === id) ?? fail('发布记录不存在', 404)
const videoOf = (play: Play, episodeId: number) => S.assetsOf(play).filter((a) => a.episode === episodeId && a.asset_type === 'VIDEO' && a.status === 'READY').sort((a, b) => b.version - a.version)[0]

function createPublication(episodeId: number, channelId: number) {
  const { play, target: episode } = episodeOf(episodeId)
  const channel = channels.find((item) => item.id === channelId) ?? fail('发布渠道不存在')
  const video = videoOf(play, episodeId)
  let pub = publications.find((item) => item.episode === episodeId && item.channel === channelId)
  if (!pub) {
    pub = {
      id: S.nextId(), episode: episodeId, channel: channel.id, status: 'PENDING', video_asset: video?.id ?? null,
      subtitle_track: null, title: episode.title, description: '', tags: [], cover_url: '', rendition: {},
      platform_video_id: '', platform_url: '', reject_reason: '', published_at: null, created_at: S.nowIso(), updated_at: S.nowIso(),
    }
    publications.unshift(pub)
  }
  // 与真实后端一致：格式校验前记录可能已创建；调用方失败后也应刷新列表。
  if (!video) return fail('发布记录缺少视频产出物')
  pub.rendition = { status: 'not_needed', url: video.artifact_url || '/media/sample-video.mp4' }
  return pub
}

function task(play: Play, episodeId: number, type: string): TaskRecord {
  if (S.tasksOf(play).some((item) => item.episode === episodeId && item.task_type === type && ['PENDING', 'RUNNING', 'RETRYING'].includes(item.status))) fail('该集已有进行中的任务')
  const item: TaskRecord = {
    id: S.nextId(), play: play.id, episode: episodeId, scene: null, shot: null, asset: null, task_type: type, status: 'RUNNING',
    celery_task_id: '', ai_provider: null, ai_model: '', input_summary: {}, output_summary: {}, error_message: '', retry_count: 0,
    cost: '0', started_at: S.nowIso(), completed_at: null, created_at: S.nowIso(), updated_at: S.nowIso(),
  }
  S.tasksOf(play).unshift(item)
  return item
}

function completeTask(item: TaskRecord, finish: () => void) {
  setTimeout(() => {
    try { finish(); item.status = 'SUCCESS' }
    catch { item.status = 'FAILED'; item.error_message = '演示产出生成失败' }
    item.completed_at = item.updated_at = S.nowIso()
  }, 1500)
}

function formatSubtitle(cues: SubtitleCue[], format: 'srt' | 'vtt') {
  const timestamp = (seconds: number) => {
    const ms = Math.round(Math.max(0, seconds) * 1000)
    return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}${format === 'srt' ? ',' : '.'}${String(ms % 1000).padStart(3, '0')}`
  }
  const blocks = cues.map((cue, i) => `${format === 'srt' ? `${i + 1}\n` : ''}${timestamp(cue.start)} --> ${timestamp(cue.end)}\n${cue.text}`)
  return `${format === 'vtt' ? 'WEBVTT\n\n' : ''}${blocks.join('\n\n')}\n`
}

export const distributionRoutes: Record<string, (ctx: Ctx) => unknown> = {
  'GET /distribution-channels/': ({ query }) => S.paginate(channels, query),
  'POST /distribution-channels/': ({ body }) => {
    const item = { id: S.nextId(), created_at: S.nowIso(), ...body } as DistributionChannel
    channels.push(item)
    return item
  },
  '(?:PUT|PATCH) /distribution-channels/(\\d+)/': ({ params, body }) => Object.assign(channels.find((row) => row.id === Number(params[0])) ?? fail('渠道不存在', 404), body),
  'DELETE /distribution-channels/(\\d+)/': ({ params }) => {
    const index = channels.findIndex((row) => row.id === Number(params[0]))
    if (index < 0) fail('渠道不存在', 404)
    channels.splice(index, 1)
    for (let i = publications.length - 1; i >= 0; i--) {
      const publication = publications[i]
      if (publication?.channel === Number(params[0])) publications.splice(i, 1)
    }
    return null
  },
  'GET /subtitle-tracks/': ({ query }) => S.paginate(tracks, query),
  'GET /subtitle-tracks/(\\d+)/': ({ params }) => trackOf(Number(params[0])),
  'POST /subtitle-tracks/': ({ body }) => {
    const episodeId = typeof body.episode === 'number' ? body.episode : Number(body.episode)
    const language = typeof body.language === 'string' ? body.language : ''
    // source_type 为后端必填枚举；旧 mock 原样透传（缺失/非法不编造默认值，也不替代后端校验），仅在此写边界收口类型
    const sourceType = body.source_type as SubtitleSource
    const { target: episode } = episodeOf(episodeId)
    if (tracks.some((track) => track.episode === episodeId && track.language === language)) fail('同一分集的语言代码不可重复')
    // subtitle_data 契约是 SubtitleCue[]；旧 mock 仅对 null/undefined 回落 []，其余原样透传，仅在此写边界收口类型
    const subtitleData = (body.subtitle_data ?? []) as SubtitleCue[]
    const item: SubtitleTrack = { id: S.nextId(), episode: episode.id, language, source_type: sourceType, status: 'PENDING',
      asset: null, subtitle_data: subtitleData, review_count: 0, created_at: S.nowIso(), updated_at: S.nowIso() }
    tracks.push(item)
    episode.subtitle_tracks.push(item.id)
    return item
  },
  'PATCH /subtitle-tracks/(\\d+)/': ({ params, body }) => {
    const track = trackOf(Number(params[0]))
    const language = typeof body.language === 'string' ? body.language : null
    if (language && tracks.some((other) => other.id !== track.id && other.episode === track.episode && other.language === language)) fail('同一分集的语言代码不可重复')
    if ('subtitle_data' in body) { track.status = 'REVIEW'; track.review_count++ }
    return Object.assign(track, body, { updated_at: S.nowIso() })
  },
  'POST /subtitle-tracks/(\\d+)/approve/': ({ params }) => Object.assign(trackOf(Number(params[0])), { status: 'READY', updated_at: S.nowIso() }),
  'GET /subtitle-tracks/(\\d+)/export/(srt|vtt)/': ({ params }) => new Blob([formatSubtitle(trackOf(Number(params[0])).subtitle_data, params[1] as 'srt' | 'vtt')], { type: params[1] === 'vtt' ? 'text/vtt' : 'application/x-subrip' }),
  'DELETE /subtitle-tracks/(\\d+)/': ({ params }) => {
    const track = trackOf(Number(params[0]))
    tracks.splice(tracks.indexOf(track), 1)
    const episode = episodeOf(track.episode).target
    episode.subtitle_tracks = episode.subtitle_tracks.filter((id) => id !== track.id)
    publications.forEach((pub) => { if (pub.subtitle_track === track.id) pub.subtitle_track = null })
    return null
  },
  'GET /publications/': ({ query }) => S.paginate(publications, query),
  'GET /publications/(\\d+)/': ({ params }) => publicationOf(Number(params[0])),
  'POST /publications/': ({ body }) => createPublication(Number(body.episode), Number(body.channel)),
  'PATCH /publications/(\\d+)/': ({ params, body }) => Object.assign(publicationOf(Number(params[0])), body, { updated_at: S.nowIso() }),
  'DELETE /publications/(\\d+)/': ({ params }) => { const pub = publicationOf(Number(params[0])); publications.splice(publications.indexOf(pub), 1); return null },
  'POST /publications/(\\d+)/rendition/': ({ params }) => {
    const pub = publicationOf(Number(params[0]))
    const { play } = episodeOf(pub.episode)
    if (!videoOf(play, pub.episode)) fail('发布记录缺少视频产出物')
    pub.rendition = { status: 'processing' }
    setTimeout(() => { pub.rendition = { status: 'not_needed', url: videoOf(play, pub.episode)?.artifact_url || '/media/sample-video.mp4' } }, 1500)
    return pub
  },
  'POST /publications/(\\d+)/sync/': ({ params, body }) => {
    const pub = publicationOf(Number(params[0]))
    const transitions: Partial<Record<PublicationStatus, readonly SyncStatus[]>> = { PENDING: ['uploading'], REJECTED: ['uploading'], UPLOADING: ['reviewing'], REVIEWING: ['published', 'rejected'] }
    const status = typeof body.status === 'string' ? body.status : ''
    const allowed: readonly string[] | undefined = transitions[pub.status]
    if (!allowed?.includes(status)) fail('非法发布状态流转')
    if (status === 'uploading' && (!['ready', 'not_needed'].includes(pub.rendition.status ?? '') || !pub.rendition.url)) fail('渠道版本尚未就绪')
    // 合法 SyncStatus（仅 uploading/reviewing/published/rejected）的大写即读侧 PublicationStatus
    pub.status = status.toUpperCase() as PublicationStatus
    if (body.platform_video_id !== undefined) pub.platform_video_id = typeof body.platform_video_id === 'string' ? body.platform_video_id : ''
    if (body.platform_url !== undefined) pub.platform_url = typeof body.platform_url === 'string' ? body.platform_url : ''
    if (body.reject_reason !== undefined) pub.reject_reason = typeof body.reject_reason === 'string' ? body.reject_reason : ''
    if (status === 'published') pub.published_at = S.nowIso()
    pub.updated_at = S.nowIso()
    return pub
  },
  'POST /plays/(\\d+)/publish/': ({ params, body }) => {
    const play = S.findPlay(Number(params[0]))
    if (!play.episodes.length || play.episodes.some((ep) => ep.status !== 'COMPLETED')) fail('全部分集完成后才可发布')
    const channel = channels.find((row) => row.is_active && (!body?.channel || row.id === body.channel)) ?? fail('无可用的发布渠道')
    const ids = play.episodes.map((ep) => createPublication(ep.id, channel.id).id)
    S.setStatus(play, 'PUBLISHED')
    return { publication_ids: ids, play_status: play.status }
  },
  // 旧 authorize/revoke 已随后端 membership 变更删除（改为 invite/members/remove/transfer-ownership）
  'POST /episodes/(\\d+)/preview/': ({ params }) => {
    const { target: episode, play } = episodeOf(Number(params[0]))
    const record = task(play, episode.id, 'PREVIEW_RENDER')
    completeTask(record, () => {
      const assets = S.assetsOf(play)
      const base = videoOf(play, episode.id) ?? assets[0]
      if (!base) throw new Error('没有预览素材')
      const preview: Asset = { ...base, id: S.nextId(), episode: episode.id, scene: null, shot: null, asset_type: 'PREVIEW',
        artifact_url: '/media/sample-video.mp4', version: Math.max(0, ...assets.filter((asset) => asset.episode === episode.id && asset.asset_type === 'PREVIEW').map((asset) => asset.version)) + 1,
        status: 'READY', metadata: {}, created_at: S.nowIso(), updated_at: S.nowIso() }
      assets.push(preview)
    })
    return { task_record_id: record.id }
  },
  'POST /episodes/(\\d+)/derivatives/': ({ params, body }) => {
    const { target: episode, play } = episodeOf(Number(params[0]))
    const video = videoOf(play, episode.id) ?? fail('该集尚无可用成片')
    const kinds = body.kinds as string[]
    if (!Array.isArray(kinds) || kinds.some((kind) => !['trailer', 'gif', 'posters', 'hls'].includes(kind))) fail('衍生品类型不正确')
    const record = task(play, episode.id, 'DERIVATIVES')
    completeTask(record, () => {
      const result = { ...(video.metadata.derivatives as Record<string, unknown> ?? {}) }
      for (const kind of kinds) {
        if (kind === 'posters') result.posters = [{ url: '/media/poster-1.svg', time: 1, shot_id: 1 }, { url: '/media/poster-2.svg', time: 3, shot_id: 2 }]
        if (kind === 'trailer') result.trailer = { asset_id: S.nextId(), url: '/media/sample-video.mp4' }
        if (kind === 'gif') result.gif_url = '/media/sample-video.gif'
        if (kind === 'hls') result.hls_url = '/media/sample-video.m3u8'
      }
      video.metadata.derivatives = result
    })
    return { task_record_id: record.id }
  },
  'POST /episodes/(\\d+)/poster/': ({ params, body }) => {
    const { target: episode, play } = episodeOf(Number(params[0]))
    const video = videoOf(play, episode.id) ?? fail('该集尚无可用成片')
    const posters = (video.metadata.derivatives as { posters?: { url: string }[] } | undefined)?.posters ?? []
    if (!posters.some((poster) => poster.url === body.url)) fail('只能选择封面候选中的图片')
    video.metadata.poster_url = body.url
    return episode
  },
}
