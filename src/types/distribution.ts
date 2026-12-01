import type { DistributionChannel } from './models'

export type SubtitleStatus = 'PENDING' | 'GENERATING' | 'REVIEW' | 'READY' | 'SUPERSEDED'
export type SubtitleSource = 'AUTO' | 'MANUAL' | 'TRANSLATION'
export interface SubtitleCue {
  start: number
  end: number
  text: string
}
export interface SubtitleTrack {
  id: number
  episode: number
  language: string
  source_type: SubtitleSource
  status: SubtitleStatus
  asset: number | null
  subtitle_data: SubtitleCue[]
  review_count: number
  created_at: string
  updated_at: string
}
export type SubtitlePayload = Pick<SubtitleTrack, 'episode' | 'language' | 'source_type' | 'subtitle_data'>
export type ChannelPayload = Omit<DistributionChannel, 'id' | 'created_at'>
export type PublicationStatus = 'PENDING' | 'UPLOADING' | 'REVIEWING' | 'PUBLISHED' | 'REJECTED' | 'FAILED'
export type SyncStatus = 'uploading' | 'reviewing' | 'published' | 'rejected'
export interface Publication {
  id: number
  episode: number
  channel: number
  status: PublicationStatus
  video_asset: number | null
  subtitle_track: number | null
  title: string
  description: string
  tags: string[]
  cover_url: string
  rendition: {
    status?: 'pending' | 'processing' | 'ready' | 'not_needed' | 'failed'
    url?: string
    media?: Record<string, unknown>
    error?: string
    [key: string]: unknown
  }
  platform_video_id: string
  platform_url: string
  reject_reason: string
  published_at: string | null
  created_at: string
  updated_at: string
}
export type PublicationPayload = Pick<Publication, 'title' | 'description' | 'tags' | 'cover_url' | 'subtitle_track'>
export interface PublicationSyncPayload {
  status: SyncStatus
  platform_video_id?: string
  platform_url?: string
  reject_reason?: string
}

export interface EpisodeDerivatives {
  trailer?: { asset_id: number; url: string }
  gif_url?: string
  hls_url?: string
  posters?: { url: string; time?: number; shot_id?: number }[]
}
