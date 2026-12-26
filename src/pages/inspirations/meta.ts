import dayjs from 'dayjs'
import type { Inspiration, InspirationCategory, InspirationSource } from '@/types/inspiration'

export type InspirationScope = 'all' | 'play' | 'global'

export const CATEGORY_ORDER: InspirationCategory[] = ['plot_twist', 'dialogue', 'scene', 'character', 'other']

export const CATEGORY_LABEL: Record<InspirationCategory, string> = {
  plot_twist: '剧情反转',
  dialogue: '对白',
  scene: '场景',
  character: '角色',
  other: '其他',
}

export const CATEGORY_TAG: Record<InspirationCategory, { label: string; color?: string }> = {
  plot_twist: { label: CATEGORY_LABEL.plot_twist, color: 'gold' },
  dialogue: { label: CATEGORY_LABEL.dialogue, color: 'blue' },
  scene: { label: CATEGORY_LABEL.scene, color: 'cyan' },
  character: { label: CATEGORY_LABEL.character, color: 'green' },
  other: { label: CATEGORY_LABEL.other },
}

export const CATEGORY_OPTIONS = CATEGORY_ORDER.map((value) => ({ value, label: CATEGORY_LABEL[value] }))

export const SOURCE_LABEL: Record<InspirationSource, string> = {
  manual: '手动',
  agent: '助手沉淀',
}

export const SCOPE_OPTIONS: { value: InspirationScope; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'play', label: '本剧' },
  { value: 'global', label: '全局' },
]

export const isInspirationScope = (value: string | null): value is InspirationScope =>
  value === 'all' || value === 'play' || value === 'global'

export const formatTime = (iso: string): string => {
  const parsed = dayjs(iso)
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm') : '—'
}

export interface InspirationFilter {
  scope: InspirationScope
  playId: number | null
  category: InspirationCategory | 'all'
  keyword: string
}

/**
 * 客户端组合过滤与排序（后端无 play=null 过滤且 q 只匹配 content/category 原始值，与 mock 同口径）：
 * - global：仅 play === null
 * - play：仅当前短剧（未选短剧时为空）
 * - all：有短剧上下文时合并「本剧 + 全局」；无上下文时为全部可见条目
 * 排序 -rating,-created_at（同分同时间以新 id 在前保证稳定）。
 */
export function filterInspirations(rows: Inspiration[], filter: InspirationFilter): Inspiration[] {
  const q = filter.keyword.trim().toLowerCase()
  return rows
    .filter((row) => {
      if (filter.scope === 'global') return row.play === null
      if (filter.scope === 'play') return filter.playId !== null && row.play === filter.playId
      return filter.playId === null ? true : row.play === null || row.play === filter.playId
    })
    .filter((row) => filter.category === 'all' || row.category === filter.category)
    .filter((row) => !q || row.content.toLowerCase().includes(q) || row.category.toLowerCase().includes(q))
    .sort((a, b) => b.rating - a.rating || b.created_at.localeCompare(a.created_at) || b.id - a.id)
}
