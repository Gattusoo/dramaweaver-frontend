// Mock 学习 / 评估 / 剧本版本（与后端 assistant learning/evaluation/script_versions 契约一致）
import type {
  EvaluationResponse,
  EvaluationTrendPoint,
  ExperimentReport,
  ExperimentReportVariant,
  ExperimentVariant,
  ScriptDiff,
  ScriptVersion,
  ScriptVersionsResponse,
  SkillLibraryEntry,
  SkillScope,
  SkillType,
  StrategyExperiment,
} from '@/types/learning'
import type { Episode, Play } from '@/types/models'
import { formatScalar, formatText } from '@/utils/text'
import { isRecord, state as S, type MockCtx, type MockBody } from './adapter'
import { sessionUser } from './billing'
import { ago } from './seed'
import { mockNow } from './deterministic'

type Ctx = MockCtx

const currentUser = () => sessionUser()
const isAdmin = () => Boolean(currentUser().is_platform_admin)
const fail = (status: number, detail: string): never => {
  throw S.httpError(status, { detail })
}

const playOf = (id: number) => S.db.plays.find((p) => p.id === id) ?? fail(404, '未找到。')
const canView = (play: Play) => isAdmin() || play.members.some((m) => m.user === currentUser().id)
const canWrite = (play: Play) => play.members.some((m) => m.user === currentUser().id && (m.role === 'owner' || m.role === 'editor'))
const accessiblePlays = () => S.db.plays.filter((p) => canView(p))

// ── 技能库 ────────────────────────────────────────────────────────────────

const skills: SkillLibraryEntry[] = [
  {
    id: 1, name: '先立反转再补情绪', scope: 'GLOBAL', play: null, skill_type: 'STRUCTURE',
    description: '短剧每集结尾先确定反转点，再回填铺垫与情绪曲线。',
    trigger_conditions: ['反转', '节奏', '结尾'],
    execution_steps: ['读取本集现有结构', '确定结尾反转', '回填铺垫镜头', '提出修改提案'],
    success_count: 9, failure_count: 1, confidence: 0.8333, samples: 10, source_turn: null,
    is_active: true, created_at: ago(60 * 24 * 12), updated_at: ago(60 * 24 * 2),
  },
  {
    id: 2, name: '对白去书面化', scope: 'GLOBAL', play: null, skill_type: 'STYLE',
    description: '把书面化台词拆成短句，保留角色口头禅。',
    trigger_conditions: ['对白', '台词', '口语化'],
    execution_steps: ['标注书面化长句', '按角色语气改写', '检查信息量不丢失'],
    success_count: 6, failure_count: 2, confidence: 0.7, samples: 8, source_turn: null,
    is_active: true, created_at: ago(60 * 24 * 9), updated_at: ago(60 * 24 * 1),
  },
  {
    id: 3, name: '失败后回退最小改动', scope: 'GLOBAL', play: null, skill_type: 'RECOVERY',
    description: '生成失败时先回退到最近一次通过版本，再只改目标镜头。',
    trigger_conditions: ['失败', '重试', '回退'],
    execution_steps: ['定位最近通过版本', '只重做目标镜头', '对比旧版本差异'],
    success_count: 3, failure_count: 3, confidence: 0.5, samples: 6, source_turn: null,
    is_active: true, created_at: ago(60 * 24 * 20), updated_at: ago(60 * 24 * 5),
  },
  {
    id: 4, name: '全局旧版分镜模板', scope: 'GLOBAL', play: null, skill_type: 'TOOL_SEQUENCE',
    description: '已停用的旧分镜工具序列，仅保留用于历史追溯。',
    trigger_conditions: ['分镜'],
    execution_steps: ['读取大纲', '一次性生成全部分镜'],
    success_count: 1, failure_count: 4, confidence: 0.2857, samples: 5, source_turn: null,
    is_active: false, created_at: ago(60 * 24 * 40), updated_at: ago(60 * 24 * 30),
  },
  {
    id: 5, name: '霸总开场三秒抓人', scope: 'PLAY', play: 1, skill_type: 'STYLE',
    description: '本剧开场固定用冲突台词 + 特写，三秒内建立关系张力。',
    trigger_conditions: ['开场', '第一集', '钩子'],
    execution_steps: ['检查开场三秒', '补冲突台词', '补人物特写'],
    success_count: 5, failure_count: 0, confidence: 0.8571, samples: 5, source_turn: null,
    is_active: true, created_at: ago(60 * 24 * 8), updated_at: ago(60 * 24 * 3),
  },
  {
    id: 6, name: '每集结尾留钩子', scope: 'PLAY', play: 1, skill_type: 'STRUCTURE',
    description: '本剧每集结尾必须留一个未解决问题，下一集开场回收。',
    trigger_conditions: ['结尾', '钩子', '下一集'],
    execution_steps: ['检查结尾闭环', '插入新疑问', '确认下集可回收'],
    success_count: 4, failure_count: 1, confidence: 0.7143, samples: 5, source_turn: null,
    is_active: true, created_at: ago(60 * 24 * 6), updated_at: ago(60 * 24 * 1),
  },
  {
    id: 7, name: '换脸风险台词检查', scope: 'PLAY', play: 2, skill_type: 'TOOL_SEQUENCE',
    description: '古装剧角色称谓与身份称谓一致性检查。',
    trigger_conditions: ['称谓', '身份', '古装'],
    execution_steps: ['提取角色称谓', '按身份校验', '统一替换'],
    success_count: 2, failure_count: 1, confidence: 0.5714, samples: 3, source_turn: null,
    is_active: true, created_at: ago(60 * 24 * 4), updated_at: ago(60 * 24 * 2),
  },
]

