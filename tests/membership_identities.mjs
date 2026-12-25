/**
 * 剧内成员体系身份回归（mock 模式，无需后端）：
 * 五种身份 —— owner / editor / viewer / 非成员 / 平台管理员：
 *  1. 权限矩阵：canViewPlay / canWritePlay / canManagePlay（平台管理员不天然拥有业务权限）。
 *  2. 一级导航：平台管理员显示「管理」入口，普通身份不显示；账号菜单仅钱包/设置/退出，不含管理工具。
 *  3. 管理员审核门：普通身份看到「仅平台管理员可访问」。
 *  4. 成员页：仅 owner 可见邀请/转让卡片；其他身份看到「仅属主可管理成员与转让」。
 *  5. 发布入口：owner 可新增；editor/viewer/非成员/平台管理员均为只读视图。
 *  6. 分集产出：owner/editor 可写；viewer/非成员/平台管理员只读。
 *  7. 作品列表：各身份均能渲染作品墙（mock 单用户不模拟服务端「非成员列表为空」，
 *     服务端过滤在真实后端验收 5.3 覆盖；前端不在客户端过滤列表）。
 *
 * 用法：node tests/membership_identities.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行。
 * 说明：mock 的「接受邀请」会把邀请中的 invitee 加入成员表，因此 editor/viewer 用例
 *   先在应用内邀请对应 user id 并接受，再断言页面表现。
 */
import { chromium } from 'playwright-core'

