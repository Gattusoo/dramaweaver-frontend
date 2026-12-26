/** 灵感库后端实体（与 ShortPlayGenerating apps/creation/assistant 序列化器对齐） */

export type InspirationCategory = 'plot_twist' | 'dialogue' | 'scene' | 'character' | 'other'
/** manual=手动（REST 创建）；agent=助手工具沉淀（只读） */
export type InspirationSource = 'manual' | 'agent'

/** GET /api/inspirations/（InspirationSerializer，models.py Inspiration） */
export interface Inspiration {
  id: number
  /** GLOBAL 为 null；PLAY 级为短剧 id */
  play: number | null
  user: number
  category: InspirationCategory
  /** strip 后非空，≤2000 字 */
  content: string
  source: InspirationSource
  /** 1-5 的整数，默认 3 */
  rating: number
  /** 检索使用次数，只读（由灵感检索/推荐维护） */
  used_count: number
  created_at: string
  updated_at: string
}

/** POST /api/inspirations/ 可写字段；user/source/used_count/created_at/updated_at 只读 */
export interface InspirationPayload {
  /** null = 全局灵感（仅平台管理员可创建） */
  play: number | null
  category: InspirationCategory
  content: string
  rating: number
}