const SKILL_TYPES: SkillType[] = ['STYLE', 'STRUCTURE', 'TOOL_SEQUENCE', 'RECOVERY', 'OTHER']
const skillType = (v: unknown): SkillType => {
  const text = formatScalar(v, '')
  return SKILL_TYPES.includes(text as SkillType) ? (text as SkillType) : 'OTHER'
}

function normalizeSkillPayload(body: MockBody, old?: SkillLibraryEntry) {
  const play = body.play === null || body.play === undefined ? (old?.play ?? null) : Number(body.play)
  // scope 契约值为 GLOBAL / PLAY；旧 mock 对任意字符串原样透传，非字符串回落旧值/默认作用域
  const scope = (typeof body.scope === 'string' ? body.scope : old?.scope ?? (play == null ? 'GLOBAL' : 'PLAY')) as SkillScope
  const name = formatText(body.name ?? old?.name ?? '', '').trim()
  if (!name) fail(400, '技能名不能为空')
  if (scope === 'PLAY' && play == null) fail(400, 'PLAY 作用域必须指定短剧')
  const clean = (values: unknown) =>
    (Array.isArray(values) ? values : [])
      .filter((v): v is string => typeof v === 'string' && Boolean(v.trim()))
      .map((v) => v.trim())
      .slice(0, 8)
  const isActive = typeof body.is_active === 'boolean' ? body.is_active : old?.is_active ?? true
  return {
    name,
    scope,
    play: scope === 'GLOBAL' ? null : play,
    skill_type: skillType(body.skill_type ?? old?.skill_type),
    description: formatText(body.description ?? old?.description ?? '', '').slice(0, 500),
    trigger_conditions: clean(body.trigger_conditions ?? old?.trigger_conditions),
    execution_steps: clean(body.execution_steps ?? old?.execution_steps),
    is_active: isActive,
  }
}

function checkSkillWrite(playId: number | null) {
  if (playId == null) {
    if (!isAdmin()) fail(403, '仅管理员可维护全局技能')
    return
  }
  if (!canWrite(playOf(playId))) fail(403, '对该短剧只有只读权限，不能维护技能库')
}

function uniqueSkillName(scope: SkillScope, play: number | null, name: string, exceptId?: number) {
  if (skills.some((s) => s.id !== exceptId && s.scope === scope && s.play === play && s.name === name)) {
    fail(400, '该作用域下技能名已存在')
  }
}

// ── A/B 实验 ───────────────────────────────────────────────────────────────

const experiments: StrategyExperiment[] = [
  {
    id: 1, name: '提案生成策略 A/B', description: '对比「先读后写」与「先写后读」的提案成功率。',
    variants: [
      { key: 'A', name: '先读后写', weight: 1, success: 12, failure: 3 },
      { key: 'B', name: '先写后读', weight: 1, success: 8, failure: 7 },
    ],
    status: 'RUNNING', created_by: 1, created_at: ago(60 * 24 * 9), updated_at: ago(60 * 24),
  },
  {
    id: 2, name: '大小模型费用对比', description: '同一批提案分别走两档模型，比较单次平均费用。',
    variants: [
      { key: 'A', name: '大模型', weight: 1, success: 9, failure: 1, cost_record_ids: [101, 102, 103, 104] },
      { key: 'B', name: '小模型', weight: 1, success: 7, failure: 3, cost_record_ids: [201, 202, 203, 204] },
    ],
    status: 'RUNNING', created_by: 1, created_at: ago(60 * 24 * 5), updated_at: ago(60 * 24 * 2),
  },
]

