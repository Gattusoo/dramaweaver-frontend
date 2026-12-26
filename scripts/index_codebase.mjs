#!/usr/bin/env node
/**
 * 从真实源码生成前端结构索引，不依赖目录名推断功能。
 *
 *   npm run index                         # 重建 docs/engineering/codebase-index.json
 *   npm run index:check                   # 只检查索引是否与当前结构一致
 *   node scripts/index_codebase.mjs --file src/api/plays.ts
 *   node scripts/index_codebase.mjs --route console/:playId
 *   node scripts/index_codebase.mjs --endpoint /plays/
 *
 * 查询直接扫描当前源码，不读取旧索引，也不写文件。这里只索引前端调用关系，
 * 不证明后端端点存在或字段契约正确；契约仍需按 delivery-quality-gate skill R3 核对后端。
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(ROOT, 'src')
const OUTPUT = join(ROOT, 'docs', 'engineering', 'codebase-index.json')
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.css'])
const argv = process.argv.slice(2)

function usage() {
  console.log(`用法：
  node scripts/index_codebase.mjs                 重建索引
  node scripts/index_codebase.mjs --check         检查索引是否过期
  node scripts/index_codebase.mjs --file <path>   文件依赖、被依赖、导出、端点
  node scripts/index_codebase.mjs --route <text>  路由与页面模块
  node scripts/index_codebase.mjs --endpoint <text> 端点定义与可达页面

路径使用 /；查询直接扫描源码，不写入索引。`)
}

function argValue(name) {
  const index = argv.indexOf(name)
  return index >= 0 ? argv[index + 1] : undefined
}

function slash(path) {
  return path.split(sep).join('/')
}

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const full = join(directory, entry.name)
      return entry.isDirectory() ? walk(full) : [full]
    })
}

const absoluteSources = walk(SRC).filter((file) => SOURCE_EXTENSIONS.has(extname(file)))
const sources = new Map(
  absoluteSources.map((full) => {
    const path = slash(relative(ROOT, full))
    // 仓库约定全仓 LF；Windows 本地工作区可能出现 CRLF 检出（attr eol=lf 只在 add 时规范化），
    // 按 LF 规范化后再算行数与 sha256，避免索引随检出环境漂移、Linux CI 误判过期（2026-12-26 run 27 实测）。
    const text = readFileSync(full, 'utf8').replace(/\r\n?/g, '\n')
    return [path, {
      path,
      full,
      text,
      lines: text.split('\n').length,
      sha256: createHash('sha256').update(text).digest('hex'),
    }]
  }),
)

function lineAt(text, offset) {
  let line = 1
  for (let i = 0; i < offset; i += 1) if (text.charCodeAt(i) === 10) line += 1
  return line
}

function resolveSource(specifier, importer) {
  let base
  if (specifier.startsWith('@/')) base = join(SRC, specifier.slice(2))
  else if (specifier.startsWith('.')) base = resolve(dirname(join(ROOT, importer)), specifier)
  else return null
  const candidates = [
    base,
    ...['.ts', '.tsx', '.css', '.js', '.jsx'].map((ext) => `${base}${ext}`),
    ...['index.ts', 'index.tsx', 'index.css'].map((name) => join(base, name)),
  ]
  const found = candidates.find((candidate) => existsSync(candidate) && sources.has(slash(relative(ROOT, candidate))))
  return found ? slash(relative(ROOT, found)) : `UNRESOLVED:${slash(relative(ROOT, base))}`
}

function importSpecifiers(text) {
  const found = []
  // 静态 import/export from，以及无副作用 import；不跨字符串无限回溯。
  const staticImport = /\b(?:import|export)\s+(?:type\s+)?(?:[\w*{}\s,$]+\s+from\s+)?['"]([^'"]+)['"]/g
  const dynamicImport = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  for (const regex of [staticImport, dynamicImport]) {
    for (const match of text.matchAll(regex)) found.push({ specifier: match[1], offset: match.index })
  }
  return found.sort((a, b) => a.offset - b.offset)
}

function exportedSymbols(text) {
  const symbols = []
  const declaration = /^export\s+(?:declare\s+)?(?:default\s+)?(?:async\s+)?(?:function|class|const|let|var|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm
  for (const match of text.matchAll(declaration)) {
    symbols.push({ name: match[1], line: lineAt(text, match.index) })
  }
  for (const match of text.matchAll(/^export\s*\{([^}]+)\}/gm)) {
    for (const item of match[1].split(',')) {
      const cleaned = item.trim().replace(/^type\s+/, '')
      if (!cleaned) continue
      const name = cleaned.split(/\s+as\s+/).at(-1)?.trim()
      if (name) symbols.push({ name, line: lineAt(text, match.index) })
    }
  }
  return symbols.sort((a, b) => a.line - b.line || a.name.localeCompare(b.name))
}

function normalizeEndpoint(path) {
  return path.replace(/\$\{([^}]+)\}/g, '{$1}')
}

function endpointOwner(text, offset) {
  const exportsBefore = [...text.matchAll(/^export\s+(?:default\s+)?(?:async\s+)?(?:function|const)\s+([A-Za-z_$][\w$]*)/gm)]
    .filter((match) => match.index <= offset)
  const owner = exportsBefore.at(-1)?.[1] ?? null
  if (!owner) return null
  const ownerOffset = exportsBefore.at(-1).index
  // API facade 的方法通常缩进两格；保留 facade.method，减少逐个打开文件查找。
  const methods = [...text.matchAll(/^\s{2}(?:async\s+)?([A-Za-z_$][\w$]*)\s*(?::|\()/gm)]
    .filter((match) => match.index > ownerOffset && match.index <= offset)
  return methods.length ? `${owner}.${methods.at(-1)[1]}` : owner
}

function extractEndpoints(file) {
  const endpoints = []
  const patterns = [
    { kind: 'REST', regex: /\bhttp\.(get|post|put|patch|delete)(?:<[^>]*>)?\s*\(\s*(['"`])([^'"`]+)\2/g },
    { kind: 'download', regex: /\bhttpBinary\.(get|post)(?:<[^>]*>)?\s*\(\s*(['"`])([^'"`]+)\2/g },
    { kind: 'REST', regex: /\bfetchAll(?:<[^>]+>)?\s*\(\s*(['"`])([^'"`]+)\1/g, method: 'GET' },
    { kind: 'websocket', regex: /\bnew\s+WebSocket\s*\(\s*(['"`])([^'"`]+)\1/g, method: 'WS' },
  ]
  for (const pattern of patterns) {
    for (const match of file.text.matchAll(pattern.regex)) {
      const isFetch = pattern.regex.source.startsWith('\\bfetchAll')
      const isSocket = pattern.kind === 'websocket'
      const method = pattern.method ?? match[1].toUpperCase()
      const rawPath = isFetch || isSocket ? match[2] : match[3]
      endpoints.push({
        file: file.path,
        line: lineAt(file.text, match.index),
        owner: endpointOwner(file.text, match.index),
        kind: pattern.kind,
        method,
        path: normalizeEndpoint(rawPath),
      })
    }
  }
  return endpoints.sort((a, b) => a.line - b.line || a.path.localeCompare(b.path))
}

const files = {}
const importers = new Map([...sources.keys()].map((path) => [path, new Set()]))
for (const file of sources.values()) {
  const dependencies = []
  const externalDependencies = []
  const imports = importSpecifiers(file.text).map((item) => {
    const resolved = resolveSource(item.specifier, file.path)
    const entry = {
      specifier: item.specifier,
      resolved,
      line: lineAt(file.text, item.offset),
    }
    if (resolved) {
      dependencies.push(resolved)
      if (!resolved.startsWith('UNRESOLVED:')) importers.get(resolved)?.add(file.path)
    } else {
      externalDependencies.push(item.specifier)
    }
    return entry
  })
  files[file.path] = {
    lines: file.lines,
    sha256: file.sha256,
    exports: exportedSymbols(file.text),
    imports,
    dependencies: [...new Set(dependencies)].sort(),
    unresolvedImports: dependencies.filter((path) => path.startsWith('UNRESOLVED:')),
    externalDependencies: [...new Set(externalDependencies)].sort(),
    importedBy: [],
    endpoints: extractEndpoints(file),
  }
}
for (const [path, consumers] of importers) files[path].importedBy = [...consumers].sort()

const routerPath = 'src/router/index.tsx'
const routerText = sources.get(routerPath).text
const lazyModules = new Map(
  [...routerText.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*lazy\(\(\)\s*=>\s*import\(['"]([^'"]+)['"]\)\)/g)]
    .map((match) => [match[1], resolveSource(match[2], routerPath)]),
)
const REDIRECT_COMPONENTS = new Map([
  ['RootRedirect', '/create'],
  ['PlayEditRedirect', '/plays/{id}'],
  ['AIProvidersRedirect', '/settings?tab=providers'],
  ['DashboardRedirect', '/admin?tab=dashboard&view={view}'],
])
const routes = []
for (const match of routerText.matchAll(/\{\s*(path:\s*['"]([^'"]+)['"]|index:\s*true),\s*element:\s*<([A-Za-z_$][\w$]*)([\s\S]*?)\/>/g)) {
  const component = match[3]
  const redirect = /to=\{?["']([^"']+)["']\}?/.exec(match[4])?.[1]
    ?? REDIRECT_COMPONENTS.get(component)
    ?? null
  routes.push({
    path: component === 'MainLayout' ? '/' : match[1].startsWith('index') ? '/' : match[2] === '*' ? '*' : `/${match[2]}`,
    index: match[1].startsWith('index'),
    role: component === 'MainLayout'
      ? 'layout'
      : redirect
        ? 'redirect'
        : component === 'NotFound' ? 'not-found' : 'page',
    component,
    module: lazyModules.get(component) ?? routerPath,
    redirect,
    line: lineAt(routerText, match.index),
  })
}
const routeModules = new Set(routes.filter((route) => route.role === 'page').map((route) => route.module))

function routeClosure(filePath) {
  const visited = new Set()
  const queue = [filePath]
  const matched = new Set()
  while (queue.length) {
    const current = queue.shift()
    if (visited.has(current)) continue
    visited.add(current)
    if (routeModules.has(current)) {
      for (const route of routes.filter((item) => item.module === current)) matched.add(route.path)
    }
    for (const consumer of files[current]?.importedBy ?? []) queue.push(consumer)
  }
  return [...matched].sort()
}

const endpoints = Object.values(files).flatMap((file) => file.endpoints).map((endpoint) => ({
  ...endpoint,
  directConsumers: files[endpoint.file].importedBy,
  routes: routeClosure(endpoint.file),
}))

const reachable = new Set()
const reachQueue = ['src/main.tsx']
while (reachQueue.length) {
  const current = reachQueue.shift()
  if (reachable.has(current) || !files[current]) continue
  reachable.add(current)
  reachQueue.push(...files[current].dependencies.filter((path) => !path.startsWith('UNRESOLVED:')))
}

function testManifest() {
  const smokePath = join(ROOT, 'scripts', 'smoke_mock.mjs')
  const smoke = readFileSync(smokePath, 'utf8')
  const suiteList = (name) => {
    const start = smoke.indexOf(`const ${name} = [`)
    if (start < 0) return []
    const contentStart = smoke.indexOf('[', start) + 1
    const end = smoke.indexOf('\n]', contentStart)
    // ALL_MOCK_TESTS = [...CORE_TESTS, ...]：展开父数组，避免默认核心套件丢失。
    const declared = [...smoke.slice(contentStart, end).matchAll(/'([^']+\.mjs)'/g)].map((match) => `tests/${match[1]}`)
    return [...new Set(name === 'ALL_MOCK_TESTS' ? [...suiteList('CORE_TESTS'), ...declared] : declared)]
  }
  const visual = readFileSync(join(ROOT, 'tests', 'visual_audit.mjs'), 'utf8')
  const visualRoutes = (name) => {
    const start = visual.indexOf(`const ${name} = [`)
    if (start < 0) return []
    const contentStart = visual.indexOf('[', start) + 1
    const end = visual.indexOf('\n]', contentStart)
    return [...visual.slice(contentStart, end).matchAll(/'(\/[^']+)'/g)].map((match) => match[1])
  }
  const defaultVisual = visualRoutes('DEFAULT_ROUTES')
  const fullVisual = [...new Set([...defaultVisual, ...visualRoutes('FULL_ROUTES')])]
  const fullVisualPaths = new Set(fullVisual.map((route) => route.split('?')[0]))
  const backendDrivers = walk(join(ROOT, 'tests'))
    .filter((file) => /smoke_[a-z_]+\.py$/.test(file))
    .map((file) => slash(relative(ROOT, file)))
    .sort()
  const mockSuites = suiteList('ALL_MOCK_TESTS')
  return {
    note: '这里只记录套件入口与静态覆盖，不代表测试已通过。backend smoke 必须按各自 Python 驱动使用隔离 Django + 临时 sqlite。',
    coreMockSuites: suiteList('CORE_TESTS'),
    allMockSuites: mockSuites,
    backendDrivers,
    visual: {
      runner: 'tests/visual_audit.mjs',
      defaultRoutes: defaultVisual,
      fullRoutes: fullVisual,
      actualRoutesMissingFromFull: routes
        .filter((route) => route.role !== 'redirect')
        .map((route) => route.path)
        .filter((path) => path && !path.includes(':') && !['*', '/', '//'].includes(path) && !fullVisualPaths.has(path)),
    },
  }
}

function buildIndex() {
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    root: '.',
    scope: '前端源码结构；不是后端 API 契约或测试通过证明',
    entry: 'src/main.tsx',
    router: routerPath,
    summary: {
      sourceFiles: Object.keys(files).length,
      reachableSourceFiles: reachable.size,
      routeEntries: routes.length,
      pageRoutes: routes.filter((route) => route.role === 'page').length,
      redirectRoutes: routes.filter((route) => route.role === 'redirect').length,
      endpoints: endpoints.length,
      unresolvedImports: Object.values(files).flatMap((file) => file.dependencies)
        .filter((path) => path.startsWith('UNRESOLVED:')).length,
    },
    files,
    routes,
    endpoints,
    unreachableSourceFiles: Object.keys(files).filter((path) => !reachable.has(path)).sort(),
    tests: testManifest(),
  }
}

function withoutTimestamp(index) {
  const { generatedAt, ...stable } = index
  return stable
}

const index = buildIndex()
const check = argv.includes('--check')
const fileQuery = argValue('--file')
const routeQuery = argValue('--route')
const endpointQuery = argValue('--endpoint')
// Git Bash 可能把 /wallet 转换为 D:/Git/wallet；查询也还原，避免把合法查询误报为空。
function normalizeQuery(value) {
  return value?.replace(/\\/g, '/').replace(/^[A-Za-z]:\/(?:Program Files\/Git|Git)(?=\/)/i, '')
}

if (argv.includes('--help') || argv.includes('-h')) {
  usage()
} else if (check) {
  if (!existsSync(OUTPUT)) {
    console.error('索引不存在，请先运行 npm run index')
    process.exitCode = 2
  } else {
    const previous = JSON.parse(readFileSync(OUTPUT, 'utf8'))
    if (JSON.stringify(withoutTimestamp(previous)) !== JSON.stringify(withoutTimestamp(index))) {
      console.error('索引与当前源码结构不一致，请运行 npm run index 更新。')
      process.exitCode = 1
    } else {
      console.log(`索引一致：${index.summary.sourceFiles} 个源码文件 / ${index.summary.routeEntries} 条路由配置 / ${index.summary.endpoints} 个端点调用。`)
    }
  }
} else if (fileQuery || routeQuery || endpointQuery) {
  let result
  if (fileQuery) {
    const query = normalizeQuery(fileQuery).replace(/^\.\//, '')
    const matches = Object.keys(files).filter((path) => path === query || path.includes(query))
    result = matches.map((path) => ({
      ...files[path],
      sha256: undefined,
      routes: routes.filter((route) => route.module === path),
      reachableFromEntry: reachable.has(path),
    }))
  } else if (routeQuery) {
    const query = normalizeQuery(routeQuery).toLowerCase()
    result = routes.filter((route) => `${route.path} ${route.component} ${route.module}`.toLowerCase().includes(query))
  } else {
    const query = normalizeQuery(endpointQuery).toLowerCase()
    result = endpoints.filter((endpoint) => endpoint.path.toLowerCase().includes(query))
  }
  console.log(JSON.stringify(result, null, 2))
  if (Array.isArray(result) && result.length === 0) process.exitCode = 1
} else {
  mkdirSync(dirname(OUTPUT), { recursive: true })
  writeFileSync(OUTPUT, `${JSON.stringify(index, null, 2)}\n`, 'utf8')
  console.log(`索引已生成：${slash(relative(ROOT, OUTPUT))}`)
  console.log(`源码 ${index.summary.sourceFiles}（入口可达 ${index.summary.reachableSourceFiles}）；路由配置 ${index.summary.routeEntries}（页面 ${index.summary.pageRoutes}）；端点调用 ${index.summary.endpoints}。`)
  console.log(`孤立源码 ${index.unreachableSourceFiles.length}；未解析导入 ${index.summary.unresolvedImports}。`)
}
