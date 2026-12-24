// 内存 Mock 后端：响应结构与 Django REST 序列化器一致，并模拟流水线推进
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import type { AgentConfig, Asset, Character, Episode, Play, PlayStatus, Scene, Shot, TaskRecord } from '@/types/models'
import * as seed from './seed'
import { MOCK_DETERMINISTIC, mockNowIso, mockRandom } from './deterministic'

/** 请求体 / 查询参数来自任意 JSON，按未知对象边界处理，字段使用处再显式收窄 */
export type MockBody = Record<string, unknown>
export type MockQuery = Record<string, unknown>
export type MockCtx = { params: string[]; body: MockBody; query: MockQuery }
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
type Handler = (ctx: MockCtx) => unknown

const db = {
  plays: structuredClone(seed.plays),
  assets: new Map<number, Asset[]>(),
  tasks: new Map<number, TaskRecord[]>(),
  agentConfigs: structuredClone(seed.agentConfigs),
  providers: structuredClone(seed.aiProviders),
  voices: structuredClone(seed.voiceProfiles),
  library: structuredClone(seed.libraryAssets),
  /** 冻结原因登记表（play id → reason）；flow 与 plays 路由共用 */
  frozen: {} as Record<number, string>,
}
// 启动即回填每个短剧的镜头当前资产指针：GET 短剧详情不经过 assetsOf，
// 若等懒加载才回填，首次进入分集编辑器会把已出图分镜误判为等待中。
for (const p of db.plays) {
  const assets = seed.mkAssets(p)
  seed.linkCurrentShotAssets(p, assets)
  db.assets.set(p.id, assets)
}

let nextId = 5000
const nowIso = () => mockNowIso()

/** DRF PageNumberPagination（PAGE_SIZE=20） */
function paginate<T>(list: T[], query: MockQuery) {
  const page = Number(query.page ?? 1)
  const start = (page - 1) * 20
  return {
    count: list.length,
    next: start + 20 < list.length ? `/api/mock/?page=${page + 1}` : null,
    previous: page > 1 ? `/api/mock/?page=${page - 1}` : null,
    results: list.slice(start, start + 20),
  }
}

function findPlay(id: number) {
  const p = db.plays.find((x) => x.id === id)
  if (!p) throw httpError(404, { detail: '未找到。' })
  return p
}
const assetsOf = (p: Play) => {
  if (!db.assets.has(p.id)) {
    const assets = seed.mkAssets(p)
    seed.linkCurrentShotAssets(p, assets)
    db.assets.set(p.id, assets)
  }
  return db.assets.get(p.id)!
}
const tasksOf = (p: Play) => {
  if (!db.tasks.has(p.id)) db.tasks.set(p.id, seed.mkTasks(p))
  return db.tasks.get(p.id)!
}

/** 状态变化时重建分集进度与资产（模拟后端汇总） */
function setStatus(p: Play, status: PlayStatus) {
  p.status = status
  p.updated_at = nowIso()
  const done = status === 'COMPLETED' || status === 'PUBLISHED' ? p.total_episodes : p.episodes.filter((e) => e.status === 'COMPLETED').length
  if (!p.characters.length && status !== 'DRAFT') p.characters = seed.mkCharacters(p.id)
  const fresh = seed.mkEpisodes(p.id, p.total_episodes, status, done, p.characters)
  // 保留已有分集的 id 与人工编辑内容，只更新状态；缺场景时补齐
  p.episodes = fresh.map((f) => {
    const old = p.episodes.find((e) => e.episode_number === f.episode_number)
    if (!old) return f
    return { ...old, status: f.status, scenes: old.scenes.length ? old.scenes.map((s) => ({ ...s, shots: s.shots.map((sh) => ({ ...sh, status: f.status === 'PENDING' ? 'PENDING' : sh.status === 'PENDING' && ['COMPOSING', 'COMPLETED'].includes(f.status) ? 'READY' : sh.status })) })) : f.scenes.map((s) => ({ ...s, episode: old.id })) }
  })
  db.assets.set(p.id, mergeAssets(db.assets.get(p.id), seed.mkAssets(p)))
  seed.linkCurrentShotAssets(p, db.assets.get(p.id)!)
}

/**
 * 合并资产：保留已有资产（含「修改后通过」的人工编辑与 SUPERSEDED 历史版本），
 * 只为当前没有 READY 资产的位置补一条新版本（版本号在该位置已有最大版本上递增，模拟重做后的再生成）。
 */
