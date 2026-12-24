import { http } from './client'
import { fetchAll } from './list'
import type { PublishResult } from '@/types/api'
import type {
  AssetCompareResult,
  AssetVersionsList,
  BatchGeneratePayload,
  BatchGenerateResponse,
  PreviewGenerateResponse,
} from '@/types/assetOptimization'
import type {
  Asset,
  AuditMode,
  Character,
  ConsistencyMode,
  Episode,
  Play,
  PlayGenParams,
  PlayInvitation,
  PlayMember,
  RedoGranularity,
  ReviewPoint,
  Scene,
  Shot,
  TaskRecord,
} from '@/types/models'

export interface PlayPayload {
  title: string
  synopsis: string
  genre: string
  total_episodes: number
  agent_config_id?: number | null
  /** 后端模型有默认值；creator_flow=true 时省略由后端落 NONE；undefined 与缺省等价（JSON 序列化时省略） */
  audit_mode?: AuditMode | undefined
  redo_granularity: RedoGranularity
  consistency_mode: ConsistencyMode
  /** 创作参数（后端 Play.gen_params 可写）；不传时后端缺省 {}；undefined 与缺省等价 */
  gen_params?: PlayGenParams | undefined
  /**
   * 创作者五步流程（creator-mvp-flow）：只写字段，不落模型、不在响应回显。
   * true 时后端默认单集 / Episode 1 / auto_advance=false / audit_mode=NONE，
   * 显式 total_episodes/audit_mode/gen_params 优先。不传或 false 保持旧自动流程。
   * 注意：该字段不在 gen_params 内，禁止写入 gen_params。
   */
  creator_flow?: boolean
  /** 编辑简介时显式要求重新生成大纲（后端待支持，见 openspec backend-play-editing-ux）；不传则保留当前大纲 */
  regenerate_outline?: boolean
}

export interface RedoPayload {
  granularity: RedoGranularity
  target_id: number
}

/**
 * 注意：后端列表接口目前未配置 filter backend，查询参数会被忽略，
 * 因此这里统一拉取后在前端过滤；后端接入 django-filter 后这里的 params 会直接生效。
 */
/**
 * 后端 members / my_invitations 动作把列表再包一层 `{data: [...]}`（非分页信封），
 * 外层 dvadmin 信封已被 client 解开；这里兼容后端未来直接返回数组的形态。
 */
function unwrapDataList<T>(body: T[] | { data?: T[] }): T[] {
  return Array.isArray(body) ? body : body?.data ?? []
}

export const playsApi = {
  list: () => fetchAll<Play>('/plays/'),
  get: (id: number) => http.get<Play>(`/plays/${id}/`),
  create: (data: PlayPayload) => http.post<Play>('/plays/', data),
  update: (id: number, data: Partial<PlayPayload>) => http.patch<Play>(`/plays/${id}/`, data),
  remove: (id: number) => http.delete(`/plays/${id}/`),

  /** 启动流水线（status 对客户端只读，只能走此入口）：DRAFT -> OUTLINING */
  start: (id: number) => http.post<Play>(`/plays/${id}/start/`),

  approve: (id: number, data: { review_point: ReviewPoint; comment?: string | undefined }) =>
    http.post<Play>(`/plays/${id}/approve/`, data),
  reject: (id: number, data: { review_point: ReviewPoint; comment: string; episode?: number | undefined }) =>
    http.post<Play>(`/plays/${id}/reject/`, data),
  redo: (id: number, data: RedoPayload) => http.post<Play>(`/plays/${id}/redo/`, data),
  publish: (id: number, channel?: number) =>
    http.post<PublishResult>(`/plays/${id}/publish/`, channel ? { channel } : {}),
  /** 智能批量生成素材：未显式传 asset_types 时后端默认 IMAGE+AUDIO；返回三桶结果 */
  batchGenerate: (id: number, data: BatchGeneratePayload) =>
    http.post<BatchGenerateResponse>(`/plays/${id}/batch-generate/`, data),

  // ---- 剧内成员与邀请（邀请接受制；后端 2026-11-16 起退役 authorize/revoke）----

  /** 成员列表：owner/editor/viewer active 成员行（后端响应形如 {data: [...]}，此处解出数组） */
  members: async (id: number): Promise<PlayMember[]> =>
    unwrapDataList(await http.get<PlayMember[] | { data: PlayMember[] }>(`/plays/${id}/members/`)),
  /** 属主邀请成员（role 仅 editor/viewer；被邀人接受后才生效）；429 = 成员/每日上限，400 = 用户不存在 */
  invite: (id: number, data: { user_ids: number[]; role: 'editor' | 'viewer' }) =>
    http.post<InviteResult>(`/plays/${id}/invite/`, data),
  /** 属主移除成员（owner 不可移除，走转让）；被移除者的待处理提案置 STALE，在途任务不中断 */
  removeMembers: (id: number, userIds: number[]) =>
    http.post<RemoveResult>(`/plays/${id}/members/remove/`, { user_ids: userIds }),
  /** 我的待接受邀请（含属主转让请求；PENDING 才返回；响应形如 {data: [...]}） */
  myInvitations: async (): Promise<PlayInvitation[]> =>
    unwrapDataList(await http.get<PlayInvitation[] | { data: PlayInvitation[] }>('/plays/invitations/')),
  /** 接受邀请（普通邀请建 active 成员行；owner 角色邀请 = 接受属主转让，事务内改写 created_by）；409 = 已处理/过期/转让条件不满足 */
  acceptInvitation: (invitationId: number) =>
    http.post<AcceptResult>('/plays/invitations/accept/', { invitation_id: invitationId }),
  /** 属主发起转让（仅 active editor 可接、需对方接受；发起时不改 owner，同剧换人自动撤销旧请求） */
  transferOwnership: (id: number, toUser: number) =>
    http.post<TransferResult>(`/plays/${id}/transfer-ownership/`, { to_user: toUser }),
}

