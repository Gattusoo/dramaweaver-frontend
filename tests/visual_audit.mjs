/**
 * 全路由视觉审计：桌面 1440×900 + 移动 390×844 截图，输出 manifest.json。
 *
 * 用法：
 *   node tests/visual_audit.mjs
 *   node tests/visual_audit.mjs http://127.0.0.1:5199 test-results/visual
 *   node tests/visual_audit.mjs --base http://127.0.0.1:5199 --out test-results/visual
 *   node tests/visual_audit.mjs --full          # 追加详情页/管理页
 *   node tests/visual_audit.mjs --routes create,plays   # Windows/MSYS 下不要写前导 /
 *   node tests/visual_audit.mjs --routes "plays/3?tab=flow" --full-page
 *   node tests/visual_audit.mjs --routes create --click "text=项目设置"   # 展开折叠面板后再截图
 *   node tests/visual_audit.mjs --routes studio/1 --click ".ant-modal-close|?.sp-studio__switch .ant-segmented-item:has-text('工作区')|.ant-tabs-tab:has-text('审批')"
 *                                                                        # 顺序点击；前缀 ? 为可选（仅该视口存在时点击，不存在跳过并记入 clickSkipped）
 *                                                                        # 非可选 selector 未命中记为失败，不再静默吞掉
 *   node tests/visual_audit.mjs --routes "plays/7?tab=flow" --mock-scenario '{"noVoice":true}'  # 注入 mock 场景
 *   node tests/visual_audit.mjs --routes studio/1 --mock-approval-scenario '{"mode":"dialog"}'  # 执行审批场景种子（dialog/inbox/expired）
 *   node tests/visual_audit.mjs --serve         # 自动起 mock Vite
 *   node tests/visual_audit.mjs --role user --routes create,plays --out test-results/visual-user  # 普通创作者身份截图
 *
 * 说明：
 * - 默认注入 mock 登录态（admin + platform admin）；`--role user` 注入普通创作者身份，用于导航分层对照。
 * - 地址不可达且是默认地址时自动起 mock Vite；显式传入其它地址不可达则报错。
 * - 截图前等待动画 ≥500ms（默认 1000ms）；自动启动 mock 时启用确定性模式（冻结时间/随机值），
 *   并用 page.clock 固定浏览器 Date，保证两次截图可复现。
 * - 空白页 / pageerror 记为失败；console error 只记录，--fail-on-console 时升级为失败。
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { isReachable, startVite } from '../scripts/lib/dev_server.mjs'

const argv = process.argv.slice(2)
const has = (name) => argv.includes(name)
const valuesOf = (name) => {
  const out = []
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === name && argv[i + 1] && !argv[i + 1].startsWith('--')) out.push(argv[i + 1])
  }
  return out
}
const valueOf = (name, fallback = null) => valuesOf(name)[0] ?? fallback

const flagValues = new Set(['--base', '--out', '--routes', '--wait', '--edge', '--timeout', '--click', '--mock-scenario', '--mock-approval-scenario', '--role'])
const positional = argv.filter((a, i) => !a.startsWith('--') && !flagValues.has(argv[i - 1]))

const DEFAULT_BASE = 'http://127.0.0.1:5199'
const base = valueOf('--base') ?? positional[0] ?? DEFAULT_BASE
const outDir = resolve(valueOf('--out') ?? positional[1] ?? 'test-results/visual')
const waitMs = Number(valueOf('--wait', '1000'))
const timeoutMs = Number(valueOf('--timeout', '30000'))
const failOnConsole = has('--fail-on-console')
const role = valueOf('--role', 'admin')
if (role !== 'admin' && role !== 'user') throw new Error(`--role 仅支持 admin | user，收到：${role}`)
const fullPage = has('--full-page')
// 截图前依次点击的 selector（用于展开折叠/切换页签）；前缀 ? 为可选（不存在则跳过并记录），其余未命中记为失败
const clickSelectors = valuesOf('--click').flatMap((x) => x.split('|')).map((x) => x.trim()).filter(Boolean)
// mock 场景 JSON：注入 window.__spCreatorFlowScenario，creatorFlow.ts 在模块加载时读取
const mockScenarioRaw = valueOf('--mock-scenario')
let mockScenario = null
if (mockScenarioRaw) {
  try {
    mockScenario = JSON.parse(mockScenarioRaw)
  } catch {
    throw new Error(`--mock-scenario 不是合法 JSON：${mockScenarioRaw}`)
  }
}
// 执行审批 mock 场景种子 JSON：注入 window.__spApprovalScenario，src/mock/assistant.ts 首次列表请求时种入
const approvalScenarioRaw = valueOf('--mock-approval-scenario')
let mockApprovalScenario = null
if (approvalScenarioRaw) {
  try {
    mockApprovalScenario = JSON.parse(approvalScenarioRaw)
  } catch {
    throw new Error(`--mock-approval-scenario 不是合法 JSON：${approvalScenarioRaw}`)
  }
}

const DEFAULT_ROUTES = [
  '/create',
  '/inspirations',
  '/inspirations?scope=global',
  '/plays',
  '/plays?view=queue',
  '/assets?tab=public',
  '/assets?tab=voices',
  '/settings?tab=account',
  '/settings?tab=wallet',
  '/settings?tab=providers&sub=custom',
  '/settings?tab=providers&sub=credentials',
  '/settings?tab=assistant&sub=agent-configs',
  '/settings?tab=assistant&sub=skills',
  '/settings?tab=assistant&sub=experiments',
  '/settings?tab=assistant&sub=evaluation',
  '/settings?tab=tools&sub=mine',
  '/settings?tab=tools&sub=marketplace',
  '/admin?tab=review',
  '/admin?tab=wallets',
  '/admin?tab=channels',
  '/admin?tab=ai-providers',
  '/admin?tab=tool-reviews',
  '/admin?tab=dashboard&view=provider',
  '/admin?tab=dashboard&view=cost',
  '/admin?tab=dashboard&view=production',
  '/admin?tab=dashboard&view=publication',
]

const FULL_ROUTES = [
  ...DEFAULT_ROUTES,
  '/',
  '/plays/1',
  '/studio/1',
  '/console/4',
  '/agent-configs/new',
  '/publications',
  '/dev/components',
]

/** Windows Git Bash/MSYS 会把裸 /create 转成 D:/Git/create；尽量还原，再拒绝非法路由 */
function normalizeRoute(raw) {
  let route = raw.trim().replace(/\\/g, '/')
  const msys = /^[A-Za-z]:[\\/](?:Program Files[\\/]Git|Git)(\/.*)$/i.exec(route)
  if (msys) route = msys[1]
  if (!route.startsWith('/')) route = `/${route}`
  return route
}