function mergeAssets(old: Asset[] | undefined, fresh: Asset[]) {
  if (!old || !fresh.length) return fresh
  const pos = (a: Asset) => `${a.asset_type}:${a.episode}:${a.scene}:${a.shot}`
  const out = [...old]
  for (const f of fresh) {
    const same = old.filter((a) => pos(a) === pos(f))
    if (same.some((a) => a.status === 'READY')) continue
    out.push({ ...f, version: Math.max(0, ...same.map((a) => a.version)) + 1 })
  }
  return out
}

// 每次 GET 详情有一定概率推进一步；KEY_CHECKPOINTS 在大纲/剧本/素材处暂停（与 checkpoints.py 一致）
const FLOW: PlayStatus[] = ['OUTLINING', 'SCRIPTING', 'STORYBOARDING', 'ASSET_GEN', 'COMPOSING', 'COMPLETED']
const PAUSE_AFTER: Partial<Record<PlayStatus, PlayStatus>> = {
  OUTLINING: 'PAUSED_AT_OUTLINE',
  SCRIPTING: 'PAUSED_AT_SCRIPT',
  ASSET_GEN: 'PAUSED_AT_ASSETS',
}
const RESUME: Record<string, PlayStatus> = { OUTLINE: 'SCRIPTING', EPISODE_SCRIPT: 'STORYBOARDING', ASSETS: 'COMPOSING' }
const REJECT_BACK: Record<string, PlayStatus> = { OUTLINE: 'OUTLINING', EPISODE_SCRIPT: 'SCRIPTING', ASSETS: 'ASSET_GEN' }

function tick(p: Play) {
  // 截图回归必须完全可复现：确定性模式下不随机推进剧集状态
  if (MOCK_DETERMINISTIC) return
  if (mockRandom() < 0.6) return
  const i = FLOW.indexOf(p.status)
  if (i < 0 || p.status === 'COMPLETED') return
  const pauseAt = p.audit_mode !== 'NONE' ? PAUSE_AFTER[p.status] : undefined
  const nextStatus = pauseAt ?? FLOW[i + 1]
  if (!nextStatus) return
  setStatus(p, nextStatus)
  const TASK_OF: Partial<Record<PlayStatus, string>> = { OUTLINING: 'OUTLINE', SCRIPTING: 'EPISODE_SCRIPT', STORYBOARDING: 'STORYBOARD', ASSET_GEN: 'IMAGE_GEN', COMPOSING: 'VIDEO_COMPOSE' }
  // 暂停 / 完成状态不派发任务，不能插入运行中的任务
  const taskType = TASK_OF[p.status]
  if (!taskType) return
  tasksOf(p).unshift({
    id: nextId++, play: p.id, episode: p.episodes[0]?.id ?? null, scene: null, shot: null, asset: null,
    task_type: taskType, status: 'RUNNING', ai_provider: null, ai_model: '', celery_task_id: '',
    input_summary: {}, output_summary: {},
    error_message: '', retry_count: 0, cost: '0', started_at: nowIso(), completed_at: null, created_at: nowIso(), updated_at: nowIso(),
  })
}

type Located =
  | { target: Character; play: Play }
  | { target: Episode; play: Play }
  | { target: Scene; play: Play }
  | { target: Shot; play: Play }

/** 在所有短剧的生产树中定位实体（PATCH /episodes|scenes|shots|characters/{id}/） */
function locate(kind: 'characters', id: number): { target: Character; play: Play }
function locate(kind: 'episodes', id: number): { target: Episode; play: Play }
function locate(kind: 'scenes', id: number): { target: Scene; play: Play }
function locate(kind: 'shots', id: number): { target: Shot; play: Play }
function locate(kind: string, id: number): Located
function locate(kind: string, id: number): Located {
  for (const p of db.plays) {
    if (kind === 'characters') {
      const c = p.characters.find((x) => x.id === id)
      if (c) return { target: c, play: p }
    }
    for (const e of p.episodes) {
      if (kind === 'episodes' && e.id === id) return { target: e, play: p }
      for (const s of e.scenes) {
        if (kind === 'scenes' && s.id === id) return { target: s, play: p }
        const sh = s.shots.find((x) => x.id === id)
        if (kind === 'shots' && sh) return { target: sh, play: p }
      }
    }
  }
  throw httpError(404, { detail: '未找到。' })
}