function normalizeVariants(input: unknown): ExperimentVariant[] {
  const rows: unknown[] = Array.isArray(input) ? input : []
  return rows
    .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v))
    .map((v, i) => {
      const fallback = String.fromCharCode(65 + i)
      return {
        key: formatScalar(v.key ?? fallback, fallback).slice(0, 20),
        name: formatScalar(v.name ?? v.key ?? fallback, fallback).slice(0, 100),
        weight: Math.max(Number(v.weight) || 1, 1),
        success: Math.max(Number(v.success) || 0, 0),
        failure: Math.max(Number(v.failure) || 0, 0),
        ...(Array.isArray(v.cost_record_ids) ? { cost_record_ids: v.cost_record_ids.map(Number) } : {}),
      }
    })
}

const confidenceOf = (success: number, failure: number) =>
  Math.round(((success + 1) / (success + failure + 2)) * 10000) / 10000

function reportOf(experiment: StrategyExperiment): ExperimentReport {
  const variants: ExperimentReportVariant[] = experiment.variants.map((v) => {
    const samples = v.success + v.failure
    return {
      key: v.key,
      name: v.name,
      weight: v.weight,
      success: v.success,
      failure: v.failure,
      samples,
      success_rate: samples ? Math.round((v.success / samples) * 10000) / 10000 : null,
      confidence: confidenceOf(v.success, v.failure),
    }
  })
  const eligible = variants.filter((v) => v.samples >= 5)
  const winner =
    eligible.length > 0
      ? eligible.reduce((best, v) => ((v.success_rate ?? 0) > (best.success_rate ?? 0) || ((v.success_rate ?? 0) === (best.success_rate ?? 0) && v.samples > best.samples) ? v : best))
      : null

  const hasCost = experiment.variants.some((v) => Array.isArray(v.cost_record_ids) && v.cost_record_ids.length > 0)
  const report: ExperimentReport = {
    id: experiment.id,
    name: experiment.name,
    status: experiment.status,
    variants,
    best_variant: winner?.key ?? null,
    winner,
  }
  if (hasCost) {
    const costRows = variants.map((v, i) => {
      const ids = experiment.variants[i]?.cost_record_ids ?? []
      const total = ids.reduce((sum, id) => sum + 0.08 + (id % 9) * 0.013, 0)
      return {
        ...v,
        cost_total: Math.round(total * 1_000_000) / 1_000_000,
        cost_avg: ids.length ? Math.round((total / ids.length) * 1_000_000) / 1_000_000 : null,
        cost_samples: ids.length,
      }
    })
    const sampled = costRows.filter((v) => (v.cost_samples ?? 0) > 0)
    report.variants = costRows
    report.cost_samples_sufficient = sampled.length >= 2
    const a = sampled[0]
    const b = sampled[1]
    if (a && b) {
      const diff = Math.round(((a.cost_avg ?? 0) - (b.cost_avg ?? 0)) * 1_000_000) / 1_000_000
      report.cost_conclusion = {
        variant_a: a.key,
        variant_b: b.key,
        avg_diff: diff,
        cheaper_variant: diff > 0 ? b.key : a.key,
      }
    } else {
      report.cost_conclusion = null
    }
  }
  return report
}

function finishIfConclusive(experiment: StrategyExperiment) {
  const report = reportOf(experiment)
  const rows = report.variants
  if (!rows.length || rows.some((r) => r.samples < 5)) return
  const rates = rows.map((r) => r.success_rate ?? 0).sort((a, b) => b - a)
  const top = rates[0]
  const second = rates[1]
  if (top !== undefined && second !== undefined && top - second >= 0.1 && experiment.status === 'RUNNING') {
    experiment.status = 'COMPLETED'
    experiment.updated_at = S.nowIso()
  }
}

// ── 评估聚合 ───────────────────────────────────────────────────────────────