const routeArgs = valuesOf('--routes').flatMap((x) => x.split(',')).map((x) => x.trim()).filter(Boolean)
const routes = routeArgs.length
  ? routeArgs.map(normalizeRoute)
  : has('--full')
    ? FULL_ROUTES
    : DEFAULT_ROUTES
const invalidRoutes = routes.filter((r) => !/^\/[A-Za-z0-9/_?=&.-]*$/.test(r))
if (invalidRoutes.length) {
  throw new Error(
    `非法路由：${invalidRoutes.join(', ')}。Windows Git Bash 下请用 --routes create,plays（不写前导 /），或设置 MSYS_NO_PATHCONV=1。`,
  )
}

const EDGE_CANDIDATES = [
  process.env.EDGE_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].filter(Boolean)
const executablePath = valueOf('--edge') ?? EDGE_CANDIDATES.find((p) => existsSync(p))

const AUTH_STATE = role === 'user'
  ? {
      state: {
        token: 'mock-access',
        refreshToken: 'mock-refresh',
        user: {
          id: 1,
          username: 'creator',
          email: 'creator@example.com',
          role: 'user',
          is_platform_admin: false,
        },
      },
      version: 0,
    }
  : {
      state: {
        token: 'mock-access',
        refreshToken: 'mock-refresh',
        user: {
          id: 1,
          username: 'admin',
          email: 'admin@example.com',
          role: 'admin',
          is_platform_admin: true,
        },
      },
      version: 0,
    }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 与 src/mock/deterministic.ts 的 MOCK_FIXED_TIME 保持一致
