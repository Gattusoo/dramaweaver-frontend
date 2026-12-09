/**
 * 分镜展示状态派生回归（mock 模式，无需后端）：
 * - 显式 REDO 优先；
 * - 图片就绪且（不需要配音或配音就绪）→ READY；
 * - 缺图片 / 应配音但缺配音 → PENDING；
 * - 配音需求对齐后端：tts_enabled=false、无对白角色、角色无 voice_id 时不要求音轨；
 * - 分镜卡与编辑抽屉使用派生状态，抽屉优先用实时资产（页面数据可能较旧）。
 *
 * 用法：node tests/shot_status_smoke.mjs <frontend-url>
 *   前置：VITE_USE_MOCK=true 的 Vite dev server 已在运行。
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

const browser = await chromium.launch({ executablePath: EDGE, headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)))
  await page.goto(`${base}/create`, { waitUntil: 'domcontentloaded' })

  // ---- 派生规则单元 ----
  const unit = await page.evaluate(async () => {
    const { shotDisplayStatus, shotRequiresAudio } = await import('/src/utils/shotStatus.ts')
    const baseShot = { status: 'PENDING', dialogue: '', dialogue_character: null, current_image_asset: null, current_audio_asset: null }
    const characters = [
      { id: 7, voice_profile: { id: 1, voice_id: 'v-1' } },
      { id: 8, voice_profile: null },
      { id: 9, voice_profile: { id: 2, voice_id: '   ' } },
    ]
    const s = (over, ctx = { characters }) => shotDisplayStatus({ ...baseShot, ...over }, ctx)
    return {
      noImage: s({ dialogue: '台词', dialogue_character: 7, current_audio_asset: 9 }),
      imageNoDialogue: s({ current_image_asset: 1 }),
      imageDialogueNoAudio: s({ current_image_asset: 1, dialogue: '台词', dialogue_character: 7 }),
      imageDialogueAudio: s({ current_image_asset: 1, current_audio_asset: 2, dialogue: '台词', dialogue_character: 7 }),
      whitespaceDialogue: s({ current_image_asset: 1, dialogue: '   ', dialogue_character: 7 }),
      redo: s({ status: 'REDO', current_image_asset: 1 }),
      backendReadyNoAssets: s({ status: 'READY' }),
      ttsOff: s({ current_image_asset: 1, dialogue: '台词', dialogue_character: 7 }, { characters, ttsEnabled: false }),
      ttsOffString: s({ current_image_asset: 1, dialogue: '台词', dialogue_character: 7 }, { characters, ttsEnabled: 'false' }),
      ttsOffZero: s({ current_image_asset: 1, dialogue: '台词', dialogue_character: 7 }, { characters, ttsEnabled: 0 }),
      ttsOffWord: s({ current_image_asset: 1, dialogue: '台词', dialogue_character: 7 }, { characters, ttsEnabled: 'OFF' }),
      noCharacter: s({ current_image_asset: 1, dialogue: '台词', dialogue_character: null }),
      characterWithoutVoice: s({ current_image_asset: 1, dialogue: '台词', dialogue_character: 8 }),
      blankVoiceId: s({ current_image_asset: 1, dialogue: '台词', dialogue_character: 9 }),
      requiresAudioVoiced: shotRequiresAudio({ dialogue: '台词', dialogue_character: 7 }, { characters }),
      requiresAudioTtsOff: shotRequiresAudio({ dialogue: '台词', dialogue_character: 7 }, { characters, ttsEnabled: false }),
      requiresAudioTtsOffString: shotRequiresAudio({ dialogue: '台词', dialogue_character: 7 }, { characters, ttsEnabled: 'false' }),
      requiresAudioNoCharacter: shotRequiresAudio({ dialogue: '台词', dialogue_character: null }, { characters }),
    }
  })
  record('unit: 缺图片 → PENDING', unit.noImage === 'PENDING', unit.noImage)
  record('unit: 图片就绪 + 无台词 → READY', unit.imageNoDialogue === 'READY', unit.imageNoDialogue)
  record('unit: 应配音但缺配音 → PENDING', unit.imageDialogueNoAudio === 'PENDING', unit.imageDialogueNoAudio)
  record('unit: 图片+配音 → READY', unit.imageDialogueAudio === 'READY', unit.imageDialogueAudio)
  record('unit: 空白台词视为无台词', unit.whitespaceDialogue === 'READY', unit.whitespaceDialogue)
  record('unit: REDO 直通', unit.redo === 'REDO', unit.redo)
  record('unit: 后端 READY 但无资产 → PENDING', unit.backendReadyNoAssets === 'PENDING', unit.backendReadyNoAssets)
  record('unit: tts_enabled=false 不要求配音', unit.ttsOff === 'READY', unit.ttsOff)
  record('unit: tts_enabled="false"（后端归一化）不要求配音', unit.ttsOffString === 'READY', unit.ttsOffString)
  record('unit: tts_enabled=0（后端归一化）不要求配音', unit.ttsOffZero === 'READY', unit.ttsOffZero)
  record('unit: tts_enabled="OFF"（后端归一化）不要求配音', unit.ttsOffWord === 'READY', unit.ttsOffWord)
  record('unit: 无对白角色不要求配音', unit.noCharacter === 'READY', unit.noCharacter)
  record('unit: 角色无声线不要求配音', unit.characterWithoutVoice === 'READY', unit.characterWithoutVoice)
  record('unit: 空白 voice_id 视为无声线', unit.blankVoiceId === 'READY', unit.blankVoiceId)
  record('unit: shotRequiresAudio 有角色有声明 → true', unit.requiresAudioVoiced === true, String(unit.requiresAudioVoiced))
  record('unit: shotRequiresAudio tts 关闭 → false', unit.requiresAudioTtsOff === false, String(unit.requiresAudioTtsOff))
  record('unit: shotRequiresAudio tts="false" → false', unit.requiresAudioTtsOffString === false, String(unit.requiresAudioTtsOffString))
  record('unit: shotRequiresAudio 无角色 → false', unit.requiresAudioNoCharacter === false, String(unit.requiresAudioNoCharacter))

  // ---- mock seed 保真：play 1（COMPLETED）镜头应已有 current_* FK ----
  const seedInfo = await page.evaluate(async () => {
    const { state } = await import('/src/mock/adapter.ts')
    const play = state.db.plays.find((p) => p.id === 1)
    const episode = play.episodes.find((e) => e.scenes.length > 0)
    const shots = episode.scenes.flatMap((s) => s.shots)
    const shot = shots[0]
    const dialogueShot = shots.find((s) => s.dialogue.trim() && s.dialogue_character != null)
    const assets = state.assetsOf(play)
    const latestReady = (shotId, type) =>
      assets
        .filter((a) => a.shot === shotId && a.asset_type === type && a.status === 'READY')
        .reduce((best, a) => (!best || a.version > best.version ? a : best), null)
    return {
      playId: play.id,
      episodeId: episode.id,
      shotId: shot.id,
      imageId: shot.current_image_asset,
      expectedImageId: latestReady(shot.id, 'IMAGE')?.id ?? null,
      dialogueShotId: dialogueShot?.id ?? null,
      audioId: dialogueShot?.current_audio_asset ?? null,
      expectedAudioId: dialogueShot ? (latestReady(dialogueShot.id, 'AUDIO')?.id ?? null) : null,
      shots: shots.map((s) => ({ id: s.id, image: s.current_image_asset, audio: s.current_audio_asset, dialogue: s.dialogue })),
    }
  })
  record('mock seed: READY 镜头回填 current_image_asset（指向最新 READY 版本）',
    seedInfo.imageId != null && seedInfo.imageId === seedInfo.expectedImageId,
    JSON.stringify({ image: seedInfo.imageId, expected: seedInfo.expectedImageId, shots: seedInfo.shots.slice(0, 2) }))
  record('mock seed: 有台词镜头回填 current_audio_asset（指向最新 READY 版本）',
    seedInfo.audioId != null && seedInfo.audioId === seedInfo.expectedAudioId,
    JSON.stringify({ dialogueShot: seedInfo.dialogueShotId, audio: seedInfo.audioId, expected: seedInfo.expectedAudioId }))

  // ---- mock 资产重算路径：assetsOf 重建与 setStatus 推进都要重新回填 FK ----
  const relink = await page.evaluate(async () => {
    const { state } = await import('/src/mock/adapter.ts')
    const play = state.db.plays.find((p) => p.id === 1)
    const findShot = () => play.episodes.flatMap((e) => e.scenes).flatMap((s) => s.shots)[0]
    const latestReady = (shotId) => {
      const list = state.db.assets.get(play.id) ?? []
      return (
        list
          .filter((a) => a.shot === shotId && a.asset_type === 'IMAGE' && a.status === 'READY')
          .reduce((best, a) => (!best || a.version > best.version ? a : best), null)?.id ?? null
      )
    }
    findShot().current_image_asset = null
    state.db.assets.delete(play.id)
    state.assetsOf(play)
    const afterAssetsOf = findShot().current_image_asset
    const expectedAssetsOf = latestReady(findShot().id)
    findShot().current_image_asset = null
    state.setStatus(play, play.status)
    // setStatus 会重建 episode/scene/shot 对象，必须重新定位而不是读旧引用
    const afterSetStatus = findShot().current_image_asset
    const expectedSetStatus = latestReady(findShot().id)
    return { afterAssetsOf, expectedAssetsOf, afterSetStatus, expectedSetStatus }
  })
  record('mock relink: assetsOf 重建后回填最新 READY 版本',
    relink.afterAssetsOf != null && relink.afterAssetsOf === relink.expectedAssetsOf, JSON.stringify(relink))
  record('mock relink: setStatus 推进后回填最新 READY 版本',
    relink.afterSetStatus != null && relink.afterSetStatus === relink.expectedSetStatus, JSON.stringify(relink))

  const nav = async (url) => {
    await page.evaluate((u) => {
      window.history.pushState({}, '', u)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }, url)
    await page.waitForTimeout(300)
  }
  const gotoEpisode = async (episodeId) => {
    // 先离开再进入，确保 useRequest 重新取数（同 URL pushState 不会触发 deps 变化）
    await nav('/plays/1')
    await nav(`/plays/1/episodes/${episodeId}`)
    await page.waitForSelector(`#ee-shot-${seedInfo.shotId}`, { timeout: 10000 })
    await page.waitForTimeout(300)
  }
  const shotText = async () => page.locator(`#ee-shot-${seedInfo.shotId}`).innerText()

  // ---- UI：图片+配音（或图片+无台词）→ 就绪；抽屉一致 ----
  await gotoEpisode(seedInfo.episodeId)
  record('ui: 分镜卡显示「就绪」', (await shotText()).includes('就绪'), (await shotText()).slice(0, 60).replace(/\n/g, ' '))
  await page.locator(`#ee-shot-${seedInfo.shotId}`).click()
  await page.waitForTimeout(500)
  const drawerText = await page.locator('.ant-drawer:visible').innerText().catch(() => '')
  record('ui: 编辑抽屉显示派生「就绪」', drawerText.includes('就绪'), drawerText.slice(0, 80).replace(/\n/g, ' '))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)

  // ---- UI：STORYBOARDING 剧（play 7）中尚无图片资产的分镜 → 等待中 ----
  const pendingInfo = await page.evaluate(async () => {
    const { state } = await import('/src/mock/adapter.ts')
    const play = state.db.plays.find((p) => p.id === 7)
    const episode = play.episodes.find((e) => e.scenes.some((s) => s.shots.some((sh) => sh.current_image_asset == null)))
    const shot = episode.scenes.flatMap((s) => s.shots).find((sh) => sh.current_image_asset == null)
    return { episodeId: episode.id, shotId: shot.id }
  })
  await nav('/plays/7')
  await nav(`/plays/7/episodes/${pendingInfo.episodeId}`)
  await page.waitForSelector(`#ee-shot-${pendingInfo.shotId}`, { timeout: 10000 })
  await page.waitForTimeout(300)
  const pendingText = await page.locator(`#ee-shot-${pendingInfo.shotId}`).innerText()
  record('ui: STORYBOARDING 剧镜头显示「等待中」', pendingText.includes('等待中'), pendingText.slice(0, 60).replace(/\n/g, ' '))

  // ---- UI：无对白角色 + 图片就绪 → 就绪；抽屉优先用实时资产（页面快照仍无图） ----
  const injected = await page.evaluate(async ({ episodeId, shotId }) => {
    const { state } = await import('/src/mock/adapter.ts')
    const play = state.db.plays.find((p) => p.id === 7)
    // 冻结 tick：避免随机推进在断言期间重算 FK，把「实时资产派生」变成普通快照断言
    play.status = 'COMPLETED'
    const shot = play.episodes.flatMap((e) => e.scenes).flatMap((s) => s.shots).find((x) => x.id === shotId)
    shot.dialogue = '临时对白（无角色）'
    shot.dialogue_character = null
    const assets = state.assetsOf(play)
    const proto = assets.find((a) => a.asset_type === 'IMAGE') ?? assets[0]
    const imageId = state.nextId()
    assets.push({
      ...proto, id: imageId, episode: episodeId, scene: shot.scene, shot: shotId, character: null,
      asset_type: 'IMAGE', status: 'READY', version: 99, metadata: {},
    })
    return { imageId }
  }, pendingInfo)
  await nav('/plays/7')
  await nav(`/plays/7/episodes/${pendingInfo.episodeId}`)
  await page.waitForSelector(`#ee-shot-${pendingInfo.shotId}`, { timeout: 10000 })
  await page.waitForTimeout(300)
  const staleText = await page.locator(`#ee-shot-${pendingInfo.shotId}`).innerText()
  record('ui: 页面快照无图时卡片仍显示「等待中」', staleText.includes('等待中'), staleText.slice(0, 60).replace(/\n/g, ' '))
  const apiCheck = await page.evaluate(async (shotId) => {
    const { state } = await import('/src/mock/adapter.ts')
    const { assetApi } = await import('/src/api/plays.ts')
    const total = state.db.plays.flatMap((p) => state.assetsOf(p)).length
    const started = performance.now()
    const list = await assetApi.listForPlay(7)
    return {
      total,
      ms: Math.round(performance.now() - started),
      mine: list.filter((a) => a.shot === shotId).map((a) => `${a.asset_type}:${a.status}:${a.version}`),
    }
  }, pendingInfo.shotId)
  record('ui: 抽屉数据源含实时 IMAGE 资产', apiCheck.mine.includes('IMAGE:READY:99'),
    JSON.stringify(apiCheck))
  await page.locator(`#ee-shot-${pendingInfo.shotId}`).click()
  // 抽屉会全量分页拉资产（mock 每页 150–400ms），轮询直到实时资产进入徽章派生
  let liveDrawerText = ''
  for (let i = 0; i < 60; i += 1) {
    liveDrawerText = await page.locator('.ant-drawer:visible').innerText().catch(() => '')
    if (liveDrawerText.includes('就绪')) break
    await page.waitForTimeout(300)
  }
  record('ui: 抽屉按实时资产派生「就绪」（无对白角色不要求配音）', liveDrawerText.includes('就绪'),
    liveDrawerText.slice(0, 80).replace(/\n/g, ' '))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  await page.evaluate(async ({ shotId, imageId }) => {
    const { state } = await import('/src/mock/adapter.ts')
    const play = state.db.plays.find((p) => p.id === 7)
    const shot = play.episodes.flatMap((e) => e.scenes).flatMap((s) => s.shots).find((x) => x.id === shotId)
    shot.current_image_asset = imageId
  }, { shotId: pendingInfo.shotId, imageId: injected.imageId })
  await nav('/plays/7')
  await nav(`/plays/7/episodes/${pendingInfo.episodeId}`)
  await page.waitForSelector(`#ee-shot-${pendingInfo.shotId}`, { timeout: 10000 })
  await page.waitForTimeout(300)
  const reloadedText = await page.locator(`#ee-shot-${pendingInfo.shotId}`).innerText()
  record('ui: 重新取数后无角色对白镜头显示「就绪」', reloadedText.includes('就绪'), reloadedText.slice(0, 60).replace(/\n/g, ' '))

  // ---- UI：快照 FK 指向已失效资产时，抽屉以实时资产为准 → 等待中 ----
  await page.evaluate(async ({ shotId, imageId }) => {
    const { state } = await import('/src/mock/adapter.ts')
    const play = state.db.plays.find((p) => p.id === 7)
    const asset = state.assetsOf(play).find((a) => a.id === imageId)
    if (asset) asset.status = 'SUPERSEDED'
    // 快照 FK 故意保留旧值，模拟页面未刷新（后端 SET_NULL / redo 不清 FK 的等价场景）
    const shot = play.episodes.flatMap((e) => e.scenes).flatMap((s) => s.shots).find((x) => x.id === shotId)
    shot.current_image_asset = imageId
  }, { shotId: pendingInfo.shotId, imageId: injected.imageId })
  await nav('/plays/7')
  await nav(`/plays/7/episodes/${pendingInfo.episodeId}`)
  await page.waitForSelector(`#ee-shot-${pendingInfo.shotId}`, { timeout: 10000 })
  await page.waitForTimeout(300)
  const staleFkText = await page.locator(`#ee-shot-${pendingInfo.shotId}`).innerText()
  record('ui: 快照 FK 仍指向旧资产时卡片显示「就绪」', staleFkText.includes('就绪'), staleFkText.slice(0, 60).replace(/\n/g, ' '))
  await page.locator(`#ee-shot-${pendingInfo.shotId}`).click()
  let invalidAssetDrawerText = ''
  for (let i = 0; i < 60; i += 1) {
    invalidAssetDrawerText = await page.locator('.ant-drawer:visible').innerText().catch(() => '')
    if (invalidAssetDrawerText.includes('等待中')) break
    await page.waitForTimeout(300)
  }
  record('ui: 抽屉实时资产已失效 → 等待中（不回退快照 FK）', invalidAssetDrawerText.includes('等待中'),
    invalidAssetDrawerText.slice(0, 80).replace(/\n/g, ' '))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)

  // ---- UI：图片就绪但有台词缺配音 → 等待中（人工清空 audio FK 后重取） ----
  await page.evaluate(async (shotId) => {
    const { state } = await import('/src/mock/adapter.ts')
    const play = state.db.plays.find((p) => p.id === 1)
    const shot = play.episodes.flatMap((e) => e.scenes).flatMap((s) => s.shots).find((x) => x.id === shotId)
    shot.dialogue = '临时台词'
    shot.current_audio_asset = null
  }, seedInfo.shotId)
  await gotoEpisode(seedInfo.episodeId)
  record('ui: 有台词缺配音显示「等待中」', (await shotText()).includes('等待中'), (await shotText()).slice(0, 60).replace(/\n/g, ' '))

  // ---- UI：缺图片 → 等待中 ----
  await page.evaluate(async (shotId) => {
    const { state } = await import('/src/mock/adapter.ts')
    const play = state.db.plays.find((p) => p.id === 1)
    const shot = play.episodes.flatMap((e) => e.scenes).flatMap((s) => s.shots).find((x) => x.id === shotId)
    shot.current_image_asset = null
  }, seedInfo.shotId)
  await gotoEpisode(seedInfo.episodeId)
  record('ui: 缺图片显示「等待中」', (await shotText()).includes('等待中'), (await shotText()).slice(0, 60).replace(/\n/g, ' '))

  // ---- UI：/dev/components 的 TaskTree 同源派生（COMPLETED 镜头就绪 / ASSET_GEN 未出图等待） ----
  await page.goto(`${base}/dev/components`, { waitUntil: 'domcontentloaded' })
  await page.locator('.sp-task-tree').waitFor({ timeout: 10000 })
  const expandTreeNode = async (text) => {
    const node = page.locator('.sp-task-tree .ant-tree-treenode').filter({ hasText: text }).first()
    const cls = (await node.getAttribute('class')) ?? ''
    if (!cls.includes('ant-tree-treenode-switcher-open')) {
      await node.locator('.ant-tree-switcher').first().click()
      await page.waitForTimeout(250)
    }
  }
  await expandTreeNode('EP3')
  await expandTreeNode('Scene 1')
  await page.waitForTimeout(400)
  // ComponentsPreviewPage 把 EP3 Scene 1 Shot 1 的 raw status 故意置回 PENDING（资产仍是 READY）：
  // TaskTree 若误用 raw status，这里会读到「等待中」而非派生的「就绪」。
  const shotNode = (n) => page.locator('.sp-task-tree .ant-tree-treenode').filter({ hasText: `Shot ${n}` }).first()
  const shot1Text = await shotNode(1).innerText()
  const shot2Text = await shotNode(2).innerText()
  record('ui: TaskTree 分镜 1 使用派生状态（raw PENDING + READY 图片 → 就绪）', shot1Text.includes('就绪'),
    shot1Text.replace(/\n/g, ' '))
  record('ui: TaskTree 分镜 2 无图显示「等待中」', shot2Text.includes('等待中'), shot2Text.replace(/\n/g, ' '))

  const passed = results.filter((r) => r.ok).length
  console.log(`\n${passed}/${results.length} checks passed`)
  if (passed !== results.length) process.exitCode = 1
} finally {
  await browser.close()
}
