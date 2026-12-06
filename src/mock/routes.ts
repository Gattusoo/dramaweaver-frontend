// Mock 路由表：路径与 ShortPlayGenerating/shortplay/urls.py 一致
import type { Asset, Episode, Play, PlayInvitation, TaskRecord } from '@/types/models'
import { state as S } from './adapter'
import { assistantRoutes } from './assistant'
import { billingMock, billingReject, billingRoutes } from './billing'
import { credentialRoutes } from './credentials'
import { distributionRoutes } from './distribution'
import { learningRoutes } from './learning'
import { toolRoutes } from './tools'
import { clearFlowForPlay, flowRoutes } from './creatorFlow'
import * as seed from './seed'
import { MOCK_DETERMINISTIC, mockNow } from './deterministic'

type Ctx = { params: string[]; body: any; query: Record<string, any> }

// ---- AIProvider 行级权限（与后端 AIProviderViewSet 对齐） ----
const mockUser = () => billingMock.getState().currentUser
const mockIsAdmin = () => Boolean(mockUser().is_platform_admin)
const providerVisibleTo = (p: any) => p.visibility === 'platform' || p.created_by === mockUser().id
/** 读侧不回传 api_key_encrypted（后端 write_only），只回 has_key */
const publicProvider = (p: any) => {
  const { api_key_encrypted, ...rest } = p
  return { ...rest, has_key: Boolean(p.has_key || api_key_encrypted) }
}
const providerValidationError = (errors: Record<string, string[]>) =>
  S.httpError(400, { detail: '参数校验失败', errors })

// 后端 2026-11-16 退役全局四级角色：登录/注册响应只有 is_platform_admin 标记
const me = { id: 1, username: 'admin', email: 'admin@example.com', is_platform_admin: true, first_name: '', last_name: '' }

/** mock 邀请数据库（与后端 PlayInvitation 语义一致）；成员以各 play.members 为唯一事实来源 */
let invitations: PlayInvitation[] = []
const MEMBER_LIMIT = 20

/** 冻结原因登记表（play id → reason；空 = 未冻结）。后端 PlaySerializer 不回显 frozen_reason，
 * 业务侧只通过 403 code=4003 感知，管理员审核快照里可见——mock 同构。
 * 放在 adapter db 中，供 creatorFlow mock 共用。 */
const frozen = S.db.frozen

const ACTIVE_TASK = ['PENDING', 'RUNNING', 'RETRYING']

/** 剧内写权限（mock 以 play.members 为唯一事实来源） */
function writablePlay(play: Play) {
  return play.members.some((m) => m.user === mockUser().id && (m.role === 'owner' || m.role === 'editor'))
}

/** 在生产树中定位镜头及其所属集/场 */
function findShot(shotId: number) {
  for (const play of S.db.plays) {
    for (const episode of play.episodes) {
      for (const scene of episode.scenes) {
        const shot = scene.shots.find((x) => x.id === shotId)
        if (shot) return { play, episode, scene, shot }
      }
    }
  }
  return undefined
}

/** 全局定位资产（compare 需要识别跨剧目标） */
function findAsset(assetId: number) {
  for (const play of S.db.plays) {
    const asset = S.assetsOf(play).find((a) => a.id === assetId)
    if (asset) return { play, asset }
  }
  return undefined
}

/** 预览开关（mock 演示用；off 时按后端 ENABLE_ASSET_PREVIEW 关闭语义返回 404） */
const previewEnabled = () => typeof localStorage === 'undefined' || localStorage.getItem('sp-mock-asset-preview') !== 'off'

/** 追加一条任务记录（mock 任务表与后端 TaskRecord 同形） */
function pushTask(play: Play, taskType: string, extra: Partial<TaskRecord> = {}): TaskRecord {
  const record: TaskRecord = {
    id: S.nextId(), play: play.id, episode: null, scene: null, shot: null, asset: null,
    task_type: taskType, status: 'RUNNING', celery_task_id: '', ai_provider: null, ai_model: '',
    input_summary: {}, output_summary: {}, error_message: '', retry_count: 0, cost: '0',
    started_at: S.nowIso(), completed_at: null, created_at: S.nowIso(), updated_at: S.nowIso(),
    ...extra,
  }
  S.tasksOf(play).unshift(record)
  return record
}

const samePosition = (a: Asset, b: Asset) =>
  a.play === b.play && a.episode === b.episode && a.scene === b.scene && a.shot === b.shot &&
  a.character === b.character && a.asset_type === b.asset_type

const frozenError = (play: Play) =>
  S.httpError(403, { code: 4003, reason: 'play_frozen', detail: `该作品已被平台管理员冻结：${frozen[play.id]}` })

/** mock 工作台开关：worker 停机时队列任务显示「排队中」、健康卡给出告警 */
const workerDown = () => typeof localStorage !== 'undefined' && localStorage.getItem('sp-mock-worker-down') === '1'

/** 全局定位任务记录（cancel/retry/recovery 使用） */
function findTaskRecord(id: number) {
  for (const play of S.db.plays) {
    const task = S.tasksOf(play).find((t) => t.id === id)
    if (task) return { play, task }
  }
  return undefined
}

const memberRole = (play: Play, userId: number) => play.members.find((m) => m.user === userId)?.role
const canReadPlay = (play: Play) => Boolean(memberRole(play, mockUser().id))
const canManagePlay = (play: Play) => memberRole(play, mockUser().id) === 'owner'

/** 恢复令牌（mock 只保存 hash 语义的明文映射；确认即作废） */
const recoveryTokens = new Map<number, { token: string; expiresAt: number }>()

/** 导入项目：按「文件名+大小」生成稳定 project_uuid，便于演示同包重复导入 409 */
const importUuid = (file: File) => {
  const raw = `${file.name}:${file.size}`
  let hash = 2166136261
  for (let i = 0; i < raw.length; i++) hash = Math.imul(hash ^ raw.charCodeAt(i), 16777619) >>> 0
  return `mock-${hash.toString(16).padStart(8, '0')}-0000-4000-8000-${String(hash).padStart(12, '0')}`
}

const importedProjectUuids = new Set<string>()

function precheckFile(body: unknown) {
  const file = body instanceof FormData ? body.get('file') : null
  if (!(file instanceof File)) throw S.httpError(400, { detail: '缺少 file 字段（multipart 上传 ZIP）' })
  if (/bad/i.test(file.name)) throw S.httpError(400, { detail: '不是合法的项目 ZIP 归档' })
  if (/path|traversal/i.test(file.name)) throw S.httpError(400, { detail: '包内路径包含非法字符（绝对路径/穿越）' })
  const title = file.name.replace(/\.zip$/i, '') || '导入项目'
  return {
    file,
    report: {
      project_uuid: importUuid(file),
      title,
      schema_version: 1,
      episodes: 3,
      characters: 2,
      assets: 5,
      dependencies: 0,
      files_verified: 8,
      bytes_total: file.size,
    },
  }
}

/** 项目会话保存：按内容摘要判重（同内容连续保存不制造新版本） */
const saveCache = new Map<number, { episodes: Record<number, { digest: string; version: number }>; charactersDigest: string }>()
const digestOf = (value: unknown) => {
  let hash = 2166136261
  const text = JSON.stringify(value)
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619) >>> 0
  return hash.toString(16).padStart(8, '0')
}
const cacheCleared = new Map<number, boolean>()

