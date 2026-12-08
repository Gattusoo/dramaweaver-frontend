/**
 * 创作流程默认配方 / 一键模型配置真实后端验收（change frontend-creator-recipe-quick-config）。
 *
 * 前置：scripts/smoke_backend_runner.mjs 自动起隔离 Django（tests/smoke_model_quick_config.py，
 * 临时 sqlite + stub Celery，不触发付费生成）和非 mock Vite（proxy 指向隔离后端）。
 *
 * 覆盖：
 *   - 非平台管理员（普通用户）可创建个人配方（POST /agent-configs/，created_by=本人）
 *   - 建剧页未选配方：自动建「默认配方」并绑定新剧（真实 flow 不再 no_llm_model）
 *   - 流程阻塞项「配置模型」→ 保存并绑定本剧（页头配方 chip + API 读回）
 *   - 他人 custom 供应商模型不可写入配方（后端可用性校验 400）
 *   - 匿名创建配方 401
 *
 * 用法：node tests/model_quick_config_backend_smoke.mjs <frontend-url> <backend-url>
 */
import { chromium } from 'playwright-core'
import { EDGE_PATH } from './lib/edge.mjs'

const EDGE = EDGE_PATH

const base = process.argv[2] ?? 'http://localhost:5187'
const BACKEND = process.argv[3] ?? 'http://127.0.0.1:8017'
const PASSWORD = 'Local-QuickConfig-2026!'

const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

