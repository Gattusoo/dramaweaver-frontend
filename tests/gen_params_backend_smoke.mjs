/**
 * 创作参数（Play.gen_params）真实后端冒烟：VITE_USE_MOCK=false + 隔离 Django。
 *
 * 断言（对应 tasks 3.2）：
 *   1. 创作首页从 GET /api/ai-models/creation/ 列出带 gen_params 的模型（不含无 gen_params 的 LLM）
 *   2. 内联参数条渲染；切模型后风格选项收敛到该模型声明集合
 *   3. 不走 UI 直接 POST：带 gen_params 可读回；不带时缺省 {}
 *   4. 真实点击「开始生成」（切自动推进）→ 新建短剧带所选模型 gen_params 并跳转控制台
 *   5. 「项目设置」的标题/集数与 gen_params 一并进入创建 payload
 *
 * 说明：2026-11 创作页已改为内联参数条 + 项目设置折叠，不再有 /plays/new 表单；
 * 旧脚本的 .cr-composer / #cr-idea / 「更多设置」选择器已失效（2026-12-25 随真实后端套件登记同步更新）。
 *
 * 用法：node tests/gen_params_backend_smoke.mjs <frontend-url> <username> <password>
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5187'
const USER = { username: process.argv[3] ?? 'smoke_owner', password: process.argv[4] ?? 'Local-Smoke-2026!' }
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)))

  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  const auth = await page.evaluate(async (u) => {
    const res = await fetch('/api/auth/login/', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(u),
    })
    const body = await res.json()
    return { access: body?.data?.access, user: body?.data?.user }
  }, USER)
  if (!auth.access) throw new Error('登录失败：没有 access token')
  await page.evaluate(([t, u]) => localStorage.setItem('shortplay-auth', JSON.stringify({
    state: { token: t, user: u }, version: 0,
  })), [auth.access, auth.user ?? { id: 1, username: USER.username, role: 'producer' }])
  record('login', true)

  await page.goto(`${base}/create`, { waitUntil: 'networkidle' })
  await page.locator('.cr-param-field').first().waitFor({ state: 'visible', timeout: 20000 })

  // ---- 1. 创作模型端点 ----
  const models = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/ai-models/creation/', { params: { page: 1 } })
    const items = Array.isArray(l) ? l : (l?.results ?? [])
    return items.map((m) => ({ id: m.id, name: m.display_name, type: m.model_type, gp: m.capabilities?.gen_params }))
  })
  record('api: 创作端点返回带 gen_params 的模型', models.length >= 2 && models.every((m) => m.gp),
    models.map((m) => `${m.name}(${m.type})`).join(', '))
  record('api: 无 gen_params 的 LLM 不出现在创作端点',
    !models.some((m) => m.type === 'LLM' && !m.gp))

  // ---- 2. 内联参数条渲染 ----
  const fields = await page.locator('.cr-param-field').count()
  const toggleGroups = await page.locator('.cr-toggle-group').count()
  record('ui: 内联参数已渲染', fields >= 3 && toggleGroups >= 2, `${fields} 个参数位 / ${toggleGroups} 组切换`)

  // ---- 3. 切模型后风格选项收敛到该模型声明集合 ----
  const styleGroup = page.locator('.cr-toggle-group[aria-label="画面风格"]')
  const readStyles = async () => (await styleGroup.locator('.cr-toggle').allInnerTexts()).map((s) => s.trim())
  const firstStyles = await readStyles()
  const modelField = page.locator('.cr-param-field').filter({ hasText: '模型' })
  await modelField.locator('.cr-seg--pop').click()
  await page.locator('.cr-param-opt:visible').first().waitFor({ state: 'visible', timeout: 10000 })
  const modelOpts = (await page.locator('.cr-param-opt:visible').allInnerTexts()).map((s) => s.trim())
  let secondStyles = firstStyles
  if (modelOpts.length > 1) {
    await page.locator('.cr-param-opt:visible').nth(1).click()
    await page.waitForTimeout(600)
    secondStyles = await readStyles()
  }
  const chosen = models[1]
  record('ui: 切模型后风格选项收敛到该模型声明集合',
    modelOpts.length > 1 && JSON.stringify(secondStyles) === JSON.stringify(chosen?.gp?.styles ?? []),
    `${JSON.stringify(firstStyles)} → ${JSON.stringify(secondStyles)}（期望 ${JSON.stringify(chosen?.gp?.styles)}）`)

  // ---- 4. 从首页创建并读回 ----
  const created = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/ai-models/creation/', { params: { page: 1 } })
    const items = Array.isArray(l) ? l : (l?.results ?? [])
    const m = items.find((x) => x.capabilities?.gen_params) ?? items[0]
    const gp = m.capabilities.gen_params
    const gen_params = {
      create_type: gp.create_types[0], style: gp.styles[0],
      aspect_ratio: gp.aspects[0], duration: gp.durations[0], count: Math.min(2, gp.count),
    }
    const play = await http.post('/plays/', {
      title: 'gen_params 真实后端冒烟', synopsis: '验证创作参数落库', genre: '霸总', total_episodes: 1,
      audit_mode: 'KEY_CHECKPOINTS', redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
      gen_params,
    })
    const back = await http.get(`/plays/${play.id}/`)
    return { sent: gen_params, read: back.gen_params, model: m.display_name }
  })
  record('api: 创建后读回 gen_params 一致',
    JSON.stringify(created.sent) === JSON.stringify(created.read),
    `${created.model}: ${JSON.stringify(created.read)}`)

  // ---- 5. 不带 gen_params 缺省 {} ----
  const noParams = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const play = await http.post('/plays/', {
      title: '无参数真实剧', synopsis: 'x', genre: '霸总', total_episodes: 1,
      audit_mode: 'KEY_CHECKPOINTS', redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE',
    })
    return (await http.get(`/plays/${play.id}/`)).gen_params
  })
  record('api: 不带 gen_params 缺省为 {}', JSON.stringify(noParams) === '{}', JSON.stringify(noParams))

  // ---- 6. 首页真实点击创建（切自动推进 → 跳控制台） ----
  const selectedModel = modelOpts.length > 1 ? models[1] : models[0]
  await page.goto(`${base}/create`, { waitUntil: 'networkidle' })
  await page.locator('.cr-param-field').first().waitFor({ state: 'visible', timeout: 20000 })
  // 整页重载后模型回到列表首个；重新选中第二模型，验证所选参数进入创建 payload
  if (modelOpts.length > 1) {
    await page.locator('.cr-param-field').filter({ hasText: '模型' }).locator('.cr-seg--pop').click()
    await page.locator('.cr-param-opt:visible').nth(1).click()
    await page.waitForTimeout(400)
  }
  // 首页默认五步向导（跳详情流程 Tab）；本用例验证旧自动推进链，先显式切回
  await page.locator('.cr-advanced__toggle').click()
  await page.getByRole('radio', { name: '自动推进' }).click()
  const before = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/plays/', { params: { page: 1 } })
    return (Array.isArray(l) ? l : (l?.results ?? [])).map((p) => p.id)
  })
  await page.getByLabel('故事梗概').fill('验证首页创建带创作参数')
  await page.locator('.cr-dock__submit').click()
  await page.waitForURL(/\/console\/\d+/, { timeout: 40000 }).catch(() => undefined)
  const landed = page.url()
  await page.waitForTimeout(1000)
  const uiPlay = await page.evaluate(async (prev) => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/plays/', { params: { page: 1 } })
    const items = Array.isArray(l) ? l : (l?.results ?? [])
    const n = items.find((p) => !prev.includes(p.id))
    return n ? { id: n.id, title: n.title, gen_params: n.gen_params } : null
  }, before)
  record('ui: 首页创建后跳转控制台', /\/console\/\d+/.test(landed), landed.replace(base, ''))
  record('ui: 首页创建的短剧带 gen_params',
    !!uiPlay && Object.keys(uiPlay.gen_params ?? {}).length >= 4, JSON.stringify(uiPlay))
  record('ui: 首页创建的 gen_params 采用所选模型参数',
    uiPlay?.gen_params?.style === selectedModel?.gp?.styles?.[0] && uiPlay?.gen_params?.aspect_ratio === selectedModel?.gp?.aspects?.[0],
    `style=${uiPlay?.gen_params?.style} aspect=${uiPlay?.gen_params?.aspect_ratio}（期望 ${selectedModel?.gp?.styles?.[0]} / ${selectedModel?.gp?.aspects?.[0]}）`)

  // ---- 7. 「项目设置」标题/集数与 gen_params 一并创建 ----
  await page.goto(`${base}/create`, { waitUntil: 'networkidle' })
  await page.locator('.cr-param-field').first().waitFor({ state: 'visible', timeout: 20000 })
  await page.getByLabel('故事梗概').fill('项目设置与创作参数合并')
  await page.locator('.cr-advanced__toggle').click()
  await page.locator('.cr-advanced__panel').waitFor({ state: 'visible', timeout: 10000 })
  await page.getByRole('radio', { name: '自动推进' }).click()
  await page.locator('.cr-advanced__field').filter({ hasText: '标题' }).locator('input').fill('项目设置真实剧')
  await page.locator('.cr-advanced__field--number input').fill('2')
  const beforeProject = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/plays/', { params: { page: 1 } })
    return (Array.isArray(l) ? l : (l?.results ?? [])).map((p) => p.id)
  })
  await page.locator('.cr-dock__submit').click()
  await page.waitForURL(/\/console\/\d+/, { timeout: 40000 }).catch(() => undefined)
  await page.waitForTimeout(1000)
  const projectPlay = await page.evaluate(async (prev) => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/plays/', { params: { page: 1 } })
    const items = Array.isArray(l) ? l : (l?.results ?? [])
    const n = items.find((p) => !prev.includes(p.id))
    return n ? { id: n.id, title: n.title, total_episodes: n.total_episodes, gen_params: n.gen_params } : null
  }, beforeProject)
  record('projectSettings: 标题/集数进入创建 payload',
    !!projectPlay && projectPlay.title === '项目设置真实剧' && projectPlay.total_episodes === 2,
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
