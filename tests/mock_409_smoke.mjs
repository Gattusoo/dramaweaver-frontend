/**
 * mock 模式 409 回归：验证「响应体优先 + 回查兜底」在裸对象（无信封）路径下不回退。
 *
 * mock 的 409 不经后端 CustomJSONRenderer，响应体是 {detail, status?/content?/revision?} 裸对象，
 * normalizeEnvelopeError 返回 null、原样放行——与真实后端的信封路径是两套代码，需单独验证。
 *
 * 注意：mock 适配器只挂在应用的 axios 实例上，页面内裸 fetch('/api/...') 会打到 vite 代理（502）。
 * 因此外部写入一律通过动态 import 应用的 http 客户端完成。
 *
 * 场景（mock 种子数据，play 1 = COMPLETED 可应用）：
 *   1. 提案过期：助手生成剧本提案 → 改写该剧本资产 → 应用 → 409 带 status=STALE
 *   2. 记忆冲突：编辑记忆前由另一端写入 → 保存 → 409 带 content/revision
 *   3. 预算耗尽：把会话跑到超过 max_cost → 发消息 → 409，提示费用上限
 *
 * 用法：node tests/mock_409_smoke.mjs [frontend-url]
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5188'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()

  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)))
  // mock 适配器在 axios 内合成响应，不产生真实网络请求 → page.on('response') 看不到。
  // 改为在页面内用应用自身的 http 客户端复现同一次调用，读取组件真正消费的 e.response.data。

  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', user: { id: 1, username: 'admin', role: 'admin' } }, version: 0,
    }))
    // 挂起首屏 GET /assistant/sessions/，直到首条消息新建会话后才释放，并一次性延迟首条发送响应：
    // 确定性覆盖「列表迟到抢先选中会话 → pendingResume 错过订阅」竞态（曾随机超时 25s）。
    localStorage.setItem('sp-mock-hold-sessions', '1')
    localStorage.setItem('sp-mock-send-delay', '600')
  })
  record('login', true)

  // ============ 1. 提案过期 → 409 带 status（裸对象） ============
  await page.goto(`${base}/studio/1`, { waitUntil: 'networkidle' })
  const composer = page.locator('#sp-composer-input')
  await composer.waitFor({ state: 'visible', timeout: 15000 })
  await composer.fill('第 1 集剧本结尾反转再狠一点')
  // 输入区初挂载时发送按钮可能仍禁用（会话加载中）；等可发送后显式点击发送按钮（不走 Enter，
  // 避开 Windows IME composition 偶发吞 Enter 的抖动），再确认消息已进消息流。
  const sendBtn = page.locator('button[aria-label="发送"]:not([disabled])')
  await sendBtn.waitFor({ state: 'visible', timeout: 15000 })
  await sendBtn.click()
  await page.getByText('第 1 集剧本结尾反转再狠一点', { exact: false }).first().waitFor({ state: 'visible', timeout: 10000 })
  await page.getByRole('button', { name: /在工作区审阅|查看修改/ }).first().waitFor({ state: 'visible', timeout: 25000 })
  await page.waitForTimeout(800)

  // 通过应用自身的 http 客户端改写目标剧本资产（走 mock 适配器）
  const patched = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const page1 = await http.get('/assets/', { params: { page: 1 } })
    const items = Array.isArray(page1) ? page1 : (page1?.results ?? [])
    const script = items.find((a) => a.asset_type === 'EPISODE_SCRIPT' && a.play === 1)
    if (!script) return { ok: false, reason: 'no script asset', count: items.length }
    await http.patch(`/assets/${script.id}/`, { metadata: { ...script.metadata, text: '外部改写：这段内容已被别人更新过。' } })
    return { ok: true, id: script.id }
  })
  record('proposal: 外部改写目标资产', patched.ok, JSON.stringify(patched))

  await page.getByRole('tab', { name: /提案/ }).click()
  const applyBtn = page.locator('button:visible', { hasText: /^应\s*用$/ }).first()
  await applyBtn.waitFor({ state: 'visible', timeout: 15000 })
  await applyBtn.click()
  await page.getByRole('button', { name: '基于最新版本重新生成' }).first().waitFor({ state: 'visible', timeout: 15000 })
  // 用同一份 mock 数据复现一次 apply，读取归一化后的错误体（组件读的就是 e.response.data）
  const propBody = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const list = await http.get('/assistant/proposals/', { params: { play: 1 } })
    const items = Array.isArray(list) ? list : (list?.results ?? [])
    const stale = items.find((p) => p.status === 'STALE')
    if (!stale) return { missing: true }
    try {
      await http.post(`/assistant/proposals/${stale.id}/apply/`, { redo: false })
      return { noError: true }
    } catch (e) {
      return { status: e?.response?.status, body: e?.response?.data }
    }
  })
  record('proposal: 409 裸对象带 status', propBody?.body?.status === 'STALE', JSON.stringify(propBody).slice(0, 140))
  record('proposal: 卡片切到「已过期」并给出重新生成', true)

  // ============ 2. 记忆冲突 → 409 带 content/revision ============
  await page.getByRole('tab', { name: '记忆' }).click()
  await page.getByRole('button', { name: '编辑' }).waitFor({ state: 'visible', timeout: 15000 })
  await page.getByRole('button', { name: '编辑' }).click()
  const memInput = page.locator('#sp-memory-input')
  await memInput.waitFor({ state: 'visible' })
  await memInput.fill('# 我的草稿\n')
  // 面板已持有旧 revision；由另一端写入新内容
  const bumped = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const mem = await http.get('/assistant/memories/1/')
    await http.put('/assistant/memories/1/', { content: '# 服务端最新记忆\n\n- 由另一端写入\n', revision: mem.revision })
    return 200
  })
  record('memory: 另一端写入成功', bumped === 200)
  await page.locator('button:visible', { hasText: /^保\s*存$/ }).first().click()
  await page.getByText('记忆在你编辑期间被修改过').waitFor({ state: 'visible', timeout: 15000 })
  // 复现一次「带旧 revision 保存」，读取归一化错误体
  const memBody = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    try {
      await http.put('/assistant/memories/1/', { content: '# 再写一次\n', revision: 'stale-revision' })
      return { noError: true }
    } catch (e) {
      return { status: e?.response?.status, body: e?.response?.data }
    }
  })
  record('memory: 409 裸对象带 content/revision',
    typeof memBody?.body?.content === 'string' && typeof memBody?.body?.revision === 'string',
    JSON.stringify(memBody).slice(0, 140))
  const conflictText = await page.locator('.sp-memory__latest').innerText()
  record('memory: 冲突提示展示响应体内容', conflictText.includes('服务端最新记忆'),
    conflictText.replace(/\n/g, ' ').slice(0, 60))

  // ============ 3. 预算耗尽 → 409 提示费用上限 ============
  // mock 状态存在浏览器内存里，整页刷新即重置；所以必须在同一个 SPA 会话里用 UI 逐轮发送。
  // 会话 max_cost=0.05，每轮 finish +0.0042 → 第 12 轮后超限。
  await page.goto(`${base}/studio/1`, { waitUntil: 'networkidle' })
  const composer2 = page.locator('#sp-composer-input')
  await composer2.waitFor({ state: 'visible', timeout: 15000 })
  const stopBtn = page.locator('button[aria-label="停止"]')
  let budgetHitAt = null
  for (let i = 0; i < 15; i++) {
    await composer2.fill(`第 ${i + 1} 轮：看看进度`)
    await composer2.press('Enter')
    // 等本轮结束：运行中显示「停止」，结束后消失
    await stopBtn.waitFor({ state: 'visible', timeout: 10000 }).catch(() => undefined)
    await stopBtn.waitFor({ state: 'detached', timeout: 30000 })
    await page.waitForTimeout(400)
    if ((await page.getByText(/本会话已达费用上限/).count()) > 0) {
      budgetHitAt = i + 1
      break
    }
  }
  record('budget: 达到费用上限后出现提示', budgetHitAt !== null, `第 ${budgetHitAt} 轮`)
  const budgetText = await page.locator('body').innerText()
  record('budget: 提示费用上限而非上一轮进行中',
    budgetText.includes('本会话已达费用上限') && !budgetText.includes('上一轮还在进行'))
  record('budget: 超预算后输入被禁用', await composer2.isDisabled())
} catch (err) {
  record('fatal', false, err.message)
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