async function api(token, method, path, payload) {
  const res = await fetch(`${BACKEND}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  })
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  return { status: res.status, body, data: body?.data, msg: body?.msg }
}

async function login(username) {
  for (let i = 0; i < 80; i += 1) {
    try {
      const res = await api(null, 'POST', '/auth/login/', { username, password: PASSWORD })
      if (res.data?.access) return { token: res.data.access, user: res.data.user }
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`登录失败：${username}`)
}

async function setSession(page, auth) {
  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await page.evaluate(([token, user]) => localStorage.setItem('shortplay-auth', JSON.stringify({
    state: { token, user }, version: 0,
  })), [auth.token, auth.user])
}

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const owner = await login('smoke_quickcfg')
  const admin = await login('smoke_quickcfg_admin')
  const me = await api(owner.token, 'GET', '/auth/me/')
  const ownerUser = owner.user ?? me.data ?? null
  const ownerId = ownerUser?.id ?? null
  if (!ownerUser || ownerId == null) throw new Error('登录响应缺少用户信息')

  // 平台模型来自可见供应商的嵌套 models；他人 custom 供应商不出现在普通用户列表
  const providersRes = await api(owner.token, 'GET', '/ai-providers/')
  const providers = providersRes.data ?? []
  const providerOf = (name) => providers.find((p) => p.name === name)
  const llmProvider = providerOf('隔离默认配方 LLM')
  const imageProvider = providerOf('隔离默认配方 IMAGE')
  const ttsProvider = providerOf('隔离默认配方 TTS')
  record('backend-seed-visible-models',
    Boolean(llmProvider?.models?.length && imageProvider?.models?.length && ttsProvider?.models?.length)
      && !providers.some((p) => p.name === '管理员私有供应商'),
    JSON.stringify(providers.map((p) => p.name)))

  const adminModels = await api(admin.token, 'GET', '/ai-models/')
  const foreignModel = (adminModels.data ?? []).find((m) => m.model_name === 'admin-private-llm')

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  await setSession(page, { token: owner.token, user: ownerUser })

  // ---------- 建剧自动默认配方 ----------
  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })
  await page.locator('.cr-dock__input').waitFor({ state: 'visible', timeout: 30000 })
  await page.getByLabel('故事梗概').fill('真实后端默认配方冒烟')
  await page.locator('.cr-dock__submit').click()
  await page.waitForURL(/\/plays\/\d+/, { timeout: 60000 }).catch(() => undefined)
  const playId = Number(page.url().match(/\/plays\/(\d+)/)?.[1] ?? 0)
  const createdPlay = playId
    ? await page.evaluate(async (id) => {
        const { playsApi } = await import('/src/api/plays.ts')
        const play = await playsApi.get(id)
        return play.agent_config ? { id: play.agent_config.id, name: play.agent_config.name } : null
      }, playId)
    : null
  const recipe = createdPlay
    ? await page.evaluate(async (id) => {
        const { agentConfigApi } = await import('/src/api/resources.ts')
        const cfg = await agentConfigApi.get(id)
        return { name: cfg.name, created_by: cfg.created_by, llm: cfg.llm_model?.id ?? null, image: cfg.image_model?.id ?? null, tts: cfg.tts_model?.id ?? null }
      }, createdPlay.id)
    : null
  record('ui-create-auto-default-recipe-real-backend',
    Boolean(playId && createdPlay?.name === '默认配方' && recipe?.llm != null && recipe?.image != null && recipe?.tts != null),
    JSON.stringify({ playId, createdPlay, recipe }))
  record('default-recipe-owned-by-current-user',
    recipe != null && recipe.created_by === ownerId,
    JSON.stringify({ created_by: recipe?.created_by ?? null, user: ownerId }))

  // 快捷配置只改模型字段：先在配方上写入哨兵（含降级链），UI 保存后必须原样保留
  const probe = createdPlay && recipe?.llm != null
    ? await api(owner.token, 'PATCH', `/agent-configs/${createdPlay.id}/`, {
        retry_count: 7,
        prompt_templates: { quickcfg_probe: 'keep-me' },
        llm_failover: [recipe.llm],
      })
    : null

  // ---------- 流程阻塞项一键配置：另建一部未绑配方的剧 ----------
  const play2 = await page.evaluate(async () => {
    const { playsApi } = await import('/src/api/plays.ts')
    const play = await playsApi.create({
      title: '真实后端一键配置冒烟', synopsis: '', genre: '测试', total_episodes: 1,
      redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE', creator_flow: true,
    })
    return { id: play.id, recipe: play.agent_config?.name ?? null }
  })
  await page.goto(`${base}/plays/${play2.id}?tab=flow`, { waitUntil: 'domcontentloaded' })
  await page.locator('.cf-step').first().waitFor({ state: 'visible', timeout: 30000 })
  const blocker = page.locator('.cf-blocker').filter({ hasText: 'no_llm_model' }).first()
  await blocker.waitFor({ timeout: 15000 })

  // 选择配方：抽屉打开后才请求配方列表，真实后端下拉必须有选项（非「暂无数据」）
  await blocker.getByRole('button', { name: '选择配方' }).click()
  await page.locator('.ps-drawer .ant-drawer-body').waitFor({ timeout: 10000 })
  await page.locator('.ps-drawer .ant-select').first().click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').first()
    .waitFor({ timeout: 10000 }).catch(() => undefined)
  const settingsRecipeOptions = await page.locator('.ant-select-dropdown:visible .ant-select-item-option').count()
  record('ui-settings-recipe-options-loaded-real-backend', settingsRecipeOptions >= 1, String(settingsRecipeOptions))
  await page.locator('.ps-drawer .ant-drawer-title').click()
  await page.locator('.ps-drawer').getByRole('button', { name: /取\s*消/ }).click()
  await page.locator('.ps-drawer .ant-drawer-body').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => undefined)

  await blocker.getByRole('button', { name: '配置模型' }).click()
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ timeout: 10000 })
  await page.waitForFunction(() => {
    const btn = Array.from(document.querySelectorAll('.ant-modal button'))
      .find((b) => b.textContent?.includes('保存并绑定'))
    return btn instanceof HTMLButtonElement && !btn.disabled
  }, { timeout: 15000 })
  await page.getByRole('button', { name: '保存并绑定' }).click()
  // 保存成功必须关闭弹窗（design D6）：不吞超时，否则弹窗不关也能通过
  await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ state: 'hidden', timeout: 10000 })
  const chipBound = await page.locator('.pd-head__chip--recipe').filter({ hasText: '默认配方' })
    .waitFor({ timeout: 8000 }).then(() => true).catch(() => false)
  const bound = await page.evaluate(async (id) => {
    const { playsApi } = await import('/src/api/plays.ts')
    const play = await playsApi.get(id)
    return play.agent_config ? { name: play.agent_config.name, id: play.agent_config.id } : null
  }, play2.id)
  const defaultRecipeCount = (await api(owner.token, 'GET', '/agent-configs/'))
    .data?.filter?.((c) => c.name === '默认配方')?.length ?? null
  record('ui-quick-config-binds-default-recipe-real-backend',
    play2.recipe == null && chipBound && bound?.name === '默认配方' && bound?.id === createdPlay?.id,
    JSON.stringify({ before: play2.recipe, chipBound, after: bound, expectedRecipe: createdPlay?.id }))
  record('backend-quick-config-reuses-single-default-recipe',
    defaultRecipeCount === 1,
    JSON.stringify({ defaultRecipeCount }))

  const preserved = createdPlay
    ? await api(owner.token, 'GET', `/agent-configs/${createdPlay.id}/`)
    : null
  record('backend-quick-config-preserves-recipe-fields',
    probe?.status === 200 && preserved?.data?.retry_count === 7 &&
      preserved?.data?.prompt_templates?.quickcfg_probe === 'keep-me' &&
      Array.isArray(preserved?.data?.llm_failover) &&
      preserved?.data?.llm_failover?.[0] === recipe?.llm,
    JSON.stringify({ probe: probe?.status, retry_count: preserved?.data?.retry_count,
      prompt_templates: preserved?.data?.prompt_templates, llm_failover: preserved?.data?.llm_failover,
      expectedFailover: recipe?.llm }))

  // 清空配方：agent_config_id 必须显式 null（序列化器 allow_null），读回真的解绑
  const unbind = play2.id ? await api(owner.token, 'PATCH', `/plays/${play2.id}/`, { agent_config_id: null }) : null
  const unboundPlay = play2.id ? await api(owner.token, 'GET', `/plays/${play2.id}/`) : null
  record('backend-play-recipe-can-be-cleared',
    unbind?.status === 200 && unboundPlay?.data?.agent_config === null,
    JSON.stringify({ patch: unbind?.status, agent_config: unboundPlay?.data?.agent_config ?? null }))

  // ---------- 他人 custom 模型：后端可用性校验拒绝 ----------
  const foreign = await api(owner.token, 'POST', '/agent-configs/', {
    name: '非法引用他人模型', description: '',
    llm_model_id: foreignModel?.id ?? -1,
    tts_model_id: null, image_model_id: null, video_model_id: null,
    llm_failover: [], tts_failover: [], image_failover: [], video_failover: [],
    retry_count: 3, retry_backoff: {}, fallback_on_limit: true,
    default_audit_mode: 'KEY_CHECKPOINTS', default_redo_granularity: 'SHOT',
    consistency_mode: 'REFERENCE_IMAGE', prompt_templates: {}, style_params: {},
    is_template: false, assistant_model_id: null, assistant_failover: [],
  })
  record('backend-rejects-foreign-custom-model',
    foreign.status === 400 && Boolean(foreignModel) &&
      JSON.stringify(foreign.body).includes('私有供应商'),
    JSON.stringify({ status: foreign.status, msg: foreign.msg, body: foreign.body }))

  // ---------- 匿名 ----------
  const anon = await api(null, 'POST', '/agent-configs/', { name: '匿名配方' })
  record('backend-anonymous-create-recipe-401', anon.status === 401, String(anon.status))

  // ---------- viewer：可读流程但不可绑定配方（manage 层 403）----------
  const viewer = await login('smoke_quickcfg_viewer')
  const viewerId = viewer.user?.id ?? null
  const invite = viewerId == null
    ? null
    : await api(owner.token, 'POST', `/plays/${playId}/invite/`, { user_ids: [viewerId], role: 'viewer' })
  const invitationId = invite?.body?.data?.invitations?.[0]?.id ?? null
  const accept = invitationId == null
    ? null
    : await api(viewer.token, 'POST', '/plays/invitations/accept/', { invitation_id: invitationId })
  const viewerPatch = invitationId == null
    ? null
    : await api(viewer.token, 'PATCH', `/plays/${playId}/`, { agent_config_id: createdPlay?.id ?? null })
  record('backend-viewer-cannot-bind-recipe',
    invite?.status === 201 && accept?.status === 200 && viewerPatch?.status === 403,
    JSON.stringify({ invite: invite?.status, accept: accept?.status, patch: viewerPatch?.status }))

  // viewer 的 UI 入口也必须禁用：配置模型 + 启动生成 + 删除短剧（均为 manage 层），管理配方仍可跳转
  const viewerPlay = await api(owner.token, 'POST', '/plays/', {
    title: 'viewer 入口边界冒烟', synopsis: '', genre: '测试', total_episodes: 1,
    redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE', creator_flow: true,
  })
  const viewerPlayId = viewerPlay.data?.id ?? null
  const viewerInvite = viewerPlayId == null ? null
    : await api(owner.token, 'POST', `/plays/${viewerPlayId}/invite/`, { user_ids: [viewerId], role: 'viewer' })
  const viewerInvitationId = viewerInvite?.body?.data?.invitations?.[0]?.id ?? null
  const viewerAccept = viewerInvitationId == null ? null
    : await api(viewer.token, 'POST', '/plays/invitations/accept/', { invitation_id: viewerInvitationId })
  let viewerQuickDisabled = null
  let viewerNote = 0
  let viewerManageRecipes = 0
  let viewerStartDisabled = null
  let viewerDeleteDisabled = null
  if (viewerPlayId != null && viewerAccept?.status === 200) {
    await page.evaluate(([token, u]) => localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token, user: u }, version: 0,
    })), [viewer.token, viewer.user])
    await page.goto(`${base}/plays/${viewerPlayId}?tab=flow`, { waitUntil: 'domcontentloaded' })
    await page.locator('.cf-step').first().waitFor({ timeout: 30000 })
    const viewerBlocker = page.locator('.cf-blocker').filter({ hasText: 'no_llm_model' }).first()
    await viewerBlocker.waitFor({ timeout: 15000 })
    viewerQuickDisabled = await viewerBlocker.getByRole('button', { name: '配置模型' }).isDisabled()
    viewerNote = await page.getByText('仅短剧属主可绑定配方').count()
    viewerManageRecipes = await viewerBlocker.getByRole('button', { name: '管理配方' }).count()
    viewerStartDisabled = await page.getByRole('button', { name: '启动生成' }).isDisabled()
    await page.getByRole('button', { name: '更多操作' }).click()
    const viewerDeleteItem = page.locator('.ant-dropdown:visible .ant-dropdown-menu-item')
      .filter({ hasText: '删除短剧' })
    await viewerDeleteItem.first().waitFor({ timeout: 8000 }).catch(() => undefined)
    viewerDeleteDisabled = await viewerDeleteItem.first()
      .evaluate((el) => el.classList.contains('ant-dropdown-menu-item-disabled'))
      .catch(() => false)
    await page.keyboard.press('Escape')
  }
  record('backend-viewer-ui-gating',
    viewerAccept?.status === 200 && viewerQuickDisabled === true && viewerNote >= 1 &&
      viewerManageRecipes === 1 && viewerStartDisabled === true && viewerDeleteDisabled === true,
    JSON.stringify({ accept: viewerAccept?.status, quickDisabled: viewerQuickDisabled,
      note: viewerNote, manageRecipes: viewerManageRecipes,
      startDisabled: viewerStartDisabled, deleteDisabled: viewerDeleteDisabled }))

  // viewer 打开暂停审核剧：控制台不能自动弹审核，?action 直链也不能打开（提交必 403）；
  // 素材库无角色写操作入口。暂停剧由 seeder 直接落库（状态无法经 API 推进）。
  const viewerPlays = (await api(viewer.token, 'GET', '/plays/')).data ?? []
  const pausedPlay = viewerPlays.find((p) => p.title === '暂停审核冒烟剧' && p.status === 'PAUSED_AT_OUTLINE')
  let pausedConsole = null
  let pausedDirect = null
  let pausedAssets = null
  if (pausedPlay) {
    await page.goto(`${base}/console/${pausedPlay.id}`, { waitUntil: 'domcontentloaded' })
    await page.locator('.sp-page-header').getByText('生成控制台').waitFor({ timeout: 30000 })
    await page.waitForTimeout(1500)
    pausedConsole = {
      reviewModal: await page.locator('.ant-modal-title').filter({ hasText: '审核检查点' }).count(),
      reviewDisabled: await page.locator('.sp-page-header').getByRole('button', { name: /审\s*核/ }).isDisabled(),
    }
    await page.goto(`${base}/console/${pausedPlay.id}?action=review`, { waitUntil: 'domcontentloaded' })
    await page.locator('.sp-page-header').getByText('生成控制台').waitFor({ timeout: 30000 })
    await page.waitForTimeout(1200)
    const directReview = await page.locator('.ant-modal-title').filter({ hasText: '审核检查点' }).count()
    await page.goto(`${base}/console/${pausedPlay.id}?action=redo`, { waitUntil: 'domcontentloaded' })
    await page.locator('.sp-page-header').getByText('生成控制台').waitFor({ timeout: 30000 })
    await page.waitForTimeout(1200)
    const directRedo = await page.locator('.ant-modal-title').filter({ hasText: '重做 ·' }).count()
    pausedDirect = { directReview, directRedo }
    await page.goto(`${base}/plays/${pausedPlay.id}?tab=assets`, { waitUntil: 'domcontentloaded' })
    // 等工具栏而不是空 ul：无角色时 ul 高度为 0，Playwright 视为不可见
    await page.locator('.sp-char__toolbar').waitFor({ timeout: 30000 })
    pausedAssets = {
      characters: await page.locator('.sp-char').count(),
      addTile: await page.getByRole('button', { name: '添加角色' }).count(),
      editButtons: await page.locator('.sp-char-grid button[aria-label^="编辑角色"]').count(),
      deleteButtons: await page.locator('.sp-char-grid button[aria-label^="删除角色"]').count(),
    }
  }
  record('backend-viewer-paused-console-no-review',
    Boolean(pausedPlay) && pausedConsole?.reviewModal === 0 && pausedConsole?.reviewDisabled === true &&
      pausedDirect?.directReview === 0 && pausedDirect?.directRedo === 0,
    JSON.stringify({ pausedPlay: pausedPlay?.id, pausedConsole, pausedDirect }))
  record('backend-viewer-character-list-readonly',
    Boolean(pausedPlay) && pausedAssets?.characters === 1 && pausedAssets?.addTile === 0 &&
      pausedAssets?.editButtons === 0 && pausedAssets?.deleteButtons === 0,
    JSON.stringify(pausedAssets))

  // ---------- editor：可写流程，但绑定配方属 manage 层（owner-only）----------
  // 后端 PlayViewSet.manage_actions 含 update/partial_update → PATCH /plays/ 仅 owner；
  // editor 即使有自己启用凭证的 custom 模型也不能写进该剧的配方，UI 必须禁用入口。
  const editor = await login('smoke_quickcfg_editor')
  // 场景前提：editor 的私有供应商 + 启用凭证对 editor 本人可见（但对属主的剧不可用）
  const editorProviders = (await api(editor.token, 'GET', '/ai-providers/')).data ?? []
  const editorSeesOwnCustom = editorProviders.some((p) => p.name === '编辑者私有供应商')
  const editorPlay = await api(owner.token, 'POST', '/plays/', {
    title: '编辑者绑定边界冒烟', synopsis: '', genre: '测试', total_episodes: 1,
    redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE', creator_flow: true,
  })
  const editorPlayId = editorPlay.data?.id ?? null
  const editorInvite = editorPlayId == null ? null
    : await api(owner.token, 'POST', `/plays/${editorPlayId}/invite/`, { user_ids: [editor.user.id], role: 'editor' })
  const editorInvitationId = editorInvite?.body?.data?.invitations?.[0]?.id ?? null
  const editorAccept = editorInvitationId == null ? null
    : await api(editor.token, 'POST', '/plays/invitations/accept/', { invitation_id: editorInvitationId })
  let editorQuickDisabled = null
  let editorNote = 0
  let editorModal = 0
  let editorSettingsDisabled = null
  let editorEditProductionDisabled = null
  let editorStartDisabled = null
  let editorDeleteDisabled = null
  if (editorPlayId != null && editorAccept?.status === 200) {
    await page.evaluate(([token, u]) => localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token, user: u }, version: 0,
    })), [editor.token, editor.user])
    await page.goto(`${base}/plays/${editorPlayId}?tab=flow`, { waitUntil: 'domcontentloaded' })
    await page.locator('.cf-step').first().waitFor({ timeout: 30000 })
    const editorBlocker = page.locator('.cf-blocker').filter({ hasText: 'no_llm_model' }).first()
    await editorBlocker.waitFor({ timeout: 15000 })
    editorQuickDisabled = await editorBlocker.getByRole('button', { name: '配置模型' }).isDisabled()
    editorNote = await page.getByText('仅短剧属主可绑定配方').count()
    await editorBlocker.getByRole('button', { name: '配置模型' }).click({ force: true }).catch(() => undefined)
    editorModal = await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).count()
    // 剧设置同属 manage 层：editor 的入口也必须禁用（否则保存必 403）
    editorSettingsDisabled = await page.getByRole('button', { name: '编辑作品信息' }).isDisabled()
    // start/publish/delete/add-episode 也属后端 manage_actions：入口不能留必 403 的可点按钮
    editorStartDisabled = await page.getByRole('button', { name: '启动生成' }).isDisabled()
    await page.getByRole('button', { name: '更多操作' }).click()
    // 下拉渲染是异步的：先等菜单项出现，再断言 disabled 类（同步 count 会读到空节点）
    const editProductionItem = page.locator('.ant-dropdown:visible .ant-dropdown-menu-item')
      .filter({ hasText: '编辑制作规则' })
    await editProductionItem.first().waitFor({ timeout: 8000 }).catch(() => undefined)
    editorEditProductionDisabled = await editProductionItem.first()
      .evaluate((el) => el.classList.contains('ant-dropdown-menu-item-disabled'))
      .catch(() => false)
    const deleteItem = page.locator('.ant-dropdown:visible .ant-dropdown-menu-item')
      .filter({ hasText: '删除短剧' })
    await deleteItem.first().waitFor({ timeout: 8000 }).catch(() => undefined)
    editorDeleteDisabled = await deleteItem.first()
      .evaluate((el) => el.classList.contains('ant-dropdown-menu-item-disabled'))
      .catch(() => false)
    await page.keyboard.press('Escape')
  }
  record('backend-editor-cannot-bind-recipe',
    editorSeesOwnCustom && editorInvite?.status === 201 && editorAccept?.status === 200 &&
      editorQuickDisabled === true && editorNote >= 1 && editorModal === 0,
    JSON.stringify({ ownCustom: editorSeesOwnCustom, invite: editorInvite?.status,
      accept: editorAccept?.status, quickDisabled: editorQuickDisabled,
      note: editorNote, modal: editorModal }))
  record('backend-editor-cannot-open-play-settings',
    editorSettingsDisabled === true && editorEditProductionDisabled === true &&
      editorStartDisabled === true && editorDeleteDisabled === true,
    JSON.stringify({ settingsDisabled: editorSettingsDisabled, editProductionDisabled: editorEditProductionDisabled,
      startDisabled: editorStartDisabled, deleteDisabled: editorDeleteDisabled }))

  // ---------- custom-only 属主：凭证延迟时预填保持源模型（不被平台模型顶替）----------
  // 该用户同时可见平台 LLM（自动挑选优先平台），默认配方已绑定自有 custom LLM；
  // 凭证列表人为延迟 1.2s，复现旧竞态：预填若在凭证未明时执行会把源模型换成平台模型，
  // 且 prefilledRef 保证只执行一次，凭证返回后不再纠正。
  const custom = await login('smoke_quickcfg_custom')
  const customProviders = (await api(custom.token, 'GET', '/ai-providers/')).data ?? []
  const customProvider = customProviders.find((p) => p.name === '仅自定义供应商')
  const customModel = customProvider?.models?.find((m) => m.model_name === 'custom-only-llm')
  const customSeesPlatformLlm = customProviders.some((p) => p.name === '隔离默认配方 LLM')
  const customRecipe = customModel == null ? null
    : await api(custom.token, 'POST', '/agent-configs/', {
        name: '默认配方', description: '',
        llm_model_id: customModel.id, tts_model_id: null, image_model_id: null, video_model_id: null,
        llm_failover: [], tts_failover: [], image_failover: [], video_failover: [],
        retry_count: 5, retry_backoff: {}, fallback_on_limit: true,
        default_audit_mode: 'KEY_CHECKPOINTS', default_redo_granularity: 'SHOT',
        consistency_mode: 'REFERENCE_IMAGE', prompt_templates: { custom_owner: 'keep-me' },
        style_params: {}, is_template: false, assistant_model_id: null, assistant_failover: [],
      })
  const customPlay = await api(custom.token, 'POST', '/plays/', {
    title: '自定义模型属主冒烟', synopsis: '', genre: '测试', total_episodes: 1,
    redo_granularity: 'SHOT', consistency_mode: 'REFERENCE_IMAGE', creator_flow: true,
  })
  const customRecipeId = customRecipe?.data?.id ?? null
  const customPlayId = customPlay?.data?.id ?? null
  let customPrefill = null
  let customSaveEnabled = null
  let customModalClosed = null
  if (customRecipeId != null && customPlayId != null) {
    await page.evaluate(([token, u]) => localStorage.setItem('shortplay-auth', JSON.stringify({
      state: { token, user: u }, version: 0,
    })), [custom.token, custom.user])
    await page.goto(`${base}/plays/${customPlayId}?tab=flow`, { waitUntil: 'domcontentloaded' })
    await page.evaluate(async () => {
      const { credentialApi } = await import('/src/api/credentials.ts')
      window.__spOrigCredList = credentialApi.list
      credentialApi.list = async () => {
        await new Promise((r) => setTimeout(r, 1200))
        return window.__spOrigCredList()
      }
    })
    const customBlocker = page.locator('.cf-blocker').filter({ hasText: 'no_llm_model' }).first()
    await customBlocker.waitFor({ timeout: 15000 })
    await customBlocker.getByRole('button', { name: '配置模型' }).click()
    await page.locator('.ant-modal-title').filter({ hasText: '配置模型' }).waitFor({ timeout: 10000 })
    await page.waitForFunction(() => {
      const btn = Array.from(document.querySelectorAll('.ant-modal button'))
        .find((b) => b.textContent?.includes('保存并绑定'))
      return btn instanceof HTMLButtonElement && !btn.disabled
    }, { timeout: 15000 })
    customPrefill = await page.locator('.ant-modal .ant-form-item').first().textContent()
    customSaveEnabled = !(await page.getByRole('button', { name: '保存并绑定' }).isDisabled())
    await page.getByRole('button', { name: '保存并绑定' }).click()
    customModalClosed = await page.locator('.ant-modal-title').filter({ hasText: '配置模型' })
      .waitFor({ state: 'hidden', timeout: 10000 }).then(() => true).catch(() => false)
    await page.evaluate(async () => {
      const { credentialApi } = await import('/src/api/credentials.ts')
      if (window.__spOrigCredList) credentialApi.list = window.__spOrigCredList
    })
  }
  const customRecipeAfter = customRecipeId == null ? null
    : await api(custom.token, 'GET', `/agent-configs/${customRecipeId}/`)
  const customPlayAfter = customPlayId == null ? null
    : await api(custom.token, 'GET', `/plays/${customPlayId}/`)
  const customFlow = customPlayId == null ? null
    : await api(custom.token, 'GET', `/plays/${customPlayId}/flow/`)
  const customFlowBlockers = (customFlow?.data?.steps ?? []).flatMap((s) => s.blockers ?? [])
  record('backend-custom-owner-prefill-keeps-source-model',
    Boolean(customModel) && customSeesPlatformLlm &&
      (customPrefill ?? '').includes('CUSTOM-ONLY-LLM') && customSaveEnabled === true,
    JSON.stringify({ seesPlatformLlm: customSeesPlatformLlm, prefill: (customPrefill ?? '').slice(0, 140) }))
  record('backend-custom-owner-save-preserves-model-and-binds',
    customRecipeAfter?.data?.llm_model?.id === customModel?.id &&
      customRecipeAfter?.data?.llm_model?.provider === customProvider?.id &&
      customRecipeAfter?.data?.retry_count === 5 &&
      customRecipeAfter?.data?.prompt_templates?.custom_owner === 'keep-me' &&
      customPlayAfter?.data?.agent_config?.id === customRecipeId &&
      customModalClosed === true &&
      customFlowBlockers.every((b) => b.code !== 'no_llm_model'),
    JSON.stringify({ recipe: { id: customRecipeAfter?.data?.id,
      llm: customRecipeAfter?.data?.llm_model?.id, retry: customRecipeAfter?.data?.retry_count,
      prompts: customRecipeAfter?.data?.prompt_templates },
      bound: customPlayAfter?.data?.agent_config?.id, expectedRecipe: customRecipeId,
      modalClosed: customModalClosed, blockers: customFlowBlockers.map((b) => b.code) }))

  record('no-page-errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '))
  await context.close()
} catch (err) {
  record('fatal', false, err?.stack?.slice(0, 800) ?? String(err))
} finally {
  await browser.close()
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
