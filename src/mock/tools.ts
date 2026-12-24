// Mock 工具注册表与市场（对齐 backend ToolRegistry / ToolReviewLog / ToolRating 契约）
import type { ToolRegistryEntry, ToolReviewAction, ToolType } from '@/types/assistant'
import { formatScalar, formatText } from '@/utils/text'
import { state as S, type MockCtx } from './adapter'
import { sessionUser } from './billing'
import { ago } from './seed'

type Ctx = MockCtx

type MockTool = {
  id: number
  tool_name: string
  tool_type: ToolType
  category: string
  description: string
  input_schema: Record<string, unknown>
  handler_code: string
  author: number
  is_verified: boolean
  is_active: boolean
  version: number
  installed_from: number | null
  created_at: string
  updated_at: string
}

type MockRating = { tool: number; user: number; rating: number; comment: string; created_at: string; updated_at: string }
type MockLog = { id: number; target: number; actor: number; action: ToolReviewAction; note: string; created_at: string }

const currentUser = () => sessionUser()
const isAdmin = () => Boolean(currentUser().is_platform_admin)
function fail(status: number, detail: string): never {
  throw S.httpError(status, { detail })
}

/** 开关 ENABLE_TOOL_REGISTRY：默认开启；localStorage['sp-mock-tool-registry']='off' 演示关闭空态 */
const enabled = () => typeof localStorage === 'undefined' || localStorage.getItem('sp-mock-tool-registry') !== 'off'
const requireEnabled = () => {
  if (!enabled()) fail(404, '工具注册表未启用')
}

const normalHandler = (body: string) => `def run(args):\n${body}`
const sampleSchema = {
  type: 'object',
  properties: { text: { type: 'string', description: '待处理文本' } },
  required: ['text'],
}

const tools: MockTool[] = [
  {
    id: 101, tool_name: 'format_script_text', tool_type: 'OFFICIAL', category: '文本处理',
    description: '统一剧本格式：全角标点、去多余空行，并返回字数统计。',
    input_schema: sampleSchema,
    handler_code: normalHandler('    text = str(args.get("text", "")).strip()\n    return {"text": text, "chars": len(text)}\n'),
    author: 2, is_verified: true, is_active: true, version: 2, installed_from: null,
    created_at: ago(60 * 24 * 12), updated_at: ago(60 * 24 * 2),
  },
  {
    id: 102, tool_name: 'extract_keywords', tool_type: 'OFFICIAL', category: '数据分析',
    description: '从正文提取高频关键词（无需入参，按默认停用词表切分）。',
    input_schema: {},
    handler_code: normalHandler('    return {"keywords": ["反转", "悬念"], "count": 2}\n'),
    author: 2, is_verified: true, is_active: true, version: 1, installed_from: null,
    created_at: ago(60 * 24 * 8), updated_at: ago(60 * 24 * 3),
  },
  {
    id: 103, tool_name: 'my_prompt_helper', tool_type: 'CUSTOM', category: '文本处理',
    description: '我的提示词整理助手：把要点整理成清晰的提示词。',
    input_schema: { type: 'object', properties: { prompt: { type: 'string' } }, required: ['prompt'] },
    handler_code: normalHandler('    return {"prompt": str(args.get("prompt", "")).strip()}\n'),
    author: 1, is_verified: false, is_active: false, version: 1, installed_from: null,
    created_at: ago(60 * 24 * 5), updated_at: ago(60 * 24 * 5),
  },
  {
    id: 104, tool_name: 'plot_twist_helper', tool_type: 'CUSTOM', category: '剧情',
    description: '反转桥段生成器（已送审，等待平台管理员审核）。',
    input_schema: { type: 'object', properties: { context: { type: 'string' } } },
    handler_code: normalHandler('    return {"twists": ["身份反转", "时间线反转"]}\n'),
    author: 2, is_verified: false, is_active: true, version: 1, installed_from: null,
    created_at: ago(60 * 24 * 3), updated_at: ago(60 * 24),
  },
  {
    id: 105, tool_name: 'rejected_outline_helper', tool_type: 'CUSTOM', category: '剧情',
    description: '大纲助手（曾被驳回，作者可在我的工具看到原因）。',
    input_schema: { type: 'object', properties: { outline: { type: 'string' } } },
    handler_code: normalHandler('    return {"outline": args.get("outline", "")}\n'),
    author: 1, is_verified: false, is_active: false, version: 1, installed_from: null,
    created_at: ago(60 * 24 * 6), updated_at: ago(60 * 24 * 4),
  },
  {
    id: 106, tool_name: 'deep_merge_text', tool_type: 'OFFICIAL', category: '数据处理',
    description: '递归合并两段结构化文本，输出合并结果。',
    input_schema: {
      type: 'object',
      properties: { base: { type: 'string' }, patch: { type: 'string' } },
      required: ['base', 'patch'],
    },
    handler_code: normalHandler('    return {"merged": str(args.get("base", "")) + str(args.get("patch", ""))}\n'),
    author: 3, is_verified: true, is_active: true, version: 1, installed_from: null,
    created_at: ago(60 * 24 * 10), updated_at: ago(60 * 24 * 4),
  },
  {
    id: 107, tool_name: 'hidden_helper', tool_type: 'CUSTOM', category: '其他',
    description: '他人未验证工具：普通用户不可见，管理员可见。',
    input_schema: {},
    handler_code: normalHandler('    return {"ok": True}\n'),
    author: 3, is_verified: false, is_active: false, version: 1, installed_from: null,
    created_at: ago(60 * 24 * 2), updated_at: ago(60 * 24 * 2),
  },
  // 已安装副本（format_script_text 的用户 2 副本）：市场 install_count 种子
  {
    id: 108, tool_name: 'format_script_text__u2', tool_type: 'CUSTOM', category: '文本处理',
    description: '统一剧本格式：全角标点、去多余空行，并返回字数统计。',
    input_schema: sampleSchema,
    handler_code: normalHandler('    text = str(args.get("text", "")).strip()\n    return {"text": text, "chars": len(text)}\n'),
    author: 2, is_verified: false, is_active: false, version: 1, installed_from: 101,
    created_at: ago(60 * 24), updated_at: ago(60 * 24),
  },
]