const METRIC_NAMES = ['task_completion', 'user_satisfaction', 'cost', 'latency', 'tool_success_rate'] as const

function evaluationOf(playId: number | null, days: number): EvaluationResponse {
  const plays = playId == null ? accessiblePlays() : accessiblePlays().filter((p) => p.id === playId)
  const metrics: Record<(typeof METRIC_NAMES)[number], { sum: number; count: number }> = {
    task_completion: { sum: 0, count: 0 },
    user_satisfaction: { sum: 0, count: 0 },
    cost: { sum: 0, count: 0 },
    latency: { sum: 0, count: 0 },
    tool_success_rate: { sum: 0, count: 0 },
  }
  const trend: Record<(typeof METRIC_NAMES)[number], EvaluationTrendPoint[]> = {
    task_completion: [],
    user_satisfaction: [],
    cost: [],
    latency: [],
    tool_success_rate: [],
  }
  const now = mockNow()
  for (let d = days - 1; d >= 0; d--) {
    const date = new Date(now - d * 86_400_000)
    const day = date.toISOString().slice(0, 10)
    const perMetric = new Map<string, { sum: number; n: number }>()
    for (const play of plays) {
      const seed = (play.id * 7 + d * 3) % 10
      const values: Record<(typeof METRIC_NAMES)[number], number> = {
        task_completion: 0.72 + seed * 0.018,
        user_satisfaction: 0.58 + seed * 0.022,
        cost: 0.08 + seed * 0.006,
        latency: 12 + seed * 1.3,
        tool_success_rate: 0.88 + seed * 0.008,
      }
      const n = 2 + ((play.id + d) % 3)
      for (const name of METRIC_NAMES) {
        const value = Math.min(values[name], name.includes('rate') || name === 'task_completion' || name === 'user_satisfaction' ? 1 : 999)
        const acc = perMetric.get(name) ?? { sum: 0, n: 0 }
        acc.sum += value * n
        acc.n += n
        perMetric.set(name, acc)
        metrics[name].sum += value * n
        metrics[name].count += n
      }
    }
    for (const name of METRIC_NAMES) {
      const acc = perMetric.get(name)
      if (!acc?.n) continue
      trend[name].push({ day, avg: Math.round((acc.sum / acc.n) * 10000) / 10000, n: acc.n })
    }
  }
  return {
    period_days: days,
    since: new Date(now - days * 86_400_000).toISOString(),
    metrics: Object.fromEntries(
      Object.entries(metrics)
        .filter(([, v]) => v.count > 0)
        .map(([name, v]) => [name, { avg: Math.round((v.sum / v.count) * 10000) / 10000, count: v.count }]),
    ),
    trend: Object.fromEntries(Object.entries(trend).filter(([, rows]) => rows.length > 0)),
  }
}

// ── 剧本版本 ───────────────────────────────────────────────────────────────

const versionStore = new Map<string, ScriptVersion[]>()
const storeKey = (play: Play, episodeNumber: number) => `${play.id}:${episodeNumber}`

function episodeOf(play: Play, number: unknown): Episode {
  const parsed = Number(number)
  const episode = play.episodes.find((e) => e.episode_number === parsed)
  if (!episode) fail(404, `第 ${formatScalar(number, '?')} 集不存在`)
  return episode!
}

function contentOf(episode: Episode, variant = false) {
  const lines = [
    `第${episode.episode_number}集 ${episode.title}`,
    episode.synopsis || '',
    ...episode.scenes.map((s) => `场景${s.scene_number} ${s.location}：${s.description}${variant && s === episode.scenes[0] ? '（备选分支：加强开场冲突）' : ''}`),
  ].filter(Boolean)
  if (variant) lines.push('【备选分支】本版本重点调整开场三秒与结尾钩子。')
  const scenes: Record<string, Record<string, unknown>> = {}
  for (const s of episode.scenes) {
    scenes[String(s.scene_number)] = {
      description: `${s.description}${variant && s === episode.scenes[0] ? '（备选：加强冲突）' : ''}`,
      mood: s.mood,
      location: s.location,
      time_of_day: s.time_of_day,
    }
  }
  return { text: lines.join('\n'), scenes }
}

