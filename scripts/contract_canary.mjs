#!/usr/bin/env node
/**
 * 契约 canary：只读对比后端 serializer 字段与前端 TypeScript 类型。
 *
 * 用法：
 *   node scripts/contract_canary.mjs            # 默认后端路径 ../ShortPlayGenerating
 *   SHORTPLAY_BACKEND_ROOT=<path> node scripts/contract_canary.mjs
 *   node scripts/contract_canary.mjs --strict   # 前端多出的字段也视为错误
 *   node scripts/contract_canary.mjs --json
 *
 * 边界：
 * - 静态字段对照，不是真实 HTTP 验收；R4 的隔离后端 smoke 仍必须单独跑。
 * - 后端仓库不可用时输出 SKIP 并退出 0，不阻塞纯前端环境。
 * - `backendOnly` 只用于 serializer 的 write_only 字段（不会出现在响应里）。
 */

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const has = (name) => argv.includes(name)
const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR
const c = useColor
  ? {
      red: (s) => `\x1b[31m${s}\x1b[0m`,
      green: (s) => `\x1b[32m${s}\x1b[0m`,
      yellow: (s) => `\x1b[33m${s}\x1b[0m`,
      dim: (s) => `\x1b[2m${s}\x1b[0m`,
      bold: (s) => `\x1b[1m${s}\x1b[0m`,
    }
  : { red: (s) => s, green: (s) => s, yellow: (s) => s, dim: (s) => s, bold: (s) => s }

const backendRoot =
  process.env.SHORTPLAY_BACKEND_ROOT ?? join(dirname(ROOT), 'ShortPlayGenerating')

/**
 * 每个契约项对应一个真实端点。backendOnly 是 serializer 的 write_only 字段，
 * 不在响应中返回，因此前端类型不需要它们。
 */
const CONTRACTS = [
  {
    name: 'Play',
    endpoint: 'GET /api/plays/',
    serializerFile: 'apps/creation/serializers/play.py',
    serializer: 'PlaySerializer',
    frontendFile: 'src/types/models.ts',
    interface: 'Play',
    backendOnly: ['agent_config_id', 'creator_flow'],
  },
  {
    name: 'Asset',
    endpoint: 'GET /api/assets/',
    serializerFile: 'apps/creation/serializers/asset.py',
    serializer: 'AssetSerializer',
    frontendFile: 'src/types/models.ts',
    interface: 'Asset',
    backendOnly: ['depends_on_ids'],
  },
  {
    name: 'LibraryAsset',
    endpoint: 'GET /api/asset-library/',
    serializerFile: 'apps/creation/serializers/asset.py',
    serializer: 'AssetLibrarySerializer',
    frontendFile: 'src/types/models.ts',
    interface: 'LibraryAsset',
    backendOnly: [],
  },
  {
    name: 'TaskRecord',
    endpoint: 'task records',
    serializerFile: 'apps/creation/serializers/operations.py',
    serializer: 'TaskRecordSerializer',
    frontendFile: 'src/types/models.ts',
    interface: 'TaskRecord',
    backendOnly: [],
  },
  {
    name: 'CreationModel',
    endpoint: 'GET /api/ai-models/creation/',
    serializerFile: 'apps/ai_gateway/serializers.py',
    serializer: 'AIModelCreationSerializer',
    frontendFile: 'src/types/models.ts',
    interface: 'CreationModel',
    backendOnly: [],
  },
  {
    name: 'AIProvider',
    endpoint: 'GET /api/ai-providers/',
    serializerFile: 'apps/ai_gateway/serializers.py',
    serializer: 'AIProviderSerializer',
    frontendFile: 'src/types/models.ts',
    interface: 'AIProvider',
    backendOnly: [],
  },
  {
    name: 'AssistantMessage',
    endpoint: 'assistant messages',
    serializerFile: 'apps/creation/assistant/serializers.py',
    serializer: 'AssistantMessageSerializer',
    frontendFile: 'src/types/assistant.ts',
    interface: 'AssistantMessage',
    backendOnly: [],
  },
]

/** 提取 Python serializer 类块，避免把下一个类也算进来。 */
function pythonClassBlock(text, className) {
  const match = new RegExp(`^class ${className}\\(`, 'm').exec(text)
  if (!match) return null
  const rest = text.slice(match.index)
  const next = rest.slice(1).search(/^class \w+/m)
  return next >= 0 ? rest.slice(0, next + 1) : rest
}

function parseSerializerFields(text, className) {
  const block = pythonClassBlock(text, className)
  if (!block) return null
  const fieldsMatch = block.match(/\bfields\s*=\s*[\[(]([\s\S]*?)[\])]/)
  if (!fieldsMatch) return null
  const fields = []
  for (const m of fieldsMatch[1].matchAll(/"([^"]+)"|'([^']+)'/g)) {
    fields.push(m[1] ?? m[2])
  }
  return fields.length ? fields : null
}