/** POST /plays/{id}/invite/ 的 201 响应体 */
export interface InviteResult {
  detail: string
  invitations: { id: number; invitee: number; role: 'editor' | 'viewer' | 'owner'; status: string; expires_at: string }[]
}

/** POST /plays/{id}/members/remove/ 的响应体 */
export interface RemoveResult {
  detail: string
  removed: number[]
}

/** POST /plays/invitations/accept/ 的响应体 */
export interface AcceptResult {
  detail: string
  play: number
  role: 'owner' | 'editor' | 'viewer'
}

/** POST /plays/{id}/transfer-ownership/ 的响应体（发起阶段，未生效） */
export interface TransferResult {
  detail: string
  invitation_id: number
}

/** 新建短剧的默认生产配置：完整表单与首页一句话开拍共用，避免两处默认值漂移 */
export const PLAY_DEFAULTS = {
  total_episodes: 10,
  audit_mode: 'KEY_CHECKPOINTS',
  redo_granularity: 'SHOT',
  consistency_mode: 'REFERENCE_IMAGE',
} as const satisfies Partial<PlayPayload>

/** 后端不会自动创建分集，创建短剧后由前端按 total_episodes 补齐 */
export async function ensureEpisodes(play: Play) {
  const existing = new Set(play.episodes.map((e) => e.episode_number))
  const missing = Array.from({ length: play.total_episodes }, (_, i) => i + 1).filter((n) => !existing.has(n))
  // 各集互相独立：并发创建，避免 N 次串行往返
  await Promise.all(
    missing.map((n) => episodeApi.create({ play: play.id, episode_number: n, title: `第${n}集`, synopsis: '' })),
  )
  return missing.length
}

/** 后端 202 响应统一返回 { task_record_id }，表示已派发流水线任务 */
export interface TaskDispatched {
  task_record_id: number
}

/** 衍生品可选种类（后端 DERIVATIVE_KINDS） */
export const DERIVATIVE_KINDS = ['trailer', 'gif', 'posters', 'hls'] as const

export const episodeApi = {
  create: (data: Pick<Episode, 'play' | 'episode_number' | 'title' | 'synopsis'>) => http.post<Episode>('/episodes/', data),
  update: (id: number, data: Partial<Pick<Episode, 'title' | 'synopsis'>>) => http.patch<Episode>(`/episodes/${id}/`, data),
  /** 重做单集预览（POST /episodes/{id}/preview/ → 202 {task_record_id}） */
  preview: (id: number) => http.post<TaskDispatched>(`/episodes/${id}/preview/`),
  /** 生成衍生品：kinds 从 DERIVATIVE_KINDS 取值 */
  derivatives: (id: number, kinds: (typeof DERIVATIVE_KINDS)[number][]) =>
    http.post<TaskDispatched>(`/episodes/${id}/derivatives/`, { kinds }),
  /** 从封面候选中选定封面（url 须是该集成片 metadata.derivatives.posters 之一） */
  poster: (id: number, url: string) => http.post<Episode>(`/episodes/${id}/poster/`, { url }),
}

export const sceneApi = {
  update: (id: number, data: Partial<Pick<Scene, 'location' | 'time_of_day' | 'mood' | 'description'>>) =>
    http.patch<Scene>(`/scenes/${id}/`, data),
}

export type ShotPayload = Partial<
  Pick<Shot, 'shot_type' | 'visual_prompt' | 'dialogue' | 'dialogue_character' | 'action_note' | 'emotion_tag' | 'duration_estimate'>
>

export const shotApi = {
  update: (id: number, data: ShotPayload) => http.patch<Shot>(`/shots/${id}/`, data),
}

export type CharacterPayload = Pick<Character, 'play' | 'name' | 'role' | 'description' | 'appearance_prompt'> & {
  voice_profile_id?: number | null
}

