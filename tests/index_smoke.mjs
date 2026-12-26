#!/usr/bin/env node
/**
 * 代码索引的类级回归：固定路由解析、反向依赖、套件展开与过期检测。
 * 不启动应用，也不代表任何业务功能已通过测试。
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const results = []
function check(name, fn) {
  fn()
  results.push(name)
  console.log(`PASS ${name}`)
}

function query(...args) {
  const result = spawnSync(process.execPath, ['scripts/index_codebase.mjs', ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
  })
  assert.equal(result.status, 0, `${args.join(' ')}: ${result.stderr}`)
  return JSON.parse(result.stdout)
}

const index = JSON.parse(readFileSync(join(ROOT, 'docs', 'engineering', 'codebase-index.json'), 'utf8'))
check('索引可解析，且源码导入无未解析项', () => {
  assert.equal(index.summary.unresolvedImports, 0)
  assert.ok(index.summary.sourceFiles > 150)
  assert.equal(index.summary.routeEntries, index.routes.length)
  assert.ok(index.routes.every((route) => !route.path.includes('//') || route.path === '/'))
  assert.equal(index.routes.filter((route) => route.role === 'redirect').length, 21)
})

check('路由入口来自真实懒加载，兼容 JSX 重定向写法', () => {
  const consoleRoute = query('--route', 'console/:playId').find((route) => route.path === '/console/:playId')
  assert.equal(consoleRoute.module, 'src/pages/console/generation/GenerationConsolePage.tsx')
  for (const path of ['/plays/new', '/dashboard', '/console', '/wallet', '/ai-providers']) {
    assert.ok(index.routes.find((route) => route.path === path)?.redirect, `${path} 缺 redirect`)
  }
  assert.equal(index.routes.find((route) => route.path === '/console')?.redirect, '/plays?view=queue')
  assert.equal(index.routes.find((route) => route.path === '/ai-providers')?.redirect, '/settings?tab=providers')
  assert.equal(index.routes.find((route) => route.path === '/dashboard/:view')?.redirect, '/admin?tab=dashboard&view={view}')
  assert.equal(index.routes.find((route) => route.path === '/wallet')?.redirect, '/settings?tab=wallet')
  for (const route of [
    '/plays?view=queue',
    '/assets?tab=public',
    '/assets?tab=voices',
    '/settings?tab=account',
    '/settings?tab=providers&sub=credentials',
    '/settings?tab=assistant&sub=agent-configs',
    '/settings?tab=tools&sub=marketplace',
    '/admin?tab=review',
    '/admin?tab=dashboard&view=cost',
  ]) {
    assert.ok(index.tests.visual.defaultRoutes.includes(route), `视觉审计缺路由 ${route}`)
  }
  assert.deepEqual(index.tests.visual.actualRoutesMissingFromFull, [])
})

check('API 查询保留方法、行号与真实消费者', () => {
  const endpoints = query('--endpoint', '/analytics/')
  assert.equal(endpoints.length, 5)
  assert.ok(endpoints.every((endpoint) => endpoint.file === 'src/api/resources.ts'))
  assert.ok(endpoints.some((endpoint) => endpoint.owner === 'analyticsApi.costByProvider'))
  assert.ok(endpoints.some((endpoint) => endpoint.owner === 'analyticsApi.costOptimizationReport'
    && endpoint.directConsumers.includes('src/pages/dashboard/cost/CostOptimizationTab.tsx')))
  assert.ok(endpoints.some((endpoint) => endpoint.owner === 'analyticsApi.costByProvider'
    && endpoint.directConsumers.includes('src/pages/dashboard/cost/CostDashboardPage.tsx')))
})

check('反向依赖与入口可达性已记录', () => {
  const plays = query('--file', 'src/api/plays.ts')[0]
  assert.ok(plays.importedBy.includes('src/pages/create/CreateHomePage.tsx'))
  assert.equal(plays.reachableFromEntry, true)
  assert.ok(index.unreachableSourceFiles.includes('src/pages/admin/plays/EpisodeTable.tsx'))
})

check('默认 9 / 扩展 25 套件保留 CORE 展开关系', () => {
  assert.equal(index.tests.coreMockSuites.length, 9)
  assert.equal(index.tests.allMockSuites.length, 25)
  assert.ok(index.tests.coreMockSuites.includes('tests/ia_shell_smoke.mjs'))
  assert.ok(index.tests.allMockSuites.includes('tests/approval_smoke.mjs'))
  assert.ok(index.tests.allMockSuites.includes('tests/asset_library_smoke.mjs'))
  assert.ok(index.tests.allMockSuites.includes('tests/creator_flow_smoke.mjs'))
  assert.ok(index.tests.allMockSuites.includes('tests/inspiration_smoke.mjs'))
  assert.ok(index.tests.backendDrivers.includes('tests/smoke_approvals.py'))
  assert.ok(index.tests.backendDrivers.includes('tests/smoke_bgm_library.py'))
  assert.ok(index.tests.backendDrivers.includes('tests/smoke_inspiration.py'))
  for (const suite of index.tests.coreMockSuites) assert.ok(index.tests.allMockSuites.includes(suite))
})

check('素材库授权端点与共享校验索引可达（BGM 授权消费）', () => {
  const endpoints = query('--endpoint', '/asset-library/')
  const owners = endpoints.map((endpoint) => endpoint.owner)
  for (const owner of ['assetLibraryApi.list', 'assetLibraryApi.create', 'assetLibraryApi.update', 'assetLibraryApi.remove']) {
    assert.ok(owners.includes(owner), `缺端点 owner ${owner}`)
  }
  const list = endpoints.find((endpoint) => endpoint.owner === 'assetLibraryApi.list')
  assert.ok(list?.directConsumers.includes('src/pages/admin/assets/AssetLibraryPage.tsx'))
  const util = query('--file', 'src/utils/library.ts')[0]
  assert.ok(util.importedBy.includes('src/mock/assetLibrary.ts'))
  assert.ok(util.importedBy.includes('src/pages/admin/assets/AssetLibraryPage.tsx'))
  assert.ok(util.importedBy.includes('src/pages/admin/assets/LibraryCard.tsx'))
  assert.ok(util.importedBy.includes('src/pages/admin/assets/LibraryDrawer.tsx'))
})

check('审批端点与审批组件索引可达（执行审批消费）', () => {
  const approvals = [
    ...query('--endpoint', '/assistant/approvals/'),
    ...query('--endpoint', '/assistant/runs/{runId}/approvals/'),
  ]
  const owners = approvals
    .filter((endpoint) => endpoint.path.startsWith('/assistant/approvals/') || endpoint.path === '/assistant/runs/{runId}/approvals/')
    .map((endpoint) => endpoint.owner)
  for (const owner of ['assistantApi.listApprovals', 'assistantApi.getApproval', 'assistantApi.listRunApprovals', 'assistantApi.approveApproval', 'assistantApi.rejectApproval']) {
    assert.ok(owners.includes(owner), `缺端点 owner ${owner}`)
  }
  const consumed = approvals.find((endpoint) => endpoint.owner === 'assistantApi.approveApproval')
  assert.ok(consumed?.directConsumers.includes('src/hooks/useAssistantSession.ts'))
  const dialog = query('--file', 'src/components/assistant/ApprovalDialog.tsx')[0]
  assert.ok(dialog.importedBy.includes('src/pages/studio/StudioWorkspace.tsx'))
  const inbox = query('--file', 'src/components/assistant/ApprovalInbox.tsx')[0]
  assert.ok(inbox.importedBy.includes('src/pages/studio/StudioCanvas.tsx'))
  const util = query('--file', 'src/utils/approval.ts')[0]
  assert.ok(util.importedBy.includes('src/hooks/useAssistantSession.ts'))
})

check('源码变化会让已提交索引过期', () => {
  const source = join(ROOT, 'src', 'utils', 'assets.ts')
  const saved = readFileSync(source)
  try {
    writeFileSync(source, `${saved.toString('utf8')}\n// index stale-check sentinel\n`, 'utf8')
    const stale = spawnSync(process.execPath, ['scripts/index_codebase.mjs', '--check'], {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
    })
    assert.equal(stale.status, 1, stale.stdout + stale.stderr)
    assert.match(stale.stderr, /索引与当前源码结构不一致/)
  } finally {
    writeFileSync(source, saved)
  }
})

check('索引哈希按 LF 规范化：CRLF 检出不应判过期', () => {
  const source = join(ROOT, 'src', 'utils', 'assets.ts')
  const saved = readFileSync(source)
  try {
    writeFileSync(source, saved.toString('utf8').replace(/\r?\n/g, '\r\n'), 'utf8')
    const result = spawnSync(process.execPath, ['scripts/index_codebase.mjs', '--check'], {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
    })
    assert.equal(result.status, 0, result.stderr)
  } finally {
    writeFileSync(source, saved)
  }
})

check('重建后索引恢复一致', () => {
  const regenerated = spawnSync(process.execPath, ['scripts/index_codebase.mjs'], { cwd: ROOT, encoding: 'utf8' })
  assert.equal(regenerated.status, 0, regenerated.stderr)
  const fresh = spawnSync(process.execPath, ['scripts/index_codebase.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' })
  assert.equal(fresh.status, 0, fresh.stderr)
})

console.log(`\n${results.length}/${results.length} checks passed`)
