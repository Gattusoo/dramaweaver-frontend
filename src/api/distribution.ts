import { http } from './client'
import { fetchAll } from './list'
import type { Publication, PublicationPayload, PublicationSyncPayload, SubtitlePayload, SubtitleTrack } from '@/types/distribution'

// 后端尚无过滤后端：完整翻页后按分集筛选，不把 ?episode= 当作已生效。
export const subtitleApi = {
  list: () => fetchAll<SubtitleTrack>('/subtitle-tracks/', { limit: 200 }, 200),
  forEpisode: async (episode: number) => (await subtitleApi.list()).filter((track) => track.episode === episode),
  get: (id: number) => http.get<SubtitleTrack>(`/subtitle-tracks/${id}/`),
  create: (data: SubtitlePayload) => http.post<SubtitleTrack>('/subtitle-tracks/', data),
  update: (id: number, data: Partial<Omit<SubtitlePayload, 'episode'>>) => http.patch<SubtitleTrack>(`/subtitle-tracks/${id}/`, data),
  remove: (id: number) => http.delete(`/subtitle-tracks/${id}/`),
  approve: (id: number) => http.post<SubtitleTrack>(`/subtitle-tracks/${id}/approve/`),
  // 文件响应不经过 JSON 信封；必须经带鉴权及刷新逻辑的客户端下载。
  export: (id: number, format: 'srt' | 'vtt') => http.get<Blob>(`/subtitle-tracks/${id}/export/${format}/`, { responseType: 'blob' }),
}

export const publicationApi = {
  list: () => fetchAll<Publication>('/publications/', { limit: 200 }, 200),
  get: (id: number) => http.get<Publication>(`/publications/${id}/`),
  // create_publication 只消费 episode/channel；标题等须在创建后通过 PATCH 编辑。
  create: (data: { episode: number; channel: number }) => http.post<Publication>('/publications/', data),
  update: (id: number, data: Partial<PublicationPayload>) => http.patch<Publication>(`/publications/${id}/`, data),
  remove: (id: number) => http.delete(`/publications/${id}/`),
  rendition: (id: number) => http.post<Publication>(`/publications/${id}/rendition/`),
  sync: (id: number, data: PublicationSyncPayload) => http.post<Publication>(`/publications/${id}/sync/`, data),
}
