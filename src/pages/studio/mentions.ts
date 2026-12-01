import type { MenuProps } from 'antd'
import type { Mention } from '@/components/assistant/Composer'
import type { Play } from '@/types/models'

/**
 * 引用键：outline | ep:<集号> | char:<角色 id>
 * 也用于 URL ?mention=ep:3，从审核面板等处深链进入工作台时自动带上引用
 */
export function resolveMention(play: Play, key: string): Mention | null {
  if (key === 'outline') return { key, label: '分集大纲' }
  const [kind, raw] = key.split(':')
  const n = Number(raw)
  if (kind === 'ep' && play.episodes.some((e) => e.episode_number === n)) return { key, label: `第${n}集` }
  if (kind === 'char') {
    const c = play.characters.find((x) => x.id === n)
    if (c) return { key, label: `角色·${c.name}` }
  }
  return null
}

export function mentionMenu(play: Play): MenuProps['items'] {
  const episodes = [...play.episodes].sort((a, b) => a.episode_number - b.episode_number)
  return [
    { key: 'outline', label: '分集大纲' },
    {
      type: 'group',
      label: '剧集',
      children: episodes.map((e) => ({ key: `ep:${e.episode_number}`, label: `第 ${e.episode_number} 集` })),
    },
    ...(play.characters.length
      ? [{ type: 'group' as const, label: '角色', children: play.characters.map((c) => ({ key: `char:${c.id}`, label: c.name })) }]
      : []),
  ]
}

/** 发送给助手的正文：引用放在首行，助手据此优先读取对应内容（后端协议不变）。
 *  划选引用额外带「选中」片段，助手优先对这一段做定向修改。 */
export const withMentions = (text: string, mentions: Mention[]) => {
  if (mentions.length === 0) return text
  const lines = mentions.map((m) => {
    const head = `@${m.label}`
    return m.quote ? `${head}\n选中：「${m.quote}」` : head
  })
  return `引用：${lines.join(' ')}\n${text}`
}