function ensureVersions(play: Play, episodeNumber: number): ScriptVersion[] {
  const key = storeKey(play, episodeNumber)
  let rows = versionStore.get(key)
  if (!rows) {
    const episode = episodeOf(play, episodeNumber)
    rows = [
      {
        id: S.nextId(), play: play.id, episode: episode.id, version: 1, branch_name: 'main', parent: null,
        content: contentOf(episode), summary: '初始快照', created_by: 1,
        created_at: ago(60 * 24 * 3),
      },
      {
        id: S.nextId(), play: play.id, episode: episode.id, version: 1, branch_name: 'alt', parent: null,
        content: contentOf(episode, true), summary: '备选开场分支', created_by: 1,
        created_at: ago(60 * 24 * 2),
      },
    ]
    versionStore.set(key, rows)
  }
  return rows
}

function nextVersion(rows: ScriptVersion[], episodeId: number, branch: string) {
  return (
    rows
      .filter((v) => v.episode === episodeId && v.branch_name === branch)
      .reduce((max, v) => Math.max(max, v.version), 0) + 1
  )
}

function diffOf(v1: ScriptVersion, v2: ScriptVersion): ScriptDiff {
  const a = String(v1.content?.text ?? '').split('\n')
  const b = String(v2.content?.text ?? '').split('\n')
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length - 1
  let endB = b.length - 1
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA--
    endB--
  }
  const text_changes = [
    ...a.slice(start, endA + 1).map((line) => ({ kind: 'remove' as const, line })),
    ...b.slice(start, endB + 1).map((line) => ({ kind: 'add' as const, line })),
  ]
  const c1 = v1.content?.scenes ?? {}
  const c2 = v2.content?.scenes ?? {}
  const scene_changes: ScriptDiff['scene_changes'] = {}
  const numbers = new Set([...Object.keys(c1), ...Object.keys(c2)])
  for (const number of [...numbers].sort((x, y) => Number(x) - Number(y))) {
    const s1 = c1[number] ?? {}
    const s2 = c2[number] ?? {}
    const fields: Record<string, { from: unknown; to: unknown }> = {}
    for (const field of new Set([...Object.keys(s1), ...Object.keys(s2)])) {
      if (s1[field] !== s2[field]) fields[field] = { from: s1[field], to: s2[field] }
    }
    if (!c1[number] || !c2[number]) {
      fields.__scene__ = { from: c1[number] ? 'exists' : null, to: c2[number] ? 'exists' : null }
    }
    if (Object.keys(fields).length) scene_changes[number] = fields
  }
  return {
    from: { id: v1.id, branch: v1.branch_name, version: v1.version },
    to: { id: v2.id, branch: v2.branch_name, version: v2.version },
    text_changes,
    scene_changes,
    identical: !text_changes.length && !Object.keys(scene_changes).length,
  }
}

function mergeContents(base: ScriptVersion, ours: ScriptVersion, theirs: ScriptVersion, resolutions: Record<string, unknown>) {
  const conflicts: { path: string; base: unknown; ours: unknown; theirs: unknown }[] = []
  const pick = (path: string, b: unknown, o: unknown, t: unknown) => {
    if (o === t) return o
    if (o === b) return t
    if (t === b) return o
    if (!(path in resolutions)) {
      conflicts.push({ path, base: b, ours: o, theirs: t })
      return o
    }
    const choice = resolutions[path]
    if (choice === 'ours') return o
    if (choice === 'theirs') return t
    return choice
  }
  const baseC = base.content ?? {}
  const oursC = ours.content ?? {}
  const theirsC = theirs.content ?? {}
  // resolutions 允许任意 JSON 值；text 字段契约应为 string，mock 保持原样落库语义
  const text = pick('text', baseC.text ?? '', oursC.text ?? '', theirsC.text ?? '') as string
  const scenes: Record<string, Record<string, unknown>> = {}
  const numbers = new Set([...Object.keys(baseC.scenes ?? {}), ...Object.keys(oursC.scenes ?? {}), ...Object.keys(theirsC.scenes ?? {})])
  for (const number of [...numbers].sort((x, y) => Number(x) - Number(y))) {
    const b = (baseC.scenes ?? {})[number]
    const o = (oursC.scenes ?? {})[number]
    const t = (theirsC.scenes ?? {})[number]
    const path = `scenes.${number}`
    if (o == null || t == null) {
      if (o == null && t == null) continue
      const deleted = o == null ? 'ours' : 'theirs'
      const kept = o == null ? t : o
      if (!kept) continue
      if (b == null || b === kept) {
        if (b == null && kept) scenes[number] = kept
        continue
      }
      if (!(path in resolutions)) {
        conflicts.push({ path, base: b, ours: o, theirs: t })
        continue
      }
      const choice = resolutions[path]
      if (choice === deleted) continue
      if (choice === 'ours' || choice === 'theirs') {
        scenes[number] = kept
        continue
      }
      // 旧 mock 把任意 resolution 原样写入 scenes[number]；后端 script_versions.py:223 对非对象 choice 记为冲突并 409（既有差异，本 change 保持旧行为）
      // 仅在此写边界收口 ScriptVersion.content 的场景形状
      scenes[number] = choice as Record<string, unknown>
      continue
    }
    const merged: Record<string, unknown> = {}
    for (const field of new Set([...Object.keys(b ?? {}), ...Object.keys(o), ...Object.keys(t)])) {
      merged[field] = pick(`scenes.${number}.${field}`, (b ?? {})[field], o[field], t[field])
    }
    scenes[number] = merged
  }
  return { content: { text, scenes }, conflicts }
}

