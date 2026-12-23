import type { ProposalKind, ProposalStatus } from '@/types/assistant'
import { CHARACTER_ROLE_LABEL, TIME_OF_DAY_LABEL } from '@/utils/labels'
import { formatScalar, formatText } from '@/utils/text'

/** 注册表工具名 → 分类缓存：工具列表/市场加载后登记，对话流对未知名按分类给通用短语 */
const toolCategories = new Map<string, string>()

export function rememberToolCategories(tools: Array<{ tool_name: string; category: string }>) {
  for (const tool of tools) {
    if (tool.tool_name) toolCategories.set(tool.tool_name, tool.category ?? '')
  }
}

/** 工具名 → 动词短语（不向用户暴露函数名） */
export function toolLabel(name: string, input: Record<string, unknown> = {}, category?: string): string {
  const ep = formatScalar(input.episode_number, '?')
  switch (name) {
    case 'get_play_overview':
      return '查看短剧概况'
    case 'get_outline':
      return '读取分集大纲'
    case 'get_episode_script':
      return `读取第 ${ep} 集剧本`
    case 'get_scene':
      return '读取场景详情'
    case 'get_task_status':
      return '查看任务进度'
    case 'get_cost_summary':
      return '查看费用'
    case 'propose_outline_edit':
      return '拟定大纲修改'
    case 'propose_episode_script_edit':
      return `拟定第 ${ep} 集剧本修改`
    case 'propose_scene_edit':
      return '拟定场景修改'
    case 'propose_shot_edit':
      return '拟定镜头修改'
    case 'get_shot':
      return '读取镜头详情'
    case 'get_characters':
      return '查看角色表'
    case 'search_asset_library':
      return '搜索素材库'
    case 'propose_shot_insert':
      return '拟定插入镜头'
    case 'propose_shot_delete':
      return '拟定删除镜头'
    case 'propose_scene_create':
      return `拟定第 ${ep} 集新增场景`
    case 'propose_character_edit':
      return '拟定角色修改'
    case 'propose_character_create':
      return '拟定新增角色'
    case 'request_generation':
      return '拟定生成请求'
    case 'propose_multiple':
      return '拟定多方案'
    case 'review_episode':
      return `检查第 ${ep} 集`
    case 'ask_user':
      return '向你提问'
    case 'memory_read':
      return '读取长期记忆'
    case 'memory_save':
      return '更新长期记忆'
    case 'memory_record_save':
      return '保存结构化记忆'
    case 'memory_record_search':
      return '检索结构化记忆'
    case 'list_skills':
      return '检索技能库'
    case 'load_skill':
      return '加载技能详情'
    case 'pipeline_status':
      return '查看流水线状态'
    case 'pipeline_next_steps':
      return '给出下一步建议'
    case 'inspiration_save':
      return '保存灵感'
    case 'inspiration_search':
      return '检索灵感库'
    case 'inspiration_recommend':
      return '推荐灵感'
    case 'analyze_generated_image':
      return '分析生成图片'
    case 'story_asset_read':
      return '读取小说设定'
    case 'story_asset_search_chapters':
      return '检索小说前文'
    case 'story_asset_propose':
      return '拟定设定修改'
    case 'chain_tools':
      return '链式调用工具'
    case 'web_fetch':
      return '抓取网页资料'
    default: {
      // 注册表工具：对话事件只带 name/input，分类由工具列表加载时登记；
      // 未知名不退化为「执行操作」——按分类给通用短语，完全未知才回落到原兜底。
      const cat = (category ?? toolCategories.get(name) ?? '').trim()
      if (cat) return `调用${cat}工具`
      if (name.includes('__u')) return '调用已安装工具'
      return '执行操作'
    }
  }
}

export const PROPOSAL_KIND_LABEL: Record<ProposalKind, string> = {
  OUTLINE: '大纲',
  EPISODE_SCRIPT: '分集剧本',
  SCENE: '场景',
  SHOT: '镜头',
  SHOT_CREATE: '插入镜头',
  SHOT_DELETE: '删除镜头',
  SCENE_CREATE: '新增场景',
  CHARACTER_EDIT: '修改角色',
  CHARACTER_CREATE: '新增角色',
  GENERATION: '生成请求',
}

