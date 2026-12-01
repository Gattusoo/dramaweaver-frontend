/** 最近进入的助手工作台（本机记录）：/studio 首页「继续创作」用它定位剧与集 */
export interface LastVisited {
  id: number
  /** 最近聚焦的分集 id；大纲焦点为 null */
  episodeId: number | null
  /** 最近进入/切换焦点的时间戳 */
  at: number
}

const KEY = 'sp-studio-last'

export function readLastVisited(): LastVisited | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as Partial<LastVisited>
    if (typeof v.id !== 'number' || typeof v.at !== 'number') return null
    return { id: v.id, episodeId: typeof v.episodeId === 'number' ? v.episodeId : null, at: v.at }
  } catch {
    return null
  }
}

export function rememberLastVisited(v: LastVisited) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v))
  } catch {
    // 隐私模式或存储已满：忽略，不影响工作台使用
  }
}