/** 各供应商类型的可拉取模型清单（mock 演示用；已导入的会被 GET models 过滤掉） */
const MODEL_CATALOG: Record<string, string[]> = {
  LLM: ['DeepSeek-V3', 'DeepSeek-R1', 'GPT-4o', 'GPT-4o-mini', 'Qwen-Max', 'Qwen-Plus'],
  TTS: ['CosyVoice-2', 'CosyVoice-300M', 'Minimax-Speech-02'],
  IMAGE: ['SD-XL', 'SD-3.5', 'Flux.1-dev', 'Flux.1-schnell'],
  VIDEO: ['Kling-1.6', 'Kling-2.0', 'Hailuo-02'],
  BGM: ['BGM-Base'],
}

/** 发现结果的元数据（mock 演示用）：只使用真实序列化器已有的 capabilities / cost_config。 */
const MODEL_CATALOG_META: Record<string, { capabilities?: Record<string, unknown>; cost_config?: Record<string, unknown> }> = {
  'deepseek-v3': { capabilities: { context_window: 128000 } },
  'deepseek-r1': { capabilities: { context_window: 128000 } },
  'gpt-4o': { capabilities: { supports_vision: true, context_window: 128000 } },
  'gpt-4o-mini': { capabilities: { context_window: 128000 } },
  'qwen-max': { capabilities: { context_window: 32768 } },
  'qwen-plus': { capabilities: { context_window: 131072 } },
  'sd-xl': { capabilities: { is_free: true }, cost_config: { cost_per_image: 0 } },
  'sd-3.5': { cost_config: { cost_per_image: 0.02 } },
  'flux.1-dev': { cost_config: { cost_per_image: 0.03 } },
  'flux.1-schnell': { cost_config: { cost_per_image: 0.01 } },
  'kling-1.6': { cost_config: { cost_per_second: 0.1 } },
  'kling-2.0': { cost_config: { cost_per_second: 0.15 } },
  'hailuo-02': { cost_config: { cost_per_second: 0.12 } },
  'minimax-speech-02': { cost_config: { cost_per_second: 0.01 } },
}

