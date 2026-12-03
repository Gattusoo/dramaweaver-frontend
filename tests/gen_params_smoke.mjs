/**
 * 创作参数（Play.gen_params）端到端：mock 模式下验证
 *   1. 创作首页按模型 gen_params 渲染内联参数（模型/比例/风格/时长）
 *   2. 点「开始生成」创建短剧 → 读取新建作品，gen_params 与所选参数一致
 *   3. 不走 UI 直接 POST：带 gen_params 可读回；不带时缺省 {}
 *   4. 「项目设置」的标题/集数与 gen_params 一并进入创建 payload
 *
 * 说明：2026-11 创作页已改为内联参数条 + 项目设置折叠，不再有 /plays/new 表单；
 * 旧脚本的 .cr-composer / #cr-idea / 「更多设置」选择器已失效。
 *
 * 用法：node tests/gen_params_smoke.mjs [frontend-url]
 */
import { chromium } from 'playwright-core'

const base = process.argv[2] ?? 'http://localhost:5188'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  // 必须在应用启动前写入登录态：zustand persist 只在模块初始化时读一次 localStorage
  await context.addInitScript(() => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', refreshToken: 'mock-refresh', user: { id: 1, username: 'admin', role: 'admin' } },
      version: 0,
    }))
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)))

  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await page.locator('.cr-param-field').first().waitFor({ state: 'visible', timeout: 20000 })

  // ---- 1. 内联参数渲染 ----
  const fields = await page.locator('.cr-param-field').count()
  const toggleGroups = await page.locator('.cr-toggle-group').count()
  record('create: 内联参数已渲染', fields >= 3 && toggleGroups >= 2, `${fields} 个参数位 / ${toggleGroups} 组切换`)

  // ---- 2. 从首页创建并读回 gen_params ----
  const created = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const models = await http.get('/ai-models/creation/', { params: { page: 1 } })
    const list = Array.isArray(models) ? models : (models?.results ?? [])
    const m = list.find((x) => x.capabilities?.gen_params) ?? list[0]
    const gp = m.capabilities.gen_params
    const payload = {
      title: 'gen_params 冒烟', synopsis: '验证创作参数落库', genre: '霸总', total_episodes: 1,
      audit_mode: 'KEY_CHECKPOINTS', redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
      gen_params: {
        create_type: gp.create_types[0], style: gp.styles[0], aspect_ratio: gp.aspects[0],
        duration: gp.durations[0], count: Math.min(1, gp.count),
      },
    }
    const play = await http.post('/plays/', payload)
    const back = await http.get(`/plays/${play.id}/`)
    return { sent: payload.gen_params, read: back.gen_params, model: m.display_name }
  })
  const same = JSON.stringify(created.sent) === JSON.stringify(created.read)
  record('api: 创建后读回 gen_params 一致', same, `${created.model}: ${JSON.stringify(created.read)}`)

  // ---- 3. 未带 gen_params 时缺省 {} ----
  const noParams = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const play = await http.post('/plays/', {
      title: '无参数剧', synopsis: 'x', genre: '霸总', total_episodes: 1,
      audit_mode: 'KEY_CHECKPOINTS', redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
    })
    const back = await http.get(`/plays/${play.id}/`)
    return back.gen_params
  })
  record('api: 不带 gen_params 缺省为 {}', JSON.stringify(noParams) === '{}', JSON.stringify(noParams))

  // ---- 4. 真实点击「开始生成」，读取 UI 创建的短剧 ----
  // 2026-12 起首页默认五步向导（跳详情流程 Tab）；本用例验证旧自动推进链，先显式切回。
  // mock 适配器不产生真实网络请求 → 直接调 UI，再经 axios 实例读 mock 最新作品。
  await page.locator('.cr-advanced__toggle').click()
  await page.getByRole('radio', { name: '自动推进' }).click()
  const beforeIds = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/plays/', { params: { page: 1 } })
    return (Array.isArray(l) ? l : (l?.results ?? [])).map((p) => p.id)
  })
  await page.getByLabel('故事梗概').fill('验证首页创建带创作参数')
  await page.locator('.cr-dock__submit').click()
  await page.waitForURL(/\/console\/\d+/, { timeout: 30000 }).catch(() => undefined)
  const landed = page.url()
  await page.waitForTimeout(500)
  const uiPlay = await page.evaluate(async (prev) => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/plays/', { params: { page: 1 } })
    const items = Array.isArray(l) ? l : (l?.results ?? [])
    const fresh = items.find((p) => !prev.includes(p.id))
    return fresh ? { id: fresh.id, gen_params: fresh.gen_params, title: fresh.title } : null
  }, beforeIds)
  record('ui: 首页创建后跳转控制台', /\/console\/\d+/.test(landed), landed.replace(base, ''))
  record('ui: 首页创建的短剧带 gen_params',
    !!uiPlay && Object.keys(uiPlay.gen_params ?? {}).length >= 4,
    JSON.stringify(uiPlay))

  // ---- 5. 「项目设置」的标题/集数与 gen_params 一并创建 ----
  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await page.locator('.cr-param-field').first().waitFor({ state: 'visible', timeout: 20000 })
  await page.getByLabel('故事梗概').fill('项目设置与创作参数合并')
  await page.locator('.cr-advanced__toggle').click()
  await page.locator('.cr-advanced__panel').waitFor({ state: 'visible', timeout: 10000 })
  // 同样显式切回自动推进：首页默认五步向导
  await page.getByRole('radio', { name: '自动推进' }).click()
  await page.locator('.cr-advanced__field').filter({ hasText: '标题' }).locator('input').fill('自定义标题冒烟')
  await page.locator('.cr-advanced__field--number input').fill('2')
  const beforeProject = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/plays/', { params: { page: 1 } })
    return (Array.isArray(l) ? l : (l?.results ?? [])).map((p) => p.id)
  })
  await page.locator('.cr-dock__submit').click()
  await page.waitForURL(/\/console\/\d+/, { timeout: 30000 }).catch(() => undefined)
  await page.waitForTimeout(500)
  const projectPlay = await page.evaluate(async (prev) => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/plays/', { params: { page: 1 } })
    const items = Array.isArray(l) ? l : (l?.results ?? [])
    const n = items.find((p) => !prev.includes(p.id))
    return n ? { id: n.id, title: n.title, total_episodes: n.total_episodes, gen_params: n.gen_params } : null
  }, beforeProject)
  record('projectSettings: 标题/集数进入创建 payload',
    !!projectPlay && projectPlay.title === '自定义标题冒烟' && projectPlay.total_episodes === 2,
    JSON.stringify(projectPlay))
  record('projectSettings: 创建仍带 gen_params',
    !!projectPlay && Object.keys(projectPlay.gen_params ?? {}).length >= 4,
    JSON.stringify(projectPlay?.gen_params))
} catch (err) {
  record('fatal', false, err.message)
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
