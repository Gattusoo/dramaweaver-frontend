/**
 * 工具注册表 / 市场 / 审核工作台冒烟（mock 模式，无需后端）。
 *
 * 覆盖：
 * 1. 我的工具：列表可见性、创建静态校验（客户端 JSON + 服务端 400）、试运行成功/沙箱失败、
 *    乐观锁 409、启停「≤60 秒」提示、送审、删除。
 * 2. 审核工作台：队列送审信息、验证、驳回（原因必填）、下架（原因必填、市场消失）。
 * 3. 工具市场：评分聚合/安装计数/文档标记、文档 Markdown、搜索/分类、复制式安装幂等与 409、评分 upsert。
 * 4. 对话流工具名标注（chain_tools/web_fetch/... 与分类兜底）。
 * 5. 非管理员：审核页 403、不可见工具 404、自评 400、市场自评禁用；开关关闭空态。
 *
 * 用法：node tests/tool_registry_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行（默认 http://localhost:5198）。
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
const USER2 = { id: 2, username: 'user2', email: 'u2@example.com', is_platform_admin: false }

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
  await page.waitForTimeout(450)
}

const api = (page, fn, arg) => page.evaluate(fn, arg)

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

  // ---- 1. 我的工具：列表与作者可见性 ----
  await spa(page, '/settings?tab=tools&sub=mine')
  await page.getByRole('heading', { name: '我的工具' }).waitFor({ timeout: 10_000 })
  await page.getByText('my_prompt_helper', { exact: true }).waitFor({ timeout: 8000 })
  record('tools-list-own-and-official', (await page.getByText('format_script_text', { exact: true }).count()) >= 1)
  await page.getByText('描述过于笼统，请补充参数说明与示例', { exact: false }).waitFor({ timeout: 8000 })
  record('author-review-note-visible', true)
  const officialRow = page.locator('.ant-table-tbody tr').filter({ hasText: 'format_script_text' }).first()
  record('admin-can-manage-official', (await officialRow.getByRole('button', { name: /编\s*辑/ }).count()) >= 1)

  // ---- 2. 创建：客户端 JSON 校验 + 服务端静态检查 ----
  await page.getByRole('button', { name: /新\s*建\s*工\s*具/ }).click()
  const createModal = page.locator('.ant-modal:visible')
  await createModal.waitFor({ timeout: 8000 })
  await createModal.locator('#tool_name').fill('smoke_text_tool')
  await createModal.locator('#category').fill('文本处理')
  await createModal.locator('#description').fill('冒烟测试工具：回显文本')
  await createModal.locator('#input_schema').fill('[]')
  await createModal.locator('#handler_code').fill('def run(args):\n    return {"echo": args}\n')
  await createModal.locator('.ant-modal-footer').getByRole('button', { name: /保\s*存/ }).click()
  await createModal.getByText('input_schema 必须是 JSON 对象', { exact: true }).waitFor({ timeout: 8000 })
  record('create-client-json-validation', true)

  await createModal.locator('#input_schema').fill('{"type":"object","properties":{"text":{"type":"string"}},"required":["text"]}')
  await createModal.locator('.ant-modal-footer').getByRole('button', { name: /保\s*存/ }).click()
  await page.getByText(/工具已创建（默认停用）/).waitFor({ timeout: 8000 })
  await page.getByText('smoke_text_tool', { exact: true }).waitFor({ timeout: 8000 })
  record('create-success-default-inactive', (await page.getByText('已停用', { exact: true }).count()) >= 1)

  const createErrors = await api(page, async () => {
    const { toolApi } = await import('/src/api/assistant.ts')
    const out = {}
    for (const [key, payload] of Object.entries({
      badName: { tool_name: 'Bad-Name', description: 'x', input_schema: {}, handler_code: 'def run(args):\n    return {}\n' },
      duplicate: { tool_name: 'format_script_text', description: 'x', input_schema: {}, handler_code: 'def run(args):\n    return {}\n' },
      badImport: { tool_name: 'bad_import_tool', description: 'x', input_schema: {}, handler_code: 'import os\ndef run(args):\n    return {}\n' },
      noRun: { tool_name: 'no_run_tool', description: 'x', input_schema: {}, handler_code: 'x = 1\n' },
      badSchema: { tool_name: 'bad_schema_tool', description: 'x', input_schema: { type: 'object', required: ['missing'] }, handler_code: 'def run(args):\n    return {}\n' },
    })) {
      try {
        await toolApi.create(payload)
        out[key] = null
      } catch (e) {
        out[key] = { status: e.response?.status, detail: e.response?.data?.detail }
      }
    }
    return out
  })
  record(
    'create-server-400-branches',
    [createErrors.badName, createErrors.duplicate, createErrors.badImport, createErrors.noRun, createErrors.badSchema].every((e) => e?.status === 400),
    JSON.stringify(createErrors).slice(0, 300),
  )

  // 注入一条沙箱失败工具（try_run 仍 HTTP 200）
  await api(page, async () => {
    const { toolApi } = await import('/src/api/assistant.ts')
    await toolApi.create({
      tool_name: 'sandbox_boom_tool',
      category: '测试',
      description: '沙箱失败演示',
      input_schema: {},
      handler_code: 'def run(args):\n    raise ValueError("boom")\n',
    })
  })
  await page.getByRole('button', { name: /刷\s*新/ }).first().click()
  await page.getByText('sandbox_boom_tool', { exact: true }).waitFor({ timeout: 8000 })

  // ---- 3. 试运行：成功 / 沙箱失败（确定性错误）----
  const smokeRow = page.locator('.ant-table-tbody tr').filter({ hasText: 'smoke_text_tool' }).first()
  await smokeRow.getByRole('button', { name: /试\s*运\s*行/ }).click()
  const tryModal = page.locator('.ant-modal:visible')
  await tryModal.locator('textarea[aria-label="样例入参"]').fill('{"text":" hi "}')
  await tryModal.locator('.ant-modal-footer').getByRole('button', { name: /运\s*行/ }).click()
  await tryModal.getByText('试运行成功', { exact: true }).waitFor({ timeout: 8000 })
  record('try-run-success', (await tryModal.getByText('"echo"', { exact: false }).count()) >= 1)
  await tryModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()
  await tryModal.waitFor({ state: 'hidden' })

  const boomRow = page.locator('.ant-table-tbody tr').filter({ hasText: 'sandbox_boom_tool' }).first()
  await boomRow.getByRole('button', { name: /试\s*运\s*行/ }).click()
  const boomModal = page.locator('.ant-modal:visible')
  await boomModal.locator('.ant-modal-footer').getByRole('button', { name: /运\s*行/ }).click()
  await boomModal.getByText('沙箱执行失败（确定性错误，不会自动重试）').waitFor({ timeout: 8000 })
  record('try-run-sandbox-failure', (await boomModal.getByText('ValueError: boom', { exact: true }).count()) >= 1)
  await boomModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()

  // 试运行缺参（非对象）→ 后端 args 校验
  const tryArgsError = await api(page, async () => {
    const { toolApi } = await import('/src/api/assistant.ts')
    const list = await toolApi.list()
    const tool = list.tools.find((t) => t.tool_name === 'smoke_text_tool')
    try {
      await toolApi.tryRun(tool.id, JSON.parse('[]'))
      return null
    } catch (e) {
      return { status: e.response?.status, body: e.response?.data }
    }
  })
  record('try-run-args-not-object-400', tryArgsError?.status === 400, JSON.stringify(tryArgsError))

  // ---- 4. 乐观锁：API 409 + UI 保存冲突后刷新最新值 ----
  const lock = await api(page, async () => {
    const { toolApi } = await import('/src/api/assistant.ts')
    const list = await toolApi.list()
    const tool = list.tools.find((t) => t.tool_name === 'smoke_text_tool')
    try {
      await toolApi.update(tool.id, { expected_version: tool.version - 1, description: 'stale' })
      return null
    } catch (e) {
      return { status: e.response?.status, detail: e.response?.data?.detail }
    }
  })
  record('update-expected-version-409', lock?.status === 409 && /版本冲突/.test(lock?.detail ?? ''), JSON.stringify(lock))

  await smokeRow.getByRole('button', { name: /编\s*辑/ }).click()
  const editModal = page.locator('.ant-modal:visible')
  await editModal.waitFor({ timeout: 8000 })
  await api(page, async () => {
    const { toolApi } = await import('/src/api/assistant.ts')
    const list = await toolApi.list()
    const tool = list.tools.find((t) => t.tool_name === 'smoke_text_tool')
    await toolApi.update(tool.id, { expected_version: tool.version, description: '并发编辑后的最新描述' })
  })
  await editModal.locator('.ant-modal-footer').getByRole('button', { name: /保\s*存/ }).click()
  await editModal.getByText(/版本冲突：期望 1，当前 2/).waitFor({ timeout: 8000 })
  await page.waitForTimeout(500)
  record('update-409-ui-refreshes', (await editModal.locator('#description').inputValue()) === '并发编辑后的最新描述')
  await editModal.locator('.ant-modal-footer').getByRole('button', { name: /取\s*消/ }).click()
  await editModal.waitFor({ state: 'hidden' })

  // ---- 5. 启停（≤60 秒生效提示）----
  await smokeRow.getByRole('button', { name: /启\s*用/ }).click()
  await page.getByText(/≤60 秒后对模型可见/).waitFor({ timeout: 8000 })
  await smokeRow.getByText('启用中', { exact: true }).waitFor({ timeout: 8000 })
  record('activate-60s-notice', true)
  await smokeRow.getByRole('button', { name: /停\s*用/ }).click()
  await page.getByText(/≤60 秒后对模型不可见/).waitFor({ timeout: 8000 })
  record('deactivate-60s-notice', true)

  // ---- 6. 送审 → 审核队列 → 验证 → 下架（原因必填）----
  await smokeRow.getByRole('button', { name: /送\s*审/ }).click()
  const submitModal = page.locator('.ant-modal:visible')
  await submitModal.locator('textarea[aria-label="送审说明"]').fill('冒烟送审：请审核')
  await submitModal.locator('.ant-modal-footer').getByRole('button', { name: /提\s*交\s*送\s*审/ }).click()
  await page.getByText(/已送审；平台管理员可在审核工作台处理/).waitFor({ timeout: 8000 })

  await spa(page, '/admin?tab=tool-reviews')
  await page.getByRole('heading', { name: '工具审核' }).waitFor({ timeout: 10_000 })
  const queueRow = page.locator('.ant-table-tbody tr').filter({ hasText: 'smoke_text_tool' }).first()
  await queueRow.waitFor({ timeout: 8000 })
  record('review-queue-shows-submit-note', (await queueRow.getByText('送审说明：冒烟送审：请审核', { exact: false }).count()) >= 1)
  await queueRow.getByRole('button', { name: /验\s*证/ }).click()
  const verifyModal = page.locator('.ant-modal:visible')
  await verifyModal.locator('.ant-modal-footer').getByRole('button', { name: /通\s*过\s*并\s*上\s*架/ }).click()
  await page.getByText(/已通过验证，条目进入工具市场/).waitFor({ timeout: 8000 })
  await page.locator('.ant-tabs-content-active .ant-table-tbody tr').filter({ hasText: 'smoke_text_tool' }).first().waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {})
  record('review-verify-removes-from-queue', (await page.locator('.ant-tabs-content-active .ant-table-tbody tr').filter({ hasText: 'smoke_text_tool' }).count()) === 0)

  await page.getByRole('tab', { name: /已上架/ }).click()
  const verifiedRow = page.locator('.ant-tabs-content-active .ant-table-tbody tr').filter({ hasText: 'smoke_text_tool' }).first()
  await verifiedRow.waitFor({ timeout: 8000 })
  await verifiedRow.getByRole('button', { name: /下\s*架/ }).click()
  const revokeModal = page.locator('.ant-modal:visible')
  await revokeModal.locator('.ant-modal-footer').getByRole('button', { name: /下\s*架/ }).click()
  await page.getByText(/驳回\/下架必须填写原因/).first().waitFor({ timeout: 8000 })
  record('revoke-requires-note', true)
  await revokeModal.locator('textarea[aria-label="审核附注"]').fill('冒烟下架：验证回滚')
  await revokeModal.locator('.ant-modal-footer').getByRole('button', { name: /下\s*架/ }).click()
  await page.getByText(/已下架：清除已验证标记并停用/).waitFor({ timeout: 8000 })
  await page.locator('.ant-tabs-content-active .ant-table-tbody tr').filter({ hasText: 'smoke_text_tool' }).first().waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {})
  record('revoke-verified-tool', (await page.locator('.ant-tabs-content-active .ant-table-tbody tr').filter({ hasText: 'smoke_text_tool' }).count()) === 0)

  // 驳回种子送审条目（原因必填）
  await page.getByRole('tab', { name: /审核队列/ }).click()
  const rejectRow = page.locator('.ant-tabs-content-active .ant-table-tbody tr').filter({ hasText: 'plot_twist_helper' }).first()
  await rejectRow.waitFor({ timeout: 8000 })
  await rejectRow.getByRole('button', { name: /驳\s*回/ }).click()
  const rejectModal = page.locator('.ant-modal:visible')
  await rejectModal.locator('.ant-modal-footer').getByRole('button', { name: /驳\s*回/ }).click()
  await page.getByText(/驳回\/下架必须填写原因/).first().waitFor({ timeout: 8000 })
  await rejectModal.locator('textarea[aria-label="审核附注"]').fill('不符合规范：描述不清')
  await rejectModal.locator('.ant-modal-footer').getByRole('button', { name: /驳\s*回/ }).click()
  await page.getByText(/已驳回并停用/).waitFor({ timeout: 8000 })
  await page.locator('.ant-tabs-content-active .ant-table-tbody tr').filter({ hasText: 'plot_twist_helper' }).first().waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {})
  record('review-reject-with-note', (await page.locator('.ant-tabs-content-active .ant-table-tbody tr').filter({ hasText: 'plot_twist_helper' }).count()) === 0)

  // 管理员视角回显最新驳回原因（作者/管理员可见）
  await spa(page, '/settings?tab=tools&sub=mine')
  await page.getByText('plot_twist_helper', { exact: true }).waitFor({ timeout: 8000 })
  record('reject-note-visible-admin', (await page.getByText('不符合规范：描述不清', { exact: false }).count()) >= 1)

  // ---- 7. 工具市场：聚合、文档、搜索、分类、安装、评分 ----
  await spa(page, '/settings?tab=tools&sub=marketplace')
  await page.getByRole('heading', { name: '工具市场' }).waitFor({ timeout: 10_000 })
  const formatCard = page.locator('.ant-card').filter({ has: page.getByText('format_script_text', { exact: true }) }).first()
  await formatCard.waitFor({ timeout: 8000 })
  record(
    'market-aggregates',
    (await formatCard.getByText('4.50', { exact: true }).count()) >= 1 &&
      (await formatCard.getByText(/2 人评分/).count()) >= 1 &&
      (await formatCard.getByText('已安装 1 次', { exact: true }).count()) >= 1 &&
      (await formatCard.getByText('含参数文档', { exact: true }).count()) >= 1,
  )
  const keywordCard = page.locator('.ant-card').filter({ has: page.getByText('extract_keywords', { exact: true }) }).first()
  record('market-has-docs-marker-diff', (await keywordCard.getByText('含参数文档', { exact: true }).count()) === 0)

  await formatCard.getByRole('button', { name: /使\s*用\s*文\s*档/ }).click()
  const docsModal = page.locator('.ant-modal:visible')
  await docsModal.getByText('执行边界', { exact: true }).waitFor({ timeout: 8000 })
  record(
    'market-docs-markdown',
    (await docsModal.getByText('参数', { exact: true }).count()) >= 1 &&
      (await docsModal.getByText('必填', { exact: true }).count()) >= 1 &&
      (await docsModal.getByText('def run', { exact: false }).count()) === 0,
  )
  await docsModal.locator('.ant-modal-footer').getByRole('button', { name: /关\s*闭/ }).click()
  await docsModal.waitFor({ state: 'hidden' })

  const search = page.getByPlaceholder('搜索工具名或描述')
  await search.fill('keyword')
  await search.press('Enter')
  await page.getByText('extract_keywords', { exact: true }).waitFor({ timeout: 8000 })
  await page.waitForTimeout(500)
  record('market-search-q', (await page.getByText('format_script_text', { exact: true }).count()) === 0)
  await search.fill('')
  await search.press('Enter')
  await page.getByText('format_script_text', { exact: true }).waitFor({ timeout: 8000 })
  await page.waitForTimeout(400)

  // 分类过滤（重置搜索后）
  await page.getByRole('combobox', { name: '按分类过滤' }).click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '数据分析' }).first().click()
  await page.getByText(/共 \d+ 个工具/).waitFor({ timeout: 8000 })
  await page.waitForTimeout(400)
  record('market-category-filter', (await page.getByText('extract_keywords', { exact: true }).count()) >= 1 && (await page.getByText('format_script_text', { exact: true }).count()) === 0)

  // 重置页面状态（分类筛选清空）
  await spa(page, '/create')
  await spa(page, '/settings?tab=tools&sub=marketplace')
  const formatCard2 = page.locator('.ant-card').filter({ has: page.getByText('format_script_text', { exact: true }) }).first()
  await formatCard2.waitFor({ timeout: 8000 })

  // 安装：首次副本 / 幂等「已安装过」
  await formatCard2.getByRole('button', { name: /安\s*装/ }).click()
  await page.getByText(/已安装副本；请到「我的工具」启用后使用/).waitFor({ timeout: 8000 })
  await page.getByText('已安装 2 次', { exact: true }).waitFor({ timeout: 8000 })
  record('install-creates-copy', true)
  await formatCard2.getByRole('button', { name: /安\s*装/ }).click()
  await page.getByText(/你已安装过该工具/).waitFor({ timeout: 8000 })
  record('install-idempotent', true)

  // 409：同名副本被占用 → 提示改名
  await api(page, async () => {
    const { toolApi } = await import('/src/api/assistant.ts')
    await toolApi.create({
      tool_name: 'extract_keywords__u1',
      category: '测试',
      description: '阻塞安装的占位工具',
      input_schema: {},
      handler_code: 'def run(args):\n    return {}\n',
    })
  })
  const keywordCard2 = page.locator('.ant-card').filter({ has: page.getByText('extract_keywords', { exact: true }) }).first()
  await keywordCard2.getByRole('button', { name: /安\s*装/ }).click()
  await page.getByText(/改名后再安装/).waitFor({ timeout: 8000 })
  record('install-name-conflict-409', true)
  await api(page, async () => {
    const { toolApi } = await import('/src/api/assistant.ts')
    const list = await toolApi.list()
    const blocker = list.tools.find((t) => t.tool_name === 'extract_keywords__u1')
    if (blocker) await toolApi.remove(blocker.id)
  })

  // 评分 upsert：自评按钮对自己的官方工具禁用（种子作者是 user2，管理员可评）
  await formatCard2.getByRole('button', { name: /评\s*分/ }).click()
  const rateModal = page.locator('.ant-modal:visible')
  await rateModal.locator('.ant-rate-star').nth(4).click()
  await rateModal.locator('textarea[aria-label="评分评论"]').fill('很好用')
  await rateModal.locator('.ant-modal-footer').getByRole('button', { name: /提\s*交\s*评\s*分/ }).click()
  await page.getByText(/已评分 5 星/).waitFor({ timeout: 8000 })
  await page.getByText('4.67', { exact: true }).waitFor({ timeout: 8000 })
  record('rate-upsert-aggregate', (await formatCard2.getByText('我的评分 5 星').count()) >= 1)

  // API：own custom tool 自评 400
  const selfRate = await api(page, async () => {
    const { toolApi } = await import('/src/api/assistant.ts')
    try {
      await toolApi.rate(103, { rating: 5 })
      return null
    } catch (e) {
      return { status: e.response?.status, detail: e.response?.data?.detail }
    }
  })
  record('rate-self-400', selfRate?.status === 400, JSON.stringify(selfRate))

  // 下架 extract_keywords → 市场消失
  await spa(page, '/admin?tab=tool-reviews')
  await page.getByRole('tab', { name: /已上架/ }).click()
  const keywordVerifiedRow = page.locator('.ant-table-tbody tr').filter({ hasText: 'extract_keywords' }).first()
  await keywordVerifiedRow.waitFor({ timeout: 8000 })
  await keywordVerifiedRow.getByRole('button', { name: /下\s*架/ }).click()
  const revoke2 = page.locator('.ant-modal:visible')
  await revoke2.locator('textarea[aria-label="审核附注"]').fill('冒烟下架：市场可见性验证')
  await revoke2.locator('.ant-modal-footer').getByRole('button', { name: /下\s*架/ }).click()
  await page.getByText(/已下架：清除已验证标记并停用/).waitFor({ timeout: 8000 })
  await spa(page, '/settings?tab=tools&sub=marketplace')
  await page.getByText('format_script_text', { exact: true }).waitFor({ timeout: 8000 })
  record('revoke-removes-from-market', (await page.getByText('extract_keywords', { exact: true }).count()) === 0)

  // ---- 8. 对话流工具名标注 ----
  const labels = await api(page, async () => {
    const { toolLabel, rememberToolCategories } = await import('/src/components/assistant/labels.ts')
    rememberToolCategories([{ tool_name: 'registered_x', category: '文本处理' }])
    return {
      chain: toolLabel('chain_tools'),
      web: toolLabel('web_fetch'),
      pipeline: toolLabel('pipeline_status'),
      next: toolLabel('pipeline_next_steps'),
      insp: toolLabel('inspiration_save'),
      memory: toolLabel('memory_record_search'),
      skill: toolLabel('load_skill'),
      image: toolLabel('analyze_generated_image'),
      story: toolLabel('story_asset_search_chapters'),
      multi: toolLabel('propose_multiple'),
      registered: toolLabel('registered_x'),
      explicit: toolLabel('unknown_y', {}, '数据分析'),
      installed: toolLabel('foo__u9'),
    }
  })
  record(
    'tool-labels-new-tools',
    labels.chain === '链式调用工具' &&
      labels.web === '抓取网页资料' &&
      labels.pipeline === '查看流水线状态' &&
      labels.next === '给出下一步建议' &&
      labels.insp === '保存灵感' &&
      labels.memory === '检索结构化记忆' &&
      labels.skill === '加载技能详情' &&
      labels.image === '分析生成图片' &&
      labels.story === '检索小说前文' &&
      labels.multi === '拟定多方案',
    JSON.stringify(labels),
  )
  record('tool-labels-category-fallback', labels.registered === '调用文本处理工具' && labels.explicit === '调用数据分析工具' && labels.installed === '调用已安装工具')

  // ---- 9. 非管理员：审核页 403、不可见 404、自评 400、市场自评禁用 ----
  // 不 reload：context.addInitScript 会在每次导航时把 admin 写回 localStorage；
  // 直接改 zustand store + mock 当前用户，保持本会话已创建/下架的工具状态。
  await page.evaluate(async (u) => {
    const { http } = await import('/src/api/client.ts')
    await http.post('/auth/register/', { username: u.username, email: u.email, password: 'x' })
    const { useAuthStore } = await import('/src/stores/authStore.ts')
    useAuthStore.setState({ user: u })
  }, USER2)

  await spa(page, '/admin?tab=tool-reviews')
  await page.getByText('仅平台管理员可访问', { exact: false }).first().waitFor({ timeout: 10_000 })
  record('review-page-non-admin-403', true)

  await spa(page, '/settings?tab=tools&sub=mine')
  await page.getByText('plot_twist_helper', { exact: true }).waitFor({ timeout: 8000 })
  record(
    'tools-visibility-non-admin',
    (await page.getByText('my_prompt_helper', { exact: true }).count()) === 0 &&
      (await page.getByText('hidden_helper', { exact: true }).count()) === 0,
  )
  const readonlyRow = page.locator('.ant-table-tbody tr').filter({ hasText: 'deep_merge_text' }).first()
  record('official-tool-readonly-non-admin', (await readonlyRow.getByText('官方工具（只读）').count()) >= 1)

  const invisibleRate = await api(page, async () => {
    const { toolApi } = await import('/src/api/assistant.ts')
    try {
      await toolApi.rate(103, { rating: 5 })
      return null
    } catch (e) {
      return { status: e.response?.status, detail: e.response?.data?.detail }
    }
  })
  const selfRate2 = await api(page, async () => {
    const { toolApi } = await import('/src/api/assistant.ts')
    try {
      await toolApi.rate(101, { rating: 5 })
      return null
    } catch (e) {
      return { status: e.response?.status, detail: e.response?.data?.detail }
    }
  })
  record('rate-invisible-404-and-self-400', invisibleRate?.status === 404 && selfRate2?.status === 400, JSON.stringify({ invisibleRate, selfRate2 }))

  await spa(page, '/settings?tab=tools&sub=marketplace')
  const ownCard = page.locator('.ant-card').filter({ has: page.getByText('format_script_text', { exact: true }) }).first()
  await ownCard.waitFor({ timeout: 8000 })
  record(
    'market-own-tool-rate-disabled',
    (await ownCard.getByRole('button', { name: /评\s*分/ }).isDisabled()) &&
      (await ownCard.getByText(/你自己发布的工具，不能自评/).count()) >= 1,
  )
  await ownCard.getByRole('button', { name: /安\s*装/ }).click()
  await page.getByText(/你已安装过该工具/).waitFor({ timeout: 8000 })
  record('install-existing-copy-non-admin', true)

  // ---- 10. 开关关闭：工具与市场空态 ----
  await page.evaluate(() => localStorage.setItem('sp-mock-tool-registry', 'off'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await spa(page, '/settings?tab=tools&sub=mine')
  await page.getByText('工具注册表未启用', { exact: true }).waitFor({ timeout: 10_000 })
  const flagList = await api(page, async () => {
    const { toolApi } = await import('/src/api/assistant.ts')
    return toolApi.list()
  })
  record('registry-disabled-empty-state', flagList.enabled === false && flagList.tools.length === 0)
  await spa(page, '/settings?tab=tools&sub=marketplace')
  await page.getByText('工具市场未启用', { exact: true }).waitFor({ timeout: 10_000 })
  record('market-disabled-empty-state', true)
  await page.evaluate(() => localStorage.removeItem('sp-mock-tool-registry'))

  record('no-page-errors', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300))
} catch (e) {
  record('unexpected-exception', false, e?.stack ?? String(e))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
