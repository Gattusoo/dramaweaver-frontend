import {
  BulbOutlined,
  DownOutlined,
  FieldTimeOutlined,
  ThunderboltOutlined,
  UpOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons'
import { App, AutoComplete, Button, Input, InputNumber, Popover, Select, Slider } from 'antd'
import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ensureDefaultRecipeForNewPlay } from '@/api/agentConfigDefaults'
import { getErrorMessage } from '@/api/client'
import { ensureEpisodes, PLAY_DEFAULTS, playsApi, type PlayPayload } from '@/api/plays'
import { agentConfigApi, aiModelApi } from '@/api/resources'
import { useRequest } from '@/hooks/useRequest'
import { useAuthStore } from '@/stores/authStore'
import { useAuthModalStore } from '@/stores/authModalStore'
import type { CreationModel, GenParamSpec } from '@/types/models'
import { GENRES } from '@/utils/labels'
import { INSPIRE_EXAMPLES, type InspireExample } from '@/utils/ideaSuggestions'
import { ReferenceMediaItem, StoryMediaItem, WorkMediaItem } from './ArchiveItem'
import { VISUAL_REFERENCES, type VisualReference } from './references'
import './create.css'

type GenParams = {
  create_types: string[]
  styles: string[]
  aspects: string[]
  durations: string[]
  count: number
  advanced?: GenParamSpec[]
}
const FALLBACK_GEN: GenParams = {
  create_types: ['文生短剧'],
  styles: ['写实'],
  aspects: ['9:16'],
  durations: ['1-2 分钟'],
  count: 1,
}
const readGenParams = (m: CreationModel): GenParams => {
  const gp = m.capabilities?.gen_params as Partial<GenParams> | undefined
  return gp && typeof gp === 'object' ? { ...FALLBACK_GEN, ...gp } : FALLBACK_GEN
}
/** 从模型 schema 读取高级参数描述 */
function readAdvancedSpecs(m: CreationModel | undefined): GenParamSpec[] {
  if (!m) return []
  const gp = m.capabilities?.gen_params as { advanced?: GenParamSpec[] } | undefined
  return gp?.advanced ?? []
}
/** 高级参数默认值映射 */
function defaultsFromSpecs(specs: GenParamSpec[]): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  for (const s of specs) out[s.key] = s.default
  return out
}
const isGenModel = (m: CreationModel) => {
  const gp = m.capabilities?.gen_params
  return !!gp && typeof gp === 'object' && Object.keys(gp).length > 0
}

/** 即梦式内联参数浮层：点击底部图标条就地展开 */
function ParamPop({ value, options, onPick }: { value: string; options: string[]; onPick: (v: string) => void }) {
  return (
    <div className="cr-param-list" role="listbox">
      {options.map((v) => (
        <button key={v} type="button" role="option" aria-selected={v === value} className={`cr-param-opt${v === value ? ' is-active' : ''}`} onClick={() => onPick(v)}>
          {v}
        </button>
      ))}
    </div>
  )
}

/** 受控浮层：选中后立即关闭 */
function ParamPopover({ value, options, onPick, children }: { value: string; options: string[]; onPick: (v: string) => void; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover
      trigger="click" placement="topLeft" arrow={false} rootClassName="cr-param-pop"
      open={open} onOpenChange={setOpen}
      content={<ParamPop value={value} options={options} onPick={(v) => { onPick(v); setOpen(false) }} />}
    >
      {children}
    </Popover>
  )
}

