import type { AxiosRequestConfig } from 'axios'
import type { Paginated } from '@/types/api'
import { http } from './client'

/** 兼容 DRF 分页响应与纯数组响应 */
export function unwrapList<T>(data: T[] | Paginated<T>): T[] {
  return Array.isArray(data) ? data : data.results
}

/**
 * 拉取分页列表的全部数据（后端 PAGE_SIZE=20）。
 * maxPages 防止数据量过大时无限翻页（触顶时 console.warn，提示结果可能不完整）；
 * done 可选：每页合并后回调，返回 true 时提前停止翻页（如已凑够所需条数）。
 * 按 page 计数翻页（不依赖后端返回的 next URL）：信封解封后 next 只是占位值，
 * 真实分页必须靠 page 参数递增，且复用同一实例的拦截器。
 * config 透传 axios 配置（如 optionalEndpoint 标记可选增强端点，失败静默降级）。
 */
export async function fetchAll<T extends { id: number }>(
  url: string,
  params?: Record<string, unknown>,
  maxPages = 10,
  done?: (items: T[]) => boolean,
  config?: AxiosRequestConfig,
): Promise<T[]> {
  const out = new Map<number, T>()
  let page = 1
  for (;;) {
    const data = await http.get<T[] | Paginated<T>>(url, { ...config, params: { ...params, page } })
    if (Array.isArray(data)) return data
    // 翻页期间有新记录插入时，offset 分页会让同一条记录出现在相邻两页，按 id 去重
    for (const item of data.results) if (!out.has(item.id)) out.set(item.id, item)
    if (!data.next) return [...out.values()]
    if (done?.([...out.values()])) return [...out.values()]
    if (page >= maxPages) {
      console.warn(`[fetchAll] ${url} 已达翻页上限 ${maxPages} 页，结果可能不完整`)
      return [...out.values()]
    }
    page += 1
  }
}