const ratings: MockRating[] = [
  { tool: 101, user: 3, rating: 5, comment: '格式统一很快', created_at: ago(60 * 24 * 4), updated_at: ago(60 * 24 * 4) },
  { tool: 101, user: 4, rating: 4, comment: '', created_at: ago(60 * 24 * 3), updated_at: ago(60 * 24 * 3) },
]

const logs: MockLog[] = [
  { id: 1, target: 104, actor: 2, action: 'SUBMIT', note: '请审核：反转桥段生成器', created_at: ago(60 * 24) },
  { id: 2, target: 105, actor: 1, action: 'SUBMIT', note: '', created_at: ago(60 * 24 * 5) },
  { id: 3, target: 105, actor: 1, action: 'REJECT', note: '描述过于笼统，请补充参数说明与示例', created_at: ago(60 * 24 * 4) },
  { id: 4, target: 101, actor: 1, action: 'VERIFY', note: '抽查通过', created_at: ago(60 * 24 * 11) },
  { id: 5, target: 102, actor: 1, action: 'VERIFY', note: '', created_at: ago(60 * 24 * 7) },
  { id: 6, target: 106, actor: 1, action: 'VERIFY', note: '', created_at: ago(60 * 24 * 9) },
]

const toolById = (id: number) => tools.find((t) => t.id === id) ?? fail(404, '未找到。')

/** 可见性：管理员全部；普通用户=自己的 + verified OFFICIAL */
function visibleTo(tool: MockTool) {
  const user = currentUser()
  return isAdmin() || tool.author === user.id || (tool.tool_type === 'OFFICIAL' && tool.is_verified)
}

function canManage(tool: MockTool) {
  const user = currentUser()
  return isAdmin() || tool.author === user.id
}

const latestReview = (tool: MockTool) =>
  [...logs].reverse().find((l) => l.target === tool.id && (l.action === 'REJECT' || l.action === 'REVOKE'))

const avgRating = (toolId: number) => {
  const rows = ratings.filter((r) => r.tool === toolId)
  return rows.length ? rows.reduce((sum, r) => sum + r.rating, 0) / rows.length : null
}

