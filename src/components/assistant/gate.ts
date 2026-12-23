import { useAuthStore } from '@/stores/authStore'
import type { Play } from '@/types/models'
import { canWritePlay } from '@/utils/permissions'
import { isPausedStatus } from '@/utils/statusMap'

/** 前端只做提示，最终以后端 can_write_play / 409 为准。
 *  规则统一由 permissions.canWritePlay 表达（剧内 owner / editor 成员可写；
 *  平台管理员不参与业务权限判定），这里只负责取当前用户，避免两处规则漂移。 */
export function useCanWrite(play: Play) {
  const user = useAuthStore((s) => s.user)
  return canWritePlay(user, play)
}

/** 写入门禁：null 表示可以应用提案，否则返回原因（直接展示给用户） */
export function gateReason(play: Play): string | null {
  if (isPausedStatus(play.status) || play.status === 'COMPLETED') return null
  if (play.status === 'DRAFT') return '流水线尚未启动，还没有可应用的内容'
  if (play.status === 'PUBLISHED') return '短剧已发布，不能再修改'
  return '流水线运行中，暂停或完成后可应用'
}

/** 按短剧状态给出快捷提示，比固定的三条更贴近当下要做的事 */
export function quickPrompts(play: Play): string[] {
  // oxlint-disable-next-line typescript/switch-exhaustiveness-check -- 只为三种暂停状态提供专属提示，其余状态统一走 default 通用提示
  switch (play.status) {
    case 'PAUSED_AT_OUTLINE':
      return ['检查大纲的节奏和钩子', '加强主线冲突', '每集结尾留一个悬念']
    case 'PAUSED_AT_SCRIPT':
      return ['检查待审剧本的节奏', '加强结尾反转', '统一角色口吻']
    case 'PAUSED_AT_ASSETS':
      return ['检查分镜和剧本是否一致', '精简过长的对白', '补充镜头画面描述']
    default:
      return ['概括目前的进度', '检查第 1 集节奏', '统一角色口吻']
  }
}
