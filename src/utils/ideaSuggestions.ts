/**
 * 首页与创作首页共用的「一句话梗概」灵感建议。
 * 两处文案曾各自维护并漂移（一条 3 个、一条 4 个），统一到这里避免再次分叉。
 */
export const IDEA_SUGGESTIONS = [
  '被退婚的女设计师，三年后带着神秘集团回来收购前任家族企业',
  '外卖员意外重生回 1998 年，用未来的记忆白手起家',
  '古代庶女穿越成现代顶流，却被困在一档恋爱综艺里',
  '冷面总裁每晚梦见同一个女孩，直到她来公司面试',
] as const

export interface InspireExample {
  /** 卡片标题，比梗概更短的钩子 */
  title: string
  /** 题材，用于卡片封面渐变 + 一键选中 */
  genre: string
  /** 点击后填入输入框的梗概 */
  prompt: string
}

/**
 * 创作首页「灵感」展示区的示例卡。前 4 条复用 IDEA_SUGGESTIONS 的梗概（避免文案漂移），
 * 后 2 条补充甜宠 / 悬疑题材，凑齐 6 张让一行视觉更满。点击 → 填入梗概 + 选中题材。
 */
export const INSPIRE_EXAMPLES: InspireExample[] = [
  { title: '梦中的面试者', genre: '霸总', prompt: IDEA_SUGGESTIONS[3] },
  { title: '庶女的综艺', genre: '穿越', prompt: IDEA_SUGGESTIONS[2] },
  { title: '重生 1998', genre: '重生', prompt: IDEA_SUGGESTIONS[1] },
  { title: '退婚三年后', genre: '逆袭', prompt: IDEA_SUGGESTIONS[0] },
  { title: '同桌上司', genre: '甜宠', prompt: '暗恋七年的同桌变成顶头上司，每天在公司假装不熟' },
  { title: '十一点的电话', genre: '悬疑', prompt: '每晚十一点准时响起的电话，那头是自己十年后的声音' },
]
