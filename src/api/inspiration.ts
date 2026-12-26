import type { Inspiration, InspirationCategory, InspirationPayload } from '@/types/inspiration'
import { http } from './client'
import { fetchAll } from './list'

export interface InspirationListParams {
  /** 后端仅接受数字短剧 id（非数字返回空集）；不存在 play=null 过滤器，全局过滤在客户端做 */
  play?: number
  category?: InspirationCategory
  q?: string
}

/**
 * 灵感库 REST（/api/inspirations/，不受 ENABLE_INSPIRATION_LIBRARY 开关限制）。
 * 读全员按可见性收敛（GLOBAL 全员可读，PLAY 级本剧成员可读）；GLOBAL 写入仅平台管理员。
 */
export const inspirationApi = {
  /**
   * GET /api/inspirations/：后端无 play=null 过滤且 q 只匹配 content/category 原始值，
   * 这里仅转发明确提供的 play/category/q，全量分页由 fetchAll 拉取（PAGE_SIZE=20）。
   */
  list: (params?: InspirationListParams) => {
    const query: Record<string, string | number> = {}
    if (params?.play !== undefined) query.play = params.play
    if (params?.category !== undefined) query.category = params.category
    if (params?.q !== undefined && params.q.trim() !== '') query.q = params.q.trim()
    return fetchAll<Inspiration>('/inspirations/', Object.keys(query).length ? query : undefined, 20)
  },
  create: (data: InspirationPayload) => http.post<Inspiration>('/inspirations/', data),
  /** 编辑只提交 content/category/rating（play 不可移动；source/used_count 只读） */
  update: (id: number, data: Pick<InspirationPayload, 'content' | 'category' | 'rating'>) =>
    http.patch<Inspiration>(`/inspirations/${id}/`, data),
  remove: (id: number) => http.delete(`/inspirations/${id}/`),
}
