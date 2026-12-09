/**
 * 分镜展示状态派生（真实后端，VITE_USE_MOCK=false + 隔离 Django）。
 *
 * 预置镜头（两剧 Shot.status 全为 PENDING）：
 *   A 无台词 + READY IMAGE                    → 分镜卡「就绪」
 *   B 对白 + 有声线角色 + IMAGE + AUDIO       → 分镜卡 / 抽屉「就绪」
 *   C 对白 + 有声线角色 + IMAGE（缺 AUDIO）    → 「等待中」（应配音但缺失）
 *   D 无资产                                   → 「等待中」
 *   E 对白 + 无声线角色 + IMAGE（缺 AUDIO）    → 「就绪」（后端不要求配音）
 *   静音剧（gen_params.tts_enabled=false）对白 + 有声线角色 + IMAGE → 「就绪」
 *
 * 用法：node tests/shot_status_backend_smoke.mjs <frontend-url> <backend-url>
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5187'
const BACKEND = process.argv[3] ?? 'http://127.0.0.1:8014'
const USER = { username: 'smoke_shot_status', password: 'Local-ShotStatus-2026!' }
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const health = await fetch(`${BACKEND}/__smoke__/health`).catch(() => null)
if (!health || !health.ok) {
  console.error(`后端未就绪：${BACKEND}`)
  process.exit(1)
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
  })), [auth.access, auth.user ?? { id: 1, username: USER.username }])
  // 重新加载让 zustand persist 从 localStorage 注水，后续导入的 client 才会带 Authorization
  await page.reload({ waitUntil: 'domcontentloaded' })
  record('login', true)

  const info = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const list = await http.get('/plays/')
    const items = Array.isArray(list) ? list : (list?.results ?? [])
    const pick = (title) => {
      const play = items.find((p) => p.title === title)
      const episode = play?.episodes?.[0]
      const shots = (episode?.scenes ?? []).flatMap((s) => s.shots ?? [])
      return {
        playId: play?.id,
        episodeId: episode?.id,
        shots: shots.map((s) => ({
          id: s.id, status: s.status, dialogue: s.dialogue,
          image: s.current_image_asset, audio: s.current_audio_asset,
        })),
      }
    }
    return { main: pick('分镜状态隔离冒烟剧'), silent: pick('静音配音隔离冒烟剧') }
  })
  const shots = info.main.shots
  record('seed: 找到分镜冒烟剧与 5 个镜头',
    info.main.playId != null && info.main.episodeId != null && shots.length === 5, JSON.stringify(shots))
  record('seed: 找到静音剧与 1 个镜头',
    info.silent.playId != null && info.silent.episodeId != null && info.silent.shots.length === 1,
    JSON.stringify(info.silent.shots))
  record('seed: 两剧后端 Shot.status 全为 PENDING（前端不得依赖）',
    [...shots, ...info.silent.shots].every((s) => s.status === 'PENDING'),
    [...shots, ...info.silent.shots].map((s) => `${s.id}:${s.status}`).join(','))
  const shotA = shots.find((s) => !s.dialogue && s.image != null)
  const shotB = shots.find((s) => s.dialogue === '这句台词应该有配音。')
  const shotC = shots.find((s) => s.dialogue === '这句台词应配音但缺失。')
  const shotD = shots.find((s) => !s.dialogue && s.image == null)
  const shotE = shots.find((s) => s.dialogue === '这个角色没有声线。')
  const silentShot = info.silent.shots.find((s) => s.dialogue === '关闭配音后对白仍在。')
  record('seed: A/B/C/D/E 资产组合符合预期',
    !!shotA && !!shotB && !!shotC && !!shotD && !!shotE
      && shotA.image != null && shotB.image != null && shotB.audio != null
      && shotC.image != null && shotC.audio == null
      && shotD.image == null && shotE.image != null && shotE.audio == null,
    JSON.stringify({ A: shotA?.id, B: shotB?.id, C: shotC?.id, D: shotD?.id, E: shotE?.id }))
  record('seed: 静音剧镜头有图片、无配音',
    !!silentShot && silentShot.image != null && silentShot.audio == null, JSON.stringify(silentShot))

  await page.goto(`${base}/plays/${info.main.playId}/episodes/${info.main.episodeId}`, { waitUntil: 'networkidle' })
  await page.waitForSelector(`#ee-shot-${shotA.id}`, { timeout: 10000 })
  await page.waitForTimeout(800)

  const cardText = async (id) => page.locator(`#ee-shot-${id}`).innerText()
  record('A 无台词 + 图片 → 就绪', (await cardText(shotA.id)).includes('就绪'), (await cardText(shotA.id)).slice(0, 60))
  record('B 图片 + 配音 → 就绪', (await cardText(shotB.id)).includes('就绪'), (await cardText(shotB.id)).slice(0, 60))
  record('C 应配音但缺配音 → 等待中', (await cardText(shotC.id)).includes('等待中'), (await cardText(shotC.id)).slice(0, 60))
  record('D 无资产 → 等待中', (await cardText(shotD.id)).includes('等待中'), (await cardText(shotD.id)).slice(0, 60))
  record('E 无声线角色不要求配音 → 就绪', (await cardText(shotE.id)).includes('就绪'), (await cardText(shotE.id)).slice(0, 60))

  await page.locator(`#ee-shot-${shotB.id}`).click()
  await page.waitForTimeout(600)
  const drawerText = await page.locator('.ant-drawer:visible').innerText().catch(() => '')
  record('编辑抽屉同样显示派生「就绪」', drawerText.includes('就绪'), drawerText.slice(0, 80).replace(/\n/g, ' '))
  await page.keyboard.press('Escape')

  await page.goto(`${base}/plays/${info.silent.playId}/episodes/${info.silent.episodeId}`, { waitUntil: 'networkidle' })
  await page.waitForSelector(`#ee-shot-${silentShot.id}`, { timeout: 10000 })
  await page.waitForTimeout(800)
  record('tts_enabled=false 对白镜头 → 就绪',
    (await cardText(silentShot.id)).includes('就绪'), (await cardText(silentShot.id)).slice(0, 60))

  const passed = results.filter((r) => r.ok).length
  console.log(`\n${passed}/${results.length} checks passed`)
  if (passed !== results.length) process.exitCode = 1
} finally {
  await browser.close()
}
