/**
 * 供应商模型发现冒烟（tasks 4.1–4.5）：VITE_USE_MOCK=false + 隔离 Django。
 *
 * 4.1 LLM 供应商显示「实时拉取」并列出后端返回的模型
 * 4.2 非 LLM 供应商（可灵）显示「内置清单」并列出 kling-v1 等
 * 4.3 勾选导入后模型出现在供应商卡片模型列表与 ModelSelector
 * 4.4 重复导入同一模型显示「跳过」，不产生重复 AIModel
 * 4.5 表单切到 kling / hailuo 时提示文案正确显示
 *
 * 用法：node tests/provider_discovery_smoke.mjs <frontend-url> <username> <password> <llmProviderId> <klingProviderId>
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5187'
const USER = { username: process.argv[3] ?? 'smoke_admin', password: process.argv[4] ?? 'Local-Smoke-2026!' }
const LLM_ID = Number(process.argv[5] ?? 1)
const KLING_ID = Number(process.argv[6] ?? 2)
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage()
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
  })), [auth.access, auth.user ?? { id: 1, username: USER.username, role: 'admin' }])
  record('login', true)

  await page.goto(`${base}/ai-providers`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)

  // ---------- 4.1 LLM：实时拉取 ----------
  await page.getByRole('button', { name: /LLM/ }).first().click().catch(() => undefined)
  await page.waitForTimeout(1200)
  const llmCard = page.locator('.sp-prov-card, article').filter({ hasText: '假 OpenAI 供应商' }).first()
  await llmCard.getByRole('button', { name: '模型管理' }).click()
  await page.waitForTimeout(1500)
  const llmModal = page.locator('.ant-drawer-section.sp-prov-models:visible')
  const llmText = await llmModal.innerText()
  record('4.1 LLM 显示「实时拉取」', llmText.includes('实时拉取'), llmText.slice(0, 80).replace(/\n/g, ' '))
  record('4.1 LLM 列出后端返回的模型',
    llmText.includes('fake-gpt-4o-mini') && llmText.includes('fake-deepseek-v3'))
  record('4.1 已导入项出现在已启用分组', llmText.includes('已启用') && llmText.includes('fake-deepseek-v3'))
  // 4.6 缺省元数据不误标：后端 live 发现当前只返回 name/type，不得推断免费/上下文
  record('4.6 无元数据不显示免费/上下文', !llmText.includes('免费') && !llmText.includes('上下文'))

  // ---------- 4.3 / 4.4 导入 ----------
  // 可添加行逐行/全部添加；后端若已被前一次运行导入过，按钮会禁用 → 跳过点击（幂等）
  const okBtn = llmModal.getByRole('button', { name: /全部添加/ })
  if (await okBtn.isEnabled()) {
    await okBtn.click()
    await page.waitForTimeout(2000)
    const afterImport = await page.locator('body').innerText()
    record('4.3 导入成功提示', /已导入\s*\d+\s*个/.test(afterImport),
      (afterImport.match(/已导入\s*\d+\s*个[^\n]*/) ?? [''])[0])
  } else {
    record('4.3 导入成功提示', true, '本轮无可导入项（后端已导入过），跳过点击')
  }

  const imported = await page.evaluate(async (pid) => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/ai-providers/')
    const items = Array.isArray(l) ? l : (l?.results ?? [])
    const p = items.find((x) => x.id === pid)
    return (p?.models ?? []).map((m) => m.model_name)
  }, LLM_ID)
  record('4.3 模型出现在供应商模型列表',
    imported.includes('fake-gpt-4o-mini') && imported.includes('fake-deepseek-v3'),
    JSON.stringify(imported))

  // 再导入一次：新契约 models 显式带类型；已存在同名同类型 → skipped（legacy model_names 仍兼容但不再默认全量）
  await page.waitForTimeout(800)
  const reimport = await page.evaluate(async (pid) => {
    const { http } = await import('/src/api/client.ts')
    const info = await http.get(`/ai-gateway/providers/${pid}/models/`)
    const items = (info.existing_models ?? []).map((m) => ({ model_name: m.model_name, model_type: m.model_type }))
    const res = await http.post(`/ai-gateway/providers/${pid}/models/import/`, { models: items })
    return { existing: info.existing.length, imported: res.imported.length, skipped: res.skipped.length, total: items.length }
  }, LLM_ID)
  record('4.4 重复导入全部进 skipped，不产生重复',
    reimport.imported === 0 && reimport.skipped > 0 && reimport.existing === reimport.total,
    JSON.stringify(reimport))
  await llmModal.locator('.ant-drawer-close').click().catch(() => undefined)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(600)

  // ---------- 4.2 可灵：内置清单 ----------
  await page.getByRole('button', { name: /VIDEO/ }).first().click().catch(() => undefined)
  await page.waitForTimeout(1200)
  const klingCard = page.locator('.sp-prov-card, article').filter({ hasText: '可灵供应商' }).first()
  await klingCard.getByRole('button', { name: '模型管理' }).click()
  await page.waitForTimeout(1500)
  const klingModal = page.locator('.ant-drawer-section.sp-prov-models:visible')
  const klingText = await klingModal.innerText()
  record('4.2 可灵显示「内置清单」', klingText.includes('内置清单'), klingText.slice(0, 80).replace(/\n/g, ' '))
  record('4.2 可灵列出 kling-v1 等',
    klingText.includes('kling-v1') && klingText.includes('kling-v2'))
  record('4.6 可灵无元数据不显示免费/上下文', !klingText.includes('免费') && !klingText.includes('上下文'))

  // 导入可灵全部（后端可能已被前一次运行导入过 → 按钮禁用时跳过）
  const klingOk = klingModal.getByRole('button', { name: /全部添加/ })
  if (await klingOk.isEnabled()) {
    await klingOk.click()
    await page.waitForTimeout(2000)
  }
  const klingModels = await page.evaluate(async (pid) => {
    const { http } = await import('/src/api/client.ts')
    const l = await http.get('/ai-providers/')
    const items = Array.isArray(l) ? l : (l?.results ?? [])
    return (items.find((x) => x.id === pid)?.models ?? []).map((m) => m.model_name)
  }, KLING_ID)
  record('4.3 可灵模型导入成功', klingModels.includes('kling-v1') && klingModels.includes('kling-v2'),
    JSON.stringify(klingModels))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(800)

  // 4.3 后半：导入的模型出现在 ModelSelector（AgentConfig 编辑器的模型下拉）
  await page.goto(`${base}/agent-configs`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  // 配方卡片用「编辑」按钮进入编辑页（不是 <a> 链接）
  const cfgLink = page.getByRole('button', { name: /编\s*辑/ }).first()
  if (await cfgLink.count()) {
    await cfgLink.click()
    await page.waitForTimeout(2000)
    // 找「视频模型」下拉并展开，看是否含导入的 kling 模型
    const videoSelect = page.locator('#video_model_id').first()
    let selectorHasKling = false
    if (await videoSelect.count()) {
      await videoSelect.click()
      await page.waitForTimeout(900)
      // 选项显示的是 display_name（中文「可灵 V1」），不是 model_name；同时带供应商名
      const opts = await page.locator('.ant-select-item-option:visible').allInnerTexts()
      const klingOpts = opts.filter((t) => /可灵|kling/i.test(t))
      selectorHasKling = klingOpts.length >= 3
      await page.keyboard.press('Escape')
      record('4.3 导入模型出现在 ModelSelector', selectorHasKling,
        klingOpts.join(' | ').slice(0, 120))
    } else {
      record('4.3 导入模型出现在 ModelSelector', false, '未找到视频模型下拉')
    }
  } else {
    record('4.3 导入模型出现在 ModelSelector', false, '没有可打开的 AgentConfig')
  }
  await page.goto(`${base}/ai-providers`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)

  // ---------- 4.5 表单提示 ----------
  // 打开新建供应商表单，切到 kling → api_key 提示；切到 hailuo → base_url 提示
  await page.getByRole('button', { name: /新增供应商/ }).first().click()
  await page.waitForTimeout(1200)
  const formModal = page.locator('.ant-modal:visible')
  // 适配器下拉有 33 项且虚拟滚动（只渲染前 9 项），必须用搜索框输入筛选
  const pickAdapter = async (keyword) => {
    await formModal.locator('#adapter_type').click()
    await page.waitForTimeout(400)
    await formModal.locator('#adapter_type').fill(keyword)
    await page.waitForTimeout(700)
    await page.locator('.ant-select-item-option:visible').first().click()
    await page.waitForTimeout(600)
  }
  await pickAdapter('kling')
  const klingHint = await formModal.innerText()
  record('4.5 可灵 api_key 提示', klingHint.includes('access_key:secret_key'),
    (klingHint.match(/access_key:secret_key[^\n]*/) ?? [''])[0])

  await pickAdapter('hailuo')
  const hailuoHint = await formModal.innerText()
  record('4.5 海螺 base_url 提示 GroupId', hailuoHint.includes('GroupId'),
    (hailuoHint.match(/GroupId[^\n]*/) ?? [''])[0])
} catch (err) {
  record('fatal', false, err.message)
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