export const routes: Record<string, (ctx: Ctx) => unknown> = {
  // ---- 认证 ----
  'POST /auth/login/': ({ body }) => {
    if (body?.password === 'wrong') throw S.httpError(401, { detail: '用户名或密码错误' })
    const user = { ...me, username: body?.username || 'admin' }
    billingMock.setUser(user)
    return { access: 'mock-access', refresh: 'mock-refresh', user }
  },
  'POST /auth/register/': ({ body }) => {
    const user = { ...me, id: 2, username: body.username, email: body.email, is_platform_admin: false }
    billingMock.setUser(user)
    return { access: 'mock-access', refresh: 'mock-refresh', user }
  },
  'POST /auth/sms/send/': ({ body }) => {
    if (!/^1\d{10}$/.test(body?.phone ?? '')) throw S.httpError(400, { detail: '请输入正确的手机号' })
    return { retry_after: 60 }
  },
  'POST /auth/sms/login/': ({ body }) => {
    if (!/^1\d{10}$/.test(body?.phone ?? '')) throw S.httpError(400, { detail: '请输入正确的手机号' })
    if (body?.code !== '123456') throw S.httpError(400, { detail: '验证码错误或已过期' })
    const user = { ...me, username: `用户${body.phone.slice(-4)}` }
    billingMock.setUser(user)
    return { access: 'mock-access', refresh: 'mock-refresh', user }
  },
  'POST /auth/refresh/': () => ({ access: 'mock-access' }),
  'POST /auth/logout/': () => ({ detail: '已登出' }),
  'GET /auth/me/': () => me,

  // ---- 本地工作台健康检查（GET /api/health/）----
  'GET /health/': () => {
    const tasks = S.db.plays.flatMap((p) => S.tasksOf(p))
    const queued = tasks.filter((t) => t.status === 'PENDING').length
    const recovery = tasks.filter((t) => t.status === 'RECOVERY_REQUIRED').length
    const down = workerDown()
    const shared = typeof localStorage !== 'undefined' && localStorage.getItem('sp-mock-deployment-mode') === 'shared'
    return {
      deployment_mode: shared ? 'shared' : 'local',
      task_backend: shared ? 'celery' : 'local',
      database: { ok: true },
      worker: {
        alive: !down,
        active_leases: tasks.filter((t) => t.status === 'RUNNING').length,
        stale_leases: down ? Math.max(1, recovery) : 0,
      },
      queue: { queued, ready_now: down ? 0 : queued, recovery_required: recovery, recovery_records: recovery },
      media: { available: true, writable: true },
      ffmpeg: { available: true, version: '6.0-mock' },
      ffprobe: { available: true, version: '6.0-mock' },
      checked_at: S.nowIso(),
    }
  },

  // ---- 短剧 ----
  'GET /plays/': ({ query }) => S.paginate(S.db.plays, query),
  'GET /plays/(\\d+)/': ({ params }) => {
    const p = S.findPlay(+params[0])
    S.tick(p)
    return p
  },
  'POST /plays/': ({ body }) => {
    const cfg = S.db.agentConfigs.find((a) => a.id === body.agent_config_id)
    // 创作者五步流程（creator-mvp-flow）：creator_flow 为只写字段，不落模型、不回显。
    // true 时默认单集 / audit_mode=NONE / auto_advance=false，并在同一事务建 Episode 1。
    const creatorFlow = Boolean(body.creator_flow)
    const totalEpisodes = creatorFlow ? (body.total_episodes ?? 1) : (body.total_episodes ?? 10)
    const auditMode = creatorFlow ? (body.audit_mode ?? 'NONE') : body.audit_mode
    const genParams = creatorFlow
      ? { auto_advance: false, ...(body.gen_params ?? {}) }
      : (body.gen_params ?? {})
    const firstEpisode: Episode | null = creatorFlow
      ? {
          id: S.nextId(), play: 0, episode_number: 1, title: '第1集', synopsis: '',
          status: 'PENDING', duration_seconds: 0, video_url: '', current_video_asset: null,
          scenes: [], subtitle_tracks: [], created_at: S.nowIso(), updated_at: S.nowIso(),
        }
      : null
    const playId = S.nextId()
    if (firstEpisode) firstEpisode.play = playId
    const play: Play = {
      id: playId, title: body.title, synopsis: body.synopsis ?? '', genre: body.genre ?? '', total_episodes: totalEpisodes,
      status: 'DRAFT', audit_mode: auditMode, redo_granularity: body.redo_granularity, consistency_mode: body.consistency_mode,
      // 与后端一致：不带时缺省 {}，带了原样落库
      gen_params: genParams,
      agent_config: cfg ? { id: cfg.id, name: cfg.name, description: cfg.description } : null,
      created_by: 1,
      members: [{ user: 1, username: me.username, role: 'owner', accepted_at: S.nowIso() }],
      thumbnail_url: '', episodes: firstEpisode ? [firstEpisode] : [], characters: [],
      created_at: S.nowIso(), updated_at: S.nowIso(),
    }
    S.db.plays.unshift(play)
    return play
  },
  '(?:PUT|PATCH) /plays/(\\d+)/': ({ params, body }) => {
    const p = S.findPlay(+params[0])
    const { status, agent_config_id, ...rest } = body
    Object.assign(p, rest, { updated_at: S.nowIso() })
    if (agent_config_id !== undefined) {
      const cfg = S.db.agentConfigs.find((a) => a.id === agent_config_id)
      p.agent_config = cfg ? { id: cfg.id, name: cfg.name, description: cfg.description } : null
    }
    if (status && status !== p.status) S.setStatus(p, status)
    return p
  },
  'DELETE /plays/(\\d+)/': ({ params }) => {
    clearFlowForPlay(+params[0])
    S.db.plays = S.db.plays.filter((p) => p.id !== +params[0])
    return null
  },
  // 与真实后端对齐的显式启动入口（status 对客户端只读，PATCH status 无效）
  'POST /plays/(\\d+)/start/': ({ params }) => {
    const p = S.findPlay(+params[0])
    if (!p.episodes.length) throw S.httpError(400, { detail: '短剧没有分集，无法启动；请先补齐分集' })
    if (p.status !== 'DRAFT') throw S.httpError(409, { detail: `短剧当前状态为 ${p.status}，只有草稿可启动` })
    S.setStatus(p, 'OUTLINING')
    return p
  },
  'POST /plays/(\\d+)/approve/': ({ params, body }) => {
    const p = S.findPlay(+params[0])
    if (!body.review_point) throw S.httpError(400, { detail: 'review_point 必填' })
    if (p.status.startsWith('PAUSED_AT_')) S.setStatus(p, S.RESUME[body.review_point] ?? p.status)
    return p
  },
  'POST /plays/(\\d+)/reject/': ({ params, body }) => {
    const p = S.findPlay(+params[0])
    if (!body.review_point) throw S.httpError(400, { detail: 'review_point 必填' })
    S.setStatus(p, S.REJECT_BACK[body.review_point] ?? p.status)
    return p
  },
  'POST /plays/(\\d+)/redo/': ({ params, body }) => {
    const p = S.findPlay(+params[0])
    if (!body.granularity || !body.target_id) throw S.httpError(400, { detail: 'granularity 和 target_id 必填' })
    S.assetsOf(p).forEach((a) => {
      const hit = body.granularity === 'SHOT' ? a.shot === body.target_id : body.granularity === 'SCENE' ? a.scene === body.target_id : a.episode === body.target_id
      if (hit && a.status === 'READY') a.status = 'SUPERSEDED'
    })
    if (p.status === 'COMPLETED') S.setStatus(p, 'ASSET_GEN')
    return p
  },
  'POST /plays/(\\d+)/publish/': ({ params }) => {
    const p = S.findPlay(+params[0])
    const left = p.episodes.filter((e) => e.status !== 'COMPLETED').length
    if (!p.episodes.length) throw S.httpError(400, { detail: '短剧没有分集，无法发布' })
    if (left) throw S.httpError(400, { detail: `有 ${left} 集未完成，无法发布` })
    S.setStatus(p, 'PUBLISHED')
    return { publication_ids: p.episodes.map((e) => e.id), play_status: 'PUBLISHED' }
  },

  // ---- 本地工作台：保存版本 / 导出 ZIP / 导入预检与确认 / 清理缓存 ----
  'POST /plays/(\\d+)/save/': ({ params }) => {
    const play = S.findPlay(+params[0])
    if (!writablePlay(play)) throw S.httpError(403, { detail: '无权保存该短剧' })
    const prev = saveCache.get(play.id)
    const episodes: Record<number, { digest: string; version: number }> = {}
    const episodeVersions = play.episodes.map((ep) => {
      const digest = digestOf({ title: ep.title, synopsis: ep.synopsis, scenes: ep.scenes })
      const old = prev?.episodes[ep.id]
      const created = !old || old.digest !== digest
      const version = old ? old.version + (created ? 1 : 0) : 1
      episodes[ep.id] = { digest, version }
      return { episode_number: ep.episode_number, version, created }
    })
    const charactersDigest = digestOf(play.characters)
    const characterVersions = prev?.charactersDigest === charactersDigest ? 0 : play.characters.length
    saveCache.set(play.id, { episodes, charactersDigest })
    return {
      saved: true,
      manifest_digest: `sha256:${digestOf({ play: play.id, episodes: Object.values(episodes), char: charactersDigest })}`,
      episode_versions: episodeVersions,
      character_versions: characterVersions,
    }
  },
  'POST /plays/(\\d+)/export/': ({ params }) => {
    const play = S.findPlay(+params[0])
    if (!writablePlay(play)) throw S.httpError(403, { detail: '无权导出该短剧' })
    const assets = S.assetsOf(play).filter((a) => a.status === 'READY')
    const remote = assets.filter((a) => typeof a.metadata.remote_url === 'string').length
    const body = `mock project export\n${play.title}\n${assets.length} assets\n`
    const excluded = ['agent_sessions', 'proposal_history', 'play_scoped_skills', 'evaluation_metrics', 'agent_communications', 'cache', 'logs', 'credentials']
    return S.mockResponse(new Blob([body], { type: 'application/zip' }), {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="project-${play.id}.zip"`,
      'x-export-excluded': excluded.join(','),
      'x-export-packed-assets': String(assets.length),
      'x-export-skipped-remote': String(remote),
    })
  },
  'POST /plays/import-precheck/': ({ body }) => precheckFile(body).report,
  'POST /plays/import-confirm/': ({ body }) => {
    const { report } = precheckFile(body)
    if (importedProjectUuids.has(report.project_uuid)) {
      throw S.httpError(409, { detail: '该项目已存在（同 project_uuid），不会覆盖既有项目' })
    }
    importedProjectUuids.add(report.project_uuid)
    const playId = S.nextId()
    const episodes: Play['episodes'] = Array.from({ length: report.episodes }, (_, i) => ({
      id: S.nextId(), play: playId, episode_number: i + 1, title: `第${i + 1}集`, synopsis: '',
      status: 'PENDING', duration_seconds: 0, video_url: '', current_video_asset: null,
      scenes: [], subtitle_tracks: [], created_at: S.nowIso(), updated_at: S.nowIso(),
    }))
    const play: Play = {
      id: playId, title: report.title, synopsis: '从项目包导入', genre: '', total_episodes: report.episodes,
      status: 'DRAFT', audit_mode: 'KEY_CHECKPOINTS', redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
      gen_params: {}, agent_config: null, created_by: mockUser().id,
      members: [{ user: mockUser().id, username: mockUser().username, role: 'owner', accepted_at: S.nowIso() }],
      thumbnail_url: '', episodes, characters: seed.mkCharacters(playId).slice(0, report.characters),
      created_at: S.nowIso(), updated_at: S.nowIso(),
    }
    S.db.plays.unshift(play)
    return {
      play_id: playId,
      project_uuid: report.project_uuid,
      title: report.title,
      episodes: report.episodes,
      characters: play.characters.length,
      assets_local: report.assets - 2,
      assets_remote: 2,
    }
  },
  'POST /plays/(\\d+)/clear-cache/': ({ params, body }) => {
    const play = S.findPlay(+params[0])
    if (!canManagePlay(play)) throw S.httpError(403, { detail: '仅项目所有者可清理缓存' })
    if ((body?.target ?? 'cache') !== 'cache') throw S.httpError(400, { detail: 'target 仅支持 cache' })
    const already = cacheCleared.get(play.id)
    cacheCleared.set(play.id, true)
    return { cleared: 'cache', files_removed: already ? 0 : 4, bytes_freed: already ? 0 : 8_388_608 }
  },

  // ---- 冻结闸（4003）：后端 PlayFrozenError 语义——生成/重做/发布等写操作全部拦截 ----
  // 声明在 routes 对象内部靠 key 覆盖（后定义的同名 key 覆盖前面的），实现见 freezeGateRoutes

  // ---- 剧内成员与邀请（邀请接受制；对齐 apps/creation/views/play.py）----
  // mock 语义：当前登录用户恒为 me（id=1）；「对方接受邀请」在 mock 中即时模拟为 user 2 加入
  'GET /plays/(\\d+)/members/': ({ params }) => {
    const play = S.findPlay(+params[0])
    return { data: play.members }
  },
  'POST /plays/(\\d+)/invite/': ({ params, body }) => {
    const playId = +params[0]
    const play = S.findPlay(playId)
    const role = body?.role
    if (role !== 'editor' && role !== 'viewer') throw S.httpError(400, { role: '邀请角色仅支持 editor / viewer' })
    const ids: number[] = Array.isArray(body?.user_ids) ? body.user_ids : []
    if (!ids.length || ids.some((i) => !Number.isInteger(i) || i <= 0)) throw S.httpError(400, { user_ids: 'user_ids 须为非空正整数列表' })
    // mock 全部用户存在，保留 ID 999 演示「用户不存在」
    const missing = ids.filter((id) => id === 999)
    if (missing.length) throw S.httpError(400, { user_ids: `用户不存在: [${missing.join(', ')}]` })
    const targets = [...new Set(ids.filter((id) => id !== play.created_by))]
    if (!targets.length) throw S.httpError(400, { user_ids: '没有可邀请的用户' })
    if (play.members.length >= MEMBER_LIMIT) throw S.httpError(429, { detail: `成员数已达上限（${MEMBER_LIMIT}）` })
    const expiresAt = new Date(mockNow() + 7 * 86400_000).toISOString()
    const rows = targets.map((invitee) => {
      // 同一 (play, invitee) 待接受邀请重复提交 = 刷新角色与过期时间（后端 get_or_create）
      const existing = invitations.find((i) => i.play === playId && i.invitee === invitee && !i.expired)
      const inv = existing
        ? { ...existing, role, expires_at: expiresAt }
        : { id: S.nextId(), play: playId, play_title: play.title, role, invitee, created_at: S.nowIso(), expires_at: expiresAt, expired: false }
      invitations = [...invitations.filter((i) => i.id !== inv.id), inv]
      return inv
    })
    return { detail: '邀请已发送，待对方接受', invitations: rows.map((i) => ({ id: i.id, invitee: i.invitee, role: i.role, status: 'pending', expires_at: i.expires_at })) }
  },
  'POST /plays/(\\d+)/members/remove/': ({ params, body }) => {
    const play = S.findPlay(+params[0])
    const ids: number[] = Array.isArray(body?.user_ids) ? body.user_ids : []
    if (!ids.length || ids.some((i) => !Number.isInteger(i) || i <= 0)) throw S.httpError(400, { user_ids: 'user_ids 须为非空正整数列表' })
    if (ids.includes(play.created_by ?? -1)) throw S.httpError(400, { user_ids: '属主不能被移除，请走转让流程' })
    const before = play.members
    play.members = before.filter((m) => !ids.includes(m.user) || m.role === 'owner')
    const removed = before.filter((m) => ids.includes(m.user) && m.role !== 'owner').map((m) => m.user)
    return { detail: '已移除', removed }
  },
  'GET /plays/invitations/': () => ({
    data: invitations
      // 当前用户是 me(id=1)；mock 把所有 PENDING 邀请视为发给 me 的（单用户演示形态）
      .map((i) => ({ id: i.id, play: i.play, play_title: i.play_title, role: i.role, created_at: i.created_at, expires_at: i.expires_at, expired: new Date(i.expires_at).getTime() < mockNow() })),
  }),
  'POST /plays/invitations/accept/': ({ body }) => {
    const inv = invitations.find((i) => i.id === body?.invitation_id)
    if (!inv) throw S.httpError(404, { detail: '邀请不存在' })
    if (new Date(inv.expires_at).getTime() < mockNow()) throw S.httpError(409, { detail: '邀请已过期' })
    invitations = invitations.filter((i) => i.id !== inv.id)
    const play = S.findPlay(inv.play)
    // mock 单登录用户是 me(=1, owner)；「接受」模拟被邀人（invitee，缺省 2）加入，
    // 而不是把 me 再塞进成员表——me 已经是 owner，重复行会被去重导致演示失效
    const invitee = inv.invitee ?? 2
    const inviteeName = `user${invitee}`
    if (inv.role === 'owner') {
      // 接受转让：接受人成 owner，原属主降为 editor（后端 _accept_transfer 同构）
      const oldOwner = play.created_by
      play.members = play.members.map((m) => (m.user === oldOwner ? { ...m, role: 'editor' as const } : m))
      play.members = [...play.members.filter((m) => m.user !== invitee), { user: invitee, username: inviteeName, role: 'owner' as const, accepted_at: S.nowIso() }]
      play.created_by = invitee
      return { detail: '已接受转让', play: inv.play, role: 'owner' }
    }
    play.members = [...play.members.filter((m) => m.user !== invitee), { user: invitee, username: inviteeName, role: inv.role, accepted_at: S.nowIso() }]
    return { detail: '已加入', play: inv.play, role: inv.role }
  },
  'POST /plays/(\\d+)/transfer-ownership/': ({ params, body }) => {
    const play = S.findPlay(+params[0])
    const toUser = body?.to_user
    if (typeof toUser !== 'number' || !Number.isInteger(toUser)) throw S.httpError(400, { to_user: 'to_user 必填（用户 ID）' })
    if (toUser === play.created_by) throw S.httpError(400, { to_user: '不能转让给自己' })
    if (!play.members.some((m) => m.user === toUser && m.role === 'editor')) throw S.httpError(400, { detail: '只能转让给现有 active editor 成员' })
    // 同剧换人自动撤销旧转让请求（后端语义）
    invitations = invitations.filter((i) => !(i.play === play.id && i.role === 'owner'))
    const inv = { id: S.nextId(), play: play.id, play_title: play.title, role: 'owner' as const, invitee: toUser, created_at: S.nowIso(), expires_at: new Date(mockNow() + 7 * 86400_000).toISOString(), expired: false }
    invitations = [...invitations, inv]
    return { detail: '转让请求已发送，待对方接受', invitation_id: inv.id }
  },

  // ---- 平台管理员审核通道（GET review / POST freeze|unfreeze；每次写审计——mock 无审计表，注释登记语义）----
  'GET /admin/plays/(\\d+)/review/': ({ params }) => {
    const p = S.findPlay(+params[0])
    return {
      id: p.id, title: p.title, genre: p.genre, synopsis: p.synopsis, status: p.status,
      created_by: p.created_by, frozen_reason: frozen[p.id] ?? '', audit_mode: p.audit_mode,
      created_at: p.created_at, updated_at: p.updated_at,
      episodes: p.episodes.map((e) => ({ id: e.id, episode_number: e.episode_number, title: e.title, status: e.status, duration_seconds: e.duration_seconds })),
      scene_count: p.episodes.reduce((n, e) => n + e.scenes.length, 0),
      assets: S.assetsOf(p).slice(0, 200).map((a) => ({ id: a.id, asset_type: a.asset_type, status: a.status })),
      recent_tasks: S.tasksOf(p).slice(0, 50).map((t) => ({ id: t.id, task_type: t.task_type, status: t.status, created_at: t.created_at })),
    }
  },
  'POST /admin/plays/(\\d+)/freeze/': ({ params, body }) => {
    const p = S.findPlay(+params[0])
    const reason = String(body?.reason ?? '').trim()
    if (!reason) throw S.httpError(400, { detail: '冻结必须填写原因（属主可见）' })
    frozen[p.id] = reason
    return { detail: '已冻结', frozen_reason: reason }
  },
  'POST /admin/plays/(\\d+)/unfreeze/': ({ params }) => {
    const p = S.findPlay(+params[0])
    delete frozen[p.id]
    return { detail: '已解冻' }
  },

  // ---- 生产树 ----
  'POST /episodes/': ({ body }) => {
    const p = S.findPlay(body.play)
    if (p.episodes.some((e) => e.episode_number === body.episode_number)) throw S.httpError(400, { non_field_errors: ['字段 play, episode_number 必须能构成唯一集合。'] })
    const ep = { id: S.nextId(), status: 'PENDING', duration_seconds: 0, video_url: '', current_video_asset: null, scenes: [], subtitle_tracks: [], created_at: S.nowIso(), updated_at: S.nowIso(), ...body }
    p.episodes.push(ep)
    p.episodes.sort((a, b) => a.episode_number - b.episode_number)
    return ep
  },
  '(?:PUT|PATCH) /(episodes|scenes|shots)/(\\d+)/': ({ params, body }) => Object.assign(S.locate(params[0], +params[1]).target, body, { updated_at: S.nowIso() }),
  'POST /characters/': ({ body }) => {
    const p = S.findPlay(body.play)
    const { voice_profile_id, ...rest } = body
    const c = { id: S.nextId(), reference_image: null, lora_model_id: '', created_at: S.nowIso(), updated_at: S.nowIso(), ...rest, voice_profile: S.db.voices.find((v) => v.id === voice_profile_id) ?? null }
    p.characters.push(c)
    return c
  },
  '(?:PUT|PATCH) /characters/(\\d+)/': ({ params, body }) => {
    const { target } = S.locate('characters', +params[0])
    const { voice_profile_id, ...rest } = body
    Object.assign(target, rest)
    if (voice_profile_id !== undefined) target.voice_profile = S.db.voices.find((v) => v.id === voice_profile_id) ?? null
    return target
  },
  'DELETE /characters/(\\d+)/': ({ params }) => {
    const { play } = S.locate('characters', +params[0])
    play.characters = play.characters.filter((c: { id: number }) => c.id !== +params[0])
    return null
  },
  'GET /assets/': ({ query }) => S.paginate(S.db.plays.flatMap((p) => S.assetsOf(p)), query),
  'GET /assets/(\\d+)/': ({ params }) => {
    const found = findAsset(+params[0])
    if (!found) throw S.httpError(404, { detail: '未找到。' })
    return found.asset
  },
  'PATCH /assets/(\\d+)/': ({ params, body }) => {
    const a = S.db.plays.flatMap((p) => S.assetsOf(p)).find((x) => x.id === +params[0])
    if (!a) throw S.httpError(404, { detail: '未找到。' })
    return Object.assign(a, body)
  },
  // 资产版本对比：无 against → 同位置版本清单；有 against → 字段级 diff
  'GET /assets/(\\d+)/compare/': ({ params, query }) => {
    const found = findAsset(+params[0])
    if (!found) throw S.httpError(404, { detail: '未找到。' })
    const { play, asset } = found
    const versions = S.assetsOf(play).filter((a) => samePosition(a, asset)).sort((a, b) => a.version - b.version)
    const against = query.against == null ? undefined : Number(query.against)
    if (against == null || Number.isNaN(against)) {
      return {
        asset_id: asset.id,
        asset_type: asset.asset_type,
        versions: versions.map((a) => ({
          id: a.id, version: a.version, status: a.status, cost: a.cost,
          created_at: a.created_at, artifact_url: a.artifact_url, prompt: a.prompt,
        })),
      }
    }
    const target = findAsset(against)
    if (!target) throw S.httpError(404, { detail: `对比目标 ${against} 不存在` })
    if (target.play.id !== play.id || !samePosition(target.asset, asset)) {
      throw S.httpError(400, { detail: '对比目标与该资产不在同一目标位置' })
    }
    const other = target.asset
    const fields = ['artifact_url', 'prompt', 'ai_model', 'parameters', 'metadata', 'cost'] as const
    const fieldDiffs = fields
      .filter((field) => JSON.stringify(other[field]) !== JSON.stringify(asset[field]))
      .map((field) => ({ field, old: other[field], new: asset[field], change: 'modified' }))
    return {
      identical: fieldDiffs.length === 0,
      version_a: other.version, version_b: asset.version,
      asset_a: other.id, asset_b: asset.id,
      asset_type: asset.asset_type,
      status_a: other.status, status_b: asset.status,
      cost_a: other.cost, cost_b: asset.cost,
      cost_delta: (Number(asset.cost) - Number(other.cost)).toFixed(6),
      created_at_a: other.created_at, created_at_b: asset.created_at,
      field_diffs: fieldDiffs,
    }
  },
  // 低分辨率预览草稿图（ENABLE_ASSET_PREVIEW 关闭时 404；同镜头进行中 409）
  'POST /assets/preview-generate/': ({ body }) => {
    if (!previewEnabled()) throw S.httpError(404, { detail: '资产预览生成未启用' })
    const shotId = Number(body?.shot_id)
    if (!shotId) throw S.httpError(400, { detail: 'shot_id 必填' })
    const found = findShot(shotId)
    if (!found) throw S.httpError(404, { detail: '镜头不存在' })
    const { play, episode, scene, shot } = found
    if (!writablePlay(play)) throw S.httpError(403, { detail: '无权修改该短剧' })
    if (frozen[play.id]) throw frozenError(play)
    const active = S.tasksOf(play).some(
      (t) => ACTIVE_TASK.includes(t.status) && t.task_type === 'IMAGE_GEN' &&
        (t.shot === shotId || t.input_summary?.preview_of_shot === shotId),
    )
    if (active) throw S.httpError(409, { detail: '该镜头已有进行中的预览任务' })
    const record = pushTask(play, 'IMAGE_GEN', {
      episode: episode.id, scene: scene.id, shot: shot.id,
      input_summary: { preview_of_shot: shot.id },
    })
    window.setTimeout(() => {
      if (record.status !== 'RUNNING') return
      const assets = S.assetsOf(play)
      const version = Math.max(
        0,
        ...assets.filter((a) => a.metadata.preview_of_shot === shot.id).map((a) => a.version),
      ) + 1
      const preview: Asset = {
        id: S.nextId(), play: play.id, episode: null, scene: null, shot: null, character: null,
        asset_type: 'IMAGE', version, status: 'READY', artifact_url: '', thumbnail_url: '',
        metadata: {
          preview: true, preview_of_shot: shot.id, preview_size: '512x896',
          media_validated: false, cost_basis: 'preview_low_res',
        },
        ai_provider: 6, ai_model: '',
        parameters: { size: '512x896', quality: 'low' },
        prompt: shot.visual_prompt, cost: '0.020000', depends_on: [],
        created_at: S.nowIso(), updated_at: S.nowIso(),
      }
      assets.push(preview)
      record.status = 'SUCCESS'
      record.asset = preview.id
      record.output_summary = { asset_id: preview.id, preview: true, preview_of_shot: shot.id }
      record.completed_at = record.updated_at = S.nowIso()
    }, 1200)
    return { task_record_id: record.id, shot_id: shot.id, preview: true }
  },
  // 智能批量生成：逐镜头逐类型走既有守卫，三桶聚合
  'POST /plays/(\\d+)/batch-generate/': ({ params, body }) => {
    const play = S.findPlay(+params[0])
    if (!writablePlay(play)) throw S.httpError(403, { detail: '无权修改该短剧' })
    if (frozen[play.id]) throw frozenError(play)
    const scope = body?.scope
    const targetId = Number(body?.target_id)
    if (!targetId) throw S.httpError(400, { detail: 'target_id 必填' })
    let shots: Play['episodes'][number]['scenes'][number]['shots'] = []
    if (scope === 'scene') {
      const scene = play.episodes.flatMap((e) => e.scenes).find((s) => s.id === targetId)
      if (!scene) throw S.httpError(400, { detail: `场景 ${targetId} 不存在或不属于该剧` })
      shots = scene.shots
    } else if (scope === 'episode') {
      const episode = play.episodes.find((e) => e.id === targetId)
      if (!episode) throw S.httpError(400, { detail: `分集 ${targetId} 不存在或不属于该剧` })
      shots = episode.scenes.flatMap((s) => s.shots)
    } else {
      throw S.httpError(400, { detail: `未知 scope: ${scope}（支持 scene | episode）` })
    }
    const rawTypes = body?.asset_types == null ? ['IMAGE', 'AUDIO'] : ([] as string[]).concat(body.asset_types)
    const unknown = rawTypes.filter((t) => !['IMAGE', 'AUDIO'].includes(t))
    if (unknown.length) throw S.httpError(400, { detail: `asset_types 仅支持 IMAGE/AUDIO，收到: ${unknown.join(', ')}` })
    if (!rawTypes.length) throw S.httpError(400, { detail: 'asset_types 不能为空' })
    const types = ['IMAGE', 'AUDIO'].filter((t) => rawTypes.includes(t))

    const dispatched: Record<string, unknown>[] = []
    const reused: Record<string, unknown>[] = []
    const skipped: Record<string, unknown>[] = []
    for (const shot of shots) {
      for (const assetType of types) {
        const entry = { shot_id: shot.id, asset_type: assetType }
        const assets = S.assetsOf(play)
        if (assets.some((a) => a.shot === shot.id && a.asset_type === assetType && a.status === 'READY')) {
          reused.push({ ...entry, reason: 'already_ready' })
          continue
        }
        if (assetType === 'AUDIO' && !(shot.dialogue ?? '').trim()) {
          skipped.push({ ...entry, reason: 'no_dialogue' })
          continue
        }
        const taskType = assetType === 'IMAGE' ? 'IMAGE_GEN' : 'TTS_GEN'
        if (S.tasksOf(play).some((t) => ACTIVE_TASK.includes(t.status) && t.task_type === taskType && t.shot === shot.id)) {
          skipped.push({ ...entry, reason: 'in_progress' })
          continue
        }
        try {
          billingReject('render')
        } catch (e) {
          const data = (e as { data?: { detail?: string } }).data ?? {}
          const failed = pushTask(play, taskType, {
            episode: play.episodes.find((ep) => ep.scenes.some((s) => s.shots.includes(shot)))?.id ?? null,
            scene: shot.scene, shot: shot.id,
            status: 'FAILED', error_message: data.detail ?? '计费闸拒绝',
            completed_at: S.nowIso(),
          })
          skipped.push({ ...entry, reason: 'billing_gate', task_record_id: failed.id, error: failed.error_message })
          continue
        }
        const episode = play.episodes.find((ep) => ep.scenes.some((s) => s.shots.includes(shot)))
        const record = pushTask(play, taskType, {
          episode: episode?.id ?? null, scene: shot.scene, shot: shot.id,
          input_summary: { batch: true, asset_type: assetType },
        })
        dispatched.push({ ...entry, task_record_id: record.id })
        window.setTimeout(() => {
          if (record.status !== 'RUNNING') return
          record.status = 'SUCCESS'
          record.completed_at = record.updated_at = S.nowIso()
        }, 1500)
      }
    }
    return {
      dispatched, reused, skipped,
      summary: {
        dispatched: dispatched.length,
        reused: reused.length,
        skipped: skipped.length,
        shot_count: shots.length,
      },
    }
  },
  // 成片/预览鉴权下载（?version= 仅 VIDEO，历史版本允许 SUPERSEDED；REMOTE 无对象 410）
  'GET /assets/(\\d+)/download/': ({ params, query }) => {
    const found = findAsset(+params[0])
    if (!found || !canReadPlay(found.play)) throw S.httpError(404, { detail: '未找到。' })
    let { asset } = found
    const version = query.version == null ? undefined : Number(query.version)
    if (version !== undefined) {
      if (!Number.isInteger(version) || version <= 0) throw S.httpError(400, { detail: 'version 须为正整数' })
      if (asset.asset_type !== 'VIDEO') throw S.httpError(400, { detail: '仅 VIDEO 支持指定历史版本' })
      const target = S.assetsOf(found.play).find(
        (a) => a.asset_type === 'VIDEO' && a.episode === asset.episode && a.version === version &&
          (a.status === 'READY' || a.status === 'SUPERSEDED'),
      )
      if (!target) throw S.httpError(404, { detail: `VIDEO v${version} 不存在或未就绪` })
      asset = target
    } else if (asset.status !== 'READY') {
      throw S.httpError(410, { detail: '产物未就绪', reason: 'not_ready' })
    }
    if (asset.metadata.remote_no_object) throw S.httpError(410, { detail: '远程资产没有受控副本，无法下载', reason: 'remote_no_object' })
    if (asset.asset_type !== 'VIDEO' && asset.asset_type !== 'PREVIEW') {
      throw S.httpError(400, { detail: '仅成片/预览支持下载' })
    }
    const isPreview = asset.asset_type === 'PREVIEW'
    const blob = new Blob([`mock ${isPreview ? 'preview' : 'video'} asset ${asset.id} v${asset.version}`], {
      type: 'video/mp4',
    })
    return S.mockResponse(blob, {
      'content-type': 'video/mp4',
      'content-disposition': `attachment; filename="${isPreview ? 'preview' : 'video'}-${asset.episode ?? 'x'}-v${asset.version}.mp4"`,
      ...(isPreview ? { 'x-artifact-kind': 'preview' } : {}),
    })
  },
  'GET /task-records/': ({ query }) => S.paginate(S.db.plays.flatMap((p) => S.tasksOf(p)).sort((a, b) => b.created_at.localeCompare(a.created_at)), query),

  // ---- 本地工作台任务动作：取消 / 失败重派 / 崩溃恢复 ----
  'POST /task-records/(\\d+)/cancel/': ({ params }) => {
    const found = findTaskRecord(+params[0])
    if (!found) throw S.httpError(404, { detail: '未找到。' })
    if (!writablePlay(found.play)) throw S.httpError(403, { detail: '无权操作该短剧的任务' })
    if (found.task.status === 'SUCCESS' || found.task.status === 'CANCELLED') {
      throw S.httpError(400, { detail: `任务已终态（${found.task.status}），无需取消` })
    }
    found.task.status = 'CANCELLED'
    found.task.completed_at = found.task.updated_at = S.nowIso()
    return { cancelled: true, task_id: found.task.id }
  },
  'POST /task-records/(\\d+)/retry-failed/': ({ params }) => {
    const found = findTaskRecord(+params[0])
    if (!found) throw S.httpError(404, { detail: '未找到。' })
    if (!writablePlay(found.play)) throw S.httpError(403, { detail: '无权操作该短剧的任务' })
    if (found.task.status !== 'FAILED') throw S.httpError(400, { detail: `仅失败任务可重派（当前 ${found.task.status}）` })
    const record = pushTask(found.play, found.task.task_type, {
      episode: found.task.episode, scene: found.task.scene, shot: found.task.shot,
      status: 'PENDING', input_summary: { ...found.task.input_summary, retry_of: found.task.id },
      started_at: null,
    })
    window.setTimeout(() => {
      if (record.status !== 'PENDING') return
      record.status = 'SUCCESS'
      record.started_at = S.nowIso()
      record.completed_at = record.updated_at = S.nowIso()
    }, 1800)
    return { retried: true, new_task_id: record.id }
  },
  'POST /task-records/(\\d+)/issue-recovery-token/': ({ params }) => {
    const found = findTaskRecord(+params[0])
    if (!found) throw S.httpError(404, { detail: '未找到。' })
    if (!writablePlay(found.play)) throw S.httpError(403, { detail: '无权操作该短剧的任务' })
    if (found.task.status !== 'RECOVERY_REQUIRED') throw S.httpError(400, { detail: '仅待恢复确认的任务可签发恢复令牌' })
    const existing = recoveryTokens.get(found.task.id)
    if (existing && existing.expiresAt > mockNow()) {
      throw S.httpError(400, { detail: '恢复令牌已签发且未过期，请使用既有令牌确认' })
    }
    const token = `mock-recovery-${found.task.id}-${S.nextId()}`
    const expiresAt = mockNow() + 24 * 3600_000
    recoveryTokens.set(found.task.id, { token, expiresAt })
    return {
      task_record_id: found.task.id,
      recovery_token: token,
      expires_at: new Date(expiresAt).toISOString(),
      disclosure: [{ kind: 'paid_request', note: '付费请求已受理但产物未落库；确认重试将创建新执行重新生成' }],
    }
  },
  'POST /task-records/(\\d+)/confirm-recovery/': ({ params, body }) => {
    const found = findTaskRecord(+params[0])
    if (!found) throw S.httpError(404, { detail: '未找到。' })
    if (!writablePlay(found.play)) throw S.httpError(403, { detail: '无权操作该短剧的任务' })
    const token = String(body?.recovery_token ?? '')
    const issued = recoveryTokens.get(found.task.id)
    if (!token) throw S.httpError(400, { detail: '缺少恢复令牌' })
    if (!issued || issued.expiresAt <= mockNow()) throw S.httpError(400, { detail: '恢复令牌缺失或已过期，请重新发起恢复' })
    if (issued.token !== token) throw S.httpError(400, { detail: '恢复令牌不匹配' })
    recoveryTokens.delete(found.task.id)
    found.task.status = 'FAILED'
    found.task.error_message = '已确认恢复：创建关联新执行重试（原付费请求已受理）'
    found.task.completed_at = found.task.updated_at = S.nowIso()
    const record = pushTask(found.play, found.task.task_type, {
      episode: found.task.episode, scene: found.task.scene, shot: found.task.shot,
      status: 'PENDING', input_summary: { ...found.task.input_summary, recovery_of: found.task.id },
      started_at: null,
    })
    window.setTimeout(() => {
      if (record.status !== 'PENDING') return
      record.status = 'SUCCESS'
      record.started_at = S.nowIso()
      record.completed_at = record.updated_at = S.nowIso()
    }, 1800)
    return {
      recovered: true,
      original_record_id: found.task.id,
      new_record_id: record.id,
      new_execution_uuid: `mock-exec-${record.id}`,
      disclosure: [{ kind: 'paid_request', note: '付费请求已受理但产物未落库；确认重试将创建新执行重新生成' }],
    }
  },

  // ---- 素材库 / 声线 / AI 配置 ----
  ...S.crud(() => S.db.library, (l) => (S.db.library = l), '/asset-library'),
  ...S.crud(() => S.db.voices, (l) => (S.db.voices = l), '/voice-profiles'),
  ...S.crud(() => S.db.providers, (l) => (S.db.providers = l), '/ai-providers', (b, old) => ({ models: [], ...old, ...b, api_key_encrypted: '' })),
  // 覆盖 crud 的供应商读写：普通用户只看到 platform + 自己的 custom；只能改自己的 custom
  'GET /ai-providers/': ({ query }) =>
    S.paginate(S.db.providers.filter(providerVisibleTo).map(publicProvider), query),
  'POST /ai-providers/': ({ body }) => {
    const errors: Record<string, string[]> = {}
    // 与后端一致：普通用户提交 platform（或省略，默认 platform）→ 400；自定义行强制 created_by=自己
    const visibility = body?.visibility ?? 'platform'
    if (visibility === 'platform' && !mockIsAdmin()) errors.visibility = ['platform 行仅平台管理员可创建/修改。']
    if (visibility === 'custom' && body?.api_key_encrypted) errors.api_key_encrypted = ['custom 行不携带平台 Key；请使用 UserProviderCredential。']
    if (visibility === 'custom' && typeof body?.base_url === 'string' && !/^https:\/\//i.test(body.base_url)) {
      errors.base_url = ['custom 行仅允许 https 公网地址（http 与内网均不允许）。']
    }
    if (Object.keys(errors).length) throw providerValidationError(errors)
    const provider = {
      models: [],
      api_key_encrypted: '',
      ...body,
      id: S.nextId(),
      visibility,
      created_by: visibility === 'custom' ? mockUser().id : null,
      has_key: visibility === 'platform' ? Boolean(body?.api_key_encrypted) : false,
      created_at: S.nowIso(),
    }
    S.db.providers.push(provider)
    return publicProvider(provider)
  },
  '(?:PUT|PATCH) /ai-providers/(\\d+)/': ({ params, body }) => {
    const index = S.db.providers.findIndex((p) => p.id === Number(params[0]))
    if (index < 0) throw S.httpError(404, { detail: '未找到。' })
    const old = S.db.providers[index]
    if (!mockIsAdmin() && (old.visibility !== 'custom' || old.created_by !== mockUser().id)) {
      throw S.httpError(403, { detail: '仅可管理自己创建的 custom 供应商；platform 行由平台管理员维护。' })
    }
    const visibility = old.visibility
    const errors: Record<string, string[]> = {}
    if (visibility === 'custom' && body?.api_key_encrypted) errors.api_key_encrypted = ['custom 行不携带平台 Key；请使用 UserProviderCredential。']
    const baseUrl = body?.base_url ?? old.base_url
    if (visibility === 'custom' && typeof baseUrl === 'string' && !/^https:\/\//i.test(baseUrl)) {
      errors.base_url = ['custom 行仅允许 https 公网地址（http 与内网均不允许）。']
    }
    if (Object.keys(errors).length) throw providerValidationError(errors)
    const next = { ...old, ...body, api_key_encrypted: '' }
    if (body?.api_key_encrypted) next.has_key = true
    S.db.providers[index] = next
    return publicProvider(next)
  },
  'DELETE /ai-providers/(\\d+)/': ({ params }) => {
    const provider = S.db.providers.find((p) => p.id === Number(params[0]))
    if (!provider) throw S.httpError(404, { detail: '未找到。' })
    if (!mockIsAdmin() && (provider.visibility !== 'custom' || provider.created_by !== mockUser().id)) {
      throw S.httpError(403, { detail: '仅可管理自己创建的 custom 供应商；platform 行由平台管理员维护。' })
    }
    S.db.providers = S.db.providers.filter((p) => p.id !== provider.id)
    return null
  },
  'POST /agent-configs/(\\d+)/clone/': ({ params }) => {
    const src = S.db.agentConfigs.find((a) => a.id === +params[0])
    if (!src) throw S.httpError(404, { detail: '未找到。' })
    const copy = { ...structuredClone(src), id: S.nextId(), name: `${src.name} (副本)`, is_template: false, created_at: S.nowIso() }
    S.db.agentConfigs.push(copy)
    return copy
  },
  ...S.crud(() => S.db.agentConfigs, (l) => (S.db.agentConfigs = l), '/agent-configs', S.mapAgentConfig),
  'GET /ai-models/': ({ query }) => S.paginate(seed.aiModels, query),
  // 创作可用模型（创作者可读）：与后端 AIModelCreationSerializer 对齐——只返带 gen_params 的模型，
  // 且只含 id / display_name / model_type / capabilities（不含 cost_config / model_name / is_active）
  'GET /ai-models/creation/': ({ query }) => S.paginate(
    seed.aiModels
      .filter((m) => m.capabilities?.gen_params)
      .map((m) => ({ id: m.id, display_name: m.display_name, model_type: m.model_type, capabilities: m.capabilities })),
    query,
  ),
  'GET /distribution-channels/': ({ query }) => S.paginate(seed.channels, query),

  // ---- AI Gateway ----
  'GET /ai-gateway/adapters/': () => ({ count: seed.adapters.length, adapters: seed.adapters }),
  'POST /ai-gateway/providers/(\\d+)/test/': ({ params }) =>
    +params[0] === 5
      ? { success: false, latency_ms: 0, error: '连接超时：熔断器处于 OPEN 状态' }
      : { success: true, latency_ms: MOCK_DETERMINISTIC ? 350 : Math.round(300 + Math.random() * 900), error: null },
  // 供应商模型发现：LLM 标记为实时拉取（live），其余为内置清单（static）；existing 为该供应商已导入的 model_name
  'GET /ai-gateway/providers/(\\d+)/models/': ({ params }) => {
    const p = S.db.providers.find((x) => x.id === +params[0])
    if (!p) throw S.httpError(404, { detail: '供应商不存在。' })
    const isLive = p.provider_type === 'LLM'
    const candidates = MODEL_CATALOG[p.provider_type] ?? []
    const existing = p.models.map((m) => m.model_name)
    return {
      source: isLive ? 'live' : 'static',
      models: candidates
        .filter((name) => !existing.includes(name.toLowerCase()))
        .map((name) => {
          const key = name.toLowerCase()
          return { model_name: key, display_name: name, model_type: p.provider_type, ...(MODEL_CATALOG_META[key] ?? {}) }
        }),
      existing,
    }
  },
  // 批量导入：幂等，已存在的进 skipped；导入的并入供应商 models 以便卡片与 ModelSelector 立即可见
  'POST /ai-gateway/providers/(\\d+)/models/import/': ({ params, body }) => {
    const p = S.db.providers.find((x) => x.id === +params[0])
    if (!p) throw S.httpError(404, { detail: '供应商不存在。' })
    const requested: string[] = body?.model_names ?? []
    const imported: string[] = []
    const skipped: string[] = []
    for (const raw of requested) {
      const name = String(raw).toLowerCase()
      if (p.models.some((m) => m.model_name === name)) { skipped.push(name); continue }
      const meta = MODEL_CATALOG_META[name] ?? {}
      p.models = [...p.models, {
        id: S.nextId(), provider: p.id, model_name: name,
        display_name: String(raw), model_type: p.provider_type,
        capabilities: meta.capabilities ?? {}, cost_config: meta.cost_config ?? {}, is_active: true, created_at: S.nowIso(),
      }]
      imported.push(name)
    }
    return { imported, skipped }
  },
  'GET /ai-gateway/status/': () => {
    const j = (n: number, r = 0.1) =>
      MOCK_DETERMINISTIC ? n : Math.round(n * (1 + (Math.random() - 0.5) * r))
    const row = (id: number, state: string, rate: number, lat: number, rpm: number, maxRpm: number, cc: number, maxCc: number, cost: number) => {
      const p = S.db.providers.find((x) => x.id === id)!
      return { id, name: p.name, type: p.provider_type, state, healthy: state !== 'OPEN', stats: { total_calls: j(400, 0.3), success_rate: rate, avg_latency_ms: j(lat), total_cost: cost }, rate_limit: { current_rpm: j(rpm, 0.5), max_rpm: maxRpm, current_concurrent: cc, max_concurrent: maxCc } }
    }
    const t = (h: number) => mockNow() / 1000 - h * 3600
    return {
      providers: [
        row(1, 'CLOSED', 0.987, 1200, 30, 60, 2, 5, 12.5),
        row(2, 'CLOSED', 0.992, 1850, 8, 60, 1, 5, 45),
        row(4, 'HALF_OPEN', 0.884, 900, 12, 30, 1, 3, 3.2),
        row(5, 'OPEN', 0.72, 8400, 0, 20, 0, 4, 0),
        row(6, 'CLOSED', 0.961, 6200, 15, 20, 3, 4, 28.6),
        row(7, 'CLOSED', 0.935, 42000, 2, 10, 2, 2, 86.4),
      ],
      failover_events_24h: [
        { time: t(0.7), from: 5, to: 6, reason: 'circuit_breaker_open' },
        { time: t(1.8), from: 1, to: 2, reason: 'timeout' },
        { time: t(5), from: 4, to: null, reason: 'rate_limited' },
      ],
    }
  },

  // ---- 数据分析 ----
  'GET /analytics/plays/(\\d+)/cost/': () => ({ total: 128.4, by_type: { LLM: 12.3, TTS: 6.1, IMAGE: 48, VIDEO: 62 } }),
  'GET /analytics/cost/by-provider/': () => [
    { provider: 'DeepSeek', call_count: 500, total_cost: 15, avg_cost: 0.03 },
    { provider: 'OpenAI', call_count: 120, total_cost: 45, avg_cost: 0.375 },
    { provider: 'SD-XL', call_count: 300, total_cost: 0, avg_cost: 0 },
    { provider: 'Flux', call_count: 860, total_cost: 398, avg_cost: 0.4628 },
    { provider: 'CosyVoice', call_count: 2400, total_cost: 42.1, avg_cost: 0.0175 },
    { provider: 'Kling', call_count: 312, total_cost: 624, avg_cost: 2 },
  ],
  'GET /analytics/cost/by-model/': () => [
    { model: 'deepseek-v3', call_count: 500, total_cost: 15, avg_cost: 0.03 },
    { model: 'gpt-4o', call_count: 120, total_cost: 45, avg_cost: 0.375 },
    { model: 'flux.1-dev', call_count: 860, total_cost: 398, avg_cost: 0.4628 },
    { model: 'cosyvoice-2', call_count: 2400, total_cost: 42.1, avg_cost: 0.0175 },
    { model: 'kling-1.6', call_count: 312, total_cost: 624, avg_cost: 2 },
  ],
  'GET /analytics/production/stats/': () => ({ total_plays: 50, completed: 22, published: 8, in_progress: 20, avg_cost_per_play: 125.5, avg_duration_hours: 0 }),
  'GET /analytics/publications/summary/': () => ({ total: 320, published: 250, reviewing: 20, rejected: 30, uploading: 8, pending: 12, by_channel: { douyin: 190, kuaishou: 130 } }),

  // ---- 后端已有的字幕、发布与衍生品（覆盖旧简化演示路由） ----
  ...distributionRoutes,
  // ---- 学习 / 评估 / 剧本版本 ----
  ...learningRoutes,
  // ---- 积分钱包（余额/只追加流水/管理员调整） ----
  ...billingRoutes,
  ...credentialRoutes,
  // ---- 创作助手 ----
  ...assistantRoutes,
  // ---- 工具注册表 / 市场 / 审核 ----
  ...toolRoutes,
  // ---- 创作者五步流程（creator-mvp-flow）----
  ...flowRoutes,
}

// ---- 冻结闸（4003）+ 计费闸：包装生成/重做/发布等写操作路由 ----
// 冻结优先（满足冻结态下先报 4003），随后模拟余额不足 / 每日额度用完。
// 放在 routes 构建后执行（key 覆盖），避免 IIFE 里自引用
for (const act of ['start', 'redo', 'publish']) {
  const key = `POST /plays/(\\d+)/${act}/`
  const original = routes[key]
  if (!original) continue
  routes[key] = (ctx) => {
    if (frozen[+ctx.params[0]]) {
      throw S.httpError(403, { code: 4003, reason: 'play_frozen', detail: `该作品已被平台管理员冻结：${frozen[+ctx.params[0]]}` })
    }
    billingReject('render')
    return original(ctx)
  }
}
