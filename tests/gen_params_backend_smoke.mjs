/**
 * 创作参数（Play.gen_params）真实后端冒烟：VITE_USE_MOCK=false + 隔离 Django。
 *
 * 断言（对应 tasks 3.2）：
 *   1. 创作首页从 GET /api/ai-models/creation/ 列出模型（只含带 gen_params 的生成类模型）
 *   2. 切模型后参数选项收敛到该模型声明集合
 *   3. 从首页创建短剧 → 读回 gen_params 与所选一致
 *   4. 「更多设置」透传 → 完整表单创建也带 gen_params
 *   5. 不带 gen_params 时后端缺省 {}
 *
 * 用法：node tests/gen_params_backend_smoke.mjs <frontend-url> <username> <password>
 */
import { chromium } from 'playwright-core'

const base = process.argv[2] ?? 'http://localhost:5187'
const USER = { username: process.argv[3] ?? 'smoke_owner', password: process.argv[4] ?? 'Local-Smoke-2026!' }
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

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
  await page.waitForTimeout(1500)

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

  // ---- 2. 参数胶囊渲染 ----
  const pills = await page.locator('.cr-composer .ant-select').count()
  record('ui: 参数胶囊已渲染', pills >= 5, `${pills} 个 Select`)

  // ---- 3. 切模型后选项收敛 ----
  // antd 把 aria-label 挂在 Select 内层的 input 上，不是 .ant-select 根节点
  const pillOptions = async (label) => {
    await page.locator(`.cr-composer__params input[aria-label="${label}"]`).click()
    await page.waitForTimeout(500)
    const opts = await page.locator('.ant-select-item-option:visible').allInnerTexts()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
    return opts.map((s) => s.trim())
  }
  const firstStyles = await pillOptions('画面风格')
  // 切到第二个模型（若有），再读风格选项
  const modelSelect = page.locator('.cr-composer__params input[aria-label="模型"]')
  await modelSelect.click()
  await page.waitForTimeout(500)
  const modelOpts = await page.locator('.ant-select-item-option:visible').allInnerTexts()
  let secondStyles = firstStyles
  if (modelOpts.length > 1) {
    await page.locator('.ant-select-item-option:visible').nth(1).click()
    await page.waitForTimeout(600)
    secondStyles = await pillOptions('画面风格')
  }
  record('ui: 切模型后风格选项随模型变化',
    modelOpts.length > 1 ? JSON.stringify(firstStyles) !== JSON.stringify(secondStyles) : true,
    `${JSON.stringify(firstStyles)} → ${JSON.stringify(secondStyles)}`)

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

  // ---- 6. 首页真实点击创建 ----
  await page.goto(`${base}/create`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  const before = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/plays/', { params: { page: 1 } })
    return (Array.isArray(l) ? l : (l?.results ?? [])).map((p) => p.id)
  })
  await page.locator('#cr-idea').fill('验证首页创建带创作参数')
  await page.locator('.cr-composer button.cr-go').click()
  await page.waitForURL(/\/console\/\d+/, { timeout: 40000 }).catch(() => undefined)
  const uiPlay = await page.evaluate(async (prev) => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/plays/', { params: { page: 1 } })
    const items = Array.isArray(l) ? l : (l?.results ?? [])
    const n = items.find((p) => !prev.includes(p.id))
    return n ? { id: n.id, title: n.title, gen_params: n.gen_params } : null
  }, before)
  record('ui: 首页创建的短剧带 gen_params',
    !!uiPlay && Object.keys(uiPlay.gen_params ?? {}).length >= 4, JSON.stringify(uiPlay))

  // ---- 7. 更多设置 → 表单创建 ----
  await page.goto(`${base}/create`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  await page.locator('#cr-idea').fill('表单透传真实验证')
  await page.getByRole('button', { name: /更多设置/ }).click()
  await page.waitForURL(/\/plays\/new/, { timeout: 20000 })
  const q = new URL(page.url()).searchParams
  const keys = ['model', 'createType', 'style', 'aspect', 'duration', 'count']
  record('moreSettings: query 带全六项', keys.every((k) => q.get(k)), keys.map((k) => `${k}=${q.get(k)}`).join(' '))

  await page.waitForTimeout(1500)
  const beforeForm = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/plays/', { params: { page: 1 } })
    return (Array.isArray(l) ? l : (l?.results ?? [])).map((p) => p.id)
  })
  const pickOption = async (inputId) => {
    await page.locator(`#${inputId}`).click()
    await page.waitForTimeout(400)
    await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(150)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
  }
  await page.locator('input#title').fill('表单透传真实剧')
  await pickOption('genre')
  await pickOption('agent_config_id')
  await page.getByRole('button', { name: /创建短剧/ }).click()
  await page.waitForURL(/\/plays\/\d+$/, { timeout: 30000 }).catch(() => undefined)
  await page.waitForTimeout(1200)
  const formPlay = await page.evaluate(async (prev) => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/plays/', { params: { page: 1 } })
    const items = Array.isArray(l) ? l : (l?.results ?? [])
    const n = items.find((p) => !prev.includes(p.id))
    return n ? { id: n.id, title: n.title, gen_params: n.gen_params } : null
  }, beforeForm)
  record('form: 完整表单创建带上 gen_params',
    !!formPlay && Object.keys(formPlay.gen_params ?? {}).length >= 4, JSON.stringify(formPlay))
} catch (err) {
  record('fatal', false, err.message)
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
