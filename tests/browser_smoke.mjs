/**
 * Drive the real frontend (Vite dev, VITE_USE_MOCK=false) against the isolated
 * disposable Django API. Logs in, visits each new page, asserts real network
 * data rendered, and screenshots. No backend source touched; no paid generation
 * (preview/derivatives submit real POSTs but the smoke backend stubs Celery).
 *
 * Usage: node tests/browser_smoke.mjs <frontend-url> <screenshots-dir>
 */
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://127.0.0.1:5187'
const shotDir = resolve(process.argv[3] ?? 'test-results')
mkdirSync(shotDir, { recursive: true })

const EDGE = EDGE_PATH
const USER = { username: 'smoke_admin', password: 'Local-Smoke-2026!' }

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const apiErrors = []
  page.on('response', (res) => {
    const url = res.url()
    if (url.includes('/api/') && res.status() >= 400) apiErrors.push(`${res.status()} ${url}`)
  })
  page.on('pageerror', (err) => apiErrors.push(`pageerror: ${err.message}`))

  // ---- login (auth modal on home) ----
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' })
  await page.evaluate((u) => {
    // Route guard reads token from zustand-persisted localStorage.
    localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: 'placeholder' }, version: 0 }))
  }, USER)
  // Get a real token via the API from inside the page so it goes through the proxy.
  const token = await page.evaluate(async (u) => {
    const res = await fetch('/api/auth/login/', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(u),
    })
    const body = await res.json()
    return body?.data?.access ?? null
  }, USER)
  if (!token) throw new Error('Login failed: no access token')
  await page.evaluate((t) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: t, user: { id: 1, username: 'smoke_admin', role: 'admin', is_platform_admin: true } }, version: 0 }))
  }, token)
  record('login', true, `token len ${token.length}`)

  // Resolve the seeded play/episode ids from the real API (manual fetch needs the Bearer header).
  // Raw paginated envelope is {code,msg,page,limit,total,data:[...]} — data is the array here.
  const { playId, episodeId } = await page.evaluate(async (t) => {
    const res = await fetch('/api/plays/', { headers: { Authorization: `Bearer ${t}` } })
    const body = await res.json()
    const list = Array.isArray(body?.data) ? body.data : body?.data?.results ?? []
    const play = list[0]
    return { playId: play?.id ?? null, episodeId: play?.episodes?.[0]?.id ?? null }
  }, token)
  if (!playId || !episodeId) throw new Error('No seeded play/episode found')
  record('seed-resolve', true, `play=${playId} episode=${episodeId}`)

  // ---- Subtitle page ----
  await page.goto(`${base}/plays/${playId}/episodes/${episodeId}/subtitles`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: resolve(shotDir, 'subtitles.png'), fullPage: true })
  const subtitleBody = await page.locator('main').innerText()
  record('subtitles-load', subtitleBody.includes('字幕'), subtitleBody.slice(0, 60).replace(/\n/g, ' '))
  // Create a track via the real API then reload to see it. Use a unique language per run —
  // the backend enforces (episode, language) uniqueness, so a fixed 'zh-CN' 400s on re-runs.
  const lang = `qa-${Date.now().toString(36)}`
  const created = await page.evaluate(async ({ ep, t, lang }) => {
    const res = await fetch('/api/subtitle-tracks/', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
      body: JSON.stringify({ episode: ep, language: lang, source_type: 'MANUAL', subtitle_data: [{ start: 0, end: 1.5, text: '本地联调字幕' }] }),
    })
    return { status: res.status, id: (await res.json())?.data?.id }
  }, { ep: episodeId, t: token, lang })
  await page.reload({ waitUntil: 'networkidle' })
  await page.screenshot({ path: resolve(shotDir, 'subtitles-loaded.png'), fullPage: true })
  const afterCreate = await page.locator('main').innerText()
  record('subtitle-create', created.status === 201 && afterCreate.includes('本地联调字幕'), `status ${created.status} lang ${lang}`)

  // ---- Episode outputs ----
  await page.goto(`${base}/plays/${playId}/episodes/${episodeId}/outputs`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: resolve(shotDir, 'outputs.png'), fullPage: true })
  const outputsBody = await page.locator('main').innerText()
  record('outputs-load', outputsBody.includes('衍生品') || outputsBody.includes('成片'), outputsBody.slice(0, 60).replace(/\n/g, ' '))
  // Submit a real preview task (Celery stubbed in the smoke backend). First run 202s;
  // re-runs 400/409 because the stub leaves the earlier task RUNNING (backend busy-guard).
  const previewRes = await page.evaluate(async ({ ep, t }) => {
    const res = await fetch(`/api/episodes/${ep}/preview/`, { method: 'POST', headers: { Authorization: `Bearer ${t}` } })
    return res.status
  }, { ep: episodeId, t: token })
  record('preview-submit', [200, 202, 400, 409].includes(previewRes), `status ${previewRes} (202=dispatched, 400/409=busy-guard from earlier run)`)

  // ---- Play access ----
  await page.goto(`${base}/plays/${playId}/access`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: resolve(shotDir, 'access.png'), fullPage: true })
  const accessBody = await page.locator('main').innerText()
  record('access-load', accessBody.includes('授权') || accessBody.includes('访问成员'), accessBody.slice(0, 60).replace(/\n/g, ' '))

  // ---- Publications ----
  await page.goto(`${base}/publications`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: resolve(shotDir, 'publications.png'), fullPage: true })
  const pubBody = await page.locator('main').innerText()
  record('publications-load', pubBody.includes('发布') || pubBody.includes('发布记录'), pubBody.slice(0, 60).replace(/\n/g, ' '))

  // ---- Channels ----
  await page.goto(`${base}/admin?tab=channels`, { waitUntil: 'networkidle' })
  await page.screenshot({ path: resolve(shotDir, 'channels.png'), fullPage: true })
  const chBody = await page.locator('main').innerText()
  record('channels-load', chBody.includes('渠道'), chBody.slice(0, 60).replace(/\n/g, ' '))

  // Auth 401s (token probe) and the known busy-guard 4xx from re-runs are expected; anything else fails.
  const expected = (e) => e.includes('/api/auth/') || e.includes('/preview/') || e.includes('/subtitle-tracks/')
  const realErrors = apiErrors.filter((e) => !expected(e))
  record('no-api-errors', realErrors.length === 0, realErrors.slice(0, 5).join(' | '))
} catch (err) {
  record('fatal', false, err.message)
} finally {
  await browser.close()
}
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
