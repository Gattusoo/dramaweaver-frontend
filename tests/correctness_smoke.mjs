/**
 * 修复回归冒烟（mock 模式，无需后端）：
 *
 * 1. generation-console：控制台按 :playId 重建。
 *    场景：/console/4 已自动弹过审核（PAUSED_AT_OUTLINE）→ SPA 切到另一部同为 PAUSED_AT_OUTLINE 的短剧，
 *    断言新短剧仍自动弹审核（修复前 promptedStatus 会跨短剧抑制自动弹窗）。
 * 2. review-redo：审核弹窗打开期间状态被外部推进（COMPLETED），
 *    断言界面显示「当前没有待审核的检查点」，且底部没有 antd 默认的「取消/确定」页脚。
 * 3. assistant 预览：`getProposalPreview` 首次失败后点「重试」必须重新请求并渲染预览
 *    （修复前只清 error，弹窗永久停在骨架屏）。
 * 4. distribution 渠道：操作列「删除」必须可达并完成删除（修复前删除入口缺失）。
 * 5. 作品卡待拍板入口：owner hover 显示「去审核」、viewer 不显示；/studio/999 404 回退 /plays。
 * 6. unknown 文本安全格式化（type-aware 收口）：formatScalar/formatText/firstGrapheme 与 toolLabel 对非标量分集号回退 `?`，不出现 `[object Object]`。
 *
 * 用法：node tests/correctness_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行。
 *
 * 实现要点：
 * - mock 适配器挂在应用 axios 实例上，裸 fetch 不会命中；测试通过动态 import
 *   `/src/api/client.ts` 调接口，模块单例与页面共享。
 * - mock 的 db 是内存态，整页刷新会清空，因此站内导航只用 pushState + popstate。
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const base = process.argv[2] ?? 'http://localhost:5199'
const EDGE = EDGE_PATH

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  // 必须在应用启动前写入登录态：zustand persist 只在模块初始化时读一次 localStorage，
  // 页面加载后再写，authStore 里的 user 仍为 null（ChannelPage 会直接渲染「请先登录」）。
  await context.addInitScript(() => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', refreshToken: 'mock-refresh', user: { id: 1, username: 'admin', email: 'a@b.c', role: 'admin', is_platform_admin: true } },
      version: 0,
    }))
    // 验收用：给 mock 提案注入受影响资产，验证 OUTLINE（不支持重做）的预览不渲染成本表
    localStorage.setItem('sp-mock-impacted-ids', '21')
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))

  /** 站内导航（不整页刷新，保住 mock 内存库） */
  const spaGo = async (path) => {
    await page.evaluate((p) => {
      window.history.pushState({}, '', p)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }, path)
  }
  const modalTitle = async () => {
    const n = await page.locator('.ant-modal-title').count()
    return n ? page.locator('.ant-modal-title').first().innerText() : ''
  }
  const waitModal = async (timeout = 15000) => {
    try {
      await page.waitForSelector('.ant-modal-title', { timeout })
      return true
    } catch {
      return false
    }
  }

  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })

  // ---- 1. /console/4 自动弹审核 ----
  await spaGo('/console/4')
  const openedFirst = await waitModal()
  const firstTitle = await modalTitle()
  record('console-4-auto-review', openedFirst && firstTitle.includes('审核检查点'), firstTitle || '未出现弹窗')
  await page.keyboard.press('Escape')
  await sleep(600)
  record('console-4-modal-closed', (await page.locator('.ant-modal-title').count()) === 0, '关闭后无残留弹窗')

  // ---- 造第二部 PAUSED_AT_OUTLINE 短剧（与 #4 同状态） ----
  const secondId = await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    const play = await http.post('/plays/', {
      title: '冒烟·第二部暂停剧', synopsis: '', genre: '悬疑', total_episodes: 3,
      audit_mode: 'KEY_CHECKPOINTS', redo_granularity: 'SHOT', consistency_mode: 'NONE',
    })
    const after = await http.patch(`/plays/${play.id}/`, { status: 'PAUSED_AT_OUTLINE' })
    return after?.status === 'PAUSED_AT_OUTLINE' ? play.id : null
  })
  record('seed-second-paused-play', secondId != null, `id=${secondId}`)
  if (secondId == null) throw new Error('无法构造第二部 PAUSED_AT_OUTLINE 短剧')

  // ---- 1b. SPA 切到同状态短剧 ----
  await spaGo(`/console/${secondId}`)
  const openedSecond = await waitModal(10000)
  const secondTitle = await modalTitle()
  const pathAfter = await page.evaluate(() => window.location.pathname)
  const heading = await page.locator('main').innerText()
  record('spa-switch-applied', pathAfter === `/console/${secondId}` && heading.includes('冒烟·第二部暂停剧'), pathAfter)
  record(
    'switch-same-status-auto-review',
    openedSecond && secondTitle.includes('审核检查点'),
    `弹窗「${secondTitle || '未出现'}」（修复前会被上一部同状态的提示记录抑制）`,
  )

  // ---- 2. 审核弹窗打开期间状态被外部推进 ----
  await page.keyboard.press('Escape')
  await sleep(600)
  await spaGo('/console/4')
  await waitModal()
  await page.evaluate(async () => {
    const { http } = await import('/src/api/client.ts')
    await http.patch('/plays/4/', { status: 'COMPLETED' })
  })
  // 轮询间隔 5s，最多等 15s 让界面反映新状态
  let bodyText = ''
  let footerButtons = []
  for (let i = 0; i < 15; i++) {
    await sleep(1000)
    const wrap = page.locator('.ant-modal-wrap').first()
    if (!(await wrap.count())) break
    bodyText = await wrap.innerText()
    footerButtons = await wrap.locator('.ant-modal-footer button').allInnerTexts()
    if (bodyText.includes('当前没有待审核的检查点')) break
  }
  record('external-advance-empty-state', bodyText.includes('当前没有待审核的检查点'), bodyText.slice(0, 48).replace(/\n/g, ' '))
  record(
    'external-advance-no-default-footer',
    footerButtons.length === 0,
    footerButtons.length ? `出现按钮：${footerButtons.join(' / ')}` : '无页脚按钮',
  )

  // ---- 3. 提案预览失败 → 重试 ----
  await page.keyboard.press('Escape')
  await sleep(500)
  await spaGo('/studio/4')
  await page.waitForSelector('#sp-composer-input', { timeout: 30000 })
  // mock 模式下请求不走网络（page.route 拦不到），直接替换模块单例上的方法。
  // 注意 main.tsx 用了 StrictMode：挂载时 effect 会执行两次，所以首次打开实际发 2 个请求，
  // 必须让这两个都失败，点「重试」后的请求才放行。
  await page.evaluate(async () => {
    // Vite 会给改动过的模块 URL 追加 ?t=：必须复用页面已加载的实例，否则替换的是另一份 assistantApi
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/api/assistant.ts'))
    const mod = await import(url ?? '/src/api/assistant.ts')
    const orig = mod.assistantApi.getProposalPreview.bind(mod.assistantApi)
    window.__previewCalls = 0
    mod.assistantApi.getProposalPreview = async (id) => {
      window.__previewCalls += 1
      if (window.__previewCalls <= 2) throw new Error('injected preview failure')
      return orig(id)
    }
  })
  // 让助手产出一个大纲提案。等发送按钮可点再回车：会话历史/模型列表加载期间 composer
  // 可能暂不可发送，直接 Enter 会被吞掉，表现为「提案永不到达」的偶发超时
  await page.fill('#sp-composer-input', '帮我把大纲结尾改得更有反转')
  await page.waitForSelector('button[aria-label="发送"]:not([disabled])', { timeout: 30000 })
  await page.keyboard.press('Enter')
  // 首个套件在冷启动 Vite 上跑：按需编译会拖慢首轮交互，等待窗口放宽（断言本身不变）
  await page.waitForSelector('button:has-text("预览")', { timeout: 45000 })
  await page.locator('button:has-text("预览")').first().click()
  await page.waitForSelector('.ant-modal-body .ant-alert-error', { timeout: 15000 })
  record('preview-error-shown', true, '首次预览请求失败并展示错误')
  await page.locator('.ant-modal-body .ant-alert-error a:has-text("重试")').first().click()
  let previewRendered = false
  try {
    await page.waitForSelector('.ant-modal-body .ant-descriptions, .ant-modal-body h4', { timeout: 30000 })
    previewRendered = true
  } catch {
    previewRendered = false
  }
  const stillError = (await page.locator('.ant-modal-body .ant-alert-error').count()) > 0
  const previewCalls = await page.evaluate(() => window.__previewCalls)
  record('preview-retry-refetches', previewRendered && !stillError && previewCalls >= 3, `请求次数 ${previewCalls}（StrictMode 首开 2 次均失败）`)
  // OUTLINE 不支持「应用并重做」：即使后端按受影响资产返回金额，也不应渲染成本表与重做提示
  const previewBody = await page.locator('.ant-modal-body').innerText()
  record(
    'preview-no-redo-hides-cost',
    !previewBody.includes('重生成成本估算') && !previewBody.includes('应用「并重做」'),
    previewBody.replace(/\s+/g, ' ').slice(0, 100),
  )
  await page.keyboard.press('Escape')
  await sleep(500)

  // ---- 4. 发布渠道删除 ----
  await spaGo('/distribution-channels')
  await page.waitForSelector('.ant-table-row', { timeout: 15000 })
  const rowsBefore = await page.locator('.ant-table-row').count()
  const deleteBtn = page.locator('.ant-table-row').first().locator('button:has-text("删除")')
  const hasDelete = (await deleteBtn.count()) > 0
  record('channel-delete-entry', hasDelete, hasDelete ? '操作列有「删除」' : '操作列缺少删除按钮')
  if (hasDelete) {
    await deleteBtn.click()
    await page.waitForSelector('.ant-modal-confirm-title, .ant-modal-title', { timeout: 8000 })
    const confirmTitle = await page.locator('.ant-modal-confirm-title, .ant-modal-title').first().innerText()
    await page.locator('.ant-modal-footer button.ant-btn-dangerous, .ant-modal-footer button:has-text("删除")').last().click()
    await sleep(1500)
    const rowsAfter = await page.locator('.ant-table-row').count()
    record('channel-delete-works', rowsAfter === rowsBefore - 1, `行数 ${rowsBefore} → ${rowsAfter}（${confirmTitle}）`)
  }

  // ---- 5. 作品卡待拍板入口与 /studio 404 回退 ----
  await spaGo('/plays')
  await page.waitForSelector('.sp-work__cover-link', { timeout: 15000 })
  const pausedCard = page.locator('.sp-work.is-paused').first()
  const hasPausedCard = (await pausedCard.count()) > 0
  record('plays-paused-card-present', hasPausedCard, hasPausedCard ? '存在待拍板卡' : '未找到待拍板卡')
  const ownerReview = pausedCard.locator('a[aria-label="去审核"]')
  const ownerReviewCount = await ownerReview.count()
  record('plays-owner-review-link', ownerReviewCount === 1, `去审核链接 ${ownerReviewCount} 个`)
  const ownerReviewHref = ownerReviewCount ? await ownerReview.first().getAttribute('href') : ''
  record('plays-owner-review-href', /^\/console\/\d+\?action=review$/.test(ownerReviewHref ?? ''), ownerReviewHref ?? '')
  // hover 后等过渡完成；机器负载高时单次读取可能停在过渡帧，轮询直到 opacity 到位（断言不变）
  let actionsOpacity = '0'
  for (let i = 0; i < 20; i++) {
    await pausedCard.hover()
    await sleep(150)
    actionsOpacity = await pausedCard.locator('.sp-work__actions').evaluate((el) => getComputedStyle(el).opacity)
    if (actionsOpacity === '1') break
  }
  record('plays-review-hover-visible', actionsOpacity === '1', `opacity=${actionsOpacity}`)

  await spaGo('/studio/999')
  await page.waitForSelector('.ant-result-title', { timeout: 15000 })
  const notFoundTitle = await page.locator('.ant-result-title').first().innerText()
  record('studio-404-shown', notFoundTitle.includes('短剧不存在或已删除'), notFoundTitle)
  await page.locator('.ant-result-extra button:has-text("选择其他短剧")').click()
  await sleep(600)
  const fallbackPath = await page.evaluate(() => window.location.pathname)
  record('studio-404-back-to-plays', fallbackPath === '/plays', fallbackPath)

  // viewer 上下文：建立真实 viewer 成员关系后，只读成员不应看到「去审核」
  const viewerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await viewerContext.addInitScript(() => {
    localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token: 'mock-access', refreshToken: 'mock-refresh', user: { id: 2, username: 'viewer', email: 'v@b.c', role: 'user' } },
      version: 0,
    }))
  })
  const viewerPage = await viewerContext.newPage()
  try {
    await viewerPage.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
    const viewerSeed = await viewerPage.evaluate(async () => {
      const mod = await import('/src/mock/adapter.ts')
      const db = mod.state.db
      const paused = db.plays.find((p) => p.status === 'PAUSED_AT_OUTLINE' || p.status === 'PAUSED_AT_SCRIPT' || p.status === 'PAUSED_AT_ASSETS')
      if (!paused) return { ok: false }
      paused.members.push({ user: 2, username: 'viewer', role: 'viewer', accepted_at: new Date().toISOString() })
      return { ok: true, id: paused.id, members: paused.members.map((m) => `${m.user}:${m.role}`) }
    })
    record('viewer-member-seeded', viewerSeed.ok, JSON.stringify(viewerSeed))
    await viewerPage.evaluate(() => {
      window.history.pushState({}, '', '/plays')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    await viewerPage.waitForSelector('.sp-work__cover-link', { timeout: 15000 })
    const viewerPausedCount = await viewerPage.locator('.sp-work.is-paused').count()
    record('plays-viewer-paused-card-present', viewerPausedCount > 0, `暂停卡 ${viewerPausedCount} 张`)
    const viewerReviewCount = viewerPausedCount
      ? await viewerPage.locator('.sp-work.is-paused').first().locator('a[aria-label="去审核"]').count()
      : -1
    record('plays-viewer-no-review-link', viewerPausedCount > 0 && viewerReviewCount === 0, `暂停卡 ${viewerPausedCount} 张，去审核链接 ${viewerReviewCount} 个`)
  } finally {
    await viewerContext.close()
  }

  // ---- 6. unknown 文本安全格式化（type-aware 收口回归） ----
  const textFormatting = await page.evaluate(async () => {
    const { formatScalar, formatText, firstGrapheme } = await import('/src/utils/text.ts')
    const { toolLabel } = await import('/src/components/assistant/labels.ts')
    const { initialChar: labelsInitialChar } = await import('/src/utils/labels.ts')
    const circular = {}
    circular.self = circular
    const originalSegmenter = Intl.Segmenter
    let segmenterFallback = ''
    try {
      Object.defineProperty(Intl, 'Segmenter', { value: undefined, configurable: true, writable: true })
      const fallbackMod = await import(`/src/utils/text.ts?no-segmenter=${Date.now()}`)
      segmenterFallback = fallbackMod.firstGrapheme('👨‍👩‍👧‍👦X')
    } finally {
      Object.defineProperty(Intl, 'Segmenter', { value: originalSegmenter, configurable: true, writable: true })
    }
    return {
      scalarNumber: formatScalar(3, '?'),
      scalarObject: formatScalar({ bad: true }, '?'),
      scalarNaN: formatScalar(Number.NaN, '?'),
      scalarInfinity: formatScalar(Number.POSITIVE_INFINITY, '?'),
      textObject: formatText({ a: 1 }, '—'),
      textArray: formatText([1, 2], '—'),
      textBigint: formatText(10n, '—'),
      textCircular: formatText(circular, '—'),
      textNull: formatText(null, ''),
      textUndefined: formatText(undefined, '—'),
      textSymbol: formatText(Symbol('x'), '—'),
      textFunction: formatText(() => undefined, '—'),
      textNaN: formatText(Number.NaN, '—'),
      grapheme: firstGrapheme('👨‍👩‍👧‍👦X'),
      graphemeEmpty: firstGrapheme(''),
      graphemeFallback: segmenterFallback,
      initialChar: labelsInitialChar('👨‍👩‍👧‍👦abc'),
      epNumber: toolLabel('get_episode_script', { episode_number: 3 }),
      epMissing: toolLabel('get_episode_script', {}),
      epObject: toolLabel('get_episode_script', { episode_number: { bad: true } }),
    }
  })
  record(
    'text-format-safe-unknown',
    textFormatting.scalarNumber === '3' &&
      textFormatting.scalarObject === '?' &&
      textFormatting.scalarNaN === '?' &&
      textFormatting.scalarInfinity === '?' &&
      textFormatting.textObject === '{"a":1}' &&
      textFormatting.textArray === '[1,2]' &&
      textFormatting.textBigint === '10' &&
      textFormatting.textCircular === '—' &&
      textFormatting.textNull === '' &&
      textFormatting.textUndefined === '—' &&
      textFormatting.textSymbol === '—' &&
      textFormatting.textFunction === '—' &&
      textFormatting.textNaN === '—' &&
      textFormatting.grapheme === '👨‍👩‍👧‍👦' &&
      textFormatting.graphemeEmpty === '' &&
      textFormatting.graphemeFallback === '👨' &&
      textFormatting.initialChar === '👨‍👩‍👧‍👦' &&
      textFormatting.epNumber === '读取第 3 集剧本' &&
      textFormatting.epMissing === '读取第 ? 集剧本' &&
      textFormatting.epObject === '读取第 ? 集剧本',
    JSON.stringify(textFormatting),
  )

  if (errors.length) console.log(`pageerror: ${errors.join(' | ')}`)
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exitCode = failed.length ? 1 : 0
} finally {
  await browser.close()
}