const base = process.argv[2] ?? 'http://localhost:5199'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const CASES = [
  {
    key: 'owner', user: { id: 1, username: 'owner1', email: 'owner@example.com', is_platform_admin: false },
    expect: { view: true, write: true, manage: true, admin: false }, prep: null,
  },
  {
    key: 'editor', user: { id: 12, username: 'editor12', email: 'editor@example.com', is_platform_admin: false },
    expect: { view: true, write: true, manage: false, admin: false }, prep: { invitee: 12, role: 'editor' },
  },
  {
    key: 'viewer', user: { id: 13, username: 'viewer13', email: 'viewer@example.com', is_platform_admin: false },
    expect: { view: true, write: false, manage: false, admin: false }, prep: { invitee: 13, role: 'viewer' },
  },
  {
    key: 'non-member', user: { id: 77, username: 'stranger77', email: 'stranger@example.com', is_platform_admin: false },
    expect: { view: false, write: false, manage: false, admin: false }, prep: null,
  },
  {
    key: 'platform-admin', user: { id: 99, username: 'platadmin99', email: 'admin@example.com', is_platform_admin: true },
    expect: { view: false, write: false, manage: false, admin: true }, prep: null,
  },
]

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  for (const testCase of CASES) {
    const { key } = testCase
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await context.addInitScript((user) => {
      localStorage.setItem('shortplay-auth', JSON.stringify({ state: { token: 'mock-access', refreshToken: 'mock-refresh', user }, version: 0 }))
    }, testCase.user)
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(`${key}: ${e.message}`))
    const nav = async (path, waitText) => {
      await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')) }, path)
      await sleep(800)
      if (waitText) await page.getByText(waitText, { exact: false }).first().waitFor({ timeout: 8000 }).catch(() => {})
    }

    await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
    await sleep(600)

    // editor/viewer：先在应用内完成邀请→接受，成员表才有对应行。
    // mock 当前用户以持久认证态为准，邀请接口需属主身份：临时切到 owner(1) 邀请，再恢复本用例身份。
    if (testCase.prep) {
      await page.evaluate(async (prep) => {
        const { http } = await import('/src/api/client.ts')
        const { billingMock } = await import('/src/mock/billing.ts')
        billingMock.setUser({ id: 1, username: 'owner1', is_platform_admin: false })
        try {
          const r = await http.post('/plays/1/invite/', { user_ids: [prep.invitee], role: prep.role })
          await http.post('/plays/invitations/accept/', { invitation_id: r.invitations[0].id })
        } finally {
          billingMock.reset()
        }
      }, testCase.prep)
    }

    // ---- 1. 权限矩阵 ----
    const matrix = await page.evaluate(async () => {
      const [{ http }, perms, store] = await Promise.all([
        import('/src/api/client.ts'),
        import('/src/utils/permissions.ts'),
        import('/src/stores/authStore.ts'),
      ])
      const user = store.useAuthStore.getState().user
      const play = await http.get('/plays/1/')
      return {
        userId: user?.id, admin: !!user?.is_platform_admin,
        view: perms.canViewPlay(user, play), write: perms.canWritePlay(user, play), manage: perms.canManagePlay(user, play),
      }
    })
    record(`${key}-identity-injected`, matrix.userId === testCase.user.id && matrix.admin === testCase.expect.admin,
      `id=${matrix.userId} admin=${matrix.admin}`)
    record(`${key}-permission-matrix`,
      matrix.view === testCase.expect.view && matrix.write === testCase.expect.write && matrix.manage === testCase.expect.manage,
      `view=${matrix.view} write=${matrix.write} manage=${matrix.manage}`)

    // ---- 2. 一级导航「管理」入口（仅平台管理员）+ 账号菜单（钱包/设置/退出）----
    const adminNavCount = await page.locator('nav.sp-rail button[aria-label="管理"]').count()
    record(`${key}-nav-admin-entry`, (adminNavCount === 1) === testCase.expect.admin, `adminEntries=${adminNavCount}`)
    await page.getByRole('button', { name: /用户菜单/ }).click()
    await page.locator('.ant-dropdown:visible').waitFor({ timeout: 4000 })
    const menuText = await page.locator('.ant-dropdown:visible').innerText()
    await page.keyboard.press('Escape')
    const accountMenuOk = menuText.includes('钱包') && menuText.includes('设置') && menuText.includes('退出登录') &&
      !menuText.includes('管理员审核') && !menuText.includes('钱包管理') && !menuText.includes('工具市场')
    record(`${key}-account-menu-clean`, accountMenuOk, menuText.replace(/\s+/g, ' '))

    // ---- 3. 管理员审核门 ----
    await nav('/admin/review', '管理员审核')
    const reviewGate = testCase.expect.admin
      ? (await page.locator('input[placeholder="例如：3"]').count()) > 0
      : (await page.getByText('仅平台管理员可访问', { exact: false }).count()) > 0
    record(`${key}-admin-review-gate`, reviewGate, testCase.expect.admin ? '看到 ID 输入' : '看到仅平台管理员提示')

    // ---- 4. 成员页 ----
    await nav('/plays/1/access', '当前成员')
    const inviteCard = (await page.getByText('邀请成员', { exact: true }).count()) > 0
    const transferCard = (await page.getByText('属主转让', { exact: true }).count()) > 0
    const ownerOnlyHint = (await page.getByText('仅属主可管理成员与转让', { exact: false }).count()) > 0
    const accessOk = testCase.expect.manage
      ? inviteCard && transferCard && !ownerOnlyHint
      : !inviteCard && !transferCard && ownerOnlyHint
    record(`${key}-access-page`, accessOk, `邀请卡=${inviteCard} 转让卡=${transferCard} 只读提示=${ownerOnlyHint}`)

    // ---- 5. 发布入口 ----
    await nav('/publications', '发布记录')
    await sleep(500)
    const readOnlyAlert = (await page.getByText('当前为只读视图', { exact: false }).count()) > 0
    const newPubButton = page.locator('button').filter({ hasText: '新增单集发布' }).first()
    const newPubDisabled = await newPubButton.isDisabled().catch(() => true)
    const publishOk = testCase.expect.manage ? !readOnlyAlert && !newPubDisabled : readOnlyAlert && newPubDisabled
    record(`${key}-publish-entry`, publishOk, `只读视图=${readOnlyAlert} 新增禁用=${newPubDisabled}`)

    // ---- 6. 分集产出写门 ----
    const epId = await page.evaluate(async () => {
      const { http } = await import('/src/api/client.ts')
      return (await http.get('/plays/1/')).episodes[0]?.id
    })
    await nav(`/plays/1/episodes/${epId}/outputs`, '分集产出')
    await sleep(400)
    const outputsReadOnly = (await page.getByText('当前为只读；提交任务和更换封面需要作品内容编辑权限', { exact: false }).count()) > 0
    record(`${key}-outputs-write-gate`, outputsReadOnly === !testCase.expect.write, `只读=${outputsReadOnly}`)

    // ---- 7. 作品列表 ----
    await nav('/plays', '我的作品')
    await sleep(400)
    const workCards = await page.locator('.sp-work-grid > li').count().catch(() => 0)
    record(`${key}-play-list`, workCards > 0, `cards=${workCards}`)

    record(`${key}-no-page-errors`, errors.length === 0, errors.join('; ').slice(0, 100))
    await context.close()
  }
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
if (failed.length) process.exit(1)