/** 序列化（ToolRegistrySerializer 语义）；marketplace 端点不向管理员额外暴露他人源码 */
function payload(
  tool: MockTool,
  opts: { isAdmin?: boolean; isAuthor?: boolean; showReview?: boolean | undefined } = {},
): ToolRegistryEntry {
  const user = currentUser()
  const admin = opts.isAdmin ?? isAdmin()
  const author = opts.isAuthor ?? tool.author === user.id
  const showReview = opts.showReview ?? (admin || author)
  const review = showReview ? latestReview(tool) : undefined
  return {
    id: tool.id,
    tool_name: tool.tool_name,
    tool_type: tool.tool_type,
    category: tool.category,
    description: tool.description,
    input_schema: tool.input_schema,
    is_verified: tool.is_verified,
    is_active: tool.is_active,
    version: tool.version,
    installed_from: tool.installed_from,
    mine: author,
    handler_code: admin || author ? tool.handler_code : null,
    my_rating: ratings.find((r) => r.tool === tool.id && r.user === user.id)?.rating ?? null,
    review_action: review?.action ?? null,
    review_note: review?.note ?? null,
    created_at: tool.created_at,
    updated_at: tool.updated_at,
  }
}

// ── 静态检查（与 registry.check_* 同口径的子集）────────────────────────────

