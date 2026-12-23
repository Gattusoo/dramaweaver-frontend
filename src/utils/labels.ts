import dayjs from 'dayjs'
import type {
  AuditMode,
  CharacterRole,
  ConsistencyMode,
  Gender,
  LibraryAssetType,
  PlayMemberRole,
  ProviderType,
  RedoGranularity,
  ShotType,
  TimeOfDay,
  WalletEntryStatus,
  WalletEntryType,
} from '@/types/models'
import { firstGrapheme } from './text'

type Options<T extends string> = { value: T; label: string }[]

const toOptions = <T extends string>(map: Record<T, string>): Options<T> =>
  (Object.entries(map) as [T, string][]).map(([value, label]) => ({ value, label }))

export const GENRES = ['霸总', '穿越', '重生', '甜宠', '逆袭', '豪门', '悬疑', '古装']
export const GENRE_OPTIONS = GENRES.map((g) => ({ value: g, label: g }))

export const AUDIT_MODE_LABEL: Record<AuditMode, string> = {
  NONE: '全自动（不审核）',
  KEY_CHECKPOINTS: '关键节点（大纲/剧本/素材）',
  EVERY_STEP: '每步审核',
}
export const REDO_GRANULARITY_LABEL: Record<RedoGranularity, string> = {
  SHOT: '镜头级',
  SCENE: '场景级',
  EPISODE: '集级',
}
export const CONSISTENCY_MODE_LABEL: Record<ConsistencyMode, string> = {
  REFERENCE_IMAGE: '参考图',
  LORA: 'LoRA 微调',
  NONE: '不做一致性控制',
}
export const PROVIDER_TYPE_LABEL: Record<ProviderType, string> = {
  LLM: '大语言模型',
  TTS: '语音合成',
  IMAGE: '图像生成',
  VIDEO: '视频合成',
}
export const GENDER_LABEL: Record<Gender, string> = { MALE: '男声', FEMALE: '女声' }
export const SHOT_TYPE_LABEL: Record<ShotType, string> = {
  WIDE: '远景',
  MEDIUM: '中景',
  CLOSE_UP: '特写',
  EXTREME_CLOSEUP: '大特写',
}
export const TIME_OF_DAY_LABEL: Record<TimeOfDay, string> = { DAY: '白天', NIGHT: '夜晚', DAWN: '黎明', DUSK: '黄昏' }
export const LIBRARY_TYPE_LABEL: Record<LibraryAssetType, string> = {
  BGM: 'BGM',
  TRANSITION: '转场',
  INTRO: '片头',
  OUTRO: '片尾',
  BG_IMAGE: '背景图',
}
export const CHARACTER_ROLE_LABEL: Record<CharacterRole, string> = {
  PROTAGONIST: '主角',
  SUPPORTING: '配角',
  ANTAGONIST: '反派',
}
/** 剧内成员角色（后端 MemberRole；全局四级角色已于 2026-11-16 退役） */
export const MEMBER_ROLE_LABEL: Record<PlayMemberRole, string> = {
  owner: '属主',
  editor: '编辑',
  viewer: '只读',
}
export const TASK_TYPE_LABEL: Record<string, string> = {
  OUTLINE: '大纲生成',
  EPISODE_SCRIPT: '分集剧本',
  STORYBOARD: '分镜生成',
  CHARACTER_REF: '角色定妆',
  IMAGE_GEN: '图片生成',
  TTS_GEN: '配音合成',
  BGM_SELECT: 'BGM 选择',
  VIDEO_COMPOSE: '视频合成',
  PUBLISH: '发布',
  ASSISTANT_TURN: '创作助手对话',
}
export const FAILOVER_REASON_LABEL: Record<string, string> = {
  circuit_breaker_open: '熔断器打开',
  circuit_open: '熔断器打开',
  timeout: '请求超时',
  rate_limited: '触发限流',
  rate_limit: '触发限流',
  error: '调用错误',
}

/** 钱包流水类型（后端 EntryType；grant/hold/settle/refund/adjust/fee 为本期，meter 为第二期存储计量） */
export const WALLET_ENTRY_TYPE_LABEL: Record<WalletEntryType, string> = {
  grant: '发放',
  hold: '预扣冻结',
  settle: '结算',
  refund: '退回',
  adjust: '管理员调整',
  fee: '服务费补扣',
  meter: '用量计量',
}
export const WALLET_ENTRY_STATUS_LABEL: Record<WalletEntryStatus, string> = {
  ACTIVE: '冻结中',
  SETTLED: '已结算',
  RELEASED: '已释放',
}