function crud<T extends { id: number }>(
  get: () => T[],
  set: (l: T[]) => void,
  base: string,
  // 默认合并是 mock 通用写边界：请求字段由序列化器契约约定，非法值仍原样透传（与原 any 行为一致）
  map: (b: MockBody, old?: T) => T = (b, old) => ({ ...old, ...b }) as T,
  /** true 时 PUT/PATCH 各自注册为独立 key，供路由表只覆盖 PATCH（如 agent-configs 的合并语义） */
  splitPatch = false,
) {
  const update = ({ params, body }: MockCtx) => {
    let updated: T | undefined
    set(get().map((x) => (x.id === Number(params[0]) ? (updated = map(body, x)) : x)))
    return updated
  }
  const updateRoutes = splitPatch
    ? { [`PUT ${base}/(\\d+)/`]: update, [`PATCH ${base}/(\\d+)/`]: update }
    : { [`(?:PUT|PATCH) ${base}/(\\d+)/`]: update }
  return {
    [`GET ${base}/`]: ({ query }: MockCtx) => paginate(get(), query),
    [`GET ${base}/(\\d+)/`]: ({ params }: MockCtx) => get().find((x) => x.id === Number(params[0])) ?? (() => { throw httpError(404, { detail: '未找到。' }) })(),
    [`POST ${base}/`]: ({ body }: MockCtx) => {
      const item = map({ ...body, id: nextId++, created_at: nowIso() })
      set([...get(), item])
      return item
    },
    ...updateRoutes,
    [`DELETE ${base}/(\\d+)/`]: ({ params }: MockCtx) => {
      set(get().filter((x) => x.id !== Number(params[0])))
      return null
    },
  } as Record<string, Handler>
}

const modelOf = (id: unknown) => (typeof id === 'number' ? seed.aiModels.find((m) => m.id === id) ?? null : null)

const ASSISTANT_MODEL_TIERS = ['small', 'medium', 'large'] as const

/**
 * 校验并归一 assistant_models（对齐 AgentConfigSerializer.validate_assistant_models）：
 * 未知档位 400；值为 AIModel pk 或 null；须启用 LLM；模型与所属供应商须启用（读运行时 db.providers，
 * 模型导入/启停/供应商停用后校验与真实后端一致，不能读静态 seed）；
 * small 档允许不支持工具调用的模型（摘要/压缩），medium/large 须 supports_tools=true。
 * mode=replace（PUT/POST）整体替换并保留 null 键回显（后端 JSONField 原样落库）；
 * mode=merge（PATCH）只校验本次提交值——null 删除该档、{} 清空全部、未提交档位保留。
 */
function normalizeAgentModels(
  raw: unknown,
  mode: 'replace' | 'merge',
  old?: Record<string, unknown>,
): Record<string, number | null> {
  const invalid = (message: string) => httpError(400, { detail: '参数校验失败', errors: { assistant_models: [message] } })
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw invalid('应为对象（{small|medium|large: 模型 id 或 null}）')
  }
  const entries = Object.entries(raw as Record<string, unknown>)
  const unknown = entries.map(([tier]) => tier).filter((tier) => !ASSISTANT_MODEL_TIERS.includes(tier as (typeof ASSISTANT_MODEL_TIERS)[number]))
  if (unknown.length) {
    throw invalid(`未知档位 ${JSON.stringify(unknown)}；仅接受 ${JSON.stringify([...ASSISTANT_MODEL_TIERS])}`)
  }
  // 后端 update：PATCH incoming={} 表示清空全部（不是空操作）
  if (mode === 'merge' && entries.length === 0) return {}
  const merged: Record<string, number | null> = mode === 'merge'
    ? { ...(old ?? {}) } as Record<string, number | null>
    : {}
  for (const [tier, mid] of entries) {
    if (mid === null) {
      if (mode === 'merge') delete merged[tier]
      else merged[tier] = null
      continue
    }
    if (typeof mid !== 'number' || !Number.isInteger(mid) || mid <= 0) {
      throw invalid(`${tier} 档应为 AIModel id 或 null`)
    }
    const found = (() => {
      for (const provider of db.providers) {
        const model = provider.models?.find((m) => m.id === mid)
        if (model) return { model, provider }
      }
      return null
    })()
    if (!found) throw invalid(`${tier} 档模型不存在: ${mid}`)
    const { model, provider } = found
    if (model.model_type !== 'LLM') throw invalid(`${tier} 档须为 LLM（当前 ${model.display_name} 不满足）`)
    if (tier !== 'small' && model.capabilities?.supports_tools !== true) {
      throw invalid(`${tier} 档须为支持工具调用的 LLM（当前 ${model.display_name} 不满足）`)
    }
    if (!model.is_active || !provider.is_active) {
      throw invalid(`${tier} 档模型或供应商已停用`)
    }
    merged[tier] = mid
  }
  return merged
}