// ── 路由 ───────────────────────────────────────────────────────────────────

export const learningRoutes: Record<string, (ctx: Ctx) => unknown> = {
  // 技能库
  'GET /assistant/skill-library/': ({ query }) => {
    let rows = isAdmin() ? [...skills] : skills.filter((s) => s.play == null || (playOf(s.play) && canView(playOf(s.play))))
    if (query.play) rows = rows.filter((s) => s.play === Number(query.play))
    if (query.active === '0' || query.active === '1') rows = rows.filter((s) => s.is_active === (query.active === '1'))
    rows.sort((a, b) => b.confidence - a.confidence || b.success_count - a.success_count || a.name.localeCompare(b.name))
    return S.paginate(rows, query)
  },
  'POST /assistant/skill-library/': ({ body }) => {
    const payload = normalizeSkillPayload(body)
    checkSkillWrite(payload.play)
    uniqueSkillName(payload.scope, payload.play, payload.name)
    const created: SkillLibraryEntry = {
      id: S.nextId(), ...payload, success_count: 0, failure_count: 0, confidence: 0.5, samples: 0,
      source_turn: null, created_at: S.nowIso(), updated_at: S.nowIso(),
    }
    skills.push(created)
    return created
  },
  '(?:PUT|PATCH) /assistant/skill-library/(\\d+)/': ({ params, body }) => {
    const skill = skills.find((s) => s.id === Number(params[0])) ?? fail(404, '未找到。')
    checkSkillWrite(skill.play)
    const next = normalizeSkillPayload(body, skill)
    checkSkillWrite(next.play)
    uniqueSkillName(next.scope, next.play, next.name, skill.id)
    Object.assign(skill, next)
    skill.updated_at = S.nowIso()
    return skill
  },
  'DELETE /assistant/skill-library/(\\d+)/': ({ params }) => {
    const index = skills.findIndex((s) => s.id === Number(params[0]))
    const skill = skills[index]
    if (index < 0 || !skill) return fail(404, '未找到。')
    checkSkillWrite(skill.play)
    skills.splice(index, 1)
    return null
  },
  'POST /assistant/skill-library/(\\d+)/archive/': ({ params }) => {
    const skill = skills.find((s) => s.id === Number(params[0])) ?? fail(404, '未找到。')
    checkSkillWrite(skill.play)
    skill.is_active = false
    skill.updated_at = S.nowIso()
    return skill
  },

  // A/B 实验
  'GET /assistant/experiments/': ({ query }) => {
    const rows = isAdmin() ? experiments : experiments.filter((e) => e.created_by === currentUser().id)
    return S.paginate([...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)), query)
  },
  'POST /assistant/experiments/': ({ body }) => {
    const name = formatText(body?.name ?? '', '').trim()
    if (!name) fail(400, '实验名不能为空')
    const variants = normalizeVariants(body?.variants)
    if (variants.length < 2) fail(400, '至少需要两个变体')
    const created: StrategyExperiment = {
      id: S.nextId(), name: name.slice(0, 200), description: formatText(body?.description ?? '', '').slice(0, 500),
      variants, status: 'RUNNING', created_by: currentUser().id, created_at: S.nowIso(), updated_at: S.nowIso(),
    }
    experiments.push(created)
    return created
  },
  '(?:PUT|PATCH) /assistant/experiments/(\\d+)/': ({ params, body }) => {
    const experiment = experiments.find((e) => e.id === Number(params[0])) ?? fail(404, '未找到。')
    if (!isAdmin() && experiment.created_by !== currentUser().id) fail(403, '无权修改该实验')
    if ('variants' in (body ?? {})) {
      const variants = normalizeVariants(body.variants)
      if (variants.length < 2) fail(400, '至少需要两个变体')
      experiment.variants = variants
    }
    if (typeof body?.name === 'string') experiment.name = body.name.trim().slice(0, 200)
    if (typeof body?.description === 'string') experiment.description = body.description.slice(0, 500)
    experiment.updated_at = S.nowIso()
    return experiment
  },
  'GET /assistant/experiments/(\\d+)/report/': ({ params }) => {
    const experiment = experiments.find((e) => e.id === Number(params[0])) ?? fail(404, '未找到。')
    if (!isAdmin() && experiment.created_by !== currentUser().id) fail(403, '无权查看该实验')
    return reportOf(experiment)
  },
  'POST /assistant/experiments/(\\d+)/outcome/': ({ params, body }) => {
    const experiment = experiments.find((e) => e.id === Number(params[0])) ?? fail(404, '未找到。')
    if (!isAdmin() && experiment.created_by !== currentUser().id) fail(403, '无权记录该实验')
    const key = formatText(body?.variant_key ?? '', '')
    const variant = experiment.variants.find((v) => v.key === key)
    if (!variant) fail(400, `变体 ${key} 不存在`)
    const success = body?.success === true || body?.success === 'true'
    if (success) variant!.success += 1
    else variant!.failure += 1
    experiment.updated_at = S.nowIso()
    finishIfConclusive(experiment)
    return reportOf(experiment)
  },

  // 评估聚合
  'GET /assistant/evaluation/': ({ query }) => {
    const playRaw = query.play ? formatText(query.play, '') : ''
    const playId = playRaw && /^\d+$/.test(playRaw) ? Number(playRaw) : null
    if (playId != null && !S.db.plays.some((p) => p.id === playId)) fail(404, '未找到。')
    const raw = formatText(query.period ?? '7d', '')
    const parsed = Number(raw.replace(/d$/, ''))
    const days = Math.max(1, Math.min(Number.isFinite(parsed) ? parsed : 7, 3650))
    return evaluationOf(playId, days)
  },

  // 剧本版本
  'GET /scripts/(\\d+)/versions/': ({ params, query }) => {
    const play = playOf(Number(params[0]))
    if (!canView(play)) fail(404, '未找到。')
    const episodeNumber = query.episode ? Number(query.episode) : (play.episodes[0]?.episode_number ?? 1)
    const episode = episodeOf(play, episodeNumber)
    let rows = ensureVersions(play, episodeNumber).filter((v) => v.episode === episode.id)
    if (query.branch) rows = rows.filter((v) => v.branch_name === formatText(query.branch, ''))
    const latest = new Map<string, ScriptVersion>()
    for (const v of rows) {
      const current = latest.get(v.branch_name)
      if (!current || v.version > current.version) latest.set(v.branch_name, v)
    }
    const response: ScriptVersionsResponse = {
      branches: [...latest.values()]
        .sort((a, b) => a.branch_name.localeCompare(b.branch_name))
        .map((v) => ({ branch_name: v.branch_name, version: v.version, id: v.id, created_at: v.created_at, summary: v.summary })),
      versions: [...rows].sort((a, b) => a.branch_name.localeCompare(b.branch_name) || b.version - a.version),
    }
    return response
  },
  'POST /scripts/(\\d+)/versions/': ({ params, body }) => {
    const play = playOf(Number(params[0]))
    if (!canView(play)) fail(404, '未找到。')
    if (!canWrite(play)) fail(403, '对该短剧只有只读权限')
    const episode = episodeOf(play, body?.episode ?? play.episodes[0]?.episode_number)
    const branch = formatText(body?.branch_name ?? 'main', '').trim().slice(0, 100) || 'main'
    const rows = ensureVersions(play, episode.episode_number)
    const parent = rows.filter((v) => v.episode === episode.id && v.branch_name === branch).sort((a, b) => b.version - a.version)[0] ?? null
    const created: ScriptVersion = {
      id: S.nextId(), play: play.id, episode: episode.id,
      version: nextVersion(rows, episode.id, branch), branch_name: branch, parent: parent?.id ?? null,
      content: contentOf(episode), summary: formatText(body?.summary ?? '', '').slice(0, 500),
      created_by: currentUser().id, created_at: S.nowIso(),
    }
    rows.push(created)
    return created
  },
  'POST /scripts/(\\d+)/versions/(\\d+)/branch/': ({ params, body }) => {
    const play = playOf(Number(params[0]))
    if (!canView(play)) fail(404, '未找到。')
    if (!canWrite(play)) fail(403, '对该短剧只有只读权限')
    const rows = ensureVersions(play, play.episodes[0]?.episode_number ?? 1)
    const parent = [...versionStore.values()].flat().find((v) => v.id === Number(params[1]) && v.play === play.id)
    if (!parent) fail(404, '版本不存在')
    const branch = formatText(body?.branch_name ?? '', '').trim().slice(0, 100)
    if (!branch) fail(400, '分支名不能为空')
    if (branch === parent!.branch_name) fail(400, '分支名与父版本相同，无需创建分支')
    const episodeRows = [...versionStore.values()].flat().filter((v) => v.play === play.id && v.episode === parent!.episode)
    const created: ScriptVersion = {
      id: S.nextId(), play: play.id, episode: parent!.episode, version: nextVersion(episodeRows, parent!.episode ?? 0, branch),
      branch_name: branch, parent: parent!.id, content: structuredClone(parent!.content),
      summary: formatText(body?.summary ?? '', '').slice(0, 500), created_by: currentUser().id, created_at: S.nowIso(),
    }
    const key = [...versionStore.entries()].find(([, list]) => list.some((v) => v.id === parent!.id))?.[0]
    if (key) versionStore.get(key)!.push(created)
    else rows.push(created)
    return created
  },
  'GET /scripts/(\\d+)/versions/(\\d+)/diff/': ({ params, query }) => {
    const play = playOf(Number(params[0]))
    if (!canView(play)) fail(404, '未找到。')
    const rows = [...versionStore.values()].flat().filter((v) => v.play === play.id)
    const ours = rows.find((v) => v.id === Number(params[1]))
    if (!ours) fail(404, '版本不存在')
    const against = query.against ? formatText(query.against, '') : ''
    if (!/^\d+$/.test(against)) fail(400, '需要对比版本 id')
    const other = rows.find((v) => v.id === Number(against))
    if (!other) fail(404, '对比版本不存在')
    return diffOf(other!, ours!)
  },
  'POST /scripts/(\\d+)/versions/merge/': ({ params, body }) => {
    const play = playOf(Number(params[0]))
    if (!canView(play)) fail(404, '未找到。')
    if (!canWrite(play)) fail(403, '对该短剧只有只读权限')
    const rows = [...versionStore.values()].flat().filter((v) => v.play === play.id)
    const ids = [body?.base, body?.ours, body?.theirs]
    if (ids.some((id) => !Number.isInteger(Number(id)))) fail(400, 'base / ours / theirs 均需版本 id')
    const [base, ours, theirs] = ids.map((id) => rows.find((v) => v.id === Number(id)))
    if (!base || !ours || !theirs) fail(404, '版本不存在或不属于该短剧')
    const resolutions = isRecord(body?.resolutions) ? body.resolutions : {}
    const { content, conflicts } = mergeContents(base!, ours!, theirs!, resolutions)
    if (conflicts.length) fail(409, `存在 ${conflicts.length} 处未解决冲突`)
    const branch = formatText(body?.branch_name ?? 'merge', '').trim().slice(0, 100) || 'merge'
    const episodeRows = rows.filter((v) => v.episode === ours!.episode)
    const created: ScriptVersion = {
      id: S.nextId(), play: play.id, episode: ours!.episode, version: nextVersion(episodeRows, ours!.episode ?? 0, branch),
      branch_name: branch, parent: ours!.id, content,
      summary: `合并 ${ours!.branch_name}@${ours!.version} + ${theirs!.branch_name}@${theirs!.version}`,
      created_by: currentUser().id, created_at: S.nowIso(),
    }
    const key = [...versionStore.entries()].find(([, list]) => list.some((v) => v.id === ours!.id))?.[0]
    if (key) versionStore.get(key)!.push(created)
    else versionStore.set(storeKey(play, play.episodes[0]?.episode_number ?? 1), [created])
    return created
  },
}