export default function CreateHomePage() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const token = useAuthStore((s) => s.token)
  const user = useAuthStore((s) => s.user)
  const openAuth = useAuthModalStore((s) => s.openModal)
  const [idea, setIdea] = useState('')
  const [modelId, setModelId] = useState<number | null>(null)
  const [style, setStyle] = useState<string>()
  const [aspect, setAspect] = useState<string>()
  const [duration, setDuration] = useState<string>()
  const [filter, setFilter] = useState<'works' | 'ideas'>('ideas')
  const [busy, setBusy] = useState<string>()
  const ideaRef = useRef<HTMLTextAreaElement>(null)
  // 项目设置（可选）：默认收起，点开可自定义标题/集数/配方
  const [projectOpen, setProjectOpen] = useState(false)
  const [customTitle, setCustomTitle] = useState('')
  const [totalEpisodes, setTotalEpisodes] = useState<number>(1)
  // 创作方式：五步向导（creator_flow=true，默认）或旧自动推进。
  // 切换时集数跟随默认值（五步=单集；自动=PLAY_DEFAULTS），用户仍可手动覆盖。
  const [creatorFlow, setCreatorFlow] = useState(true)
  const pickMode = (isCreator: boolean) => {
    setCreatorFlow(isCreator)
    setTotalEpisodes(isCreator ? 1 : PLAY_DEFAULTS.total_episodes)
  }
  const [agentConfigId, setAgentConfigId] = useState<number | null>(null)
  const [genre, setGenre] = useState<string>(GENRES[0] ?? '')
  // 模型高级参数：由当前模型 schema 驱动，模型切换时重置为默认值
  const [advOpen, setAdvOpen] = useState(false)
  const [advValues, setAdvValues] = useState<Record<string, string | number>>({})

  const modelsReq = useRequest(() => aiModelApi.creationList(), [])
  const genModels = useMemo(() => (modelsReq.data ?? []).filter(isGenModel), [modelsReq.data])
  const model = genModels.find((m) => m.id === modelId) ?? genModels[0]
  const gp = model ? readGenParams(model) : FALLBACK_GEN
  const curCreateType = gp.create_types[0]
  const curStyle = style && gp.styles.includes(style) ? style : gp.styles[0]
  const curAspect = aspect && gp.aspects.includes(aspect) ? aspect : gp.aspects[0]
  const curDuration = duration && gp.durations.includes(duration) ? duration : gp.durations[0]

  // 高级参数：模型切换时重置为 schema 默认值
  const advSpecs = useMemo(() => readAdvancedSpecs(model), [model])
  const modelKey = model?.id ?? 0
  const advDefaults = useMemo(() => defaultsFromSpecs(advSpecs), [advSpecs])
  // 当模型切换时，合并默认值（用户未修改的键回退到新模型默认值）
  const advMerged = useMemo(() => ({ ...advDefaults, ...advValues }), [advDefaults, advValues])

  const plays = useRequest(() => playsApi.list(), [token], { manual: !token })
  const recent = useMemo(() => [...(plays.data ?? [])].sort((a, b) => +new Date(b.updated_at) - +new Date(a.updated_at)), [plays.data])
  const visibleWorks = recent
  const showWorks = filter === 'works'
  const showIdeas = filter === 'ideas'
  const showReferences = filter === 'ideas'
  const text = idea.trim()

  // 高级设置：智能体配方列表（点开时才拉取；projectOpen/token 变化时重新判断是否请求）
  const configsReq = useRequest(() => agentConfigApi.list(), [projectOpen, token], { manual: !projectOpen || !token })
  const configs = configsReq.data ?? []
  // 类型建议：从已有作品聚合 + 预设 GENRES
  const genreSuggestions = useMemo(() => {
    const fromPlays = (plays.data ?? []).map((p) => p.genre).filter(Boolean) as string[]
    return Array.from(new Set([...GENRES, ...fromPlays])).map((g) => ({ value: g, label: g }))
  }, [plays.data])

  const generate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!text) return message.warning('先写一句梗概')
    if (!token) return openAuth('scan', '/create')
    // 标题：用户自定义优先，否则从简介自动提取前 16 字
    const autoTitle = text.replace(/[，。,.!！?？\s].*$/, '').slice(0, 16) || text.slice(0, 16)
    let created = null as (Awaited<ReturnType<typeof playsApi.create>> | null)
    try {
      // 五步向导未显式选择配方时，自动建/复用个人「默认配方」并绑定，避免进流程即被
      // no_llm_model 阻塞。没有可用 LLM 或自动准备失败时不阻断建剧，由流程内一键配置兜底。
      let configId = agentConfigId
      if (creatorFlow && configId == null && user) {
        setBusy('正在准备默认配方…')
        const recipe = await ensureDefaultRecipeForNewPlay(user.id)
        configId = recipe?.id ?? null
        if (!recipe) message.warning('未找到可用模型，已跳过默认配方；进入流程后可一键配置模型')
        else if (!recipe.llm_model) message.warning('默认配方暂无可用 LLM 模型；进入流程后可一键配置模型')
      }
      const payload: PlayPayload = {
        title: customTitle.trim() || autoTitle,
        synopsis: text,
        genre,
        ...PLAY_DEFAULTS,
        total_episodes: totalEpisodes,
        // 五步向导不发送审核模式：由后端缺省 NONE（显式审核模式仅在自动流程使用）
        audit_mode: creatorFlow ? undefined : PLAY_DEFAULTS.audit_mode,
        agent_config_id: configId,
        gen_params: model
          ? {
              ...(curCreateType !== undefined ? { create_type: curCreateType } : {}),
              ...(curStyle !== undefined ? { style: curStyle } : {}),
              ...(curAspect !== undefined ? { aspect_ratio: curAspect } : {}),
              ...(curDuration !== undefined ? { duration: curDuration } : {}),
              count: 1,
              ...advMerged,
            }
          : undefined,
        creator_flow: creatorFlow,
      }
      setBusy('正在创建…')
      created = await playsApi.create(payload)
      if (creatorFlow) {
        // 后端同事务建单集 Episode 1；不依赖前端 ensureEpisodes，也不启动自动流水线
        message.success('短剧已创建，进入五步创作流程')
        void navigate(`/plays/${created.id}`, { state: { openFlow: true } })
        return
      }
      setBusy('正在建立分集…')
      await ensureEpisodes(created)
      setBusy('正在启动流水线…')
      await playsApi.start(created.id)
      message.success('短剧已创建，正在生成大纲')
      void navigate(`/console/${created.id}`)
    } catch (err) {
      if (created) { try { await playsApi.remove(created.id) } catch { /* ignore */ } }
      message.error(getErrorMessage(err, '创建失败'))
      setBusy(undefined)
    }
  }

  const fillIdea = (prompt: string) => {
    setIdea(prompt)
    window.requestAnimationFrame(() => {
      const textarea = ideaRef.current
      if (!textarea) return
      textarea.focus()
      textarea.setSelectionRange(textarea.value.length, textarea.value.length)
    })
  }
  const pickInspire = (ex: InspireExample) => fillIdea(ex.prompt)
  const useReference = (item: VisualReference) => fillIdea(item.prompt)

  return (
    <div className="cr">
      {/* ---- 创作区：问候 + 模板 + 底部常驻输入 ---- */}
      <section className="cr-stage">
        <h1 className="cr-stage__greet">你好，想创作什么？</h1>

        {/* 创作主入口：输入优先，示例作为辅助 */}
        <form className="cr-dock" onSubmit={(e) => { void generate(e) }} aria-busy={!!busy}>
          <textarea
            ref={ideaRef}
            rows={4}
            maxLength={300}
            value={idea}
            disabled={!!busy}
            onChange={(e) => setIdea(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void generate(e) }}
            placeholder="描述你的故事，或从下方示例获得灵感……"
            aria-label="故事梗概"
            className="cr-dock__input"
          />
          <div className="cr-dock__bar">
            <div className="cr-dock__params">
              {/* 模型 */}
              <div className="cr-param-field">
                <span className="cr-param-field__label">模型</span>
                <ParamPopover
                  value={model?.display_name ?? ''}
                  options={genModels.map((m) => m.display_name)}
                  onPick={(name) => { const m = genModels.find((x) => x.display_name === name); if (m) setModelId(m.id) }}
                >
                  <button type="button" className="cr-seg cr-seg--pop" disabled={!!busy || !genModels.length}>
                    <VideoCameraOutlined aria-hidden="true" />
                    <span>{model?.display_name ?? '选择模型'}</span>
                    <UpOutlined className="cr-seg__caret" aria-hidden="true" />
                  </button>
                </ParamPopover>
              </div>
              {/* 比例 */}
              <div className="cr-param-field">
                <span className="cr-param-field__label">比例</span>
                <div className="cr-toggle-group" role="group" aria-label="画面比例">
                  {gp.aspects.map((v) => (
                    <button
                      key={v} type="button" role="radio" aria-checked={curAspect === v}
                      data-state={curAspect === v ? 'on' : 'off'}
                      className="cr-toggle" onClick={() => setAspect(v)} disabled={!!busy}
                    >{v}</button>
                  ))}
                </div>
              </div>
              {/* 风格 */}
              <div className="cr-param-field">
                <span className="cr-param-field__label">风格</span>
                <div className="cr-toggle-group" role="group" aria-label="画面风格">
                  {gp.styles.map((v) => (
                    <button
                      key={v} type="button" role="radio" aria-checked={curStyle === v}
                      data-state={curStyle === v ? 'on' : 'off'}
                      className="cr-toggle" onClick={() => setStyle(v)} disabled={!!busy}
                    >{v}</button>
                  ))}
                </div>
              </div>
              {/* 时长 */}
              <div className="cr-param-field">
                <span className="cr-param-field__label">时长</span>
                <ParamPopover value={curDuration ?? ''} options={gp.durations} onPick={setDuration}>
                  <button type="button" className="cr-seg cr-seg--pop" disabled={!!busy}>
                    <FieldTimeOutlined aria-hidden="true" />
                    <span>{curDuration}</span>
                  </button>
                </ParamPopover>
              </div>
            </div>
            <Button type="primary" htmlType="submit" loading={!!busy} disabled={!text} icon={<ThunderboltOutlined />} className="cr-dock__submit" aria-label="开始生成">
              {busy ?? '生成'}
            </Button>
          </div>
          {/* 模型高级参数：schema 驱动，不同模型不同参数 */}
          {advSpecs.length > 0 && (
            <div className="cr-adv" key={modelKey}>
              <button
                type="button"
                className="cr-adv__toggle"
                onClick={() => setAdvOpen((v) => !v)}
                aria-expanded={advOpen}
              >
                <span>高级参数</span>
                <span className="cr-adv__hint">
                  {advOpen ? '' : advSpecs.map((s) => s.label).join('、')}
                </span>
                {advOpen ? <UpOutlined /> : <DownOutlined />}
              </button>
              {advOpen && (
                <div className="cr-adv__panel">
                  {advSpecs.map((spec) => (
                    <div key={spec.key} className="cr-adv__field">
                      <span className="cr-adv__label">{spec.label}</span>
                      {spec.type === 'enum' && spec.options ? (
                        <div className="cr-toggle-group" role="group" aria-label={spec.label}>
                          {spec.options.map((opt) => (
                            <button
                              key={opt} type="button" role="radio"
                              aria-checked={advMerged[spec.key] === opt}
                              data-state={advMerged[spec.key] === opt ? 'on' : 'off'}
                              className="cr-toggle"
                              onClick={() => setAdvValues((prev) => ({ ...prev, [spec.key]: opt }))}
                              disabled={!!busy}
                            >{opt}</button>
                          ))}
                        </div>
                      ) : spec.type === 'range' ? (
                        <div className="cr-adv__slider">
                          <Slider
                            min={spec.min ?? 0}
                            max={spec.max ?? 100}
                            step={spec.step ?? 1}
                            value={typeof advMerged[spec.key] === 'number' ? advMerged[spec.key] as number : Number(spec.default)}
                            onChange={(v) => setAdvValues((prev) => ({ ...prev, [spec.key]: v }))}
                            disabled={!!busy}
                            tooltip={{ open: false }}
                          />
                          <span className="cr-adv__value">{advMerged[spec.key] ?? spec.default}</span>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </form>

        {/* 项目设置（可选）：标题、集数、类型、配方 */}
        <div className="cr-advanced">
          <button
            type="button"
            className="cr-advanced__toggle"
            onClick={() => setProjectOpen((v) => !v)}
            aria-expanded={projectOpen}
          >
            <span>项目设置</span>
            <span className="cr-advanced__hint">
              {projectOpen ? '' : '自定义标题、集数、类型、创作方式、配方'}
            </span>
            {projectOpen ? <UpOutlined /> : <DownOutlined />}
          </button>
          {projectOpen && (
            <div className="cr-advanced__panel">
              <div className="cr-advanced__row">
                <label className="cr-advanced__field">
                  <span className="cr-advanced__label">标题</span>
                  <Input
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="留空则自动从简介提取"
                    maxLength={50}
                    disabled={!!busy}
                  />
                </label>
                <label className="cr-advanced__field cr-advanced__field--number">
                  <span className="cr-advanced__label">集数</span>
                  <InputNumber
                    value={totalEpisodes}
                    onChange={(v) => setTotalEpisodes(v ?? PLAY_DEFAULTS.total_episodes)}
                    min={1}
                    max={100}
                    precision={0}
                    disabled={!!busy}
                    style={{ width: '100%' }}
                  />
                </label>
              </div>
              <div className="cr-advanced__row cr-advanced__row--full">
                <div className="cr-advanced__field cr-advanced__field--mode">
                  <span className="cr-advanced__label">创作方式</span>
                  <div className="cr-toggle-group" role="group" aria-label="创作方式">
                    <button
                      type="button" role="radio" aria-checked={creatorFlow}
                      data-state={creatorFlow ? 'on' : 'off'}
                      className="cr-toggle"
                      onClick={() => pickMode(true)}
                      disabled={!!busy}
                    >五步向导</button>
                    <button
                      type="button" role="radio" aria-checked={!creatorFlow}
                      data-state={!creatorFlow ? 'on' : 'off'}
                      className="cr-toggle"
                      onClick={() => pickMode(false)}
                      disabled={!!busy}
                    >自动推进</button>
                  </div>
                  <span className="cr-advanced__hint cr-advanced__hint--inline">
                    {creatorFlow
                      ? '单集起步：剧本 → 角色 → 分镜 → 素材 → 合成，每步手动运行'
                      : '创建后自动生成并推进，可在控制台查看进度'}
                  </span>
                </div>
              </div>
              <div className="cr-advanced__row">
                <label className="cr-advanced__field">
                  <span className="cr-advanced__label">类型</span>
                  <AutoComplete
                    value={genre}
                    onChange={setGenre}
                    options={genreSuggestions}
                    placeholder="选择或输入类型"
                    filterOption={(input, option) =>
                      (option?.label as string)?.toLowerCase().includes(input.toLowerCase())
                    }
                    disabled={!!busy}
                  />
                </label>
                <label className="cr-advanced__field">
                  <span className="cr-advanced__label">智能体配方</span>
                  <Select
                    value={agentConfigId}
                    onChange={setAgentConfigId}
                    loading={configsReq.loading}
                    placeholder="默认模板"
                    allowClear
                    options={configs.map((c) => ({ value: c.id, label: c.is_template ? `${c.name}（模板）` : c.name }))}
                    showSearch={{ optionFilterProp: 'label' }}
                    disabled={!!busy}
                  />
                </label>
              </div>
            </div>
          )}
        </div>

        {/* 起点 chips：紧贴输入框，点即填入（参考即梦/Suno 的 suggestion chips） */}
        <div className="cr-starters">
          <span className="cr-starters__label">试试：</span>
          {INSPIRE_EXAMPLES.slice(0, 3).map((ex) => (
            <button
              key={ex.title}
              type="button"
              className="cr-chip"
              onClick={() => fillIdea(ex.prompt)}
              title={ex.prompt}
            >
              {ex.title}
            </button>
          ))}
        </div>
      </section>

      {/* ---- 内容区 ---- */}
      <div className="cr-feed">
        <div className="cr-feed__head">
          <nav className="cr-filters" aria-label="筛选内容">
            {([
              ['ideas', '灵感'],
              ...(token ? [['works', '我的作品'] as const] : []),
            ] as const).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {label}
              </button>
            ))}
          </nav>
          {/* 灵感库入口：全局与短剧灵感条目的查看/维护在独立路由 /inspirations */}
          <Link to="/inspirations?scope=all" className="cr-insp-link" aria-label="灵感库">
            <BulbOutlined aria-hidden="true" />
            <span>灵感库</span>
            <span className="cr-insp-link__hint">全局与短剧灵感</span>
          </Link>
        </div>

        <section className="cr-archive" aria-live="polite">
          {plays.loading && !plays.data && filter === 'works' ? (
            <p className="cr-empty">正在加载……</p>
          ) : (
            <div className="cr-grid">
              {showReferences && VISUAL_REFERENCES.map((item, i) => {
                const story = i % 2 === 1 && showIdeas ? INSPIRE_EXAMPLES[3 + Math.floor(i / 2)] : null
                return (
                  <div key={item.id} style={{ display: 'contents' }}>
                    <ReferenceMediaItem item={item} onUse={useReference} />
                    {story && <StoryMediaItem example={story} onUse={pickInspire} />}
                  </div>
                )
              })}
              {showWorks && visibleWorks.map((play) => <WorkMediaItem key={play.id} play={play} />)}
              {filter === 'works' && recent.length === 0 && (
                <p className="cr-empty">这里还没有作品。在上方写下你的第一个故事。</p>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