/** 配方写侧 *_model_id → 读侧嵌套 AIModel */
function mapAgentConfig(body: MockBody, old?: AgentConfig): AgentConfig {
  const next: Record<string, unknown> = { ...old, ...body }
  for (const k of ['llm', 'tts', 'image', 'video', 'assistant']) {
    if (`${k}_model_id` in body) next[`${k}_model`] = modelOf(body[`${k}_model_id`])
    delete next[`${k}_model_id`]
  }
  if ('assistant_models' in body) next.assistant_models = normalizeAgentModels(body.assistant_models, 'replace')
  if (!next.assistant_models || typeof next.assistant_models !== 'object') next.assistant_models = {}
  // mock 写边界：body 字段契约由序列化器保证（或由 handler 校验），合并结果即读侧 AgentConfig 形状
  return next as unknown as AgentConfig
}

function httpError(status: number, data: unknown) {
  return { __http: true, status, data }
}

const isMockHttpError = (value: unknown): value is { __http: true; status: number; data: unknown } =>
  typeof value === 'object' && value !== null && '__http' in value
  && value.__http === true && 'status' in value && typeof value.status === 'number' && 'data' in value

/** handler 返回该标记时，可同时指定下载响应头（导出 ZIP / 成片下载） */
export function mockResponse(data: unknown, headers: Record<string, string> = {}, status = 200) {
  return { __mockResponse: true as const, data, headers, status }
}

/** 进行中的 mock 请求数（含模拟延迟）：验收测试等待收尾刷新静默后再做时间敏感操作 */
let inflight = 0

export const state = { db, paginate, findPlay, assetsOf, tasksOf, setStatus, tick, locate, crud, mapAgentConfig, normalizeAgentModels, httpError, mockResponse, RESUME, REJECT_BACK, nextId: () => nextId++, nowIso, inflight: () => inflight }

export async function mockAdapter(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
  inflight += 1
  try {
    const { routes } = await import('./routes')
    await new Promise((r) => setTimeout(r, MOCK_DETERMINISTIC ? 0 : 150 + Math.random() * 250))
    const method = (config.method ?? 'get').toUpperCase()
    const url = (config.url ?? '').split('?')[0]
    // 请求体来自任意 JSON：仅作边界类型声明，字段校验由各 handler 负责
    const body = (typeof config.data === 'string' && config.data ? JSON.parse(config.data) : config.data) as MockBody
    const query: MockQuery = Object.fromEntries(Object.entries(config.params ?? {}).filter(([, v]) => v !== undefined && v !== ''))
    const respond = (status: number, data: unknown, headers: Record<string, string> = {}): AxiosResponse => ({ data, status, statusText: String(status), headers, config })

    for (const [key, handler] of Object.entries(routes)) {
      const [m, path] = key.split(' ')
      const match = `${method} ${url}`.match(new RegExp(`^(?:${m}) ${path}$`))
      if (!match) continue
      try {
        // await：长轮询等 handler 返回 Promise
        const raw = await handler({ params: match.slice(1), body, query })
        if (raw != null && typeof raw === 'object' && (raw as { __mockResponse?: boolean }).__mockResponse) {
          const res = raw as { data: unknown; headers: Record<string, string>; status: number }
          return respond(res.status, res.data, res.headers)
        }
        return respond(200, raw)
      } catch (e) {
        if (isMockHttpError(e)) {
          const { status, data } = e
          throw new AxiosError(`Mock ${status}`, String(status), config, null, respond(status, data))
        }
        throw e
      }
    }
    throw new AxiosError('Mock 404', '404', config, null, respond(404, { detail: `Mock 未实现: ${method} ${url}` }))
  } finally {
    inflight -= 1
  }
}
