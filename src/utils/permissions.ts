import type { Play, User } from '@/types/models'

/**
 * 与后端 apps/creation/permissions.py 的剧内三层权限保持一致：
 * 判定唯一来源是 Play.members（active 成员表）——平台管理员不参与业务权限判定，
 * 跨剧查看走后端审核通道（/admin/plays/{id}/review/）。
 */

/** view 层：active 成员（任何角色）。 */
export function canViewPlay(user: User | null, play: Play | undefined): boolean {
  if (!user || !play) return false
  return play.members.some((m) => m.user === user.id)
}

/** edit 层：owner / editor 成员。 */
export function canWritePlay(user: User | null, play: Play | undefined): boolean {
  if (!user || !play) return false
  return play.members.some((m) => m.user === user.id && (m.role === 'owner' || m.role === 'editor'))
}

/** manage 层：owner 成员（后端语义：owner 行是 Play.created_by 的镜像）。 */
export function canManagePlay(user: User | null, play: Play | undefined): boolean {
  if (!user || !play) return false
  return play.members.some((m) => m.user === user.id && m.role === 'owner')
}
