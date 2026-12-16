/**
 * 资产生成优化前端消费冒烟（mock 模式，无需后端）。
 *
 * 覆盖：
 * 1. 镜头抽屉：质检四形态（建议重做/通过/跳过/预算中止）、预览画面 201 + 409 + 404 收起、
 *    预览草稿按 metadata.preview_of_shot 关联。
 * 2. 资产版本对比：版本清单（含 SUPERSEDED）、字段级 diff、费用差额、跨位置 400。
 * 3. 批量生成：场景/分集入口、三桶结果（dispatched/reused/skipped）、冻结 4003、计费闸、viewer 不显示入口。
 *
 * 用法：node tests/asset_optimization_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行。
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5198'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const ADMIN = { id: 1, username: 'admin', email: 'a@b.c', is_platform_admin: true }

async function injectAuth(context, user) {
  await context.addInitScript((u) => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', refreshToken: 'mock-refresh', user: u },
      version: 0,
    }))
  }, user)
}

async function spa(page, path) {
  await page.evaluate((p) => {
    history.pushState({}, '', p)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, path)
  await page.waitForTimeout(400)
}

for (let i = 0; i < 50; i++) {
  try {
    const res = await fetch(base)
    if (res.ok) break
  } catch {
    /* dev server not ready */
  }
  await sleep(200)
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await injectAuth(context, ADMIN)
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.message}`))

  await page.goto(base, { waitUntil: 'domcontentloaded' })
  const ids = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const p1 = await http.get('/plays/1/')
    const p2 = await http.get('/plays/2/')
    const ep1 = p1.episodes[0]
    const ep3 = p2.episodes.find((e) => e.episode_number === 3)
    return {
      ep1: ep1.id,
      ep3: ep3.id,
      scene1OfEp3: ep3.scenes[0].id,
      scene2OfEp3: ep3.scenes[1]?.id,
      sceneOfP1: p1.episodes[0].scenes[0].id,
      scene2OfP1: p1.episodes[0].scenes[1]?.id,
    }
  })
  const scene1 = page.locator(`[data-scene-id="${ids.sceneOfP1}"]`)
  const scene2 = page.locator(`[data-scene-id="${ids.scene2OfP1}"]`)
  const ep3Scene1 = page.locator(`[data-scene-id="${ids.scene1OfEp3}"]`)

  // ---- 1. 质检 + 预览 + 版本对比 ----
  await spa(page, `/plays/1/episodes/${ids.ep1}`)
  await scene1.getByRole('button', { name: /编辑镜头 1/ }).click()
  const drawer = page.locator('.ant-drawer:visible')
  await drawer.getByText('镜头素材', { exact: true }).waitFor({ timeout: 10_000 })
  await drawer.getByText('建议重做', { exact: true }).waitFor({ timeout: 8000 })
  record('quality-needs-regeneration', (await drawer.getByText('人物站位偏离画面中心', { exact: true }).count()) === 1)
  record('quality-suggestions', (await drawer.getByText('改进建议', { exact: true }).count()) === 1)

  // 预览 201：提交成功后先核对 TaskRecord（真实后端计费闸可能已置 FAILED）。
  // mock 拦截在 axios adapter 层、没有真实网络请求，无法用 waitForResponse 观察；
  // 用「核对成功才弹 success、核对失败改弹 warning」间接验证探针生效。
  await drawer.getByRole('button', { name: '预览画面' }).click()
  await page.getByText(/预览任务 #\d+ 已提交/).waitFor({ timeout: 8000 })
  record('preview-generate-submitted', true)
  record('preview-task-record-probed', (await page.getByText(/状态核对失败/).count()) === 0)

  // 预览 409：同镜头任务进行中
  await drawer.getByRole('button', { name: '预览画面' }).click()
  await page.getByText('该镜头已有进行中的预览任务，请等它完成', { exact: true }).waitFor({ timeout: 8000 })
  record('preview-generate-409', true)

  // 预览行按 metadata.preview_of_shot 关联并展示
  await drawer.getByText('预览草稿', { exact: true }).waitFor({ timeout: 12_000 })
  record('preview-draft-visible', (await drawer.getByText('不替换正式画面', { exact: true }).count()) === 1)

  // 版本对比：清单 + 字段 diff + 费用差额
  await drawer.getByRole('button', { name: '版本对比' }).click()
  const compareModal = page.locator('.ant-modal:visible')
  await compareModal.getByText('已失效', { exact: true }).waitFor({ timeout: 8000 })
  record('compare-version-list', (await compareModal.getByText('v2', { exact: true }).count()) >= 1)
  await compareModal.getByRole('button', { name: '对比此版本' }).click()
  await compareModal.getByText('v1 → v2', { exact: true }).waitFor({ timeout: 8000 })
  record('compare-field-diff', (await compareModal.getByText('生成 Prompt', { exact: true }).count()) === 1)
  record('compare-cost-delta', (await compareModal.getByText(/费用差额/).count()) >= 1)
  record('compare-old-new-values', (await compareModal.getByText(/旧版本：总裁办公室，远景构图/).count()) >= 1)
  await compareModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()

  await drawer.getByRole('button', { name: /取\s*消/ }).click()
  await drawer.waitFor({ state: 'hidden' })

  // 质检通过
  await scene1.getByRole('button', { name: /编辑镜头 2/ }).click()
  const drawer2 = page.locator('.ant-drawer:visible')
  await drawer2.getByText('质检通过', { exact: true }).waitFor({ timeout: 8000 })
  record('quality-passed', true)
  await drawer2.getByRole('button', { name: /取\s*消/ }).click()
  await drawer2.waitFor({ state: 'hidden' })

  // 质检 skipped → 不渲染面板
  await scene1.getByRole('button', { name: /编辑镜头 3/ }).click()
  const drawer3 = page.locator('.ant-drawer:visible')
  await drawer3.getByText('镜头素材', { exact: true }).waitFor({ timeout: 8000 })
  record('quality-skipped-hidden', (await drawer3.getByText('视觉质检', { exact: true }).count()) === 0)
  await drawer3.getByRole('button', { name: /取\s*消/ }).click()
  await drawer3.waitFor({ state: 'hidden' })

  // 质检预算中止
  await page.locator('.ee-scenes__chip').filter({ hasText: '城中村街头' }).click()
  await scene2.getByRole('button', { name: /编辑镜头 1/ }).click()
  const drawer4 = page.locator('.ant-drawer:visible')
  await drawer4.getByText('预算中止，结论不完整', { exact: true }).waitFor({ timeout: 8000 })
  record('quality-budget-stopped', true)

  // 预览 404 的开关关闭分支放到最后：端到端组件在页面生命周期内只初始化一次 previewUnsupported，
  // 先触发收起会让后续「镜头不存在」用例看不到预览按钮。
  await drawer4.getByRole('button', { name: /取\s*消/ }).click()
  await drawer4.waitFor({ state: 'hidden' })

  // 404 区分：镜头不存在不收起入口（只有开关关闭才收起）
  await page.evaluate(() => {
    sessionStorage.removeItem('sp-asset-preview-unsupported')
    localStorage.removeItem('sp-mock-asset-preview')
  })
  // 复用页面已加载的 mock 实例（Vite 可能给模块 URL 加 ?t= 时间戳，重新 import 会拿到另一份内存库）
  const adapterUrl = await page.evaluate(
    () =>
      performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/mock/adapter.ts')) ??
      '/src/mock/adapter.ts',
  )
  const shotCard = scene1.getByRole('button', { name: /编辑镜头 1/ })
  const shotId = Number(((await shotCard.getAttribute('id')) ?? '').replace('ee-shot-', ''))
  await page.evaluate(async ({ url, shotId }) => {
    const mod = await import(url)
    for (const play of mod.state.db.plays) {
      for (const ep of play.episodes) {
        for (const sc of ep.scenes) {
          const idx = sc.shots.findIndex((s) => s.id === shotId)
          if (idx >= 0) {
            window.__removedShot = { scene: sc, idx, shot: sc.shots[idx] }
            sc.shots.splice(idx, 1)
            return
          }
        }
      }
    }
  }, { url: adapterUrl, shotId })
  await shotCard.click()
  const drawer5 = page.locator('.ant-drawer:visible')
  await drawer5.getByText('镜头素材', { exact: true }).waitFor({ timeout: 8000 })
  await drawer5.getByRole('button', { name: '预览画面' }).click()
  await page.getByText('镜头不存在', { exact: true }).waitFor({ timeout: 8000 })
  record(
    'preview-404-shot-missing-keeps-entry',
    (await drawer5.getByRole('button', { name: '预览画面' }).count()) === 1 &&
      (await page.evaluate(() => sessionStorage.getItem('sp-asset-preview-unsupported'))) === null,
  )
  await page.evaluate(() => {
    const { scene, idx, shot } = window.__removedShot
    scene.shots.splice(idx, 0, shot)
    delete window.__removedShot
  })

  // TaskRecord 核对失败改弹 warning，不谎报成功
  await page.evaluate(() => localStorage.setItem('sp-mock-task-probe-down', '1'))
  await drawer5.getByRole('button', { name: '预览画面' }).click()
  await page.getByText(/状态核对失败/).waitFor({ timeout: 8000 })
  record('preview-probe-failure-warning', true)
  record('preview-probe-failure-no-success', (await page.getByText(/预览任务 #\d+ 已提交，产出后自动刷新/).count()) === 0)
  await page.evaluate(() => localStorage.removeItem('sp-mock-task-probe-down'))
  await drawer5.getByRole('button', { name: /取\s*消/ }).click()
  await drawer5.waitFor({ state: 'hidden' })

  // 预览开关关闭 → 404 收起按钮（真实后端 ENABLE_ASSET_PREVIEW=false 语义）
  await page.evaluate(() => localStorage.setItem('sp-mock-asset-preview', 'off'))
  await scene1.getByRole('button', { name: /编辑镜头 1/ }).click()
  const drawer6 = page.locator('.ant-drawer:visible')
  await drawer6.getByText('镜头素材', { exact: true }).waitFor({ timeout: 8000 })
  await drawer6.getByRole('button', { name: '预览画面' }).click()
  await drawer6.getByText(/资产预览功能未启用/).waitFor({ timeout: 8000 })
  record('preview-404-collapses', (await drawer6.getByRole('button', { name: '预览画面' }).count()) === 0)
  await drawer6.getByRole('button', { name: /取\s*消/ }).click()
  await drawer6.waitFor({ state: 'hidden' })

  // ---- 2. 批量生成三桶 + 冻结 + 计费闸 ----
  await spa(page, `/plays/2/episodes/${ids.ep3}`)
  await ep3Scene1.getByRole('button', { name: '批量生成素材' }).waitFor({ timeout: 10_000 })
  await ep3Scene1.getByRole('button', { name: '批量生成素材' }).click()
  const batchModal = page.locator('.ant-modal:visible')
  await batchModal.getByText('批量生成素材', { exact: false }).first().waitFor({ timeout: 8000 })
  record('batch-entry-scene-visible', true)
  await batchModal.getByRole('button', { name: '开始批量生成' }).click()
  await batchModal.getByText('已派发', { exact: true }).first().waitFor({ timeout: 10_000 })
  record('batch-three-buckets', (await batchModal.getByText('已复用', { exact: true }).count()) >= 1 && (await batchModal.getByText('已跳过', { exact: true }).count()) >= 1)
  record('batch-reason-already-ready', (await batchModal.getByText('已就绪，无需重复生成', { exact: true }).count()) >= 1)
  record('batch-reason-no-dialogue', (await batchModal.getByText('镜头无对白，无需配音', { exact: true }).count()) >= 1)
  await batchModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()

  // 等上一轮派发的任务结束，避免第二次批量被 in_progress 守卫抢先拦截
  await sleep(2200)

  // 计费闸：预算/额度被拒时逐条进入 skipped，不吞掉
  await page.evaluate(() => window.__spBillingMock?.setDailyExhausted(true))
  await ep3Scene1.getByRole('button', { name: '批量生成素材' }).click()
  const batchBilling = page.locator('.ant-modal:visible')
  await batchBilling.getByRole('button', { name: '开始批量生成' }).click()
  await batchBilling.getByText('计费闸拒绝，未进入生成队列', { exact: true }).first().waitFor({ timeout: 10_000 })
  record('batch-billing-gate', true)
  await batchBilling.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()
  await page.evaluate(() => window.__spBillingMock?.setDailyExhausted(false))

  // 冻结 4003
  await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    await http.post('/admin/plays/2/freeze/', { reason: '验收冻结' })
  })
  await ep3Scene1.getByRole('button', { name: '批量生成素材' }).click()
  const batchFrozen = page.locator('.ant-modal:visible')
  await batchFrozen.getByRole('button', { name: '开始批量生成' }).click()
  await batchFrozen.getByText(/该作品已被冻结/).waitFor({ timeout: 10_000 })
  record('batch-frozen-4003', true)
  await batchFrozen.getByRole('button', { name: /取\s*消/ }).click()
  await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    await http.post('/admin/plays/2/unfreeze/', {})
  })

  // 分集入口
  await page.getByRole('button', { name: '批量生成' }).first().click()
  const batchEpisode = page.locator('.ant-modal:visible')
  await batchEpisode.getByText(/EP3 · 第3集/).first().waitFor({ timeout: 8000 })
  record('batch-entry-episode-visible', true)
  await batchEpisode.getByRole('button', { name: /取\s*消/ }).click()

  // API 400 分流：跨剧目标 / 跨位置对比
  const apiErrors = await page.evaluate(async ({ sceneOfP1 }) => {
    const { http } = await import('/src/api/client.ts')
    const { assetApi } = await import('/src/api/plays.ts')
    const out = {}
    try {
      await http.post('/plays/2/batch-generate/', { scope: 'scene', target_id: sceneOfP1 })
    } catch (e) {
      out.batchStatus = e.response?.status
      out.batchDetail = e.response?.data?.detail
    }
    const assets = await assetApi.listForPlay(1)
    const images = assets.filter((a) => a.asset_type === 'IMAGE' && a.status === 'READY' && a.shot != null)
    const a = images[0]
    const b = images.find((x) => x.shot !== a.shot)
    if (b) {
      try {
        await http.get(`/assets/${a.id}/compare/`, { params: { against: b.id } })
      } catch (e) {
        out.compareStatus = e.response?.status
        out.compareDetail = e.response?.data?.detail
      }
    }
    return out
  }, { sceneOfP1: ids.sceneOfP1 })
  record('api-batch-cross-play-400', apiErrors.batchStatus === 400, apiErrors.batchDetail ?? 'no error')
  record('api-compare-cross-position-400', apiErrors.compareStatus === 400, apiErrors.compareDetail ?? 'no error')

  // 剧级配音关闭：AUDIO 一律 skipped(tts_disabled)，即使镜头本来无对白也归因关闭开关
  await page.evaluate(async ({ url }) => {
    const mod = await import(url)
    const play = mod.state.db.plays.find((p) => p.id === 2)
    play.gen_params = { ...play.gen_params, tts_enabled: false }
  }, { url: adapterUrl })
  await ep3Scene1.getByRole('button', { name: '批量生成素材' }).click()
  const batchTts = page.locator('.ant-modal:visible')
  await batchTts.getByRole('button', { name: '开始批量生成' }).click()
  await batchTts.getByText('本剧已关闭配音，跳过配音', { exact: true }).first().waitFor({ timeout: 10_000 })
  record('batch-reason-tts-disabled', true)
  await batchTts.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()
  await page.evaluate(async ({ url }) => {
    const mod = await import(url)
    const play = mod.state.db.plays.find((p) => p.id === 2)
    play.gen_params = { ...play.gen_params, tts_enabled: true }
  }, { url: adapterUrl })

  // viewer（只读成员）不显示批量入口
  await page.evaluate(async ({ url }) => {
    const mod = await import(url)
    const play = mod.state.db.plays.find((p) => p.id === 2)
    play.members = [{ user: 1, username: 'admin', role: 'viewer', accepted_at: new Date().toISOString() }]
  }, { url: adapterUrl })
  await spa(page, '/plays/2')
  await spa(page, `/plays/2/episodes/${ids.ep3}`)
  await page.getByRole('button', { name: /版\s*本/ }).waitFor({ timeout: 10_000 })
  record(
    'batch-hidden-for-viewer',
    (await page.getByRole('button', { name: '批量生成素材' }).count()) === 0 &&
      (await page.getByRole('button', { name: '批量生成' }).count()) === 0,
  )
  record('scene-edit-hidden-for-viewer', (await page.getByRole('button', { name: '编辑场景' }).count()) === 0)

  // 抽屉只读：对白角色 Select 不能被组件显式 disabled 覆盖成可编辑
  await ep3Scene1.getByRole('button', { name: /编辑镜头 1/ }).click()
  const viewerDrawer = page.locator('.ant-drawer:visible')
  await viewerDrawer.getByText('镜头素材', { exact: true }).waitFor({ timeout: 8000 })
  const dialogueItem = viewerDrawer.locator('.ant-form-item').filter({ hasText: '对白角色' })
  const viewerDialogue = await viewerDrawer.locator('textarea').nth(1).inputValue()
  record('viewer-dialogue-precondition', viewerDialogue.trim().length > 0, viewerDialogue.slice(0, 20))
  record('viewer-dialogue-select-disabled', (await dialogueItem.locator('.ant-select-disabled').count()) === 1)
  record('viewer-save-hidden', (await viewerDrawer.getByRole('button', { name: /保\s*存/ }).count()) === 0)
  await viewerDrawer.getByRole('button', { name: /取\s*消/ }).click()
  await viewerDrawer.waitFor({ state: 'hidden' })

  // 权限矩阵（mock 与后端同构）：viewer 预览 403；非成员预览/批量/任务详情 404
  await page.evaluate(() => localStorage.removeItem('sp-mock-asset-preview'))
  const perm = await page.evaluate(async ({ url, ep3 }) => {
    const mod = await import(url)
    const { http } = await import('/src/api/client.ts')
    const play = mod.state.db.plays.find((p) => p.id === 2)
    const ep = play.episodes.find((e) => e.id === ep3)
    const scene = ep.scenes[0]
    const shotId = scene.shots[0].id
    const out = {}
    try {
      await http.post('/assets/preview-generate/', { shot_id: shotId })
    } catch (e) {
      out.viewerPreview = e.response?.status
    }
    const saved = play.members
    play.members = []
    try {
      try {
        await http.post('/assets/preview-generate/', { shot_id: shotId })
      } catch (e) {
        out.nonMemberPreview = e.response?.status
      }
      try {
        await http.post('/plays/2/batch-generate/', { scope: 'scene', target_id: scene.id })
      } catch (e) {
        out.nonMemberBatch = e.response?.status
      }
      const task = mod.state.tasksOf(play)[0]
      if (task) {
        try {
          await http.get(`/task-records/${task.id}/`)
        } catch (e) {
          out.nonMemberTask = e.response?.status
        }
      }
      const asset = mod.state.assetsOf(play)[0]
      if (asset) {
        try {
          await http.get(`/assets/${asset.id}/`)
        } catch (e) {
          out.nonMemberAsset = e.response?.status
        }
        try {
          await http.get(`/assets/${asset.id}/compare/`)
        } catch (e) {
          out.nonMemberCompare = e.response?.status
        }
      }
    } finally {
      play.members = saved
    }
    return out
  }, { url: adapterUrl, ep3: ids.ep3 })
  record('preview-viewer-403', perm.viewerPreview === 403, String(perm.viewerPreview))
  record('preview-non-member-404', perm.nonMemberPreview === 404, String(perm.nonMemberPreview))
  record('batch-non-member-404', perm.nonMemberBatch === 404, String(perm.nonMemberBatch))
  record('task-record-non-member-404', perm.nonMemberTask === 404, String(perm.nonMemberTask))
  record('asset-detail-non-member-404', perm.nonMemberAsset === 404, String(perm.nonMemberAsset))
  record('asset-compare-non-member-404', perm.nonMemberCompare === 404, String(perm.nonMemberCompare))

  record('no-page-errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300))
} catch (e) {
  record('unexpected-exception', false, e?.stack ?? String(e))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