const NAME_RE = /^[a-z][a-z0-9_]{2,49}$/
const IMPORT_WHITELIST = new Set(['json', 'math', 're', 'random', 'statistics', 'itertools', 'collections', 'datetime', 'unicodedata', 'textwrap'])
const FORBIDDEN_CALLS = /(?<![\w.])(__import__|eval|exec|compile|open|input|breakpoint)\s*\(/
const BUILTIN_NAMES = new Set([
  'chain_tools', 'web_fetch', 'get_play_overview', 'pipeline_status', 'pipeline_next_steps',
  'memory_record_save', 'memory_record_search', 'list_skills', 'load_skill', 'ask_user',
])
const MAX_CODE_BYTES = 16 * 1024
const MAX_DESCRIPTION = 300
const MAX_CATEGORY = 50

function checkSchema(schema: unknown): Record<string, unknown> {
  if (schema == null) return {}
  if (typeof schema !== 'object' || Array.isArray(schema)) fail(400, 'input_schema 应为 JSON 对象')
  const s = schema as Record<string, unknown>
  if ('type' in s && s.type !== 'object' && !(Array.isArray(s.type) && s.type[0] === 'object')) {
    fail(400, 'input_schema.type 须为 object')
  }
  if (s.properties != null && (typeof s.properties !== 'object' || Array.isArray(s.properties))) {
    fail(400, 'input_schema.properties 应为对象')
  }
  const props = (s.properties ?? {}) as Record<string, unknown>
  const required = s.required
  if (required != null) {
    if (!Array.isArray(required)) fail(400, 'input_schema.required 应为数组')
    for (const key of required as unknown[]) {
      if (typeof key !== 'string' || !(key in props)) fail(400, `required 中的 ${formatScalar(key, '?')} 未在 properties 声明`)
    }
  }
  return s
}

function checkHandler(rawCode: unknown): asserts rawCode is string {
  if (typeof rawCode !== 'string' || !rawCode.trim()) fail(400, 'handler 源码不能为空')
  const code = rawCode
  if (new TextEncoder().encode(code).length > MAX_CODE_BYTES) fail(400, `handler 源码超过 ${MAX_CODE_BYTES} 字节上限`)
  if (/^\s*async\s+def\s+run\s*\(/m.test(code)) fail(400, 'run 不能是 async 函数')
  if (!/^def\s+run\s*\(\s*args\s*\)\s*:/m.test(code)) fail(400, 'handler 必须在顶层定义 run(args: dict) 函数')
  if (FORBIDDEN_CALLS.test(code)) fail(400, 'handler 包含不允许的调用（eval/exec/open 等）')
  for (const line of code.split('\n')) {
    const m = /^\s*(?:from\s+([\w.]+)\s+import|import\s+(.+))/.exec(line)
    if (!m) continue
    const fromModule = m[1]
    const importList = m[2] ?? ''
    const names = fromModule ? [fromModule] : importList.split(',').map((part) => part.trim().split(/\s+as\s+/)[0] ?? '')
    for (const name of names) {
      const root = name.split('.')[0]
      if (root && !IMPORT_WHITELIST.has(root)) fail(400, `不允许导入 ${name}；白名单：${[...IMPORT_WHITELIST].sort().join(', ')}`)
    }
  }
}

function checkName(rawName: unknown, exceptId?: number): asserts rawName is string {
  if (typeof rawName !== 'string' || !NAME_RE.test(rawName)) fail(400, '工具名须为 3-50 位小写字母/数字/下划线且以字母开头')
  const name = rawName
  if (tools.some((t) => t.id !== exceptId && t.tool_name === name)) fail(400, `工具名 ${name} 已存在`)
  if (BUILTIN_NAMES.has(name)) fail(400, `工具名 ${name} 与内置工具重名`)
}

function checkDescription(rawDescription: unknown): asserts rawDescription is string {
  if (typeof rawDescription !== 'string' || !rawDescription.trim()) fail(400, '工具描述不能为空')
  const description = rawDescription
  if (description.length > MAX_DESCRIPTION) fail(400, `描述超过 ${MAX_DESCRIPTION} 字上限`)
}

const newestLog = (target: number) => [...logs].reverse().find((l) => l.target === target)

function appendLog(target: number, action: ToolReviewAction, note: string) {
  logs.push({ id: S.nextId(), target, actor: currentUser().id, action, note, created_at: S.nowIso() })
}

function checkNote(note: unknown) {
  const text = typeof note === 'string' ? note : ''
  if (text.length > 500) fail(400, '审核附注超过 500 字上限')
  return text
}

function copyNameFor(toolName: string, userId: number) {
  const suffix = `__u${userId}`
  return toolName.slice(0, 50 - suffix.length) + suffix
}

// ── 文档自动生成（render_docs 同构；零 LLM、不含源码）──────────────────────

const SAMPLE_VALUE: Record<string, unknown> = { string: 'text', number: 0, integer: 0, boolean: true, array: [], object: {} }

function sampleFor(prop: unknown) {
  const type = prop && typeof prop === 'object' && !Array.isArray(prop) ? (prop as Record<string, unknown>).type : undefined
  const key = Array.isArray(type) ? type[0] : type
  return SAMPLE_VALUE[formatScalar(key, '')] ?? 'text'
}

function renderDocs(tool: MockTool) {
  const schema = tool.input_schema ?? {}
  const props = (schema.properties ?? {}) as Record<string, Record<string, unknown>>
  const required = Array.isArray(schema.required) ? (schema.required as unknown[]).filter((r): r is string => typeof r === 'string') : []
  const lines = [
    `# 工具：\`${tool.tool_name}\``,
    '',
    `- 分类：${tool.category || '（无）'}`,
    `- 类型：${tool.tool_type} · 版本 v${tool.version} · ${tool.is_verified ? '已验证' : '未验证'}`,
    '',
    '## 描述',
    '',
    tool.description,
    '',
  ]
  if (Object.keys(props).length) {
    lines.push('## 参数', '', '| 名称 | 类型 | 必填 |', '|---|---|---|')
    for (const [name, prop] of Object.entries(props)) {
      const raw = prop && typeof prop === 'object' && !Array.isArray(prop) ? prop.type ?? '-' : '-'
      const type = Array.isArray(raw) ? raw.map((item) => formatScalar(item, '-')).join('|') : formatScalar(raw, '-')
      lines.push(`| \`${name}\` | ${type} | ${required.includes(name) ? '是' : '否'} |`)
    }
    lines.push('')
    const sample = Object.fromEntries(Object.entries(props).map(([name, prop]) => [name, sampleFor(prop)]))
    lines.push('## 示例入参', '', '```json', JSON.stringify(sample, null, 2), '```', '')
  } else {
    lines.push('## 参数', '', '本工具无需入参（`args` 传空对象即可）。', '')
  }
  lines.push(
    '## 执行边界',
    '',
    '- 在隔离子进程中执行：仅白名单 import、无网络/文件/数据库访问；',
    '- 墙钟超时与输出上限见部署配置（mock 试运行超时 2s / 输出 64KB）；',
    '- handler 源码不随本文档输出（源码仅作者与平台管理员可读）。',
    '',
  )
  return lines.join('\n')
}

export const toolRoutes: Record<string, (ctx: Ctx) => unknown> = {
  'GET /assistant/tools/': () => {
    if (!enabled()) return { tools: [], enabled: false }
    // 与后端 list 一致：is_admin 传 False，源码只回给作者（管理员管理他人条目时不含源码）；
    // 审核附注例外——文档约定「仅作者/管理员可见」，管理员列表仍可见最新驳回原因
    return {
      tools: tools.filter(visibleTo).map((t) => payload(t, { isAdmin: false, showReview: isAdmin() ? true : undefined })),
      enabled: true,
    }
  },

  'POST /assistant/tools/': ({ body }) => {
    requireEnabled()
    const toolType = body?.tool_type ?? 'CUSTOM'
    if (toolType === 'OFFICIAL' && !isAdmin()) fail(403, '仅平台管理员可创建官方工具')
    if (toolType !== 'OFFICIAL' && toolType !== 'CUSTOM') fail(400, '工具类型非法')
    const toolName = body?.tool_name
    checkName(toolName)
    const description = body?.description
    checkDescription(description)
    const schema = checkSchema(body?.input_schema)
    const handlerCode = body?.handler_code
    checkHandler(handlerCode)
    const tool: MockTool = {
      id: S.nextId(),
      tool_name: toolName,
      tool_type: toolType,
      category: formatText(body?.category ?? '', '').slice(0, MAX_CATEGORY),
      description,
      input_schema: schema,
      handler_code: handlerCode,
      author: currentUser().id,
      is_verified: false,
      is_active: false,
      version: 1,
      installed_from: null,
      created_at: S.nowIso(),
      updated_at: S.nowIso(),
    }
    tools.push(tool)
    return S.mockResponse(payload(tool), {}, 201)
  },

  '(?:PUT|PATCH) /assistant/tools/(\\d+)/': ({ params, body }) => {
    requireEnabled()
    const tool = toolById(Number(params[0]))
    if (!visibleTo(tool) || !canManage(tool)) fail(403, '仅工具作者或平台管理员可操作')
    const expected = body?.expected_version
    if (typeof expected !== 'number' || !Number.isInteger(expected)) fail(400, 'expected_version 必填且为整数')
    if (expected !== tool.version) fail(409, `版本冲突：期望 ${expected}，当前 ${tool.version}`)
    const fields = ['tool_name', 'category', 'description', 'input_schema', 'handler_code'].filter((key) => key in (body ?? {}))
    if (!fields.length) fail(400, '无可更新字段')
    let nextName = tool.tool_name
    if ('tool_name' in body) {
      const candidate = body.tool_name
      checkName(candidate, tool.id)
      nextName = candidate
    }
    let nextDescription = tool.description
    if ('description' in body) {
      const candidate = body.description
      checkDescription(candidate)
      nextDescription = candidate
    }
    // 校验顺序与旧 mock 一致：tool_name → description → input_schema → handler_code
    const schema = 'input_schema' in body ? checkSchema(body.input_schema) : tool.input_schema
    let nextHandler = tool.handler_code
    if ('handler_code' in body) {
      const candidate = body.handler_code
      checkHandler(candidate)
      nextHandler = candidate
    }
    Object.assign(tool, {
      tool_name: nextName,
      category: 'category' in body ? formatText(body.category ?? '', '').slice(0, MAX_CATEGORY) : tool.category,
      description: nextDescription,
      input_schema: schema,
      handler_code: nextHandler,
      version: tool.version + 1,
      updated_at: S.nowIso(),
    })
    return payload(tool)
  },

  'DELETE /assistant/tools/(\\d+)/': ({ params }) => {
    requireEnabled()
    const tool = toolById(Number(params[0]))
    if (!canManage(tool)) fail(403, '仅工具作者或平台管理员可操作')
    tools.splice(tools.indexOf(tool), 1)
    for (let i = ratings.length - 1; i >= 0; i -= 1) {
      const rating = ratings[i]
      if (rating?.tool === tool.id) ratings.splice(i, 1)
    }
    for (let i = logs.length - 1; i >= 0; i -= 1) {
      const log = logs[i]
      if (log?.target === tool.id) logs.splice(i, 1)
    }
    // 安装副本保留（installed_from SET_NULL），与后端语义一致
    for (const copy of tools) if (copy.installed_from === tool.id) copy.installed_from = null
    return null
  },

  'POST /assistant/tools/(\\d+)/activate/': ({ params }) => {
    requireEnabled()
    const tool = toolById(Number(params[0]))
    if (!canManage(tool)) fail(403, '仅工具作者或平台管理员可操作')
    tool.is_active = true
    tool.updated_at = S.nowIso()
    return payload(tool)
  },

  'POST /assistant/tools/(\\d+)/deactivate/': ({ params }) => {
    requireEnabled()
    const tool = toolById(Number(params[0]))
    if (!canManage(tool)) fail(403, '仅工具作者或平台管理员可操作')
    tool.is_active = false
    tool.updated_at = S.nowIso()
    return payload(tool)
  },

  'POST /assistant/tools/(\\d+)/try_run/': ({ params, body }) => {
    requireEnabled()
    const tool = toolById(Number(params[0]))
    if (!canManage(tool)) fail(403, '仅工具作者或平台管理员可操作')
    const args = body?.args ?? {}
    if (typeof args !== 'object' || args === null || Array.isArray(args)) throw S.httpError(400, { args: '应为 JSON 对象' })
    if (/while\s+True/.test(tool.handler_code)) return { ok: false, error: '沙箱执行超时（2.0s）' }
    const raised = /raise\s+(\w+)\s*\(\s*["']([^"']*)["']\s*\)/.exec(tool.handler_code)
    if (raised) return { ok: false, error: `${raised[1]}: ${raised[2]}` }
    return { ok: true, result: { echo: args, tool: tool.tool_name } }
  },

  'POST /assistant/tools/(\\d+)/submit/': ({ params, body }) => {
    requireEnabled()
    const tool = toolById(Number(params[0]))
    if (!canManage(tool)) fail(403, '仅工具作者或平台管理员可操作')
    appendLog(tool.id, 'SUBMIT', checkNote(body?.note))
    return { detail: '已送审', target: tool.id }
  },

  'POST /assistant/tools/(\\d+)/verify/': ({ params, body }) => {
    requireEnabled()
    if (!isAdmin()) fail(403, '仅平台管理员可验证工具')
    const tool = toolById(Number(params[0]))
    appendLog(tool.id, 'VERIFY', checkNote(body?.note))
    tool.is_verified = true
    tool.updated_at = S.nowIso()
    return payload(tool, { isAdmin: true, isAuthor: tool.author === currentUser().id, showReview: false })
  },

  'POST /assistant/tools/(\\d+)/reject/': ({ params, body }) => {
    requireEnabled()
    if (!isAdmin()) fail(403, '仅平台管理员可审核')
    const tool = toolById(Number(params[0]))
    const note = checkNote(body?.note)
    if (!note.trim()) fail(400, 'REJECT 必须填写附注（驳回/下架原因须可达作者）')
    if (tool.is_verified) fail(400, '已验证条目不能驳回（已上架条目请用下架）')
    appendLog(tool.id, 'REJECT', note)
    tool.is_active = false
    tool.updated_at = S.nowIso()
    return payload(tool, { isAdmin: true, isAuthor: tool.author === currentUser().id, showReview: true })
  },

  'POST /assistant/tools/(\\d+)/revoke/': ({ params, body }) => {
    requireEnabled()
    if (!isAdmin()) fail(403, '仅平台管理员可审核')
    const tool = toolById(Number(params[0]))
    const note = checkNote(body?.note)
    if (!note.trim()) fail(400, 'REVOKE 必须填写附注（驳回/下架原因须可达作者）')
    if (!tool.is_verified) fail(400, '未验证条目无需下架（未上架请用驳回）')
    appendLog(tool.id, 'REVOKE', note)
    tool.is_verified = false
    tool.is_active = false
    tool.updated_at = S.nowIso()
    return payload(tool, { isAdmin: true, isAuthor: tool.author === currentUser().id, showReview: true })
  },

  'GET /assistant/tools/reviews/': () => {
    requireEnabled()
    if (!isAdmin()) fail(403, '仅平台管理员可见审核队列')
    const rows = tools
      .filter((tool) => newestLog(tool.id)?.action === 'SUBMIT')
      .map((tool) => {
        const submit = [...logs].reverse().find((l) => l.target === tool.id && l.action === 'SUBMIT')
        return {
          ...payload(tool, { isAdmin: true, showReview: false }),
          submitted_at: submit?.created_at ?? null,
          submit_note: submit?.note ?? '',
        }
      })
    return { tools: rows }
  },

  'GET /assistant/tools/marketplace/': ({ query }) => {
    if (!enabled()) return { tools: [], enabled: false }
    const category = formatText(query.category ?? '', '').trim()
    const q = formatText(query.q ?? '', '').trim().toLowerCase()
    const rows = tools
      .filter((tool) => tool.tool_type === 'OFFICIAL' && tool.is_verified)
      .filter((tool) => !category || tool.category === category)
      .filter((tool) => !q || tool.tool_name.toLowerCase().includes(q) || tool.description.toLowerCase().includes(q))
      .map((tool) => {
        const avg = avgRating(tool.id)
        return {
          ...payload(tool, { isAdmin: false, isAuthor: tool.author === currentUser().id }),
          avg_rating: avg == null ? null : avg.toFixed(2),
          rating_count: ratings.filter((r) => r.tool === tool.id).length,
          install_count: tools.filter((t) => t.installed_from === tool.id).length,
          has_docs: Object.keys((tool.input_schema?.properties ?? {}) as Record<string, unknown>).length > 0,
        }
      })
    return { tools: rows, enabled: true }
  },

  'POST /assistant/tools/(\\d+)/marketplace/install/': ({ params }) => {
    requireEnabled()
    const source = toolById(Number(params[0]))
    if (source.tool_type !== 'OFFICIAL' || !source.is_verified) fail(409, '仅市场（verified OFFICIAL）条目可安装')
    const user = currentUser()
    const existing = tools.find((t) => t.author === user.id && t.installed_from === source.id)
    if (existing) return { installed: false, id: existing.id, tool: payload(existing) }
    const copyName = copyNameFor(source.tool_name, user.id)
    if (tools.some((t) => t.tool_name === copyName)) fail(409, `工具名 ${copyName} 已存在`)
    const copy: MockTool = {
      ...source,
      id: S.nextId(),
      tool_name: copyName,
      tool_type: 'CUSTOM',
      author: user.id,
      is_verified: false,
      is_active: false,
      version: 1,
      installed_from: source.id,
      created_at: S.nowIso(),
      updated_at: S.nowIso(),
    }
    tools.push(copy)
    return S.mockResponse({ installed: true, id: copy.id, tool: payload(copy) }, {}, 201)
  },

  'POST /assistant/tools/(\\d+)/rate/': ({ params, body }) => {
    requireEnabled()
    const tool = toolById(Number(params[0]))
    if (!visibleTo(tool)) fail(404, '未找到。')
    if (tool.author === currentUser().id) fail(400, '不能评自己的工具')
    const rating = body?.rating
    if (typeof rating !== 'number' || !Number.isInteger(rating)) throw S.httpError(400, { rating: '必填且为整数' })
    if (rating < 1 || rating > 5) fail(400, '评分须为 1-5 的整数')
    const comment = typeof body?.comment === 'string' ? body.comment : ''
    if (comment.length > 200) fail(400, '评论超过 200 字上限')
    const user = currentUser()
    const existing = ratings.find((r) => r.tool === tool.id && r.user === user.id)
    if (existing) {
      Object.assign(existing, { rating, comment, updated_at: S.nowIso() })
    } else {
      ratings.push({ tool: tool.id, user: user.id, rating, comment, created_at: S.nowIso(), updated_at: S.nowIso() })
    }
    const avg = avgRating(tool.id)
    return { rating, comment, avg_rating: avg == null ? null : avg.toFixed(2) }
  },

  'GET /assistant/tools/(\\d+)/docs/': ({ params }) => {
    requireEnabled()
    const tool = toolById(Number(params[0]))
    const isMarket = tool.tool_type === 'OFFICIAL' && tool.is_verified
    if (!(isAdmin() || tool.author === currentUser().id || isMarket)) fail(404, '未找到。')
    return { doc: renderDocs(tool) }
  },
}