export const AUDIT_MODE_OPTIONS = toOptions(AUDIT_MODE_LABEL)
export const REDO_GRANULARITY_OPTIONS = toOptions(REDO_GRANULARITY_LABEL)
export const CONSISTENCY_MODE_OPTIONS = toOptions(CONSISTENCY_MODE_LABEL)
export const GENDER_OPTIONS = toOptions(GENDER_LABEL)
export const SHOT_TYPE_OPTIONS = toOptions(SHOT_TYPE_LABEL)
export const TIME_OF_DAY_OPTIONS = toOptions(TIME_OF_DAY_LABEL)
export const CHARACTER_ROLE_OPTIONS = toOptions(CHARACTER_ROLE_LABEL)
export const PROVIDER_TYPES: ProviderType[] = ['LLM', 'TTS', 'IMAGE', 'VIDEO']
export const LIBRARY_TYPES: LibraryAssetType[] = ['BGM', 'TRANSITION', 'INTRO', 'OUTRO', 'BG_IMAGE']

export function formatMoney(n: number) {
  return `¥${n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/**
 * 钱包金额（后端整数「分」）→ 人民币文本，保留两位小数。
 * 负值输出 `-¥12.34`（而不是 `¥-12.34`），与流水中的收/支语义一致。
 */
export function formatCentsYuan(cents: number) {
  const text = formatMoney(Math.abs(cents) / 100)
  return cents < 0 ? `-${text}` : text
}

/** 钱包积分口径：后端 1 分 = 1 积分，界面与 ¥ 并列展示，避免用户误读为元。 */
export function formatPoints(points: number) {
  return `${points.toLocaleString('zh-CN')} 分`
}

export function timeAgo(iso?: string | null) {
  if (!iso) return '—'
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return '—'
  const diff = (Date.now() - t) / 1000
  // 负差值 = 时间戳在未来（服务端/客户端时钟偏差，或刚发布尚未对齐）：显示「刚刚」而非「1 秒前」
  if (diff < 60) return diff <= 0 ? '刚刚' : `${Math.round(diff)} 秒前`
  if (diff < 3600) return `${Math.round(diff / 60)} 分钟前`
  if (diff < 86400) return `${Math.round(diff / 3600)} 小时前`
  return `${Math.round(diff / 86400)} 天前`
}

/** 时间戳 → `YYYY-MM-DD HH:mm`，空值或无法解析时回退为「—」。 */
export function formatDateTime(value?: string | null): string {
  return value && dayjs(value).isValid() ? dayjs(value).format('YYYY-MM-DD HH:mm') : '—'
}

/** Play 列表/详情不含已完成集数，前端由 episodes 汇总 */
export function completedEpisodes(play: { episodes: { status: string }[] }) {
  return play.episodes.filter((e) => e.status === 'COMPLETED').length
}

/**
 * 生产进度百分比（0–100）：统一处理除零、四舍五入与上限。
 * 旧代码在 WorkCard / ConsoleIndexPage / PlayDetailPage 三处各写一遍，除零与舍入规则不同，
 * 同一作品可能在一个视图渲染 NaN/Infinity 或 >100%，另一个视图却是正常值。
 */
export function episodeProgress(play: { episodes: { status: string }[]; total_episodes: number }): number {
  const total = play.total_episodes
  if (!total) return 0
  return Math.min(100, Math.round((completedEpisodes(play) / total) * 100))
}

/** 字符串首字（按字素取，委托 firstGrapheme）：避免 slice 切半代理对，也避免把组合 emoji 拆散 */
export function initialChar(s: string): string {
  return firstGrapheme(s)
}

/** 时长 → 展示文本：不足 1 分钟用「12s / 12.5s」，否则 mm:ss（先取整再拆分，避免 119.5s 显示成 1:60）；空值返回 null */
export function formatDuration(sec?: number | null): string | null {
  if (sec == null || !Number.isFinite(sec)) return null
  if (sec < 60) return `${Number.isInteger(sec) ? sec : sec.toFixed(1)}s`
  const total = Math.round(sec)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** 集 / 场 / 镜头的定位串（EP3/SC2/SH5）：缺哪一级就省略哪一级，全缺时返回 fallback */
export function formatTarget(
  episodeNumber?: number | null,
  sceneNumber?: number | null,
  shotNumber?: number | null,
  fallback = '全剧',
): string {
  const parts = [
    episodeNumber != null && `EP${episodeNumber}`,
    sceneNumber != null && `SC${sceneNumber}`,
    shotNumber != null && `SH${shotNumber}`,
  ].filter(Boolean)
  return parts.length ? parts.join('/') : fallback
}