const DETERMINISTIC_TIME = '2026-12-01T08:00:00Z'
let deterministicMock = false

function routeSlug(route) {
  const slug = route.replace(/^\//, '').replace(/[/?=&#]+/g, '_').replace(/[^\w-]/g, '')
  return slug || 'root'
}

async function createContext(browser, viewport) {
  const context = await browser.newContext({
    viewport,
    locale: 'zh-CN',
    deviceScaleFactor: 1,
    isMobile: viewport.width <= 430,
    hasTouch: viewport.width <= 430,
  })
  await context.addInitScript(({ state, scenario, approvalScenario }) => {
    localStorage.setItem('shortplay-auth', JSON.stringify(state))
    if (scenario) window.__spCreatorFlowScenario = scenario
    if (approvalScenario) window.__spApprovalScenario = approvalScenario
  }, { state: AUTH_STATE, scenario: mockScenario, approvalScenario: mockApprovalScenario })
  return context
}

async function capture(context, route, viewportName, targetBase) {
  const page = await context.newPage()
  const consoleErrors = []
  const pageErrors = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 400))
  })
  page.on('pageerror', (err) => pageErrors.push(String(err.message).slice(0, 400)))

  const file = join(outDir, `${viewportName}__${routeSlug(route)}.png`)
  const result = {
    route,
    viewport: viewportName,
    file,
    url: `${targetBase}${route}`,
    title: '',
    httpStatus: null,
    bodyLength: 0,
    blank: false,
    consoleErrors,
    pageErrors,
    clickSkipped: [],
    ok: true,
    error: null,
  }

  try {
    // 冻结 Date（不动定时器），避免相对时间文案让截图 hash 抖动
    await page.clock.setFixedTime(DETERMINISTIC_TIME)
    const response = await page.goto(`${targetBase}${route}`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
    result.httpStatus = response?.status() ?? null
    try {
      await page.waitForSelector('#root > *', { timeout: 15000 })
    } catch {
      // 应用可能仍渲染了内容；下面用 body 文本判断空白
    }
    // 等异步数据/懒加载 chunk/字体稳定，避免截图落在加载中间态
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    await page.evaluate(() => document.fonts?.ready).catch(() => {})
    await page.waitForTimeout(Math.max(500, waitMs))
    for (const rawSelector of clickSelectors) {
      const optional = rawSelector.startsWith('?')
      const selector = optional ? rawSelector.slice(1).trim() : rawSelector
      try {
        await page.locator(selector).first().click({ timeout: 4000 })
      } catch (error) {
        if (optional) {
          result.clickSkipped.push(selector)
        } else {
          const reason = String(error?.message ?? error).split('\n')[0].slice(0, 200)
          throw new Error(`click selector 未命中：${selector}（${reason}）`)
        }
      }
    }
    if (clickSelectors.length) await page.waitForTimeout(600)
    result.title = await page.title().catch(() => '')
    const bodyText = await page.locator('body').innerText().catch(() => '')
    result.bodyLength = bodyText.trim().length
    result.blank = result.bodyLength < 20
    await page.screenshot({ path: file, animations: 'disabled', fullPage })
    if (result.blank) {
      result.ok = false
      result.error = '页面接近空白'
    }
    if (result.pageErrors.length) {
      result.ok = false
      result.error = result.error ? `${result.error}；pageerror` : 'pageerror'
    }
    if (failOnConsole && result.consoleErrors.length) {
      result.ok = false
      result.error = result.error ? `${result.error}；console error` : 'console error'
    }
  } catch (error) {
    result.ok = false
    result.error = String(error.message ?? error).slice(0, 500)
    try {
      await page.screenshot({ path: file, animations: 'disabled', fullPage })
    } catch {
      // ignore
    }
  } finally {
    await page.close().catch(() => {})
  }
  return result
}

