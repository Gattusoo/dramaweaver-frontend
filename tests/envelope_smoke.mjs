/**
 * 错误信封附加字段冒烟：真实前端（VITE_USE_MOCK=false）+ 隔离 Django。
 *
 * 断言三处 409 走「响应体优先」路径，且不再触发回查请求：
 *   1. 提案 apply → 409 顶层 status=STALE → 卡片切 STALE，且不额外 GET /assistant/proposals/
 *   2. 记忆保存 → 409 顶层 content/revision → 冲突提示展示服务端内容，且不额外 GET /assistant/memories/
 *   3. 超预算发消息 → 409 顶层 reason=budget_exceeded → 提示「费用上限」，而非「上一轮还在进行」
 *
 * 用法：node tests/envelope_smoke.mjs <frontend-url> <seed-json>
 *   seed-json 为 smoke_error_envelope.py 打印的 ENVELOPE_SEED 行（去掉前缀）。
 */
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://127.0.0.1:5187'
const seed = JSON.parse(process.argv[3])
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
let page
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  page = await context.newPage()
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 300)))
  page.on('response', (res) => {
    if (res.status() >= 400) console.log('HTTP', res.status(), res.url().replace(base, ''))
  })

  // ---- 请求/响应计数：只统计本脚本关心的路径 ----
  const counts = { proposalList: 0, memoryGet: 0 }
  const conflicts = []
  page.on('request', (req) => {
    const url = req.url()
    if (!url.includes('/api/')) return
    if (req.method() === 'GET' && url.includes('/api/assistant/proposals/')) counts.proposalList++
    if (req.method() === 'GET' && url.includes(`/api/assistant/memories/${seed.play}/`)) counts.memoryGet++
  })
  page.on('response', async (res) => {
    if (res.status() !== 409) return
    const url = res.url()
    if (!/\/api\/assistant\/(proposals|memories|sessions)/.test(url)) return
    const body = await res.json().catch(() => null)
    if (body) conflicts.push({ url, body })
  })

  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  const token = await page.evaluate(async (u) => {
    const res = await fetch('/api/auth/login/', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(u),
    })
    const body = await res.json()
    return body?.data?.access ?? null
  }, seed.user)
  if (!token) throw new Error('登录失败：没有拿到 access token')
  await page.evaluate(([t, uid]) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: t, user: { id: uid, username: 'smoke_owner', role: 'producer' } }, version: 0,
    }))
  }, [token, seed.user.id ?? 1])
  record('login', true)

  // ================= 1. 提案 apply → 409 STALE =================
  await page.goto(`${base}/studio/${seed.play}?session=${seed.session}`, { waitUntil: 'networkidle' })
  await page.getByRole('tab', { name: /提案/ }).click()
  // antd 会在两字中文按钮间插入空格（「应 用」），用正则兼容；同时只取可见面板里的那个
  const applyBtn = page.locator('button:visible', { hasText: /^应\s*用$/ }).first()
  await applyBtn.waitFor({ state: 'visible', timeout: 15000 })
  const listBefore = counts.proposalList
  await applyBtn.click()
  // 卡片切到 STALE 会出现「基于最新版本重新生成」
  await page.getByRole('button', { name: '基于最新版本重新生成' }).first().waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(600) // 给潜在的兜底回查留出时间
  const applyBody = conflicts.find((c) => c.url.includes('/proposals/'))
  record('apply: 409 顶层带 status', applyBody?.body?.status === 'STALE', JSON.stringify(applyBody?.body ?? null).slice(0, 120))
  record('apply: 卡片切 STALE 且未回查', counts.proposalList === listBefore, `proposal list GET ${listBefore} → ${counts.proposalList}`)

  // ================= 2. 记忆保存 → 409 content/revision =================
  await page.getByRole('tab', { name: '记忆' }).click()
  await page.getByRole('button', { name: '编辑' }).waitFor({ state: 'visible', timeout: 15000 })
  // 先由「另一个人」改掉记忆：让面板持有的 revision 变成旧版本
  const bumped = await page.evaluate(async ({ play, t }) => {
    const cur = await fetch(`/api/assistant/memories/${play}/`, { headers: { Authorization: `Bearer ${t}` } })
    const mem = (await cur.json()).data
    const next = '# 服务端最新记忆\n\n- 由另一端写入\n'
    const res = await fetch(`/api/assistant/memories/${play}/`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
      body: JSON.stringify({ content: next, revision: mem.revision }),
    })
    return res.status
  }, { play: seed.play, t: token })
  record('memory: 服务端预置新版本', bumped === 200, `PUT status ${bumped}`)

  await page.getByRole('button', { name: '编辑' }).click()
  const memInput = page.locator('#sp-memory-input')
  await memInput.waitFor({ state: 'visible' })
  await memInput.fill('# 我的草稿\n')
  const memGetBefore = counts.memoryGet
  await page.locator('button:visible', { hasText: /^保\s*存$/ }).first().click()
  await page.getByText('记忆在你编辑期间被修改过').waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(600)
  const memBody = conflicts.find((c) => c.url.includes('/memories/'))
  record('memory: 409 顶层带 content/revision',
    typeof memBody?.body?.content === 'string' && typeof memBody?.body?.revision === 'string',
    `content=${JSON.stringify(memBody?.body?.content ?? null)}`)
  const conflictText = await page.locator('.sp-memory__latest').innerText()
  record('memory: 冲突提示展示响应体内容', conflictText.includes('服务端最新记忆'), conflictText.replace(/\n/g, ' ').slice(0, 60))
  record('memory: 未触发回查', counts.memoryGet === memGetBefore, `memory GET ${memGetBefore} → ${counts.memoryGet}`)

  // ================= 3. 超预算发消息 → 409 reason =================
  await page.goto(`${base}/studio/${seed.play}?session=${seed.budgetSession}`, { waitUntil: 'networkidle' })
  const composer = page.locator('#sp-composer-input')
  await composer.waitFor({ state: 'visible', timeout: 15000 })
  await composer.fill('你好')
  await composer.press('Enter')
  await page.getByText(/本会话已达费用上限/).first().waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(400)
  const budgetBody = conflicts.find((c) => c.url.includes('/messages/'))
  record('budget: 409 顶层带 reason', budgetBody?.body?.reason === 'budget_exceeded', `reason=${JSON.stringify(budgetBody?.body?.reason ?? null)}`)
  const bodyText = await page.locator('body').innerText()
  record('budget: 提示费用上限而非上一轮进行中',
    bodyText.includes('本会话已达费用上限') && !bodyText.includes('上一轮还在进行'))
} catch (err) {
  const bodyText = page ? await page.locator('body').innerText().catch(() => '') : ''
  record('fatal', false, `${err.message} @ ${page?.url() ?? ''} :: ${bodyText.replace(/\s+/g, ' ').slice(0, 300)}`)
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