export const characterApi = {
  create: (data: CharacterPayload) => http.post<Character>('/characters/', data),
  update: (id: number, data: Partial<CharacterPayload>) => http.patch<Character>(`/characters/${id}/`, data),
  remove: (id: number) => http.delete(`/characters/${id}/`),
}

/**
 * 后端缺口：AssetViewSet / TaskRecordViewSet 只按“可访问的短剧”隔离，不支持 ?play= 过滤，
 * 也没有 /plays/{id}/assets 之类的嵌套路由。前端只能拉取用户可见的全部记录再按 play 兜底过滤，
 * 因此翻页上限要足够大，避免某部短剧的记录因排在后面而被静默截断（触顶时 fetchAll 会 console.warn）。
 * 后端接入 django-filter 后 ?play= 直接生效，这里的过滤与上限即可退化为无害的冗余。
 */
const PLAY_SCOPED_MAX_PAGES = 200

export const assetApi = {
  get: (id: number) => http.get<Asset>(`/assets/${id}/`),
  /** 某部短剧的资产（后端暂不支持 ?play= 过滤，前端翻完所有页后兜底过滤） */
  listForPlay: async (playId: number) =>
    (await fetchAll<Asset>('/assets/', { play: playId }, PLAY_SCOPED_MAX_PAGES)).filter((a) => a.play === playId),
  update: (id: number, data: Partial<Pick<Asset, 'metadata'>>) => http.patch<Asset>(`/assets/${id}/`, data),
  /**
   * 低分辨率预览草稿图（需后端 ENABLE_ASSET_PREVIEW；关闭时 404）。
   * 409 = 同镜头已有进行中的预览任务；冻结剧 403/4003。
   */
  previewGenerate: (shotId: number) =>
    http.post<PreviewGenerateResponse>('/assets/preview-generate/', { shot_id: shotId }),
  /**
   * 版本对比：不传 against 返回同位置版本清单（含 SUPERSEDED），
   * 传 against 返回字段级对比。两端点同 URL，故返回联合类型。
   */
  compare: (id: number, against?: number) =>
    http.get<AssetVersionsList | AssetCompareResult>(`/assets/${id}/compare/`, {
      params: against ? { against } : undefined,
    }),
}

export const taskRecordApi = {
  /** 单条任务（预览提交后核对是否被异步计费闸置 FAILED，避免假成功提示） */
  get: (id: number) => http.get<TaskRecord>(`/task-records/${id}/`),
  /** 分集产出页：完整读取后本地筛选，避免最近十条任务漏掉仍在运行的旧任务。 */
  forEpisode: async (episodeId: number) =>
    (await fetchAll<TaskRecord>('/task-records/', { limit: 200 }, PLAY_SCOPED_MAX_PAGES)).filter((task) => task.episode === episodeId),
  /** 最近任务：后端按 created_at 倒序，翻页直到凑够 limit 条本剧记录或翻完 */
  recentForPlay: async (playId: number, limit = 10) => {
    const mine = (items: TaskRecord[]) => items.filter((t) => t.play === playId)
    const all = await fetchAll<TaskRecord>('/task-records/', { play: playId }, PLAY_SCOPED_MAX_PAGES, (items) => mine(items).length >= limit)
    return mine(all).slice(0, limit)
  },
  /** 待恢复任务：RECOVERY_REQUIRED 可能排在最近任务之外，单独全量筛一次 */
  recoveryForPlay: async (playId: number) =>
    (await fetchAll<TaskRecord>('/task-records/', { play: playId }, PLAY_SCOPED_MAX_PAGES))
      .filter((task) => task.play === playId && task.status === 'RECOVERY_REQUIRED'),
}

// ---- 平台管理员审核通道（跨剧只读 + 冻结/解冻；每次调用写审计，不走业务 ViewSet）----

/** GET /admin/plays/{id}/review/ 的只读审核快照（注意：后端实现是 GET，docs/API.md 曾误写 POST） */
export interface AdminPlayReview {
  id: number
  title: string
  genre: string
  synopsis: string
  status: string
  created_by: number | null
  frozen_reason: string
  audit_mode: string
  created_at: string
  updated_at: string
  episodes: { id: number; episode_number: number; title: string; status: string; duration_seconds: number }[]
  scene_count: number
  assets: { id: number; asset_type: string; status: string }[]
  recent_tasks: { id: number; task_type: string; status: string; created_at: string }[]
}

export const adminPlayApi = {
  /** 只读审核快照（每次打开都会在后端写一条 AuditLog） */
  review: (id: number) => http.get<AdminPlayReview>(`/admin/plays/${id}/review/`),
  /** 冻结（reason 必填，属主可见）；生成/发布等入口随后返回 4003 */
  freeze: (id: number, reason: string) => http.post<{ detail: string; frozen_reason: string }>(`/admin/plays/${id}/freeze/`, { reason }),
  /** 解冻 */
  unfreeze: (id: number) => http.post<{ detail: string }>(`/admin/plays/${id}/unfreeze/`, {}),
}