const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR
function statusTag(ok) {
  if (!useColor) return ok ? '✓' : '✗'
  return ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'
}

async function main() {
  if (!executablePath) {
    throw new Error(
      '找不到 Edge/Chrome。设置 EDGE_PATH 或传入 --edge <path>。候选：\n  ' + EDGE_CANDIDATES.join('\n  '),
    )
  }
  const playwrightDirs = [
    join(process.cwd(), 'node_modules', 'playwright-core'),
    join(process.cwd(), 'tests', 'node_modules', 'playwright-core'),
  ]
  if (!playwrightDirs.some((p) => existsSync(p))) {
    throw new Error('缺少 playwright-core，请先 npm install（已在 devDependencies）')
  }
  mkdirSync(outDir, { recursive: true })

  let server = null
  let actualBase = base
  if (await isReachable(base)) {
    console.log(`复用服务：${base}`)
  } else if (base === DEFAULT_BASE && !has('--no-serve')) {
    console.log('默认地址不可达，自动启动确定性 mock Vite …')
    server = await startVite({ env: { VITE_MOCK_DETERMINISTIC: 'true' } })
    deterministicMock = true
    actualBase = server.base
    console.log(`Vite 就绪：${actualBase}`)
  } else if (has('--serve')) {
    console.log('启动确定性 mock Vite …')
    server = await startVite({ env: { VITE_MOCK_DETERMINISTIC: 'true' } })
    deterministicMock = true
    actualBase = server.base
    console.log(`Vite 就绪：${actualBase}`)
  } else {
    throw new Error(`服务不可达：${base}（加 --serve 自动启动，或先运行 npm run dev）`)
  }

  const browser = await chromium.launch({ executablePath, headless: true })
  const viewports = [
    { name: 'desktop', size: { width: 1440, height: 900 } },
    { name: 'mobile', size: { width: 390, height: 844 } },
  ]
  const results = []
  try {
    const contexts = {}
    for (const vp of viewports) {
      contexts[vp.name] = await createContext(browser, vp.size)
    }
    for (const route of routes) {
      for (const vp of viewports) {
        const result = await capture(contexts[vp.name], route, vp.name, actualBase)
        results.push(result)
        const suffix = result.error ? ` — ${result.error}` : ''
        console.log(`${statusTag(result.ok)} ${vp.name.padEnd(7)} ${route}${suffix}`)
      }
    }
    for (const vp of viewports) await contexts[vp.name].close()
  } finally {
    await browser.close()
    if (server) {
      server.stop()
      await sleep(300)
    }
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    base: actualBase,
    executablePath,
    waitMs: Math.max(500, waitMs),
    fullPage,
    clickSelectors,
    role,
    mockScenario,
    mockApprovalScenario,
    deterministicMock,
    viewports: viewports.map((v) => ({ name: v.name, ...v.size })),
    routes,
    summary: {
      total: results.length,
      failed: results.filter((r) => !r.ok).length,
      blank: results.filter((r) => r.blank).length,
      pageErrors: results.filter((r) => r.pageErrors.length).length,
      consoleErrors: results.filter((r) => r.consoleErrors.length).length,
    },
    results,
  }
  const manifestPath = join(outDir, 'manifest.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')

  const failed = manifest.summary.failed
  const verdict = failed ? 'FAIL' : 'PASS'
  console.log(
    `\n${useColor ? (failed ? `\x1b[31m${verdict}\x1b[0m` : `\x1b[32m${verdict}\x1b[0m`) : verdict} ` +
      `${manifest.summary.total - failed}/${manifest.summary.total} 张截图；manifest：${manifestPath}`,
  )
  if (failed) {
    for (const r of results.filter((x) => !x.ok)) {
      console.log(`  ✗ ${r.viewport} ${r.route}: ${r.error}`)
    }
    process.exitCode = 1
  }
}

main().catch((error) => {
  const message = String(error.stack ?? error.message)
  console.error(useColor ? `\x1b[31m${message}\x1b[0m` : message)
  process.exit(1)
})