/** 生成请求的动作 */
export const GENERATION_ACTION_LABEL: Record<string, string> = {
  redo_shot: '重做镜头',
  redo_scene: '重做场景',
  preview_episode: '生成预览',
}

const ROLE_LABEL: Record<string, string> = CHARACTER_ROLE_LABEL
const TIME_LABEL: Record<string, string> = TIME_OF_DAY_LABEL

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** 嵌套快照逐行展开：scenes: {'1': {mood}} → 「场 1：情绪：…」；fields: {dialogue} → 按字段标签 */
function objectText(obj: Record<string, unknown>): string {
  return Object.entries(obj)
    .map(([k, v]) => {
      const label = /^\d+$/.test(k) ? `场 ${k}` : FIELD_LABEL[k] ?? k
      return isPlainObject(v) ? `${label}：\n${objectText(v)}` : `${label}：${fieldText(k, v)}`
    })
    .join('\n')
}

/** 字段值的展示文本：枚举转中文，数组/嵌套对象/空值兜底，用于 diff 与新增内容展示 */
export function fieldText(field: string, value: unknown): string {
  if (value == null || value === '') return ''
  if (Array.isArray(value)) return value.join('、')
  // 结构化快照（场景按编号、镜头按字段名）不能直接 String()，否则 diff 两边都是 [object Object]
  if (isPlainObject(value)) return objectText(value)
  const s = formatText(value, '')
  if (field === 'role') return ROLE_LABEL[s] ?? s
  if (field === 'time_of_day') return TIME_LABEL[s] ?? s
  return s
}

/** 提案的呈现方式：diff（改字段）/ create（只有新内容）/ delete（只有原内容）/ action（生成请求） */
export function proposalShape(kind: ProposalKind): 'diff' | 'create' | 'delete' | 'action' {
  if (kind === 'SHOT_CREATE' || kind === 'SCENE_CREATE' || kind === 'CHARACTER_CREATE') return 'create'
  if (kind === 'SHOT_DELETE') return 'delete'
  if (kind === 'GENERATION') return 'action'
  return 'diff'
}

/** 快照/载荷里只用于定位或过期判定、不展示给用户的字段 */
export const HIDDEN_FIELDS = new Set(['shot_ids', 'scene_ids', 'after_shot_number', 'target_id', 'action', 'estimated_tasks', 'dialogue_character_id', 'auto_applied'])

export const PROPOSAL_STATUS_META: Record<ProposalStatus, { label: string; color: string }> = {
  PENDING: { label: '待应用', color: 'cyan' },
  APPLIED: { label: '已应用', color: 'success' },
  DISCARDED: { label: '已丢弃', color: 'default' },
  STALE: { label: '已过期', color: 'warning' },
}

/** 结构化字段名（场景/镜头提案） */
export const FIELD_LABEL: Record<string, string> = {
  text: '正文',
  description: '描述',
  mood: '情绪',
  location: '地点',
  time_of_day: '时间',
  dialogue: '对白',
  visual_prompt: '画面描述',
  action_note: '动作说明',
  emotion_tag: '情绪标签',
  shot_type: '景别',
  shot_number: '镜头编号',
  duration_estimate: '预估时长（秒）',
  sound_effects: '音效',
  name: '角色名',
  role: '角色定位',
  appearance_prompt: '外形描述',
}

export const IMPACT_TYPE_LABEL: Record<string, string> = {
  EPISODE_SCRIPT: '剧本',
  STORYBOARD: '分镜',
  IMAGE: '图片',
  AUDIO: '配音',
  VIDEO: '视频',
  PREVIEW: '整集预览',
  SUBTITLE: '字幕',
  CHARACTER_REF: '定妆照',
}

/** 与后端一致：大纲（会覆盖已有剧本）、删除镜头、生成请求不支持「应用并重做」，传 redo=true 返回 400 */
export const canRedo = (kind: ProposalKind) => kind !== 'OUTLINE' && kind !== 'SHOT_DELETE' && kind !== 'GENERATION'