/** 提取 TS interface 的顶层属性名（跟踪花括号深度，跳过嵌套对象内部字段）。 */
function parseInterfaceFields(text, interfaceName) {
  const match = new RegExp(
    `export interface ${interfaceName}(?:\\s+extends[^\\{]+)?\\s*\\{`,
  ).exec(text)
  if (!match) return null
  let i = match.index + match[0].length
  let depth = 1
  let body = ''
  while (i < text.length && depth > 0) {
    const ch = text[i]
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) break
    }
    body += ch
    i += 1
  }
  const cleaned = body
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
  const fields = []
  let braces = 0
  for (const line of cleaned.split(/\r?\n/)) {
    if (braces === 0) {
      const prop = /^\s*(?:readonly\s+)?([A-Za-z_$][\w$]*)\??\s*:/.exec(line)
      if (prop) fields.push(prop[1])
    }
    for (const ch of line) {
      if (ch === '{') braces += 1
      else if (ch === '}') braces -= 1
    }
  }
  return fields.length ? fields : null
}

function main() {
  if (!existsSync(backendRoot)) {
    console.log(
      c.yellow(
        `SKIP 契约 canary：后端仓库不存在（${backendRoot}）。` +
          '设置 SHORTPLAY_BACKEND_ROOT 后重跑；这不是真实后端验收。',
      ),
    )
    process.exit(0)
  }

  const results = []
  const problems = []
  const warnings = []
  for (const contract of CONTRACTS) {
    const backendFile = join(backendRoot, contract.serializerFile)
    const frontendFile = join(ROOT, contract.frontendFile)
    if (!existsSync(backendFile)) {
      problems.push(`${contract.name}: 后端文件不存在 ${contract.serializerFile}`)
      results.push({ ...contract, ok: false, error: 'backend file missing' })
      continue
    }
    if (!existsSync(frontendFile)) {
      problems.push(`${contract.name}: 前端文件不存在 ${contract.frontendFile}`)
      results.push({ ...contract, ok: false, error: 'frontend file missing' })
      continue
    }
    const backendFields = parseSerializerFields(
      readFileSync(backendFile, 'utf8'),
      contract.serializer,
    )
    const frontendFields = parseInterfaceFields(
      readFileSync(frontendFile, 'utf8'),
      contract.interface,
    )
    if (!backendFields) {
      problems.push(`${contract.name}: 找不到 ${contract.serializer} 的 fields 列表`)
      results.push({ ...contract, ok: false, error: 'serializer fields not found' })
      continue
    }
    if (!frontendFields) {
      problems.push(`${contract.name}: 找不到前端 interface ${contract.interface}`)
      results.push({ ...contract, ok: false, error: 'interface not found' })
      continue
    }

    for (const field of contract.backendOnly) {
      if (!backendFields.includes(field)) {
        warnings.push(
          `${contract.name}: backendOnly 配置过期，${field} 已不在 ${contract.serializer} 中`,
        )
      }
    }
    const readable = backendFields.filter((f) => !contract.backendOnly.includes(f))
    const missing = readable.filter((f) => !frontendFields.includes(f))
    const extra = frontendFields.filter((f) => !readable.includes(f))
    if (missing.length) {
      problems.push(`${contract.name}: 前端缺少后端返回字段 ${missing.join(', ')}`)
    }
    if (extra.length) {
      const msg = `${contract.name}: 前端多出后端未返回字段 ${extra.join(', ')}`
      if (has('--strict')) problems.push(msg)
      else warnings.push(msg)
    }
    results.push({
      name: contract.name,
      endpoint: contract.endpoint,
      backendFieldCount: readable.length,
      frontendFieldCount: frontendFields.length,
      missing,
      extra,
      ok: missing.length === 0 && (!has('--strict') || extra.length === 0),
    })
  }

  if (has('--json')) {
    process.stdout.write(
      JSON.stringify(
        { backendRoot, contracts: results, problems, warnings, strict: has('--strict') },
        null,
        2,
      ) + '\n',
    )
  } else {
    console.log(c.bold('\ncontract canary（静态字段对照，不是真实后端验收）'))
    for (const r of results) {
      const state = r.ok ? c.green('ok') : c.red('drift')
      console.log(
        `  ${state} ${r.name.padEnd(18)} ${r.backendFieldCount ?? '?'} backend / ${r.frontendFieldCount ?? '?'} frontend`,
      )
      if (r.missing?.length) console.log(c.red(`      前端缺少: ${r.missing.join(', ')}`))
      if (r.extra?.length) console.log(c.yellow(`      前端多出: ${r.extra.join(', ')}`))
    }
    for (const w of warnings) console.log(c.yellow(`  warning: ${w}`))
    for (const p of problems) console.log(c.red(`  error: ${p}`))
    console.log(
      `\n${problems.length ? c.red('FAIL') : warnings.length ? c.yellow('WARN') : c.green('PASS')}` +
        c.dim(`  （后端只读：${backendRoot}）`) +
        '\n',
    )
  }

  process.exit(problems.length ? 1 : 0)
}

main()